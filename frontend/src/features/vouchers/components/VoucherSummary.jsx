import { useMemo } from 'react';
import { Box, ButtonBase, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { donorTotals, monthlyTotals, shortINR } from '../lib/voucherListView.js';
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

const RECEIPT_HUE = '#1E7A50';
// "Not linked" is a state to fix, so it wears the warning colour, plus a hatch so it never relies on colour alone.
const hatch = (t) => `repeating-linear-gradient(135deg, ${t.palette.warning.main} 0 5px, ${alpha(t.palette.warning.main, 0.55)} 5px 8px)`;

const labelSx = { fontSize: 11, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6, whiteSpace: 'nowrap' };

/** A small pill that filters the list; filled while its filter is on. */
function FilterPill({ on, onClick, ariaLabel, title, children, hue = RECEIPT_HUE }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={on}
      aria-label={ariaLabel}
      title={title}
      sx={{
        height: 28,
        px: 1,
        gap: 0.75,
        borderRadius: 1.5,
        border: 1,
        borderColor: on ? hue : 'divider',
        bgcolor: on ? alpha(hue, 0.1) : 'transparent',
        fontSize: 12.5,
        whiteSpace: 'nowrap',
        maxWidth: 240,
        minWidth: 0,
        transition: 'background-color .15s, border-color .15s',
        '&:hover': { borderColor: hue, bgcolor: alpha(hue, on ? 0.14 : 0.05) },
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: hue, outlineOffset: 1 },
      }}
    >
      {children}
    </ButtonBase>
  );
}

/**
 * A small per-month bar chart (the last six months; amount on hover). A bar filters the list to its
 * month and again to all dates; bars outside the date range shown are dimmed.
 */
function MonthSpark({ months, range, activeMonth, onPickMonth, hue = RECEIPT_HUE, noun = 'receipt' }) {
  const max = Math.max(...months.map((m) => m.amount), 0);
  const inRange = (m) => (!range.from || `${m.month}-31` >= range.from) && (!range.to || `${m.month}-01` <= range.to);
  return (
    <Box role="group" aria-label="Received per month" sx={{ display: 'grid', gridTemplateColumns: `repeat(${months.length}, 14px)`, gap: '3px', alignItems: 'end', height: 34, flexShrink: 0 }}>
      {months.map((m) => {
        const on = activeMonth === m.month;
        return (
          <Tooltip key={m.month} title={`${m.label} · ${formatINR(m.amount)} · ${plural(m.count, noun)} — click to ${on ? 'show all dates' : 'show this month'}`} placement="top" arrow>
            <ButtonBase
              onClick={() => onPickMonth(m.month)}
              aria-pressed={on}
              aria-label={`${m.label}: ${formatINR(m.amount)}`}
              sx={{ height: '100%', display: 'flex', alignItems: 'flex-end', borderRadius: 0.5, '&:hover .bar': { filter: 'brightness(1.15)' }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: hue } }}
            >
              <Box
                className="bar"
                sx={{
                  width: '100%',
                  height: m.amount && max ? `${Math.max(10, (m.amount / max) * 100)}%` : '2px',
                  borderRadius: m.amount ? '3px 3px 0 0' : 0,
                  bgcolor: m.amount ? hue : 'divider',
                  opacity: !inRange(m) && !on ? 0.3 : 1,
                  outline: on ? `2px solid ${alpha(hue, 0.4)}` : 'none',
                  transition: 'opacity .2s, height .3s',
                }}
              />
            </ButtonBase>
          </Tooltip>
        );
      })}
    </Box>
  );
}

/**
 * The receipt summary: one slim strip in three parts, each of which filters the list.
 *  Received — the total of the rows shown and a small per-month chart (a bar picks its month);
 *  Linked to a donor — the share linked, a split bar, and pills for "from donors" / "no donor";
 *  Top donors — pills for the largest donors (one filters to its receipts).
 * receipts: the rows without the donor filter (donor parts keep their totals); shown: the rows shown;
 * trend: the rows without the date filter (for the chart); range: { from, to } of the date filter;
 * activeMonth: 'yyyy-mm' when the date filter is exactly one month; onPickMonth('yyyy-mm');
 * donorFilter: 'ALL' | 'LINKED' | 'UNLINKED' | a donor id; onDonorFilter(value) ('ALL' clears).
 */
export function ReceiptTotals({ receipts, shown = receipts, trend = shown, range = { from: '', to: '' }, activeMonth = null, onPickMonth = () => {}, donorFilter = 'ALL', onDonorFilter = () => {}, today }) {
  const data = useMemo(() => {
    const isPosted = (v) => v.status === VOUCHER_STATUS.POSTED;
    const sum = (list) => round2(list.reduce((t, v) => t + voucherTotal(v), 0));
    const posted = receipts.filter(isPosted);
    const shownPosted = shown.filter(isPosted);
    const total = sum(posted);
    const donors = donorTotals(posted);
    const linked = round2(donors.reduce((t, d) => t + d.amount, 0));
    const linkedCount = donors.reduce((t, d) => t + d.count, 0);
    return {
      total,
      linked,
      linkedCount,
      direct: round2(total - linked),
      directCount: posted.length - linkedCount,
      donors,
      shownTotal: sum(shownPosted),
      shownCount: shownPosted.length,
      months: monthlyTotals(trend.filter(isPosted), { today }),
    };
  }, [receipts, shown, trend, today]);
  const pct = (n) => (data.total ? Math.round((n / data.total) * 100) : 0);
  const toggle = (value) => onDonorFilter(donorFilter === value ? 'ALL' : value);
  // The top three; a chosen donor further down takes the last place so it stays in view.
  const chosen = data.donors.find((d) => String(d.id) === String(donorFilter));
  const top = chosen && !data.donors.slice(0, 3).includes(chosen) ? [...data.donors.slice(0, 2), chosen] : data.donors.slice(0, 3);
  const others = data.donors.length - top.length;

  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        mb: 2,
        borderRadius: 2.5,
        border: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        overflow: 'hidden',
        '& > section': { px: 2, py: 1.25, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 },
        // Parts sit side by side, a hairline between them; on a narrow screen they wrap under each other.
        '& > section + section': (t) => ({ boxShadow: `-1px 0 0 ${t.palette.divider}, 0 -1px 0 ${t.palette.divider}` }),
      }}
    >
      <section aria-label="Received" style={{ flex: '0 0 auto', gap: 20 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={labelSx}>Received</Typography>
          <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatINR(data.shownTotal)}</Typography>
          <Typography sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}>
            {plural(data.shownCount, 'receipt')}
            {data.shownCount > 1 ? ` · avg ${shortINR(data.shownTotal / data.shownCount)}` : ''}
          </Typography>
        </Box>
        {data.months.length ? <MonthSpark months={data.months} range={range} activeMonth={activeMonth} onPickMonth={onPickMonth} /> : null}
      </section>

      <section aria-label="Linked to a donor" style={{ flex: '0 1 300px' }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" sx={{ alignItems: 'baseline', gap: 1 }}>
            <Typography sx={labelSx}>Linked to a donor</Typography>
            <Typography sx={{ fontSize: 15, fontWeight: 700, color: data.total ? RECEIPT_HUE : 'text.disabled', fontVariantNumeric: 'tabular-nums' }}>{data.total ? `${pct(data.linked)}%` : '—'}</Typography>
          </Stack>
          {/* One bar split into linked and not linked, a 2px gap between the parts. */}
          <Box aria-hidden sx={{ display: 'flex', gap: '2px', height: 6, my: 0.75, borderRadius: 999, overflow: 'hidden', bgcolor: 'action.hover' }}>
            {data.linked > 0 ? <Box sx={{ flex: data.linked, bgcolor: RECEIPT_HUE }} /> : null}
            {data.direct > 0.004 ? <Box sx={{ flex: data.direct, background: hatch }} /> : null}
          </Box>
          <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'wrap' }}>
            <FilterPill on={donorFilter === 'LINKED'} onClick={() => toggle('LINKED')} ariaLabel="Show receipts from donors" title={`${plural(data.linkedCount, 'receipt')} · ${pct(data.linked)}%`}>
              <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: 0.5, bgcolor: RECEIPT_HUE, flexShrink: 0 }} />
              Donors
              <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{shortINR(data.linked)}</Box>
            </FilterPill>
            <FilterPill
              on={donorFilter === 'UNLINKED'}
              onClick={() => toggle('UNLINKED')}
              ariaLabel="Show receipts not linked to a donor"
              title={data.directCount ? `${plural(data.directCount, 'receipt')} without a donor — open one and add its cost centre` : 'Every receipt here has a donor'}
            >
              <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: 0.5, background: hatch, flexShrink: 0 }} />
              No donor
              <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: data.directCount ? 'warning.main' : 'inherit' }}>
                {data.directCount ? shortINR(data.direct) : '0'}
              </Box>
            </FilterPill>
          </Stack>
        </Box>
      </section>

      <section aria-label="Top donors" style={{ flex: '1 1 360px' }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ ...labelSx, mb: 0.75 }}>
            Top donors
            <Box component="span" sx={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0, ml: 0.75 }}>
              · {plural(data.donors.length, 'donor')}
            </Box>
          </Typography>
          {top.length ? (
            // One line: long names shorten with "…" (the full name is on hover).
            <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'nowrap', alignItems: 'center', minWidth: 0, '& > button': { flex: '0 1 auto' } }}>
              {top.map((d) => {
                const on = String(donorFilter) === String(d.id);
                return (
                  <FilterPill key={d.id} on={on} onClick={() => toggle(String(d.id))} title={`${d.name} · ${formatINR(d.amount)} · ${plural(d.count, 'receipt')}`}>
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: on ? 700 : 500 }}>
                      {d.name}
                    </Box>
                    <Box component="span" sx={{ flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: on ? RECEIPT_HUE : 'text.secondary' }}>
                      {shortINR(d.amount)}
                    </Box>
                  </FilterPill>
                );
              })}
              {others > 0 ? <Typography sx={{ fontSize: 12, color: 'text.secondary', flexShrink: 0, whiteSpace: 'nowrap' }}>+{others} more</Typography> : null}
            </Stack>
          ) : (
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>No receipt here is linked to a donor yet.</Typography>
          )}
        </Box>
      </section>
    </Box>
  );
}

const CONTRA_HUE = '#0E7C86';
// The kinds in a fixed order, each a step of the contra colour (and always named next to its amount).
const KIND_ORDER = [
  { key: 'BANK', label: 'Bank', help: 'Bank → bank', shade: 1 },
  { key: 'DEPOSIT', label: 'Deposit', help: 'Cash deposited (cash → bank)', shade: 0.7 },
  { key: 'WITHDRAWAL', label: 'Withdrawal', help: 'Cash withdrawn (bank → cash)', shade: 0.45 },
  { key: 'CASH', label: 'Cash', help: 'Cash → cash', shade: 0.25 },
];

/**
 * The contra summary: one slim strip in three parts, each of which filters the list.
 *  Transferred — the total of the rows shown and a small per-month chart (a bar picks its month);
 *  By kind — one bar split by kind (bank → bank, cash deposited, …) and a pill per kind;
 *  Busiest accounts — the accounts the most money moved through (one filters to its contras).
 * base: the rows without the kind and account filters (so those parts keep their totals);
 * shown: the rows shown; trend: the rows without the date filter; range / activeMonth / onPickMonth
 * as on receipts; kindFilter / onKind ('ALL' clears); accountFilter / onAccount (a ledger id, 'ALL' clears).
 */
export function ContraTotals({ base, shown = base, trend = shown, master, range = { from: '', to: '' }, activeMonth = null, onPickMonth = () => {}, kindFilter = 'ALL', onKind = () => {}, accountFilter = 'ALL', onAccount = () => {}, today }) {
  const data = useMemo(() => {
    const isPosted = (v) => v.status === VOUCHER_STATUS.POSTED;
    const sum = (list) => round2(list.reduce((t, v) => t + voucherTotal(v), 0));
    const posted = base.filter(isPosted);
    const by = Object.fromEntries(KIND_ORDER.map((k) => [k.key, { amount: 0, count: 0 }]));
    const accounts = new Map();
    const touch = (id, amount) => {
      if (!id) return;
      const a = accounts.get(id) || { id, amount: 0, count: 0 };
      a.amount = round2(a.amount + amount);
      a.count += 1;
      accounts.set(id, a);
    };
    posted.forEach((v) => {
      const k = by[contraKind(master, v)];
      const amount = voucherTotal(v);
      k.amount = round2(k.amount + amount);
      k.count += 1;
      touch(v.accountId, amount);
      new Set(v.lines.map((l) => l.ledgerId)).forEach((id) => touch(id, v.lines.filter((l) => l.ledgerId === id).reduce((t, l) => t + l.amount, 0)));
    });
    const shownPosted = shown.filter(isPosted);
    return {
      total: sum(posted),
      by,
      accounts: [...accounts.values()].sort((x, y) => y.amount - x.amount),
      shownTotal: sum(shownPosted),
      shownCount: shownPosted.length,
      months: monthlyTotals(trend.filter(isPosted), { today }),
    };
  }, [base, shown, trend, master, today]);
  const name = (id) => master?.ledgers.find((l) => l.id === id)?.name || 'Deleted ledger';
  const chosen = data.accounts.find((a) => String(a.id) === String(accountFilter));
  // The top two (bank names are long); a chosen account further down takes the second place.
  const top = chosen && !data.accounts.slice(0, 2).includes(chosen) ? [data.accounts[0], chosen] : data.accounts.slice(0, 2);
  const others = data.accounts.length - top.length;
  const kinds = KIND_ORDER.filter((k) => data.by[k.key].count || kindFilter === k.key);
  const shade = (k) => alpha(CONTRA_HUE, k.shade);

  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        mb: 2,
        borderRadius: 2.5,
        border: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        overflow: 'hidden',
        '& > section': { px: 2, py: 1.25, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 },
        '& > section + section': (t) => ({ boxShadow: `-1px 0 0 ${t.palette.divider}, 0 -1px 0 ${t.palette.divider}` }),
      }}
    >
      <section aria-label="Transferred" style={{ flex: '0 0 auto', gap: 20 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={labelSx}>Transferred</Typography>
          <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatINR(data.shownTotal)}</Typography>
          <Typography sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}>{plural(data.shownCount, 'transfer')}</Typography>
        </Box>
        {data.months.length ? <MonthSpark months={data.months} range={range} activeMonth={activeMonth} onPickMonth={onPickMonth} hue={CONTRA_HUE} noun="transfer" /> : null}
      </section>

      <section aria-label="By kind" style={{ flex: '0 1 auto' }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={labelSx}>By kind</Typography>
          {/* One bar split by kind, a 2px gap between the parts. */}
          <Box aria-hidden sx={{ display: 'flex', gap: '2px', height: 6, my: 0.75, borderRadius: 999, overflow: 'hidden', bgcolor: 'action.hover' }}>
            {KIND_ORDER.filter((k) => data.by[k.key].amount > 0).map((k) => (
              <Box key={k.key} sx={{ flex: data.by[k.key].amount, bgcolor: shade(k) }} />
            ))}
          </Box>
          <Stack direction="row" sx={{ gap: 0.5, flexWrap: 'nowrap' }}>
            {kinds.length ? (
              kinds.map((k) => (
                <FilterPill
                  key={k.key}
                  hue={CONTRA_HUE}
                  on={kindFilter === k.key}
                  onClick={() => onKind(kindFilter === k.key ? 'ALL' : k.key)}
                  ariaLabel={`Show ${k.help.toLowerCase()}`}
                  title={`${k.help} · ${plural(data.by[k.key].count, 'transfer')} · ${formatINR(data.by[k.key].amount)}`}
                >
                  <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: 0.5, bgcolor: shade(k), flexShrink: 0 }} />
                  {k.label}
                  <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{shortINR(data.by[k.key].amount)}</Box>
                </FilterPill>
              ))
            ) : (
              <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>No posted transfer here.</Typography>
            )}
          </Stack>
        </Box>
      </section>

      <section aria-label="Busiest accounts" style={{ flex: '1.6 1 380px' }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ ...labelSx, mb: 0.75 }}>
            Busiest accounts
            <Box component="span" sx={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0, ml: 0.75 }}>
              · {plural(data.accounts.length, 'account')}
            </Box>
          </Typography>
          {top.length ? (
            // One line: long names shorten with "…" (the full name is on hover).
            <Stack direction="row" sx={{ gap: 0.75, flexWrap: 'nowrap', alignItems: 'center', minWidth: 0, '& > button': { flex: '0 1 auto' } }}>
              {top.map((a) => {
                const on = String(accountFilter) === String(a.id);
                return (
                  <FilterPill
                    key={a.id}
                    hue={CONTRA_HUE}
                    on={on}
                    onClick={() => onAccount(on ? 'ALL' : String(a.id))}
                    ariaLabel={`Show transfers of ${name(a.id)}`}
                    title={`${name(a.id)} · ${formatINR(a.amount)} moved · ${plural(a.count, 'transfer')}`}
                  >
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: on ? 700 : 500 }}>
                      {name(a.id)}
                    </Box>
                    <Box component="span" sx={{ flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: on ? CONTRA_HUE : 'text.secondary' }}>
                      {shortINR(a.amount)}
                    </Box>
                  </FilterPill>
                );
              })}
              {others > 0 ? <Typography sx={{ fontSize: 12, color: 'text.secondary', flexShrink: 0, whiteSpace: 'nowrap' }}>+{others} more</Typography> : null}
            </Stack>
          ) : (
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>No posted transfer here.</Typography>
          )}
        </Box>
      </section>
    </Box>
  );
}
