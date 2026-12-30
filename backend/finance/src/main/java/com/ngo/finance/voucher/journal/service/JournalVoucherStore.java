package com.ngo.finance.voucher.journal.service;

import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.voucher.common.dto.VoucherDtos.EntryView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.LineView;
import com.ngo.finance.voucher.common.dto.VoucherDtos.VoucherView;
import com.ngo.finance.voucher.common.repository.VoucherTableRepository;
import com.ngo.finance.voucher.common.service.AbstractVoucherStore;
import com.ngo.finance.voucher.common.service.FundingNames;
import com.ngo.finance.voucher.common.service.VoucherMapping;
import com.ngo.finance.voucher.journal.entity.JournalVoucher;
import com.ngo.finance.voucher.journal.entity.JournalVoucherEntry;
import com.ngo.finance.voucher.journal.entity.JournalVoucherLine;
import com.ngo.finance.voucher.journal.repository.JournalVoucherRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * journal_voucher, journal_voucher_entry and journal_voucher_line. An entry keeps its donor / fund as
 * donor_id / fund_id; their names come from FundingNames.
 */
@Component
public class JournalVoucherStore extends AbstractVoucherStore<JournalVoucher> {

    private final JournalVoucherRepository repository;
    private final FundingNames funding;

    public JournalVoucherStore(JournalVoucherRepository repository, VoucherMapping mapping, FundingNames funding) {
        super(mapping);
        this.repository = repository;
        this.funding = funding;
    }

    @Override
    protected VoucherTableRepository<JournalVoucher> repository() {
        return repository;
    }

    @Override
    protected JournalVoucher newEntity() {
        return new JournalVoucher();
    }

    /** All journals, with donor and fund names read in one query each. */
    @Override
    public List<VoucherView> findAll() {
        List<JournalVoucher> all = repository.findAllWithLines();
        List<JournalVoucherEntry> entries = all.stream().flatMap(v -> v.getEntries().stream()).toList();
        FundingNames.Names names = funding.names(entries.stream().map(JournalVoucherEntry::getDonorId).toList(),
                entries.stream().map(JournalVoucherEntry::getFundId).toList());
        return all.stream().map(e -> view(e, names)).toList();
    }

    @Override
    protected void fill(JournalVoucher e, VoucherView v) {
        e.setBook(Chart.toBook(v.book()));
        // An older journal without entries is one entry, its funding that entry's.
        List<EntryView> entries = v.entries() == null && v.funding() != null ? List.of(new EntryView(v.funding())) : v.entries();
        int lastLineEntry = v.lines().stream().mapToInt(l -> l.entry() == null ? 0 : l.entry()).max().orElse(-1);
        int count = Math.max(entries == null ? 0 : entries.size(), lastLineEntry + 1);
        fillEntries(e, entries, count);
        for (int i = 0; i < v.lines().size(); i++) {
            LineView l = v.lines().get(i);
            JournalVoucherLine line = new JournalVoucherLine();
            line.setVoucher(e);
            line.setPosition(i);
            line.setLineId(JournalPayables.lineId(l, i));
            line.setEntry(l.entry() == null ? 0 : l.entry());
            line.setLedgerId(Chart.id(l.ledgerId()));
            line.setSide(l.side());
            line.setAmount(l.amount());
            line.setNote(l.note());
            e.getLines().add(line);
        }
    }

    /**
     * Entry rows 0 … count-1. A row already there is updated in place (not deleted and added again,
     * which would meet the unique (voucher_id, entry_no) before the old row is gone); extra rows go.
     */
    private static void fillEntries(JournalVoucher e, List<EntryView> entries, int count) {
        List<JournalVoucherEntry> rows = e.getEntries();
        rows.sort((a, b) -> Integer.compare(a.getEntryNo(), b.getEntryNo()));
        rows.removeIf(r -> r.getEntryNo() >= count);
        for (int n = 0; n < count; n++) {
            final int no = n;
            JournalVoucherEntry row = rows.stream().filter(r -> r.getEntryNo() == no).findFirst().orElse(null);
            if (row == null) {
                row = new JournalVoucherEntry();
                row.setVoucher(e);
                row.setEntryNo(n);
                rows.add(row);
            }
            Map<String, Object> f = entries != null && n < entries.size() && entries.get(n) != null ? entries.get(n).funding() : null;
            Long donorId = f == null ? null : FundingNames.id(f.get("donorId"));
            row.setDonorId(donorId);
            row.setFundId(donorId == null ? null : FundingNames.id(f.get("fundId")));
        }
    }

    @Override
    protected VoucherView view(JournalVoucher e) {
        List<JournalVoucherEntry> entries = e.getEntries();
        return view(e, funding.names(entries.stream().map(JournalVoucherEntry::getDonorId).toList(),
                entries.stream().map(JournalVoucherEntry::getFundId).toList()));
    }

    /** A journal has no account or mode; its reference reads as empty. */
    private VoucherView view(JournalVoucher e, FundingNames.Names names) {
        List<LineView> lines = e.getLines().stream()
                .map(l -> new LineView(l.getLineId(), Chart.key(l.getLedgerId()), l.getSide(), l.getAmount(), l.getNote(), l.getEntry(), null, null))
                .toList();
        List<EntryView> entries = new ArrayList<>();
        for (JournalVoucherEntry row : e.getEntries().stream().sorted((a, b) -> Integer.compare(a.getEntryNo(), b.getEntryNo())).toList()) {
            while (entries.size() < row.getEntryNo()) entries.add(new EntryView(null));
            entries.add(new EntryView(FundingNames.view(row.getDonorId(), row.getFundId(), names)));
        }
        return mapping.view(e, "journal", null, null, "", lines, Chart.bookName(e.getBook()), null, entries.isEmpty() ? null : entries);
    }
}
