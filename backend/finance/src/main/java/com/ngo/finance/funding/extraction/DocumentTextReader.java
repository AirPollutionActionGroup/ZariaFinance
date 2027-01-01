package com.ngo.finance.funding.extraction;

import com.ngo.finance.common.exception.DonorModuleException;
import com.ngo.finance.common.exception.ValidationException;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The text of each page of a PDF, JPG or PNG. PDF pages that already hold text
 * are read directly; scanned pages are turned upright and read with Tesseract,
 * which runs on this server — documents are never sent anywhere.
 */
@Component
public class DocumentTextReader {

    static final int MAX_PAGES = 30;
    private static final int DPI = 200;
    private static final int MAX_SIDE = 3500;
    private static final long MAX_PIXELS = 60_000_000;
    /** A page with fewer characters than this is a scan, perhaps with a stamp or page number on top. */
    private static final int MIN_TEXT = 80;
    private static final int OCR_THREADS = 4;
    private static final int TIMEOUT_SECONDS = 60;
    private static final Pattern ROTATE = Pattern.compile("(?m)^Rotate: (\\d+)");
    private static final Pattern CONFIDENCE = Pattern.compile("(?m)^Orientation confidence: ([\\d.]+)");

    private final String tesseract;

    public DocumentTextReader(@Value("${zaria.extraction.tesseract:tesseract}") String tesseract) {
        this.tesseract = tesseract;
    }

    /** One entry per page. */
    public List<String> read(byte[] content, String contentType) {
        ExecutorService pool = Executors.newFixedThreadPool(OCR_THREADS);
        try {
            return contentType.equals("application/pdf") ? readPdf(content, pool)
                    : List.of(ocr(pool.submit(() -> readImage(content)).get()));
        } catch (InvalidPasswordException e) {
            throw new ValidationException("This PDF is password protected. Remove the password and try again.");
        } catch (IOException e) {
            throw new ValidationException("This file could not be read. It may be damaged.");
        } catch (ExecutionException e) {
            throw unwrap(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new DonorModuleException("Reading the document was interrupted", e);
        } finally {
            pool.shutdownNow();
        }
    }

    private List<String> readPdf(byte[] content, ExecutorService pool)
            throws IOException, InterruptedException, ExecutionException {
        try (PDDocument pdf = Loader.loadPDF(content)) {
            int count = pdf.getNumberOfPages();
            if (count > MAX_PAGES) {
                throw new ValidationException("This PDF has " + count + " pages. The limit is " + MAX_PAGES + ".");
            }
            PDFRenderer renderer = new PDFRenderer(pdf);
            PDFTextStripper stripper = new PDFTextStripper();
            List<Future<String>> pages = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                stripper.setStartPage(i + 1);
                stripper.setEndPage(i + 1);
                String text = stripper.getText(pdf);
                if (text.strip().length() >= MIN_TEXT) {
                    pages.add(CompletableFuture.completedFuture(text));
                    continue;
                }
                PDRectangle size = pdf.getPage(i).getCropBox();
                float scale = Math.min(DPI / 72f, MAX_SIDE / Math.max(size.getWidth(), size.getHeight()));
                BufferedImage image = renderer.renderImage(i, scale, ImageType.GRAY); // PDFBox is single-threaded
                pages.add(pool.submit((Callable<String>) () -> ocr(image)));
            }
            List<String> texts = new ArrayList<>();
            for (Future<String> page : pages) {
                texts.add(page.get());
            }
            return texts;
        }
    }

    private static BufferedImage readImage(byte[] content) throws IOException {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(content))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Unknown image format");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in);
                // Checked before decoding, so a tiny file can't unpack into a huge picture.
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
                    throw new ValidationException("This picture is too large. Use one under 60 megapixels.");
                }
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        }
    }

    private String ocr(BufferedImage image) throws IOException, InterruptedException {
        byte[] png = png(image);
        int clockwise = rotation(run(png, "--psm", "0"));
        if (clockwise != 0) {
            png = png(rotate(image, clockwise));
        }
        // Read twice, because each layout mode misses things: 6 (one block) garbles words beside
        // table borders, 4 (one column) loses underlined headings. The rules use both readings.
        return run(png, "--psm", "6") + "\n\n" + run(png, "--psm", "4");
    }

    /** Clockwise degrees that turn the page upright; 0 when Tesseract can't tell. */
    private static int rotation(String osd) {
        Matcher rotate = ROTATE.matcher(osd);
        Matcher confidence = CONFIDENCE.matcher(osd);
        return rotate.find() && confidence.find() && Double.parseDouble(confidence.group(1)) >= 1
                ? Integer.parseInt(rotate.group(1)) : 0;
    }

    static BufferedImage rotate(BufferedImage image, int clockwise) {
        boolean sideways = clockwise % 180 != 0;
        int width = sideways ? image.getHeight() : image.getWidth();
        int height = sideways ? image.getWidth() : image.getHeight();
        BufferedImage turned = new BufferedImage(width, height, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = turned.createGraphics();
        g.translate(width / 2.0, height / 2.0);
        g.rotate(Math.toRadians(clockwise));
        g.translate(-image.getWidth() / 2.0, -image.getHeight() / 2.0);
        g.drawImage(image, 0, 0, null);
        g.dispose();
        return turned;
    }

    private static byte[] png(BufferedImage image) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    /** Tesseract's output; empty when it found nothing to read. */
    private String run(byte[] png, String... options) throws IOException, InterruptedException {
        List<String> command = new ArrayList<>(List.of(tesseract, "stdin", "stdout", "--dpi", String.valueOf(DPI)));
        command.addAll(List.of(options));
        ProcessBuilder builder = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().put("OMP_THREAD_LIMIT", "1"); // pages already run side by side
        Process process;
        try {
            process = builder.start();
        } catch (IOException e) {
            throw new DonorModuleException("Reading scanned documents is not set up on this server (Tesseract is missing).",
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE);
        }
        CompletableFuture<Void> timeout = CompletableFuture.runAsync(process::destroyForcibly,
                CompletableFuture.delayedExecutor(TIMEOUT_SECONDS, TimeUnit.SECONDS));
        try {
            try (OutputStream in = process.getOutputStream()) {
                in.write(png);
            } catch (IOException e) {
                // Tesseract stopped early; its exit is handled below.
            }
            String text = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            process.waitFor();
            return text;
        } finally {
            timeout.cancel(false);
            process.destroyForcibly();
        }
    }

    private static RuntimeException unwrap(ExecutionException e) {
        if (e.getCause() instanceof DonorModuleException known) {
            return known;
        }
        if (e.getCause() instanceof IOException) {
            return new ValidationException("This file could not be read. It may be damaged.");
        }
        return new DonorModuleException("Could not read the document", e.getCause());
    }
}
