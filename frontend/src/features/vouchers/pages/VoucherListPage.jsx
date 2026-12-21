import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, MenuItem, Paper, Snackbar, Stack, TableCell, TableRow, TextField, Typography, useMediaQuery } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import DeleteSweepOutlinedIcon from '@mui/icons-material/DeleteSweepOutlined';
import LinkIcon from '@mui/icons-material/Link';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import EastIcon from '@mui/icons-material/East';
import { alpha } from '@mui/material/styles';
import { CONTRA_KINDS, contraKind } from '../lib/contraKind.js';
import { useAuth } from '../../../core/auth/index.js';
import { DataTable, SearchField } from '../../../shared/components/index.js';
import { accentButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useAddSampleVouchers, useDeleteVouchersOfType, useRemoveSampleVouchers, useUpdateVoucher, useUpdateVouchers, useVouchers } from '../hooks/useVouchers.js';
import { financialYear, formatINR, fundingText, isCashAccount, isPayableLedger, journalEntries, journalPayStatuses, payableItems, round2, VOUCHER_STATUS, voucherFundings, voucherTotal } from '../lib/voucherStore.js';
import { linkedOf, linesWithSuggestions, paymentForm, paymentGroups, suggestConnections } from '../lib/journalConnect.js';
import { ConnectJournalDialog } from '../components/ConnectJournalDialog.jsx';
import { AutoConnectDialog } from '../components/AutoConnectDialog.jsx';
import { DeleteAllDialog } from '../components/DeleteAllDialog.jsx';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { ContraTotals, JournalTotals, PaymentTotals, ReceiptTotals } from '../components/VoucherSummary.jsx';
import { formatDate, ledgerName, SampleTag, todayIso, VoucherHeader, VoucherStatus } from '../components/VoucherParts.jsx';

const smallInputSx = { '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13.5 } };

/** "Asha Trust, Mehta Foundation · 2 entries" under a journal's particulars. */
function JournalSummary({ v }) {
  const count = journalEntries(v).length;
  const donors = [...new Set(voucherFundings(v).map((f) => f.donorName).filter(Boolean))];
  const text = [donors.join(', '), count > 1 ? `${count} entries` : ''].filter(Boolean).join(' · ');
  return text ? <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{text}</Typography> : null;
}

const PAY_STATES = [
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PART', label: 'Part paid' },
  { value: 'PAID', label: 'Paid' },
  { value: 'NONE', label: 'Nothing to pay' },
];

/** Under a journal's status: how much of what it put into payables has been paid. */
function PayState({ s }) {
  if (!s) return null;
  const text = s.state === 'PAID' ? 'Paid' : s.state === 'PART' ? 'Part paid' : 'Unpaid';
  const color = s.state === 'PAID' ? 'success.main' : s.state === 'PART' ? 'warning.dark' : 'text.secondary';
  return (
    <Box title={`${formatINR(s.paid)} paid of ${formatINR(s.total)} payable`} sx={{ mt: 0.5, fontSize: 11.5, lineHeight: 1.35, whiteSpace: 'nowrap' }}>
      <Typography sx={{ fontSize: 'inherit', fontWeight: 600, color }}>{text}</Typography>
      {s.state === 'PART' ? <Typography sx={{ fontSize: 'inherit', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{formatINR(s.open)} open</Typography> : null}
    </Box>
  );
}

/** "Against JV/24-25/0003, JV/24-25/0004" for a payment that pays journals. */
const againstNumbers = (v) => [...new Set(v.lines.filter((l) => l.against).map((l) => l.against.number))];
/** "Against JV/24-25/0003 ₹9,000.00 · JV/24-25/0004 ₹500.00": what a payment pays on each journal. */
const againstText = (v) => {
  const by = new Map();
  v.lines.filter((l) => l.against).forEach((l) => by.set(l.against.number, (by.get(l.against.number) || 0) + l.amount));
  const paid = [...by.values()].reduce((t, a) => t + a, 0);
  const direct = voucherTotal(v) - paid;
  return `Against ${[...by].map(([n, a]) => `${n} ${formatINR(a)}`).join(' · ')}${direct > 0.004 ? ` · ${formatINR(direct)} direct` : ''}`;
};

/** One side of a contra: a bank or cash icon and the account's name. */
function TransferEnd({ master, ledgerId, extra = 0, hue }) {
  const cash = Boolean(ledgerId) && isCashAccount(master, ledgerId);
  const Icon = cash ? PaymentsOutlinedIcon : AccountBalanceOutlinedIcon;
  const name = ledgerName(master, ledgerId);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }} title={`${cash ? 'Cash' : 'Bank'} · ${name}`}>
      <Box sx={{ width: 26, height: 26, flexShrink: 0, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(hue, 0.1), color: hue }}>
        <Icon sx={{ fontSize: 16 }} aria-label={cash ? 'Cash' : 'Bank'} />
      </Box>
      <Typography sx={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
        {extra ? <Box component="span" sx={{ color: 'text.secondary' }}>{` +${extra} more`}</Box> : null}
      </Typography>
    </Box>
  );
}

/** Under a payment's lines: the donors its directly paid lines are charged to. */
function DirectCentres({ v }) {
  const donors = [...new Set(v.lines.filter((l) => !l.against && l.funding).map((l) => l.funding.donorName).filter(Boolean))];
  return donors.length ? (
    <Typography title={`Cost centre: ${donors.join(', ')}`} sx={{ fontSize: 12, color: 'text.secondary' }}>
      {donors.join(', ')}
    </Typography>
  ) : null;
}

/** "Salaries & Wages +3 more": the first ledger and how many other ledgers (each counted once). */
function particulars(master, v) {
  const names = [...new Set(v.lines.map((l) => ledgerName(master, l.ledgerId)))];
  return names.length > 1 ? `${names[0]} +${names.length - 1} more` : names[0] || '—';
}

export function VoucherListPage({ type }) {
  const cfg = VOUCHER_TYPES[type];
  const navigate = useNavigate();
  // On smaller screens the book moves under the voucher no., so Amount and Status stay in view.
  const wide = useMediaQuery('(min-width:1200px)'); // the lg breakpoint
  const bookColumn = cfg.book && wide;
  const vouchersQuery = useVouchers();
  const masterQuery = usePaymentMaster();
  const master = masterQuery.data;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [bookFilter, setBookFilter] = useState('ALL');
  const [payFilter, setPayFilter] = useState('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kindFilter, setKindFilter] = useState('ALL'); // contras: deposit / withdrawal / bank / cash
  const location = useLocation();
  // A message handed over by another page (the Tally import), shown once.
  const [toast, setToast] = useState(() => location.state?.toast || null);
  const addSamples = useAddSampleVouchers();
  const removeSamples = useRemoveSampleVouchers();
  const hasSamples = (vouchersQuery.data || []).some((v) => v.sample);

  const loadSamples = async () => {
    try {
      const { added, skipped } = await addSamples.mutateAsync();
      setToast({ severity: 'success', message: `${added} sample vouchers added across Receipt, Payment, Contra and Journal${skipped ? ` (${skipped} skipped: their ledgers were renamed or deleted)` : ''}.` });
    } catch (err) {
      setToast({ severity: 'error', message: err.message });
    }
  };
  // Delete every voucher of this type (e.g. to import the same Tally file again).
  const deleteAll = useDeleteVouchersOfType();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const removeAll = async () => {
    const removed = await deleteAll.mutateAsync(type);
    setConfirmDelete(false);
    setToast({ severity: 'success', message: `${removed} ${cfg.label.toLowerCase()} voucher${removed === 1 ? '' : 's'} deleted.` });
  };
  const clearSamples = async () => {
    const removed = await removeSamples.mutateAsync();
    setToast({ severity: 'success', message: `${removed} sample vouchers removed.` });
  };

  // Payments: connect them to the journals they pay.
  const { user } = useAuth();
  const actor = user?.name || 'You';
  const updateOne = useUpdateVoucher();
  const updateMany = useUpdateVouchers();
  const [connecting, setConnecting] = useState(null); // { payment, error }
  const [autoList, setAutoList] = useState(null); // suggestions while the preview is open
  // 'book|ledgerId' of every ledger an open journal payable is waiting on.
  const openLedgers = useMemo(
    () => (type === 'payment' && master ? new Set(payableItems(master, vouchersQuery.data || [], { openOnly: true }).map((item) => `${item.book}|${item.ledgerId}`)) : new Set()),
    [type, master, vouchersQuery.data],
  );
  /** A posted payment with an amount paid directly that an open journal of its ledger could take. */
  const canConnect = (v) =>
    v.status === VOUCHER_STATUS.POSTED && paymentGroups(v.lines).some((g) => g.total - linkedOf(g) > 0.004 && isPayableLedger(master, g.ledgerId) && openLedgers.has(`${v.book}|${g.ledgerId}`));
  const saveConnection = async (form) => {
    const payment = connecting.payment;
    try {
      await updateOne.mutateAsync({ id: payment.id, form, actor });
      setConnecting(null);
      const linked = round2(form.lines.filter((l) => l.against).reduce((t, l) => t + Number(l.amount), 0));
      setToast({ severity: 'success', message: linked ? `${payment.number}: ${formatINR(linked)} now pays journals.` : `${payment.number}: links to journals removed.` });
    } catch (err) {
      setConnecting({ payment, error: Object.values(err.errors || {}).join(' ') || err.message });
    }
  };
  const applyAuto = async (chosen) => {
    const byPayment = new Map();
    chosen.forEach((s) => byPayment.set(s.payment.id, [...(byPayment.get(s.payment.id) || []), s]));
    const changes = [...byPayment.values()].map((list) => ({ id: list[0].payment.id, number: list[0].payment.number, form: paymentForm(list[0].payment, linesWithSuggestions(list[0].payment, list)) }));
    try {
      const { saved, failed } = await updateMany.mutateAsync({ changes, actor });
      const total = round2(chosen.filter((s) => !failed.some((f) => f.id === s.payment.id)).reduce((t, s) => t + s.allocations.reduce((a, x) => a + x.amount, 0), 0));
      setAutoList(null);
      setToast({
        severity: failed.length ? 'warning' : 'success',
        message: `${saved.length} payment${saved.length === 1 ? '' : 's'} connected to journals (${formatINR(total)}).${failed.length ? ` Not saved: ${failed.map((f) => `${f.number} — ${f.message}`).join('; ')}` : ''}`,
      });
    } catch (err) {
      setToast({ severity: 'error', message: err.message });
    }
  };

  const ofType = useMemo(() => (vouchersQuery.data || []).filter((v) => v.type === type), [vouchersQuery.data, type]);
  // Journals: how much of their payables payments have cleared.
  const payStatuses = useMemo(() => (type === 'journal' && master ? journalPayStatuses(master, vouchersQuery.data || []) : new Map()), [type, master, vouchersQuery.data]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ofType.filter((v) => {
      if (status !== 'ALL' && v.status !== status) return false;
      if (bookFilter !== 'ALL' && v.book !== bookFilter) return false;
      if (payFilter !== 'ALL' && (v.status !== VOUCHER_STATUS.POSTED || (payStatuses.get(v.id)?.state || 'NONE') !== payFilter)) return false;
      if (from && v.date < from) return false;
      if (to && v.date > to) return false;
      if (kindFilter !== 'ALL' && (!master || contraKind(master, v) !== kindFilter)) return false;
      if (!q) return true;
      const text = [v.number, v.narration, v.reference, v.mode, ledgerName(master, v.accountId), ...voucherFundings(v).map(fundingText), v.book, v.tallyVoucherType, v.tallyVoucherNo, ...againstNumbers(v), ...v.lines.map((l) => `${ledgerName(master, l.ledgerId)} ${l.note}`)]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }, [ofType, search, status, bookFilter, payFilter, payStatuses, from, to, master, kindFilter]);

  const fy = financialYear(todayIso());
  const fyTotal = ofType.filter((v) => v.status === VOUCHER_STATUS.POSTED && financialYear(v.date) === fy).reduce((s, v) => s + voucherTotal(v), 0);
  const shownTotal = rows.filter((v) => v.status === VOUCHER_STATUS.POSTED).reduce((s, v) => s + voucherTotal(v), 0);

  const allColumns = [
    { key: 'date', header: 'Date', width: 104, sortValue: (v) => v.date, render: (v) => <Typography sx={{ fontSize: 13.5, whiteSpace: 'nowrap' }}>{formatDate(v.date)}</Typography> },
    {
      key: 'number',
      header: 'Voucher no.',
      width: 140,
      sortValue: (v) => v.number,
      render: (v) => (
        <Box>
          <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: cfg.hue, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{v.number}</Typography>
          {/* Second line: the Tally voucher (Vch Type · Vch No) and the sample tag. */}
          {(cfg.tally && v.tallyVoucherType) || v.sample || (cfg.book && !bookColumn) ? (
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
              {cfg.book && !bookColumn && v.book ? <Typography sx={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>{v.book}</Typography> : null}
              {cfg.tally && v.tallyVoucherType ? (
                <Typography sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}>
                  {v.tallyVoucherType}
                  {v.tallyVoucherNo ? (
                    <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
                      {' '}
                      · {v.tallyVoucherNo}
                    </Box>
                  ) : null}
                </Typography>
              ) : null}
              {v.sample ? <SampleTag /> : null}
            </Stack>
          ) : null}
        </Box>
      ),
    },
    ...(bookColumn
      ? [{ key: 'book', header: 'Book', width: 56, sortValue: (v) => v.book || '', render: (v) => <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>{v.book || '—'}</Typography> }]
      : []),
    ...(type === 'contra'
      ? [
          {
            key: 'transfer',
            header: 'Transfer',
            render: (v) => {
              const kind = master ? contraKind(master, v) : 'BANK';
              const more = new Set(v.lines.map((l) => l.ledgerId)).size - 1;
              return (
                <Box sx={{ minWidth: 0, maxWidth: { xs: 260, lg: 560 } }}>
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 22px minmax(0, 1fr)', alignItems: 'center', gap: 1 }}>
                    <TransferEnd master={master} ledgerId={v.accountId} hue={cfg.hue} />
                    <EastIcon sx={{ fontSize: 18, color: 'text.secondary' }} aria-label="to" />
                    <TransferEnd master={master} ledgerId={v.lines[0]?.ledgerId} extra={more} hue={cfg.hue} />
                  </Box>
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.5, minWidth: 0 }}>
                    <Box
                      component="span"
                      title={CONTRA_KINDS[kind].help}
                      sx={{ flexShrink: 0, fontSize: 11, fontWeight: 600, px: 0.75, py: 0.1, borderRadius: 1, border: 1, borderColor: 'divider', color: 'text.secondary', whiteSpace: 'nowrap' }}
                    >
                      {CONTRA_KINDS[kind].label}
                    </Box>
                    <Typography noWrap title={[v.mode, v.reference, v.narration].filter(Boolean).join(' · ')} sx={{ fontSize: 12, color: 'text.secondary', minWidth: 0 }}>
                      {[[v.mode, v.reference].filter(Boolean).join(' · '), v.narration].filter(Boolean).join(' — ')}
                    </Typography>
                  </Stack>
                </Box>
              );
            },
          },
        ]
      : type === 'journal'
      ? []
      : [
          {
            key: 'account',
            header: cfg.accountLabel,
            render: (v) => (
              // The cash / bank account on one line (cut short if long), how the money moved under it.
              <Box sx={{ minWidth: 0, maxWidth: { xs: 104, lg: 220 } }}>
                <Typography title={ledgerName(master, v.accountId)} sx={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ledgerName(master, v.accountId)}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {[v.mode, v.reference].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
            ),
          },
        ]),
    {
      key: 'particulars',
      header: type === 'journal' ? 'Particulars' : cfg.linesLabel,
      render: (v) => (
        // Each line is cut short with "…" on smaller screens so Amount and Status stay in view.
        <Box sx={{ minWidth: 0, maxWidth: { xs: 110, md: 120, lg: 360 }, '& > *': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }}>
          <Typography title={particulars(master, v)} sx={{ fontSize: 13.5 }}>
            {particulars(master, v)}
          </Typography>
          {type === 'payment' ? <DirectCentres v={v} /> : null}
          {type === 'journal' ? (
            <JournalSummary v={v} />
          ) : againstNumbers(v).length ? (
            <Typography title={againstText(v)} sx={{ fontSize: 12, color: VOUCHER_TYPES.journal.hue, fontWeight: 600 }}>
              {againstText(v)}
            </Typography>
          ) : type === 'payment' && canConnect(v) ? (
            <Box>
              <Button
                size="small"
                startIcon={<LinkIcon sx={{ fontSize: 14 }} />}
                onClick={(e) => {
                  e.stopPropagation();
                  setConnecting({ payment: v, error: '' });
                }}
                aria-label={`Connect ${v.number} to journals`}
                sx={{ textTransform: 'none', fontSize: 12, py: 0, px: 0.5, minWidth: 0, color: VOUCHER_TYPES.journal.hue }}
              >
                Connect to JV
              </Button>
            </Box>
          ) : v.funding ? (
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
              {[v.funding.donorName, v.funding.fundLabel, v.funding.disbursementType === 'Tranches' ? v.funding.trancheLabel?.split(' — ')[0] : v.funding.disbursementType === 'Lump Sum' ? 'Lump Sum' : null]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          ) : null}
          {v.narration ? (
            <Typography title={v.narration} sx={{ fontSize: 12, color: 'text.secondary' }}>
              {v.narration}
            </Typography>
          ) : null}
        </Box>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      width: 130,
      sortValue: voucherTotal,
      render: (v) => (
        <Typography sx={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums', textDecoration: v.status === VOUCHER_STATUS.CANCELLED ? 'line-through' : 'none', color: v.status === VOUCHER_STATUS.CANCELLED ? 'text.disabled' : 'text.primary' }}>
          {formatINR(voucherTotal(v))}
        </Typography>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 110,
      render: (v) => (
        <Box>
          <VoucherStatus status={v.status} />
          {v.status === VOUCHER_STATUS.POSTED ? <PayState s={payStatuses.get(v.id)} /> : null}
        </Box>
      ),
    },
  ];
  // A contra shows both accounts in its Transfer column.
  const columns = type === 'contra' ? allColumns.filter((c) => c.key !== 'particulars') : allColumns;

  const footer = rows.length ? (
    <TableRow>
      <TableCell colSpan={columns.length - 2} sx={{ fontWeight: 600, fontSize: 13 }}>
        {rows.length} shown · posted total
      </TableCell>
      <TableCell align="right" sx={{ fontWeight: 700, fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
        {formatINR(shownTotal)}
      </TableCell>
      <TableCell />
    </TableRow>
  ) : null;

  return (
    <Box sx={{ maxWidth: 1360 }}>
      <VoucherHeader
        type={type}
        title={cfg.title}
        subtitle={cfg.subtitle}
        chips={[`${ofType.length} vouchers`, `FY ${fy}: ${formatINR(fyTotal)}`]}
        actions={
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              color="error"
              startIcon={<DeleteSweepOutlinedIcon sx={{ fontSize: 16 }} />}
              disabled={!ofType.length || vouchersQuery.isPending}
              onClick={() => setConfirmDelete(true)}
              sx={{ textTransform: 'none' }}
            >
              Delete all
            </Button>
            {hasSamples ? (
              <Button size="small" color="inherit" disabled={removeSamples.isPending} onClick={clearSamples} sx={{ textTransform: 'none', color: 'text.secondary' }}>
                Remove sample data
              </Button>
            ) : (
              <Button size="small" startIcon={<AutoAwesomeOutlinedIcon sx={{ fontSize: 16 }} />} disabled={addSamples.isPending || vouchersQuery.isPending} onClick={loadSamples} sx={{ textTransform: 'none' }}>
                Load sample data
              </Button>
            )}
            {type === 'payment' ? (
              <Button
                size="small"
                variant="outlined"
                startIcon={<LinkIcon sx={{ fontSize: 16 }} />}
                disabled={!master || !ofType.length}
                onClick={() => setAutoList(suggestConnections(master, vouchersQuery.data || [], rows))}
                sx={{ textTransform: 'none' }}
              >
                Connect to journals
              </Button>
            ) : null}
            {cfg.tally ? (
              <Button size="small" variant="outlined" startIcon={<UploadFileOutlinedIcon sx={{ fontSize: 16 }} />} disabled={!masterQuery.data} onClick={() => navigate(`/tally-import/${type}`)} sx={{ textTransform: 'none' }}>
                Import from Tally
              </Button>
            ) : null}
            <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={() => navigate(`${cfg.path}/new`)} sx={accentButtonSx}>
              New {cfg.label.toLowerCase()}
            </Button>
          </Stack>
        }
      />

      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5, mb: 2 }}>
        {/* One row on wide screens; on smaller ones the search takes a full row and the filters share the next. */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1.5,
            '& > .MuiTextField-root': { flex: { xs: '1 1 calc(50% - 12px)', sm: '1 1 0', lg: '0 0 auto' } },
          }}
        >
          <Box sx={{ flex: { xs: '1 1 100%', lg: '1 1 220px' }, minWidth: 0 }}>
            <SearchField placeholder={cfg.funding ? 'Search number, ledger, donor, fund, narration…' : 'Search number, ledger, narration, reference…'} value={search} onChange={setSearch} />
          </Box>
          {cfg.book ? (
            <TextField select size="small" label="Book" value={bookFilter} onChange={(e) => setBookFilter(e.target.value)} sx={{ minWidth: 110, ...smallInputSx }}>
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="LC">LC</MenuItem>
              <MenuItem value="FC">FC</MenuItem>
            </TextField>
          ) : null}
          {type === 'journal' ? (
            <TextField select size="small" label="Payment" value={payFilter} onChange={(e) => setPayFilter(e.target.value)} sx={{ minWidth: 140, ...smallInputSx }}>
              <MenuItem value="ALL">All</MenuItem>
              {PAY_STATES.map((p) => (
                <MenuItem key={p.value} value={p.value}>
                  {p.label}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
          {type === 'contra' ? (
            <TextField select size="small" label="Kind" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} sx={{ minWidth: 150, ...smallInputSx }}>
              <MenuItem value="ALL">All</MenuItem>
              {Object.entries(CONTRA_KINDS).map(([k, c]) => (
                <MenuItem key={k} value={k}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
          <TextField select size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 140, ...smallInputSx }}>
            <MenuItem value="ALL">All</MenuItem>
            <MenuItem value={VOUCHER_STATUS.POSTED}>Posted</MenuItem>
            <MenuItem value={VOUCHER_STATUS.CANCELLED}>Cancelled</MenuItem>
          </TextField>
          <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={smallInputSx} />
          <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={smallInputSx} />
        </Box>
      </Paper>

      {type === 'journal' && ofType.length && master ? <JournalTotals journals={rows} payStatuses={payStatuses} /> : null}
      {type === 'receipt' && ofType.length ? <ReceiptTotals receipts={rows} /> : null}
      {type === 'contra' && ofType.length && master ? <ContraTotals contras={rows} master={master} /> : null}
      {type === 'payment' && ofType.length ? (
        <PaymentTotals
          payments={rows}
          all={vouchersQuery.data || []}
          master={master}
          book={bookFilter}
        />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(v) => v.id}
        isLoading={vouchersQuery.isPending || masterQuery.isPending}
        error={vouchersQuery.error || masterQuery.error}
        onRetry={() => {
          vouchersQuery.refetch();
          masterQuery.refetch();
        }}
        onRowClick={(v) => navigate(`${cfg.path}/${v.id}`)}
        defaultSort={{ key: 'date', direction: 'desc' }}
        dense
        footer={footer}
        emptyTitle={ofType.length ? 'No voucher matches' : `No ${cfg.label.toLowerCase()} vouchers yet`}
        emptyDescription={ofType.length ? 'Try a different search, status or date range.' : `Use “New ${cfg.label.toLowerCase()}” to record the first one, or “Load sample data” to try the screens.`}
      />

      {connecting ? (
        <ConnectJournalDialog
          key={connecting.payment.id}
          open
          payment={connecting.payment}
          master={master}
          vouchers={vouchersQuery.data || []}
          saving={updateOne.isPending}
          error={connecting.error}
          onSave={saveConnection}
          onClose={() => setConnecting(null)}
        />
      ) : null}
      {confirmDelete ? (
        <DeleteAllDialog
          open
          label={cfg.label.toLowerCase()}
          count={ofType.length}
          total={ofType.reduce((t, v) => t + voucherTotal(v), 0)}
          deleting={deleteAll.isPending}
          onConfirm={removeAll}
          onClose={() => setConfirmDelete(false)}
        />
      ) : null}
      {autoList ? <AutoConnectDialog open suggestions={autoList} master={master} saving={updateMany.isPending} onApply={applyAuto} onClose={() => setAutoList(null)} /> : null}

      <Snackbar open={Boolean(toast)} autoHideDuration={5000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? (
          <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
