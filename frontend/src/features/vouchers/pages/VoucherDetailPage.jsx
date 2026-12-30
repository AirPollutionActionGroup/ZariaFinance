import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Avatar, Box, Button, ButtonBase, IconButton, LinearProgress, Link, Paper, Snackbar, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import EastIcon from '@mui/icons-material/East';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import { alpha } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import BlockIcon from '@mui/icons-material/Block';
import LinkIcon from '@mui/icons-material/Link';
import { ConfirmDialog, ErrorState, LoadingState } from '../../../shared/components/index.js';
import { useAuth } from '../../../core/auth/index.js';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useCancelVoucher, useUpdateVoucher, useVoucher, useVouchers } from '../hooks/useVouchers.js';
import { ConnectJournalDialog } from '../components/ConnectJournalDialog.jsx';
import { formatBalance, formatINR, fundingText, fundReceived, isCashAccount, ledgerBalances, journalEntries, payableItems, paymentsAgainst, postings, VOUCHER_STATUS, voucherTotal } from '../lib/voucherStore.js';
import { amountInWords } from '../lib/amountWords.js';
import { isCashOrBankLedger } from '../../payment-master/lib/accountStore.js';
import { CONTRA_KINDS, contraKind } from '../lib/contraKind.js';
import { accentButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { useFundingRecord } from '../../funding-agreements/hooks/useFunding.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { BOOKS } from '../../donor-management/lib/donorBook.js';
import { formatDate, ledgerName, SampleTag, TypeBadge, VoucherStatus } from '../components/VoucherParts.jsx';

const numSx = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const labelSx = { fontSize: 11.5, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6 };
const navBtnSx = { border: 1, borderColor: 'divider', borderRadius: 1.5 };
const FLOW_ICONS = { bank: AccountBalanceOutlinedIcon, cash: PaymentsOutlinedIcon, source: VolunteerActivismOutlinedIcon, payee: StorefrontOutlinedIcon };

/** 'Greenline Power CSR Trust' → 'GP' */
const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

/** One end of the money's way: an icon, what it is (Received in / Received from …), the ledger and its group. */
function FlowEnd({ end, hue }) {
  const Icon = FLOW_ICONS[end.icon] || AccountBalanceOutlinedIcon;
  const body = (
    <>
      <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(hue, 0.12), color: hue }}>
        <Icon sx={{ fontSize: 20 }} />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography component="span" sx={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'text.secondary' }}>
          {end.label}
        </Typography>
        <Typography component="span" title={end.name} sx={{ display: 'block', fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {end.name}
          {end.extra > 0 ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>{` +${end.extra} more`}</Box> : null}
        </Typography>
        {end.sub ? (
          <Typography component="span" sx={{ display: 'block', fontSize: 12, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {end.sub}
          </Typography>
        ) : null}
        {/* A cash / bank account: what this voucher did to it, and its balance now. */}
        {end.change != null ? (
          <Typography component="span" sx={{ display: 'block', fontSize: 12, mt: 0.5, ...numSx }}>
            <Box component="span" sx={{ fontWeight: 700, color: end.change < 0 ? 'error.main' : 'success.main' }}>
              {end.change < 0 ? '−' : '+'}
              {formatINR(Math.abs(end.change))}
            </Box>
            {end.balance != null ? <Box component="span" sx={{ color: 'text.secondary' }}>{` · balance ${formatBalance(end.balance)}`}</Box> : null}
          </Typography>
        ) : null}
      </Box>
      {end.to ? <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled' }} /> : null}
    </>
  );
  const frameSx = { display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0, width: '100%', textAlign: 'left', p: 1.25, borderRadius: 2, bgcolor: 'background.paper', border: 1, borderColor: 'divider' };
  return end.to ? (
    <ButtonBase
      component={RouterLink}
      to={end.to}
      state={end.state}
      title={end.hint}
      sx={{ ...frameSx, transition: 'border-color .15s, box-shadow .15s', '&:hover': { borderColor: hue, boxShadow: `0 2px 10px ${alpha(hue, 0.15)}` }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: hue } }}
    >
      {body}
    </ButtonBase>
  ) : (
    <Box sx={frameSx}>{body}</Box>
  );
}

/**
 * How much of a fund's grant has come in: '₹500.00 of ₹1,000.00 · 50%', a bar, what is left and
 * when the agreement ends. Without an agreement amount, only what has been received.
 */
function FundProgress({ received, count, grant, hue }) {
  const target = Number(grant?.totalGrantAmount) || 0;
  const pct = target ? Math.min(100, Math.round((received / target) * 100)) : null;
  const left = target - received;
  return (
    <Box sx={{ mt: 1 }}>
      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
        <Box component="span" sx={{ fontWeight: 700, color: 'text.primary', ...numSx }}>
          {formatINR(received)}
        </Box>
        {target ? ` of ${formatINR(target)}` : ' received'} · {count === 1 ? '1 receipt' : `${count} receipts`}
      </Typography>
      {pct != null ? (
        <>
          <LinearProgress
            variant="determinate"
            value={pct}
            aria-label={`${pct}% of the grant received`}
            sx={{ height: 6, borderRadius: 999, my: 0.75, bgcolor: 'action.selected', '& .MuiLinearProgress-bar': { borderRadius: 999, bgcolor: hue } }}
          />
          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: hue }}>{pct}% received</Typography>
            <Typography sx={{ fontSize: 11.5, color: left > 0.004 ? 'text.secondary' : 'success.main', ...numSx }}>
              {left > 0.004 ? `${formatINR(left)} to come` : left < -0.004 ? `${formatINR(-left)} over the grant` : 'Fully received'}
            </Typography>
          </Stack>
          {grant?.endDate ? <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.25 }}>Agreement ends {formatDate(grant.endDate)}</Typography> : null}
        </>
      ) : null}
    </Box>
  );
}

/** A small label over a value, for the facts row under the amount. */
function Fact({ label, children }) {
  return (
    <Box>
      <Typography sx={{ fontSize: 11, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Typography>
      <Typography component="div" sx={{ fontSize: 13.5, fontWeight: 500, mt: 0.25 }}>
        {children || '—'}
      </Typography>
    </Box>
  );
}

function Info({ label, children }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: 11.5,
          fontWeight: 600,
          color: 'text.secondary',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        {label}
      </Typography>
      <Typography component="div" sx={{ fontSize: 14, mt: 0.25 }}>
        {children || '—'}
      </Typography>
    </Box>
  );
}

/** Under a payment line: the journal it pays, linked. */
function AgainstLink({ against, entryCount }) {
  const hue = VOUCHER_TYPES.journal.hue;
  return (
    <Typography sx={{ fontSize: 12, mt: 0.25 }}>
      <Box component="span" sx={{ color: 'text.secondary' }}>
        Against{' '}
      </Box>
      <Link component={RouterLink} to={`${VOUCHER_TYPES.journal.path}/${against.voucherId}`} underline="hover" sx={{ fontWeight: 600, color: hue }}>
        {against.number}
        {entryCount > 1 || against.entry > 0 ? ` · Entry ${against.entry + 1}` : ''}
      </Link>
      {against.funding ? (
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {' '}
          · {fundingText(against.funding)}
        </Box>
      ) : null}
    </Typography>
  );
}

/** Under a journal's payable line: how much of it is paid. */
function PaidNote({ item }) {
  const color = item.open <= 0 ? 'success.main' : item.paid > 0 ? 'warning.dark' : 'text.secondary';
  const text = item.open <= 0 ? 'Paid' : item.paid > 0 ? `${formatINR(item.paid)} paid · ${formatINR(item.open)} open` : 'Unpaid';
  return <Typography sx={{ fontSize: 12, fontWeight: 600, color, mt: 0.25, ...numSx }}>{text}</Typography>;
}

const stamp = (who, when) => (when ? `${who || 'Someone'} · ${new Date(when).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : null);

export function VoucherDetailPage({ type }) {
  const cfg = VOUCHER_TYPES[type];
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const voucherQuery = useVoucher(id);
  const masterQuery = usePaymentMaster();
  // Every voucher, to show what payments a journal has had.
  const allQuery = useVouchers();
  const cancel = useCancelVoucher();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const update = useUpdateVoucher();
  const [connect, setConnect] = useState(null); // { error } while the connect dialog is open
  const [toast, setToast] = useState('');
  // The fund's agreement, for how much of the grant has come in.
  const fundRecord = useFundingRecord(type === 'receipt' ? voucherQuery.data?.funding?.fundId : null);
  // Previous / next voucher of this type, in the list's order (newest first). ← / → step to them, E edits.
  const nav = useMemo(() => {
    const cur = voucherQuery.data;
    if (!cur || !allQuery.data) return { siblings: [], at: -1, newer: null, older: null, edit: null };
    const siblings = allQuery.data.filter((x) => x.type === type).sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.number).localeCompare(String(a.number), undefined, { numeric: true }));
    const at = siblings.findIndex((x) => x.id === cur.id);
    return {
      siblings,
      at,
      newer: at > 0 ? siblings[at - 1] : null,
      older: at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null,
      edit: cur.status === VOUCHER_STATUS.CANCELLED ? null : `${VOUCHER_TYPES[type].path}/${cur.id}/edit`,
    };
  }, [voucherQuery.data, allQuery.data, type]);
  const dialogOpen = cancelOpen || Boolean(connect);
  useEffect(() => {
    const onKey = (e) => {
      if (dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      const { newer, older, edit } = nav;
      if (e.key === 'ArrowLeft' && newer) navigate(`${VOUCHER_TYPES[type].path}/${newer.id}`);
      else if (e.key === 'ArrowRight' && older) navigate(`${VOUCHER_TYPES[type].path}/${older.id}`);
      else if ((e.key === 'e' || e.key === 'E') && edit) navigate(edit);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen, navigate, type, nav]);

  if (voucherQuery.isPending || masterQuery.isPending || allQuery.isPending) return <LoadingState label="Loading voucher…" />;
  if (voucherQuery.isError || masterQuery.isError) return <ErrorState error={voucherQuery.error || masterQuery.error} onRetry={() => (voucherQuery.refetch(), masterQuery.refetch())} />;

  const v = voucherQuery.data;
  const master = masterQuery.data;
  if (v.type !== type) return <ErrorState error={new Error(`This is a ${VOUCHER_TYPES[v.type].label.toLowerCase()} voucher.`)} />;

  const cancelled = v.status === VOUCHER_STATUS.CANCELLED;
  const rows = postings(v);
  // A journal's lines come grouped by entry, each headed by its donor / fund.
  const groups = type === 'journal' ? journalEntries(v) : [{ funding: null, lines: rows }];
  const showGroupHeads = type === 'journal' && (groups.length > 1 || groups.some((g) => g.funding));
  const groupOf = (ledgerId) => {
    const l = master.ledgers.find((x) => x.id === ledgerId);
    return master.groups.find((g) => g.id === l?.groupId)?.name || '';
  };
  const total = voucherTotal(v);
  // A journal: what each payable line has been paid, and the payments that paid it.
  const all = allQuery.data || [];
  const payable = type === 'journal' ? new Map(payableItems(master, all).filter((item) => item.voucherId === v.id).map((item) => [item.lineId, item])) : new Map();
  const payments = type === 'journal' ? paymentsAgainst(all, v.id) : [];
  const payableTotal = [...payable.values()].reduce((t, item) => t + item.amount, 0);
  const paidTotal = [...payable.values()].reduce((t, item) => t + item.paid, 0);
  // How many entries the journal a payment line pays has ("Entry N" only means something with two or more).
  const entryCounts = (journalId) => {
    const j = all.find((x) => x.id === journalId);
    return j ? journalEntries(j).length : 1;
  };
  const lineLabel = (lineId) => {
    const item = payable.get(lineId);
    return item ? `${ledgerName(master, item.ledgerId)}${item.entryCount > 1 ? ` · Entry ${item.entry + 1}` : ''}` : '—';
  };

  const confirmCancel = async () => {
    try {
      await cancel.mutateAsync({
        id: v.id,
        reason,
        actor: user?.name || 'You',
      });
      setCancelOpen(false);
      setReason('');
    } catch (err) {
      setCancelError(err.errors?.reason || err.message);
    }
  };

  const { siblings, at, newer, older } = nav;
  const fund = v.funding && type !== 'journal' && v.funding.fundId != null ? fundReceived(all, v.funding.fundId) : null;
  // This donor's other receipts, newest first (the four latest).
  const donorOthers = type === 'receipt' && v.funding?.donorId != null ? siblings.filter((x) => x.id !== v.id && String(x.funding?.donorId) === String(v.funding.donorId)) : [];
  const sameDonor = donorOthers.slice(0, 4);
  const sameDonorCount = donorOthers.length;
  const copy = (text, what) => {
    navigator.clipboard?.writeText(text).then(
      () => setToast(`${what} copied`),
      () => setToast(`Could not copy the ${what.toLowerCase()}`),
    );
  };
  // The two ends of the money: receipt from its lines into the account, payment / contra from the account to its lines.
  const lineNames = [...new Set(v.lines.map((l) => ledgerName(master, l.ledgerId)))];
  const linesEnd = { label: cfg.linesLabel, name: lineNames[0] || '—', extra: lineNames.length - 1, sub: groupOf(v.lines[0]?.ledgerId), icon: type === 'receipt' ? 'source' : type === 'contra' ? (isCashAccount(master, v.lines[0]?.ledgerId) ? 'cash' : 'bank') : 'payee' };
  const accountEnd = { label: cfg.accountLabel, name: ledgerName(master, v.accountId), sub: groupOf(v.accountId), icon: isCashAccount(master, v.accountId) ? 'cash' : 'bank' };
  // Cash / bank ends show what this voucher did to them and their balance now (posted vouchers only).
  const balances = ledgerBalances(master, all);
  const moneyEnd = (end, ledgerId, change) => {
    const ledger = master.ledgers.find((l) => l.id === ledgerId);
    if (!ledger || !isCashOrBankLedger(master.groups, ledger)) return end;
    const withMove = { ...end, change: cancelled ? null : change, balance: balances.get(ledgerId) ?? 0 };
    // A contra's account opens the contra list on that account.
    return type === 'contra' ? { ...withMove, to: cfg.path, state: { accountFilter: String(ledgerId) }, hint: `Show every transfer of ${end.name}` } : withMove;
  };
  const accountSign = cfg.accountSide === 'Dr' ? 1 : -1;
  const accountMoney = moneyEnd(accountEnd, v.accountId, accountSign * total);
  const linesMoney = lineNames.length === 1 ? moneyEnd(linesEnd, v.lines[0]?.ledgerId, -accountSign * total) : linesEnd;
  const flow = type === 'journal' ? null : type === 'receipt' ? [linesMoney, accountMoney] : [accountMoney, linesMoney];
  // A contra: its kind, and the other transfers between the same two accounts (either way).
  const kind = type === 'contra' ? contraKind(master, v) : null;
  const pairIds = type === 'contra' && lineNames.length === 1 ? [String(v.accountId), String(v.lines[0]?.ledgerId)] : null;
  const samePair = pairIds
    ? siblings.filter((x) => x.id !== v.id && x.lines.length && pairIds.includes(String(x.accountId)) && pairIds.includes(String(x.lines[0].ledgerId)) && String(x.accountId) !== String(x.lines[0].ledgerId))
    : [];

  return (
    <Box sx={{ maxWidth: 1240 }}>
      {/* Back to the list, and a step to the voucher before / after this one. */}
      <Stack direction="row" sx={{ alignItems: 'center', mb: 1, '@media print': { display: 'none' } }}>
        <Link component={RouterLink} to={cfg.path} underline="hover" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 13, color: 'text.secondary' }}>
          <ArrowBackIcon sx={{ fontSize: 16 }} /> {cfg.title}
        </Link>
        <Box sx={{ flex: 1 }} />
        {at >= 0 ? (
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mr: 0.5, ...numSx }}>
              {at + 1} of {siblings.length}
            </Typography>
            <Tooltip title={newer ? `Newer: ${newer.number} (←)` : 'This is the newest'}>
              <span>
                <IconButton size="small" aria-label="Newer voucher" disabled={!newer} onClick={() => navigate(`${cfg.path}/${newer.id}`)} sx={navBtnSx}>
                  <ChevronLeftIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={older ? `Older: ${older.number} (→)` : 'This is the oldest'}>
              <span>
                <IconButton size="small" aria-label="Older voucher" disabled={!older} onClick={() => navigate(`${cfg.path}/${older.id}`)} sx={navBtnSx}>
                  <ChevronRightIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        ) : null}
      </Stack>

      {/* Title row: badge, number (copyable), status, actions. */}
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <TypeBadge type={type} size={42} />
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography component="h1" sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2, ...numSx }}>
              {v.number}
            </Typography>
            <Tooltip title="Copy voucher number">
              <IconButton size="small" aria-label="Copy voucher number" onClick={() => copy(v.number, 'Voucher number')} sx={{ color: 'text.secondary', '@media print': { display: 'none' } }}>
                <ContentCopyIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>
            <VoucherStatus status={v.status} />
            {kind ? (
              <Box component="span" title={CONTRA_KINDS[kind].help} sx={{ fontSize: 12, fontWeight: 700, px: 1, py: 0.25, borderRadius: 1.5, bgcolor: alpha(cfg.hue, 0.1), color: cfg.hue }}>
                {CONTRA_KINDS[kind].label} · {CONTRA_KINDS[kind].help.toLowerCase()}
              </Box>
            ) : null}
            {v.sample ? <SampleTag /> : null}
          </Stack>
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
            {cfg.label} voucher · {formatDate(v.date)}
            {v.book ? ` · ${BOOKS.find((b) => b.value === v.book)?.label || v.book}` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', '@media print': { display: 'none' } }}>
          <Button size="small" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none', color: 'text.secondary' }}>
            Print
          </Button>
          {!cancelled ? (
            <>
              {type === 'payment' ? (
                <Button size="small" startIcon={<LinkIcon />} onClick={() => setConnect({ error: '' })} sx={{ textTransform: 'none', color: VOUCHER_TYPES.journal.hue }}>
                  Connect to journals
                </Button>
              ) : null}
              <Button size="small" color="error" startIcon={<BlockIcon />} onClick={() => setCancelOpen(true)} sx={{ textTransform: 'none' }}>
                Cancel voucher
              </Button>
              <Tooltip title="Edit (E)">
                <Button size="small" variant="contained" startIcon={<EditOutlinedIcon />} onClick={() => navigate(`${cfg.path}/${v.id}/edit`)} sx={accentButtonSx}>
                  Edit
                </Button>
              </Tooltip>
            </>
          ) : null}
        </Stack>
      </Stack>

      {cancelled ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          Cancelled{v.cancelReason ? `: ${v.cancelReason}` : ''}. It stays on record but no longer counts in balances.
        </Alert>
      ) : null}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 320px' }, alignItems: 'start' }}>
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {/* The amount, in words, and where the money went. */}
          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
            <Box sx={{ p: 2.5, background: (t) => `linear-gradient(135deg, ${alpha(cfg.hue, t.palette.mode === 'dark' ? 0.18 : 0.07)}, transparent 70%)` }}>
              <Typography sx={labelSx}>Amount</Typography>
              <Typography sx={{ fontSize: 32, fontWeight: 700, lineHeight: 1.2, color: cancelled ? 'text.disabled' : cfg.hue, textDecoration: cancelled ? 'line-through' : 'none', ...numSx }}>
                {formatINR(total)}
              </Typography>
              <Typography sx={{ fontSize: 13, color: 'text.secondary', fontStyle: 'italic' }}>{amountInWords(total)}</Typography>

              {flow ? (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0,1fr) auto minmax(0,1fr)' }, gap: 1.5, alignItems: 'center', mt: 2.5 }}>
                  <FlowEnd end={flow[0]} hue={cfg.hue} />
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: cfg.hue, px: 0.5 }}>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 700, ...numSx }}>{v.mode || ''}</Typography>
                    <EastIcon sx={{ fontSize: 26, transform: { xs: 'rotate(90deg)', sm: 'none' } }} aria-label="to" />
                  </Box>
                  <FlowEnd end={flow[1]} hue={cfg.hue} />
                </Box>
              ) : null}
            </Box>
            {/* Facts in one row: date, mode, reference (copyable), book. */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', borderTop: 1, borderColor: 'divider', '& > *': { flex: '1 1 140px', px: 2.5, py: 1.25, minWidth: 0 }, '& > * + *': (t) => ({ boxShadow: `-1px 0 0 ${t.palette.divider}` }) }}>
              <Fact label="Date">{formatDate(v.date)}</Fact>
              {type !== 'journal' ? <Fact label="Mode">{v.mode}</Fact> : null}
              {type !== 'journal' ? (
                <Fact label="Reference">
                  {v.reference ? (
                    <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', minWidth: 0 }}>
                      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.reference}>
                        {v.reference}
                      </Box>
                      <IconButton size="small" aria-label="Copy reference" onClick={() => copy(v.reference, 'Reference')} sx={{ p: 0.25, color: 'text.secondary', '@media print': { display: 'none' } }}>
                        <ContentCopyIcon sx={{ fontSize: 13 }} />
                      </IconButton>
                    </Stack>
                  ) : null}
                </Fact>
              ) : null}
              {cfg.tally && (v.tallyVoucherType || v.tallyVoucherNo) ? (
                <Fact label="Tally voucher">{[v.tallyVoucherType, v.tallyVoucherNo].filter(Boolean).join(' · ')}</Fact>
              ) : null}
            </Box>
          </Paper>
      <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
        <Table size="small">
          <TableHead>
            <TableRow
              sx={{
                '& th': {
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'text.secondary',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  bgcolor: 'action.hover',
                },
              }}
            >
              <TableCell>Particulars</TableCell>
              <TableCell align="right" width={160}>
                Debit
              </TableCell>
              <TableCell align="right" width={160}>
                Credit
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {groups.map((g, gi) => [
              showGroupHeads ? (
                <TableRow key={`head-${gi}`} sx={{ '& td': { bgcolor: alpha(cfg.hue, 0.05), py: 0.75 } }}>
                  <TableCell>
                    <Typography component="span" sx={{ fontSize: 13, fontWeight: 700, color: cfg.hue }}>
                      Entry {gi + 1}
                    </Typography>
                    {g.funding ? (
                      <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', ml: 1 }}>
                        · {fundingText(g.funding)}
                      </Typography>
                    ) : null}
                  </TableCell>
                  {/* The entry's own Dr / Cr totals (equal, since each entry balances). */}
                  {['Dr', 'Cr'].map((side) => (
                    <TableCell key={side} align="right" sx={{ ...numSx, fontSize: 12.5, fontWeight: 600, color: cfg.hue }}>
                      {formatINR(g.lines.filter((l) => l.side === side).reduce((sum, l) => sum + l.amount, 0))}
                    </TableCell>
                  ))}
                </TableRow>
              ) : null,
              ...g.lines.map((p, i) => (
                <TableRow key={`${gi}-${i}`}>
                  <TableCell>
                    <Typography sx={{ fontSize: 14, fontWeight: 500 }}>
                      {p.side === 'Cr' ? (
                        <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>
                          To
                        </Box>
                      ) : null}
                      {ledgerName(master, p.ledgerId)}
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{[groupOf(p.ledgerId), p.note].filter(Boolean).join(' · ')}</Typography>
                    {p.against ? <AgainstLink against={p.against} entryCount={entryCounts(p.against.voucherId)} /> : null}
                    {!p.against && p.funding ? (
                      <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>Cost centre · {fundingText(p.funding)}</Typography>
                    ) : null}
                    {type === 'journal' && payable.get(p.id) && !cancelled ? <PaidNote item={payable.get(p.id)} /> : null}
                  </TableCell>
                  <TableCell align="right" sx={numSx}>
                    {p.side === 'Dr' ? formatINR(p.amount) : ''}
                  </TableCell>
                  <TableCell align="right" sx={numSx}>
                    {p.side === 'Cr' ? formatINR(p.amount) : ''}
                  </TableCell>
                </TableRow>
              )),
            ])}
            <TableRow
              sx={{
                '& td': {
                  fontWeight: 700,
                  borderBottom: 0,
                  bgcolor: 'action.hover',
                },
              }}
            >
              <TableCell>Total</TableCell>
              <TableCell align="right" sx={numSx}>
                {formatINR(total)}
              </TableCell>
              <TableCell align="right" sx={numSx}>
                {formatINR(total)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Paper>

      {type === 'journal' && payable.size && !cancelled ? (
        <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
          <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', borderBottom: payments.length ? 1 : 0, borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 15, fontWeight: 600 }}>Payments</Typography>
            <Typography sx={{ fontSize: 13, color: 'text.secondary', ...numSx }}>
              {formatINR(paidTotal)} paid of {formatINR(payableTotal)} payable
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: payableTotal - paidTotal > 0 ? 'warning.dark' : 'success.main', ...numSx }}>
              {payableTotal - paidTotal > 0 ? `${formatINR(payableTotal - paidTotal)} open` : 'Fully paid'}
            </Typography>
          </Box>
          {payments.length ? (
            <Table size="small">
              <TableBody>
                {payments.map(({ payment, line }, i) => (
                  <TableRow key={`${payment.id}-${i}`}>
                    <TableCell width={170}>
                      <Link component={RouterLink} to={`${VOUCHER_TYPES.payment.path}/${payment.id}`} underline="hover" sx={{ fontSize: 13.5, fontWeight: 600, color: VOUCHER_TYPES.payment.hue, ...numSx }}>
                        {payment.number}
                      </Link>
                    </TableCell>
                    <TableCell width={120} sx={{ fontSize: 13.5, ...numSx }}>
                      {formatDate(payment.date)}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5 }}>
                      {lineLabel(line.against.lineId)}
                      <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', ml: 1 }}>
                        from {ledgerName(master, payment.accountId)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" width={160} sx={{ fontSize: 13.5, fontWeight: 600, ...numSx }}>
                      {formatINR(line.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography sx={{ px: 2, pb: 1.5, fontSize: 13, color: 'text.secondary' }}>
              No payment yet. On a payment voucher, use “Pay against a journal” to pay these.
            </Typography>
          )}
        </Paper>
      ) : null}

          {v.narration ? (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
              <Typography sx={labelSx}>Narration</Typography>
              <Typography sx={{ fontSize: 14, mt: 0.5, whiteSpace: 'pre-wrap' }}>{v.narration}</Typography>
            </Paper>
          ) : null}
        </Stack>

        {/* Side rail: donor & fund, Tally, activity. */}
        <Stack spacing={2} sx={{ minWidth: 0, position: { lg: 'sticky' }, top: { lg: 16 } }}>
          {v.funding && type !== 'journal' ? (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
              <Typography sx={labelSx}>Donor & fund</Typography>
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 1.25 }}>
                <Avatar sx={{ width: 36, height: 36, fontSize: 14, fontWeight: 700, bgcolor: alpha(cfg.hue, 0.14), color: cfg.hue }}>{initials(v.funding.donorName)}</Avatar>
                <Box sx={{ minWidth: 0 }}>
                  {v.funding.donorId != null ? (
                    <Link component={RouterLink} to={`/donors/${v.funding.donorId}`} underline="hover" sx={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'text.primary' }}>
                      {v.funding.donorName}
                    </Link>
                  ) : (
                    <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{v.funding.donorName || '—'}</Typography>
                  )}
                  <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Donor</Typography>
                </Box>
              </Stack>
              {v.funding.fundLabel ? (
                <Box sx={{ mt: 1.5, p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 600 }}>Fund profile</Typography>
                  <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>{v.funding.fundLabel}</Typography>
                  {v.funding.disbursementType ? (
                    <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{v.funding.disbursementType === 'Tranches' ? v.funding.trancheLabel : 'Lump Sum'}</Typography>
                  ) : null}
                  {fund ? <FundProgress received={fund.amount} count={fund.count} grant={fundRecord.grant} hue={cfg.hue} /> : null}
                  {v.funding.fundId != null ? (
                    <Button component={RouterLink} to={`/funding/${v.funding.fundId}`} size="small" endIcon={<EastIcon sx={{ fontSize: 15 }} />} sx={{ mt: 0.75, ml: -0.75, textTransform: 'none', color: cfg.hue, fontWeight: 600 }}>
                      Open fund
                    </Button>
                  ) : null}
                </Box>
              ) : null}
            </Paper>
          ) : null}


          {sameDonor.length ? (
            <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
              <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', px: 2, pt: 2, pb: 1 }}>
                <Typography sx={labelSx}>More from this donor</Typography>
                <Link
                  component={RouterLink}
                  to={cfg.path}
                  state={{ donorFilter: String(v.funding.donorId) }}
                  underline="hover"
                  sx={{ fontSize: 12.5, fontWeight: 600, color: cfg.hue }}
                >
                  View all {sameDonorCount + 1}
                </Link>
              </Stack>
              {sameDonor.map((x) => (
                <ButtonBase
                  key={x.id}
                  onClick={() => navigate(`${cfg.path}/${x.id}`)}
                  sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1, px: 2, py: 1, borderTop: 1, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { bgcolor: 'action.focus' } }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontSize: 13, fontWeight: 600, color: cfg.hue, ...numSx }}>{x.number}</Typography>
                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                      {formatDate(x.date)}
                      {x.status === VOUCHER_STATUS.CANCELLED ? ' · Cancelled' : ''}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: 13, fontWeight: 600, ...numSx, textDecoration: x.status === VOUCHER_STATUS.CANCELLED ? 'line-through' : 'none', color: x.status === VOUCHER_STATUS.CANCELLED ? 'text.disabled' : 'text.primary' }}>
                    {formatINR(voucherTotal(x))}
                  </Typography>
                  <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled', alignSelf: 'center' }} />
                </ButtonBase>
              ))}
            </Paper>
          ) : null}

          {pairIds ? (
            <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
              <Box sx={{ px: 2, pt: 2, pb: 1 }}>
                <Typography sx={labelSx}>Between these accounts</Typography>
                <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>
                  {samePair.length ? `${samePair.length} other transfer${samePair.length === 1 ? '' : 's'}, either way` : 'No other transfer between these two accounts.'}
                </Typography>
              </Box>
              {samePair.slice(0, 5).map((x) => {
                const same = String(x.accountId) === String(v.accountId);
                return (
                  <ButtonBase
                    key={x.id}
                    onClick={() => navigate(`${cfg.path}/${x.id}`)}
                    sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1, px: 2, py: 1, borderTop: 1, borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { bgcolor: 'action.focus' } }}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 600, color: cfg.hue, ...numSx }}>{x.number}</Typography>
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                        {formatDate(x.date)} · {same ? 'same way' : 'the other way'}
                        {x.status === VOUCHER_STATUS.CANCELLED ? ' · Cancelled' : ''}
                      </Typography>
                    </Box>
                    <Typography sx={{ fontSize: 13, fontWeight: 600, ...numSx, textDecoration: x.status === VOUCHER_STATUS.CANCELLED ? 'line-through' : 'none' }}>{formatINR(voucherTotal(x))}</Typography>
                    <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled', alignSelf: 'center' }} />
                  </ButtonBase>
                );
              })}
            </Paper>
          ) : null}

          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
            <Typography sx={labelSx}>Activity</Typography>
            <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.25 }}>
              {[
                { label: 'Recorded', who: v.createdBy, when: v.createdAt, color: cfg.hue },
                v.updatedAt ? { label: 'Last edited', who: v.updatedBy, when: v.updatedAt, color: 'info.main' } : null,
                cancelled ? { label: 'Cancelled', who: v.cancelledBy, when: v.cancelledAt, color: 'error.main', note: v.cancelReason } : null,
              ]
                .filter(Boolean)
                .map((e, i, list) => (
                  <Box component="li" key={e.label} sx={{ position: 'relative', pl: 2.5, pb: i < list.length - 1 ? 1.5 : 0 }}>
                    <Box aria-hidden sx={{ position: 'absolute', left: 3, top: 5, width: 9, height: 9, borderRadius: '50%', bgcolor: e.color }} />
                    {i < list.length - 1 ? <Box aria-hidden sx={{ position: 'absolute', left: 7, top: 16, bottom: 0, width: '1px', bgcolor: 'divider' }} /> : null}
                    <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{e.label}</Typography>
                    <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{stamp(e.who, e.when) || '—'}</Typography>
                    {e.note ? <Typography sx={{ fontSize: 12, color: 'text.secondary', fontStyle: 'italic' }}>“{e.note}”</Typography> : null}
                  </Box>
                ))}
            </Box>
          </Paper>
        </Stack>
      </Box>

      <Snackbar open={Boolean(toast)} autoHideDuration={2500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />

      <ConfirmDialog
        open={cancelOpen}
        title={`Cancel ${v.number}?`}
        description="The voucher stays on record but stops counting in balances. This can’t be undone."
        confirmLabel="Cancel voucher"
        confirmColor="error"
        busy={cancel.isPending}
        onConfirm={confirmCancel}
        onClose={() => {
          setCancelOpen(false);
          setCancelError('');
        }}
      >
        <TextField
          autoFocus
          fullWidth
          size="small"
          label="Reason"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setCancelError('');
          }}
          error={Boolean(cancelError)}
          helperText={cancelError || ' '}
          sx={{ mt: 2 }}
        />
      </ConfirmDialog>

      {connect ? (
        <ConnectJournalDialog
          open
          payment={v}
          master={master}
          vouchers={all}
          saving={update.isPending}
          error={connect.error}
          onSave={async (form) => {
            try {
              await update.mutateAsync({ id: v.id, form, actor: user?.name || 'You' });
              setConnect(null);
            } catch (err) {
              setConnect({ error: Object.values(err.errors || {}).join(' ') || err.message });
            }
          }}
          onClose={() => setConnect(null)}
        />
      ) : null}
    </Box>
  );
}
