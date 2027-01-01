package com.ngo.finance.funding.extraction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.ngo.finance.common.exception.DonorModuleException;
import com.ngo.finance.common.exception.ValidationException;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class DocumentTextReaderTest {

    private static final String LINE = "This agreement is made between the donor and the recipient for the project.";
    private static final String PDF = "application/pdf";

    private final DocumentTextReader reader = new DocumentTextReader("tesseract");
    private final DocumentTextReader withoutTesseract = new DocumentTextReader("no-such-command");

    private static byte[] save(PDDocument pdf) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        pdf.save(out);
        return out.toByteArray();
    }

    private static PDDocument textPdf() throws IOException {
        PDDocument pdf = new PDDocument();
        PDPage page = new PDPage(PDRectangle.A4);
        pdf.addPage(page);
        try (PDPageContentStream content = new PDPageContentStream(pdf, page)) {
            content.beginText();
            content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
            content.newLineAtOffset(50, 700);
            content.showText(LINE + " " + LINE);
            content.endText();
        }
        return pdf;
    }

    private static BufferedImage scan() {
        BufferedImage image = new BufferedImage(1654, 2339, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, image.getWidth(), image.getHeight());
        g.setColor(Color.BLACK);
        g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 34));
        for (int row = 0; row < 25; row++) {
            g.drawString(LINE, 150, 250 + row * 60);
        }
        g.dispose();
        return image;
    }

    private static boolean tesseractInstalled() {
        try {
            return new ProcessBuilder("tesseract", "--version").redirectErrorStream(true).start().waitFor() == 0;
        } catch (IOException | InterruptedException e) {
            return false;
        }
    }

    @Test
    void readsPdfTextWithoutOcr() throws IOException {
        try (PDDocument pdf = textPdf()) {
            assertThat(withoutTesseract.read(save(pdf), PDF)).singleElement().asString().contains(LINE);
        }
    }

    @Test
    void turnsSidewaysScansUprightAndReadsThem() throws IOException {
        assumeTrue(tesseractInstalled());
        try (PDDocument pdf = new PDDocument()) {
            for (int angle : new int[] {0, 90, 270}) {
                BufferedImage image = DocumentTextReader.rotate(scan(), angle);
                PDPage page = new PDPage(new PDRectangle(image.getWidth() * 0.36f, image.getHeight() * 0.36f));
                pdf.addPage(page);
                try (PDPageContentStream content = new PDPageContentStream(pdf, page)) {
                    content.drawImage(LosslessFactory.createFromImage(pdf, image), 0, 0,
                            page.getCropBox().getWidth(), page.getCropBox().getHeight());
                }
            }
            List<String> pages = reader.read(save(pdf), PDF);
            assertThat(pages).hasSize(3).allSatisfy(text -> assertThat(text).contains("between the donor and the recipient"));
        }
    }

    @Test
    void saysWhenTesseractIsMissing() throws IOException {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(scan(), "png", png);
        assertThatThrownBy(() -> withoutTesseract.read(png.toByteArray(), "image/png"))
                .isInstanceOfSatisfying(DonorModuleException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
    }

    @Test
    void explainsFilesItCannotRead() throws IOException {
        assertThatThrownBy(() -> reader.read("%PDF-broken".getBytes(), PDF)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> reader.read(new byte[] {1, 2, 3}, "image/png")).isInstanceOf(ValidationException.class);

        try (PDDocument pdf = textPdf()) {
            pdf.protect(new StandardProtectionPolicy("owner", "secret", new AccessPermission()));
            assertThatThrownBy(() -> reader.read(save(pdf), PDF)).hasMessageContaining("password");
        }
        try (PDDocument pdf = new PDDocument()) {
            for (int i = 0; i <= DocumentTextReader.MAX_PAGES; i++) {
                pdf.addPage(new PDPage());
            }
            assertThatThrownBy(() -> reader.read(save(pdf), PDF)).hasMessageContaining("limit is 30");
        }
    }
}
