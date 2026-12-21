import { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { formatINR, payableItems, round2, VOUCHER_STATUS, voucherTotal } from '../lib/voucherStore.js';
import { contraKind } from '../lib/contraKind.js';

const gridSx = { display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1.5, mb: 2 };

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Tile({ label, value, sub }) {
  return (
    <Box sx={{ px: 1.75, py: 1.25, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper', minWidth: 0 }}>
      <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Typography>
      <Typography sx={{ fontSize: 21, fontWeight: 700, lineHeight: 1.35, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</Typography>
      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{sub}</Typography>
    </Box>
  );
}

/**
 * Amount totals of the payments shown (the list's filters apply): paid, against journals, paid directly,
 * and what journals still owe. payments: the payments shown; all: every voucher; book: the book filter.
 */
export function PaymentTotals({ payments, all, master, book }) {
  const data = useMemo(() => {
    if (!master) return null;
    const posted = payments.filter((v) => v.status === VOUCHER_STATUS.POSTED);
    const total = round2(posted.reduce((t, v) => t + voucherTotal(v), 0));
    let against = 0;
    const againstPayments = new Set();
    posted.forEach((v) =>
      v.lines.forEach((l) => {
        if (!l.against) return;
        against = round2(against + l.amount);
        againstPayments.add(v.id);
      }),
    );
    const open = payableItems(master, all, { book: book === 'ALL' ? null : book, openOnly: true });
    return {
      count: posted.length,
      total,
      against,
      direct: round2(total - against),
      againstCount: againstPayments.size,
      openTotal: round2(open.reduce((t, it) => t + it.open, 0)),
      openJournals: new Set(open.map((it) => it.voucherId)).size,
    };
  }, [payments, all, master, book]);

  if (!data) return null;
  const pct = (n) => (data.total ? `${Math.round((n / data.total) * 100)}%` : '—');

  return (
    <Box sx={gridSx}>
      <Tile label="Paid" value={formatINR(data.total)} sub={plural(data.count, 'payment')} />
      <Tile label="Against journals" value={formatINR(data.against)} sub={`${pct(data.against)} · ${plural(data.againstCount, 'payment')}`} />
      <Tile label="Paid directly" value={formatINR(data.direct)} sub={`${pct(data.direct)} · not linked to a journal`} />
      <Tile
        label="Journals still owe"
        value={formatINR(data.openTotal)}
        sub={data.openJournals ? `${plural(data.openJournals, 'journal')} with open payables${book !== 'ALL' ? ` (${book})` : ''}` : 'Every journal payable is paid'}
      />
    </Box>
  );
}

/**
 * Amount totals of the journals shown (the list's filters apply): their value, what they put into
 * payables, how much of that payments have paid, and what is still to pay.
 * journals: the journals shown; payStatuses: journalPayStatuses(master, vouchers).
 */
export function JournalTotals({ journals, payStatuses }) {
  const data = useMemo(() => {
    const posted = journals.filter((v) => v.status === VOUCHER_STATUS.POSTED);
    let payable = 0;
    let paid = 0;
    let open = 0;
    let withPayable = 0;
    let unpaid = 0;
    let part = 0;
    posted.forEach((v) => {
      const s = payStatuses.get(v.id);
      if (!s) return;
      withPayable += 1;
      payable += s.total;
      paid += s.paid;
      open += s.open;
      if (s.state === 'UNPAID') unpaid += 1;
      if (s.state === 'PART') part += 1;
    });
    return {
      count: posted.length,
      total: round2(posted.reduce((t, v) => t + voucherTotal(v), 0)),
      payable: round2(payable),
      paid: round2(paid),
      open: round2(open),
      withPayable,
      unpaid,
      part,
    };
  }, [journals, payStatuses]);
  const pct = (n) => (data.payable ? `${Math.round((n / data.payable) * 100)}%` : '—');

  return (
    <Box sx={gridSx}>
      <Tile label="Journals" value={formatINR(data.total)} sub={`${plural(data.count, 'journal')} · total debits`} />
      <Tile label="Put into payables" value={formatINR(data.payable)} sub={data.withPayable ? `${plural(data.withPayable, 'journal')} with payables` : 'No journal has a payable'} />
      <Tile label="Paid" value={formatINR(data.paid)} sub={`${pct(data.paid)} of payables · by payment vouchers`} />
      <Tile
        label="Still to pay"
        value={formatINR(data.open)}
        sub={data.unpaid || data.part ? [data.unpaid ? `${data.unpaid} unpaid` : '', data.part ? `${data.part} part paid` : ''].filter(Boolean).join(' · ') : 'Every payable is paid'}
      />
    </Box>
  );
}

/**
 * Amount totals of the receipts shown (the list's filters apply): received, how much is linked to a
 * donor (cost centre) and how much is not, and the donor who gave the most.
 */
export function ReceiptTotals({ receipts }) {
  const data = useMemo(() => {
    const posted = receipts.filter((v) => v.status === VOUCHER_STATUS.POSTED);
    const total = round2(posted.reduce((t, v) => t + voucherTotal(v), 0));
    const byDonor = new Map();
    let linked = 0;
    let linkedCount = 0;
    posted.forEach((v) => {
      if (!v.funding?.donorId && v.funding?.donorId !== 0) return;
      const amount = voucherTotal(v);
      linked += amount;
      linkedCount += 1;
      const d = byDonor.get(v.funding.donorId) || { name: v.funding.donorName || 'Donor', amount: 0 };
      d.amount += amount;
      byDonor.set(v.funding.donorId, d);
    });
    const top = [...byDonor.values()].sort((a, b) => b.amount - a.amount)[0] || null;
    return { count: posted.length, total, linked: round2(linked), linkedCount, direct: round2(total - linked), donors: byDonor.size, top };
  }, [receipts]);
  const pct = (n) => (data.total ? `${Math.round((n / data.total) * 100)}%` : '—');

  return (
    <Box sx={gridSx}>
      <Tile label="Received" value={formatINR(data.total)} sub={plural(data.count, 'receipt')} />
      <Tile label="From donors" value={formatINR(data.linked)} sub={`${pct(data.linked)} · ${plural(data.linkedCount, 'receipt')} · ${plural(data.donors, 'donor')}`} />
      <Tile label="Not linked to a donor" value={formatINR(data.direct)} sub={`${pct(data.direct)} · no cost centre`} />
      <Tile label="Largest donor" value={data.top ? formatINR(data.top.amount) : '—'} sub={data.top ? data.top.name : 'No receipt is linked to a donor'} />
    </Box>
  );
}

/**
 * Amount totals of the contras shown (the list's filters apply): all moved, and how much went
 * bank to bank, was deposited (cash → bank) and withdrawn (bank → cash).
 */
export function ContraTotals({ contras, master }) {
  const data = useMemo(() => {
    const posted = contras.filter((v) => v.status === VOUCHER_STATUS.POSTED);
    const by = { DEPOSIT: { amount: 0, count: 0 }, WITHDRAWAL: { amount: 0, count: 0 }, BANK: { amount: 0, count: 0 }, CASH: { amount: 0, count: 0 } };
    posted.forEach((v) => {
      const k = by[contraKind(master, v)];
      k.amount = round2(k.amount + voucherTotal(v));
      k.count += 1;
    });
    return { count: posted.length, total: round2(posted.reduce((t, v) => t + voucherTotal(v), 0)), by };
  }, [contras, master]);
  const sub = (k) => (data.by[k].count ? plural(data.by[k].count, 'transfer') : 'None');

  return (
    <Box sx={gridSx}>
      <Tile
        label="Transferred"
        value={formatINR(data.total)}
        sub={`${plural(data.count, 'contra')}${data.by.CASH.count ? ` · ${formatINR(data.by.CASH.amount)} cash to cash` : ''}`}
      />
      <Tile label="Bank → bank" value={formatINR(data.by.BANK.amount)} sub={sub('BANK')} />
      <Tile label="Cash deposited" value={formatINR(data.by.DEPOSIT.amount)} sub={`${sub('DEPOSIT')} · cash → bank`} />
      <Tile label="Cash withdrawn" value={formatINR(data.by.WITHDRAWAL.amount)} sub={`${sub('WITHDRAWAL')} · bank → cash`} />
    </Box>
  );
}
