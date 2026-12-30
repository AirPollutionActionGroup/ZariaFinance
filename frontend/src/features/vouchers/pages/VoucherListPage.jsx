import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, ButtonBase, Chip, Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Paper, Popover, Snackbar, Stack, TableCell, TableFooter, TableRow, TextField, Tooltip, Typography, useMediaQuery } from '@mui/material';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterAltOffOutlinedIcon from '@mui/icons-material/FilterAltOffOutlined';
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
import { formatDate, ledgerName, SampleTag, todayIso, TypeBadge, VoucherStatus } from '../components/VoucherParts.jsx';
import { datePresets, matchesDonor } from '../lib/voucherListView.js';

/** '2026-02-01' → '2026-02-28' */
const lastOfMonth = (iso) => {
  const [y, m] = iso.split('-').map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

const smallInputSx = { '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13.5 } };

/**
 * A compact segmented control: All 12 · Posted 11 · Cancelled 1. options: [{ value, label, count? }].
 * hue colours the chosen segment.
 */
function Segmented({ options, value, onChange, ariaLabel, hue }) {
  return (
    <Box role="radiogroup" aria-label={ariaLabel} sx={{ display: 'inline-flex', p: 0.375, gap: 0.25, borderRadius: 2, bgcolor: 'action.hover', flexShrink: 0 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <ButtonBase
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            sx={{
              height: 30,
              px: 1.25,
              gap: 0.6,
              borderRadius: 1.5,
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              color: on ? 'text.primary' : 'text.secondary',
              bgcolor: on ? 'background.paper' : 'transparent',
              boxShadow: on ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
              transition: 'background-color .15s, color .15s',
              '&:hover': { color: 'text.primary' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: hue, outlineOffset: 1 },
            }}
          >
            {o.label}
            {o.count != null ? (
              <Box component="span" sx={{ fontSize: 11.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: on ? hue : 'text.disabled' }}>
                {o.count}
              </Box>
            ) : null}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

/** "01 Dec 2026 – 31 Dec 2026", "from 01 Dec 2026", "until …" or "" for an open range. */
function rangeText(from, to) {
  if (from && to) return `${formatDate(from)} – ${formatDate(to)}`;
  if (from) return `from ${formatDate(from)}`;
  if (to) return `until ${formatDate(to)}`;
  return '';
}

/**
 * The date range as one button: it shows what is on, and opens the quick ranges
 * (each with its dates) and a custom From / To.
 */
function DateFilter({ presets, value, from, to, onPick, customFrom, customTo, onCustom, hue }) {
  const [anchor, setAnchor] = useState(null);
  const current = presets.find((p) => p.key === value);
  const label = current ? current.label : 'Custom range';
  const on = value !== 'ALL';
  return (
    <>
      <ButtonBase
        aria-label={`Date: ${label}${on ? `, ${rangeText(from, to)}` : ''}`}
        aria-haspopup="dialog"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          height: 36,
          px: 1.25,
          gap: 0.75,
          borderRadius: 2,
          border: 1,
          borderColor: on ? hue : 'divider',
          bgcolor: on ? alpha(hue, 0.08) : 'background.paper',
          fontSize: 13,
          fontWeight: 600,
          whiteSpace: 'nowrap',
          color: on ? hue : 'text.primary',
          '&:hover': { borderColor: hue },
          '&.Mui-focusVisible': { outline: '2px solid', outlineColor: hue, outlineOffset: 1 },
        }}
      >
        <EventOutlinedIcon sx={{ fontSize: 17 }} />
        {label}
        {value === 'CUSTOM' && rangeText(from, to) ? (
          <Box component="span" sx={{ fontWeight: 500, color: 'text.secondary' }}>{rangeText(from, to)}</Box>
        ) : null}
        <ExpandMoreIcon sx={{ fontSize: 17, color: 'text.secondary' }} />
      </ButtonBase>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 0.75, width: 340, borderRadius: 2.5, p: 0.75 } } }}
      >
        {presets.map((p) => {
          const picked = p.key === value;
          return (
            <ButtonBase
              key={p.key}
              onClick={() => {
                onPick(p.key);
                setAnchor(null);
              }}
              sx={{ display: 'flex', width: '100%', gap: 1, px: 1.25, py: 0.9, borderRadius: 1.5, textAlign: 'left', bgcolor: picked ? alpha(hue, 0.08) : 'transparent', '&:hover': { bgcolor: alpha(hue, 0.06) } }}
            >
              <CheckIcon sx={{ fontSize: 16, color: hue, visibility: picked ? 'visible' : 'hidden' }} />
              <Typography component="span" sx={{ flex: 1, fontSize: 13.5, fontWeight: picked ? 700 : 500 }}>{p.label}</Typography>
              <Typography component="span" sx={{ fontSize: 11.5, color: 'text.secondary', whiteSpace: 'nowrap' }}>{rangeText(p.from, p.to) || 'every voucher'}</Typography>
            </ButtonBase>
          );
        })}
        <Divider sx={{ my: 0.75 }} />
        <Box sx={{ px: 1.25, pb: 0.75 }}>
          <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: value === 'CUSTOM' ? hue : 'text.secondary', mb: 1 }}>Custom range</Typography>
          <Stack direction="row" spacing={1}>
            <TextField size="small" type="date" label="From" value={value === 'CUSTOM' ? customFrom : from} onChange={(e) => onCustom('from', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ flex: 1, ...smallInputSx }} />
            <TextField size="small" type="date" label="To" value={value === 'CUSTOM' ? customTo : to} onChange={(e) => onCustom('to', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ flex: 1, ...smallInputSx }} />
          </Stack>
        </Box>
      </Popover>
    </>
  );
}

/** A removable chip for a filter that is on. */
function ActiveFilter({ label, onClear }) {
  return <Chip size="small" label={label} onDelete={onClear} deleteIcon={<CloseIcon />} sx={{ borderRadius: 1.5, height: 24, fontSize: 12, fontWeight: 500 }} />;
}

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

/** Props that make inline text act as a button (a <button> would not shorten with "…"). */
const inlineButton = (onActivate) => ({
  component: 'span',
  role: 'button',
  tabIndex: 0,
  onClick: (e) => {
    e.stopPropagation();
    onActivate();
  },
  onKeyDown: (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    onActivate();
  },
});

/** One side of a contra: a bank or cash icon and the account's name. */
function TransferEnd({ master, ledgerId, extra = 0, hue, onPick }) {
  const cash = Boolean(ledgerId) && isCashAccount(master, ledgerId);
  const Icon = cash ? PaymentsOutlinedIcon : AccountBalanceOutlinedIcon;
  const name = ledgerName(master, ledgerId);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }} title={`${cash ? 'Cash' : 'Bank'} · ${name}`}>
      <Box sx={{ width: 26, height: 26, flexShrink: 0, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(hue, 0.1), color: hue }}>
        <Icon sx={{ fontSize: 16 }} aria-label={cash ? 'Cash' : 'Bank'} />
      </Box>
      <Typography sx={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {onPick && ledgerId ? (
          // The account filters the list to its transfers.
          <Box
            {...inlineButton(() => onPick(String(ledgerId)))}
            title={`Show only ${name}'s transfers`}
            sx={{ cursor: 'pointer', '&:hover, &:focus-visible': { color: hue, textDecoration: 'underline', outline: 'none' } }}
          >
            {name}
          </Box>
        ) : (
          name
        )}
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
  const wide = useMediaQuery('(min-width:1600px)'); // room for its own Book column
  const bookColumn = cfg.book && wide;
  const vouchersQuery = useVouchers();
  const masterQuery = usePaymentMaster();
  const master = masterQuery.data;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [bookFilter, setBookFilter] = useState('ALL');
  const [payFilter, setPayFilter] = useState('ALL');
  // Date range: a quick preset (all time, this month, …) or CUSTOM with its own From / To.
  const today = todayIso();
  const presets = useMemo(() => datePresets(today), [today]);
  const [datePreset, setDatePreset] = useState('ALL');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const preset = presets.find((p) => p.key === datePreset);
  const from = preset ? preset.from : customFrom;
  const to = preset ? preset.to : customTo;
  const [kindFilter, setKindFilter] = useState('ALL'); // contras: deposit / withdrawal / bank / cash
  const location = useLocation();
  const [accountFilter, setAccountFilter] = useState(() => location.state?.accountFilter || 'ALL'); // contras: a ledger id, on either side
  // receipts: ALL / LINKED / UNLINKED / a donor id; a receipt's "View all" opens the list on its donor.
  const [donorFilter, setDonorFilter] = useState(() => location.state?.donorFilter || 'ALL');
  const [searchKey, setSearchKey] = useState(0); // remounts the search box when filters are cleared
  const searchRef = useRef(null);
  // "/" jumps to the search box (unless already typing somewhere).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [menuAnchor, setMenuAnchor] = useState(null); // the "More" menu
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

  // The rows shown, and the same rows with one filter left out: the counts on a filter show what
  // picking it would give, and the receipt summary keeps its totals while its donor filter is on.
  const { rows, statusBase, bookBase, donorBase, dateBase, kindBase, contraBase } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pass = (v, ...skip) => {
      if (!skip.includes('status') && status !== 'ALL' && v.status !== status) return false;
      if (!skip.includes('book') && bookFilter !== 'ALL' && v.book !== bookFilter) return false;
      if (!skip.includes('donor') && type === 'receipt' && !matchesDonor(v, donorFilter)) return false;
      if (payFilter !== 'ALL' && (v.status !== VOUCHER_STATUS.POSTED || (payStatuses.get(v.id)?.state || 'NONE') !== payFilter)) return false;
      if (!skip.includes('date') && from && v.date < from) return false;
      if (!skip.includes('date') && to && v.date > to) return false;
      if (!skip.includes('kind') && kindFilter !== 'ALL' && (!master || contraKind(master, v) !== kindFilter)) return false;
      if (!skip.includes('account') && accountFilter !== 'ALL' && String(v.accountId) !== accountFilter && !v.lines.some((l) => String(l.ledgerId) === accountFilter)) return false;
      if (!q) return true;
      const text = [v.number, v.narration, v.reference, v.mode, ledgerName(master, v.accountId), ...voucherFundings(v).map(fundingText), v.book, v.tallyVoucherType, v.tallyVoucherNo, ...againstNumbers(v), ...v.lines.map((l) => `${ledgerName(master, l.ledgerId)} ${l.note}`)]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    };
    return {
      rows: ofType.filter((v) => pass(v)),
      statusBase: ofType.filter((v) => pass(v, 'status')),
      bookBase: ofType.filter((v) => pass(v, 'book')),
      donorBase: ofType.filter((v) => pass(v, 'donor')),
      dateBase: ofType.filter((v) => pass(v, 'date')),
      kindBase: ofType.filter((v) => pass(v, 'kind')),
      contraBase: ofType.filter((v) => pass(v, 'kind', 'account')),
    };
  }, [ofType, search, status, bookFilter, donorFilter, payFilter, payStatuses, from, to, master, kindFilter, accountFilter, type]);
  const donorLabel = (() => {
    if (donorFilter === 'LINKED') return 'From donors';
    if (donorFilter === 'UNLINKED') return 'Not linked to a donor';
    const r = ofType.find((v) => v.funding && String(v.funding.donorId) === String(donorFilter));
    return `Donor: ${r?.funding?.donorName || 'Donor'}`;
  })();
  const activeFilters = [
    search.trim() ? { key: 'search', label: `“${search.trim()}”`, clear: () => { setSearch(''); setSearchKey((k) => k + 1); } } : null,
    datePreset !== 'ALL' ? { key: 'date', label: preset ? preset.label : `${from ? formatDate(from) : '…'} – ${to ? formatDate(to) : '…'}`, clear: () => setDatePreset('ALL') } : null,
    status !== 'ALL' ? { key: 'status', label: status === VOUCHER_STATUS.POSTED ? 'Posted' : 'Cancelled', clear: () => setStatus('ALL') } : null,
    bookFilter !== 'ALL' ? { key: 'book', label: `Book ${bookFilter}`, clear: () => setBookFilter('ALL') } : null,
    type === 'receipt' && donorFilter !== 'ALL' ? { key: 'donor', label: donorLabel, clear: () => setDonorFilter('ALL') } : null,
    payFilter !== 'ALL' ? { key: 'pay', label: PAY_STATES.find((p) => p.value === payFilter)?.label, clear: () => setPayFilter('ALL') } : null,
    kindFilter !== 'ALL' ? { key: 'kind', label: CONTRA_KINDS[kindFilter]?.label, clear: () => setKindFilter('ALL') } : null,
    accountFilter !== 'ALL' ? { key: 'account', label: `Account: ${ledgerName(master, accountFilter)}`, clear: () => setAccountFilter('ALL') } : null,
  ].filter(Boolean);
  const clearAll = () => activeFilters.forEach((f) => f.clear());
  // The month the date filter covers exactly ('2026-12'), so the summary chart can mark it.
  const activeMonth = from && to && from.endsWith('-01') && to === lastOfMonth(from) ? from.slice(0, 7) : null;
  /** A bar of the summary chart: show that month, or all dates when it is already shown. */
  const pickMonth = (month) => {
    if (activeMonth === month) {
      setDatePreset('ALL');
      return;
    }
    setCustomFrom(`${month}-01`);
    setCustomTo(lastOfMonth(`${month}-01`));
    setDatePreset('CUSTOM');
  };
  const count = (list, fn) => list.filter(fn).length;

  const fy = financialYear(today);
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
              {cfg.book && !bookColumn && v.book ? (
                <Box component="span" title={v.book === 'FC' ? 'Foreign contribution book' : 'Local contribution book'} sx={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3, px: 0.6, borderRadius: 1, border: 1, borderColor: 'divider', color: 'text.secondary', lineHeight: '16px' }}>
                  {v.book}
                </Box>
              ) : null}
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
                    <TransferEnd master={master} ledgerId={v.accountId} hue={cfg.hue} onPick={setAccountFilter} />
                    <EastIcon sx={{ fontSize: 18, color: 'text.secondary' }} aria-label="to" />
                    <TransferEnd master={master} ledgerId={v.lines[0]?.ledgerId} extra={more} hue={cfg.hue} onPick={setAccountFilter} />
                  </Box>
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.5, minWidth: 0 }}>
                    <Box
                      component="button"
                      type="button"
                      title={`${CONTRA_KINDS[kind].help} — show only these`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setKindFilter(kind);
                      }}
                      sx={{ font: 'inherit', flexShrink: 0, fontSize: 11, fontWeight: 700, px: 0.75, py: 0.1, borderRadius: 1, border: 0, cursor: 'pointer', bgcolor: alpha(cfg.hue, 0.1), color: cfg.hue, whiteSpace: 'nowrap', '&:hover': { bgcolor: alpha(cfg.hue, 0.18) } }}
                    >
                      {CONTRA_KINDS[kind].label}
                    </Box>
                    {v.mode ? (
                      <Box component="span" sx={{ flexShrink: 0, fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3, px: 0.6, borderRadius: 1, border: 1, borderColor: 'divider', color: 'text.secondary', whiteSpace: 'nowrap', lineHeight: '16px' }}>
                        {v.mode}
                      </Box>
                    ) : null}
                    <Typography noWrap title={[v.reference, v.narration].filter(Boolean).join(' · ')} sx={{ fontSize: 12, color: 'text.secondary', minWidth: 0 }}>
                      {[v.reference, v.narration].filter(Boolean).join(' — ')}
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
                {v.mode || v.reference ? (
                  <Stack direction="row" spacing={0.6} sx={{ alignItems: 'center', mt: 0.25, minWidth: 0 }}>
                    {v.mode ? (
                      <Box component="span" sx={{ flexShrink: 0, fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3, px: 0.6, py: 0.1, borderRadius: 1, bgcolor: alpha(cfg.hue, 0.1), color: cfg.hue, whiteSpace: 'nowrap' }}>
                        {v.mode}
                      </Box>
                    ) : null}
                    {v.reference ? (
                      <Typography title={v.reference} sx={{ fontSize: 12, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {v.reference}
                      </Typography>
                    ) : null}
                  </Stack>
                ) : null}
              </Box>
            ),
          },
        ]),
    {
      key: 'particulars',
      header: type === 'journal' ? 'Particulars' : cfg.linesLabel,
      render: (v) => (
        // Each line is cut short with "…" on smaller screens so Amount and Status stay in view.
        <Box sx={{ minWidth: 0, maxWidth: { xs: 110, md: 120, lg: 300, xl: 360 }, '& > *': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }}>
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
              {type === 'receipt' && v.funding.donorName ? (
                // The donor filters the list to its receipts.
                <Box
                  {...inlineButton(() => setDonorFilter(String(v.funding.donorId)))}
                  title={`Show only ${v.funding.donorName}'s receipts`}
                  sx={{ fontWeight: 600, color: cfg.hue, cursor: 'pointer', '&:hover, &:focus-visible': { textDecoration: 'underline', outline: 'none' } }}
                >
                  {v.funding.donorName}
                </Box>
              ) : (
                v.funding.donorName
              )}
              {(() => {
                const rest = [v.funding.fundLabel, v.funding.disbursementType === 'Tranches' ? v.funding.trancheLabel?.split(' — ')[0] : v.funding.disbursementType === 'Lump Sum' ? 'Lump Sum' : null].filter(Boolean).join(' · ');
                return rest ? `${v.funding.donorName ? ' · ' : ''}${rest}` : '';
              })()}
            </Typography>
          ) : type === 'receipt' && v.status === VOUCHER_STATUS.POSTED ? (
            <Typography sx={{ fontSize: 12, color: 'warning.dark', fontWeight: 500 }}>No donor linked</Typography>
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
    {
      key: 'actions',
      header: '',
      width: 88,
      align: 'right',
      render: (v) => (
        // Edit shows on hover / keyboard focus of the row; the arrow says the row opens.
        <Stack className="row-actions" direction="row" spacing={0.25} sx={{ justifyContent: 'flex-end', alignItems: 'center' }}>
          {v.status === VOUCHER_STATUS.POSTED ? (
            <Tooltip title="Edit">
              <IconButton
                size="small"
                aria-label={`Edit ${v.number}`}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`${cfg.path}/${v.id}/edit`);
                }}
              >
                <EditOutlinedIcon sx={{ fontSize: 17 }} />
              </IconButton>
            </Tooltip>
          ) : null}
          <ChevronRightIcon aria-hidden sx={{ fontSize: 19, color: 'text.disabled', alignSelf: 'center' }} />
        </Stack>
      ),
    },
  ];
  // A contra shows both accounts in its Transfer column.
  const columns = type === 'contra' ? allColumns.filter((c) => c.key !== 'particulars') : allColumns;

  const footer = rows.length ? (
    <TableFooter>
      <TableRow>
        <TableCell colSpan={columns.length - 3} sx={{ fontWeight: 600, fontSize: 13, color: 'text.primary' }}>
          {rows.length === ofType.length ? plural(rows.length, 'voucher') : `${rows.length} of ${ofType.length} vouchers`} · posted total
        </TableCell>
        <TableCell align="right" sx={{ fontWeight: 700, fontSize: 13.5, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}>
          {formatINR(shownTotal)}
        </TableCell>
        <TableCell colSpan={2} />
      </TableRow>
    </TableFooter>
  ) : null;

  const posted = count(statusBase, (v) => v.status === VOUCHER_STATUS.POSTED);
  const cancelled = count(statusBase, (v) => v.status === VOUCHER_STATUS.CANCELLED);

  return (
    <Box sx={{ maxWidth: 1360 }}>
      {/* Header: what this list is, how many and how much this year; the actions on the right. */}
      <Stack direction={{ xs: 'column', md: 'row' }} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', gap: 1.5, mb: 2.25 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <TypeBadge type={type} size={42} />
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography component="h1" sx={{ fontSize: { xs: 22, md: 26 }, fontWeight: 700, lineHeight: 1.15 }}>
                {cfg.title}
              </Typography>
              <Box component="span" sx={{ fontSize: 12, fontWeight: 700, px: 1, py: 0.3, borderRadius: 5, bgcolor: alpha(cfg.hue, 0.1), color: cfg.hue, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                {plural(ofType.length, 'voucher')}
              </Box>
            </Stack>
            <Typography sx={{ fontSize: 13.5, color: 'text.secondary', mt: 0.35 }}>
              {cfg.subtitle}
              <Box component="span" sx={{ mx: 0.75, color: 'text.disabled' }}>·</Box>
              <Tooltip title={`Posted ${cfg.label.toLowerCase()} vouchers dated in FY ${fy}`}>
                <Box component="span">
                  FY {fy}: <Box component="span" sx={{ fontWeight: 700, color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>{formatINR(fyTotal)}</Box>
                </Box>
              </Tooltip>
            </Typography>
          </Box>
        </Stack>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexShrink: 0 }}>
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
            <Tooltip title="More actions">
              <IconButton size="small" aria-label="More actions" aria-haspopup="menu" onClick={(e) => setMenuAnchor(e.currentTarget)} sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
                <MoreHorizIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
            <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
              {hasSamples ? (
                <MenuItem
                  disabled={removeSamples.isPending}
                  onClick={() => {
                    setMenuAnchor(null);
                    clearSamples();
                  }}
                >
                  <ListItemIcon>
                    <AutoAwesomeOutlinedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Remove sample data" />
                </MenuItem>
              ) : (
                <MenuItem
                  disabled={addSamples.isPending || vouchersQuery.isPending}
                  onClick={() => {
                    setMenuAnchor(null);
                    loadSamples();
                  }}
                >
                  <ListItemIcon>
                    <AutoAwesomeOutlinedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Load sample data" secondary="Dummy vouchers to try the screens" />
                </MenuItem>
              )}
              <Divider />
              <MenuItem
                disabled={!ofType.length || vouchersQuery.isPending}
                onClick={() => {
                  setMenuAnchor(null);
                  setConfirmDelete(true);
                }}
                sx={{ color: 'error.main' }}
              >
                <ListItemIcon sx={{ color: 'inherit' }}>
                  <DeleteSweepOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={`Delete all ${cfg.label.toLowerCase()}s`} secondary={plural(ofType.length, 'voucher')} />
              </MenuItem>
            </Menu>
          </Stack>
      </Stack>

      <Box sx={{ mb: 2 }}>
        {/* Row 1: search, book, the type's own filter and status. Wraps on smaller screens. */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25 }}>
          <Box sx={{ flex: '1 1 240px', maxWidth: 400, minWidth: 0 }}>
            <SearchField
              key={searchKey}
              size="small"
              inputRef={searchRef}
              ariaLabel={`Search ${cfg.label.toLowerCase()} vouchers`}
              placeholder={cfg.funding ? 'Search number, donor, fund, ledger…' : 'Search number, ledger, reference…'}
              value={search}
              onChange={setSearch}
              endAdornment={
                <Box component="kbd" title="Press / to search" sx={{ display: { xs: 'none', md: 'inline-block' }, fontFamily: 'inherit', fontSize: 11, lineHeight: '18px', px: 0.75, borderRadius: 1, border: 1, borderColor: 'divider', color: 'text.secondary' }}>
                  /
                </Box>
              }
            />
          </Box>
          {cfg.book ? (
            <Segmented
              ariaLabel="Book"
              hue={cfg.hue}
              value={bookFilter}
              onChange={setBookFilter}
              options={[
                { value: 'ALL', label: 'All books', count: bookBase.length },
                { value: 'LC', label: 'LC', count: count(bookBase, (v) => v.book === 'LC') },
                { value: 'FC', label: 'FC', count: count(bookBase, (v) => v.book === 'FC') },
              ]}
            />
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
            <Segmented
              ariaLabel="Kind"
              hue={cfg.hue}
              value={kindFilter}
              onChange={setKindFilter}
              options={[
                { value: 'ALL', label: 'All kinds', count: kindBase.length },
                ...Object.entries(CONTRA_KINDS).map(([k, c]) => ({ value: k, label: c.label.replace(' transfer', ''), count: master ? count(kindBase, (v) => contraKind(master, v) === k) : null })),
              ]}
            />
          ) : null}
          <Segmented
            ariaLabel="Status"
            hue={cfg.hue}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'ALL', label: 'All', count: statusBase.length },
              { value: VOUCHER_STATUS.POSTED, label: 'Posted', count: posted },
              { value: VOUCHER_STATUS.CANCELLED, label: 'Cancelled', count: cancelled },
            ]}
          />
          <Box sx={{ flex: '1 0 0', display: { xs: 'none', lg: 'block' } }} />
          <DateFilter
            presets={presets}
            value={datePreset}
            from={from}
            to={to}
            hue={cfg.hue}
            onPick={setDatePreset}
            customFrom={customFrom}
            customTo={customTo}
            onCustom={(end, value) => {
              // Start a custom range from the one that was on.
              if (datePreset !== 'CUSTOM') {
                setCustomFrom(from);
                setCustomTo(to);
              }
              if (end === 'from') setCustomFrom(value);
              else setCustomTo(value);
              setDatePreset('CUSTOM');
            }}
          />
        </Box>

        {/* What is on, each removable, and how many rows it leaves. */}
        {activeFilters.length ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75, mt: 1.25 }}>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mr: 0.25 }}>
              <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                {rows.length}
              </Box>{' '}
              of {ofType.length} shown
            </Typography>
            {activeFilters.map((f) => (
              <ActiveFilter key={f.key} label={f.label} onClear={f.clear} />
            ))}
            <Button size="small" startIcon={<FilterAltOffOutlinedIcon sx={{ fontSize: 16 }} />} onClick={clearAll} sx={{ textTransform: 'none', ml: 'auto', color: 'text.secondary' }}>
              Clear all
            </Button>
          </Box>
        ) : null}
      </Box>

      {type === 'journal' && ofType.length && master ? <JournalTotals journals={rows} payStatuses={payStatuses} /> : null}
      {type === 'receipt' && ofType.length ? <ReceiptTotals receipts={donorBase} shown={rows} trend={dateBase} range={{ from, to }} activeMonth={activeMonth} onPickMonth={pickMonth} donorFilter={donorFilter} onDonorFilter={setDonorFilter} today={today} /> : null}
      {type === 'contra' && ofType.length && master ? (
        <ContraTotals
          base={contraBase}
          shown={rows}
          trend={dateBase}
          master={master}
          range={{ from, to }}
          activeMonth={activeMonth}
          onPickMonth={pickMonth}
          kindFilter={kindFilter}
          onKind={setKindFilter}
          accountFilter={accountFilter}
          onAccount={setAccountFilter}
          today={today}
        />
      ) : null}
      {type === 'payment' && ofType.length ? (
        <PaymentTotals
          payments={rows}
          all={vouchersQuery.data || []}
          master={master}
          book={bookFilter}
        />
      ) : null}

      {/* Row actions (Edit / Open) show on hover or keyboard focus; always on touch screens. */}
      <Box sx={{ '@media (hover: hover)': { '& .row-actions': { opacity: 0, transition: 'opacity .12s' }, '& tr:hover .row-actions, & tr:focus-within .row-actions': { opacity: 1 } } }}>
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
          emptyDescription={ofType.length ? 'Nothing fits these filters.' : `Use “New ${cfg.label.toLowerCase()}” to record the first one${cfg.tally ? ', or bring them in with “Import from Tally”' : ''}.`}
          emptyAction={
            ofType.length ? (
              <Button size="small" variant="outlined" startIcon={<FilterAltOffOutlinedIcon />} onClick={clearAll} sx={{ textTransform: 'none' }}>
                Clear filters
              </Button>
            ) : (
              <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => navigate(`${cfg.path}/new`)} sx={accentButtonSx}>
                New {cfg.label.toLowerCase()}
              </Button>
            )
          }
        />
      </Box>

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
