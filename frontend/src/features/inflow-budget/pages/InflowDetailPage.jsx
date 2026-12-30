import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  IconButton,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import GridOnOutlinedIcon from '@mui/icons-material/GridOnOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, StatusChip } from '../../../shared/components/index.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { BOOK } from '../../../shared/constants/book.js';
import { formatForeign } from '../../donor-management/lib/foreignContribution.js';
import { amountInWords } from '../../vouchers/lib/amountWords.js';
import { useInflowBudgetLine, useInflowBudgetLines } from '../hooks/useInflowBudget.js';
import { toInflowView } from '../lib/inflowView.js';
import { printHtml, trancheSheetHtml, trancheWorkbook } from '../lib/inflowSheet.js';
import { inflowReceiptsCsv } from '../lib/inflowExport.js';
import { downloadCsv } from '../../../lib/export/csv.js';
import { downloadXlsx } from '../../../lib/export/xlsx.js';
import { useAuth } from '../../../core/auth/index.js';
import { FUNDING_SOURCE_TYPE, RECEIPT_STATUS, RECEIPT_STATUS_TONE } from '../constants.js';

const MONEY_SX = { fontVariantNumeric: 'tabular-nums' };
const SMALL_CAPS = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary' };
const DAY = 24 * 60 * 60 * 1000;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Status label → chip tone, and a colour for the status's headline. */
const STATUS_CODE = Object.fromEntries(Object.entries(RECEIPT_STATUS).map(([code, label]) => [label, code]));
const toneOf = (label) => RECEIPT_STATUS_TONE[STATUS_CODE[label]];
const STATUS_INK = {
  [RECEIPT_STATUS.OVERDUE]: 'var(--err)',
  [RECEIPT_STATUS.PENDING]: 'var(--warn)',
  [RECEIPT_STATUS.PARTIAL]: 'var(--warn)',
  [RECEIPT_STATUS.RECEIVED]: 'var(--ok)',
  [RECEIPT_STATUS.DUE]: 'var(--muted)',
};
const SOURCE_COLOR = { RESTRICTED: 'var(--warn)', UNRESTRICTED: 'var(--muted)', CORPUS: 'var(--info)' };

function Card({ title, aside, children, sx }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2.5, p: 2.25, ...sx }}>
      {title ? (
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25, gap: 1 }}>
          <Typography component="h2" sx={SMALL_CAPS}>{title}</Typography>
          {aside}
        </Stack>
      ) : null}
      {children}
    </Paper>
  );
}

/** Label / value row of a facts card. */
function FactRow({ label, children }) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      spacing={2}
      sx={{ py: 0.85, borderBottom: '1px solid var(--line2)', '&:last-of-type': { borderBottom: 'none' } }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{label}</Typography>
      <Typography variant="body2" component="div" sx={{ ...MONEY_SX, fontWeight: 600, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>
        {children}
      </Typography>
    </Stack>
  );
}

/** One figure in the hero card. */
function Figure({ label, value, note, color }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={SMALL_CAPS}>{label}</Typography>
      <Typography sx={{ ...MONEY_SX, fontSize: 20, fontWeight: 700, lineHeight: 1.3, color }}>{value}</Typography>
      {note ? <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{note}</Typography> : null}
    </Box>
  );
}

/**
 * The tranche's dates on one line: when it was expected, each receipt, and today.
 * The stretch from the expected date to today (while money is owed) is shaded as late.
 */
function DueTimeline({ expectedDate, receipts, asAt, owed, lateInk, daysLate }) {
  const due = new Date(expectedDate);
  const points = receipts.map((r) => ({ ...r, at: new Date(r.date) })).filter((r) => !Number.isNaN(r.at.getTime()));
  const times = [due.getTime(), asAt.getTime(), ...points.map((r) => r.at.getTime())];
  const span = Math.max(...times) - Math.min(...times) || DAY;
  const start = Math.min(...times) - span * 0.08;
  const end = Math.max(...times) + span * 0.08;
  const at = (d) => ((d.getTime() - start) / (end - start)) * 100;
  const x = (d) => `${at(d)}%`;
  // Keep a label inside the line: centred, or pinned to whichever end it is near.
  const shift = (d) => (at(d) < 15 ? 'translateX(-12px)' : at(d) > 85 ? 'translateX(calc(-100% + 12px))' : 'translateX(-50%)');
  const late = owed && asAt > due;
  const dayGap = late ? daysLate : Math.ceil(Math.abs(due - asAt) / DAY);
  const flagSx = { position: 'absolute', whiteSpace: 'nowrap', fontSize: 11.5, lineHeight: 1.2 };

  return (
    <Box role="img" aria-label={`Expected ${formatDate(expectedDate)}; ${plural(points.length, 'receipt')}; today ${formatDate(asAt)}`} sx={{ position: 'relative', height: 64, mx: 1 }}>
      {/* Labels above: the expected date. Below: today. */}
      <Box sx={{ ...flagSx, top: 0, left: x(due), transform: shift(due), fontWeight: 700 }}>Due {formatDate(expectedDate)}</Box>
      <Box sx={{ position: 'absolute', left: 0, right: 0, top: 31, height: 2, borderRadius: 1, bgcolor: 'var(--line2)' }} />
      {late ? (
        <Tooltip title={`${dayGap} ${dayGap === 1 ? 'day' : 'days'} late so far`} arrow>
          <Box sx={{ position: 'absolute', top: 29, height: 6, borderRadius: 3, left: x(due), width: `calc(${x(asAt)} - ${x(due)})`, bgcolor: lateInk, opacity: 0.35 }} />
        </Tooltip>
      ) : null}
      <Box sx={{ position: 'absolute', top: 23, left: x(due), width: 2, height: 18, ml: '-1px', bgcolor: 'text.primary', borderRadius: 1 }} />
      {points.map((r) => (
        <Tooltip key={`${r.voucherId}-${r.number}`} arrow title={`${r.number} · ${formatInrExact(r.amount)} on ${formatDate(r.date)}`}>
          <Box sx={{ position: 'absolute', top: 25, left: x(r.at), width: 14, height: 14, ml: '-7px', borderRadius: '50%', bgcolor: 'var(--ok)', boxShadow: (t) => `0 0 0 2px ${t.palette.background.paper}` }} />
        </Tooltip>
      ))}
      <Box sx={{ position: 'absolute', top: 26, left: x(asAt), width: 12, height: 12, ml: '-6px', borderRadius: '50%', border: '2px solid', borderColor: 'primary.main', bgcolor: 'background.paper' }} />
      <Box sx={{ ...flagSx, top: 46, left: x(asAt), transform: shift(asAt), color: 'text.secondary' }}>
        Today{late ? <Box component="span" sx={{ color: lateInk, fontWeight: 700 }}>{` · ${dayGap} days late`}</Box> : asAt < due ? ` · ${dayGap} days to go` : ''}
      </Box>
    </Box>
  );
}

/** Each instalment received on the tranche; a row opens its receipt voucher. */
function ReceiptList({ receipts, onOpen, onAdd, canAdd }) {
  if (!receipts.length) {
    return (
      <Stack alignItems="center" spacing={0.75} sx={{ py: 3.5, px: 2, textAlign: 'center', border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
        <ReceiptLongOutlinedIcon sx={{ color: 'text.disabled', fontSize: 30 }} />
        <Typography sx={{ fontWeight: 600 }}>Nothing received yet</Typography>
        <Typography variant="body2" color="text.secondary">Record the donor&apos;s money as a receipt voucher when it comes in.</Typography>
        {canAdd ? (
          <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={onAdd} sx={{ mt: 0.75 }}>
            New receipt
          </Button>
        ) : null}
      </Stack>
    );
  }
  const total = receipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  return (
    <Box sx={{ mx: -2.25 }}>
      {receipts.map((r, i) => (
        <ButtonBase
          key={`${r.voucherId}-${r.number}`}
          onClick={() => onOpen(r)}
          disabled={r.voucherId == null}
          aria-label={`Open receipt ${r.number}`}
          sx={{
            display: 'flex',
            width: '100%',
            gap: 1.5,
            px: 2.25,
            py: 1.1,
            textAlign: 'left',
            borderTop: '1px solid',
            borderColor: 'divider',
            '&:hover': { bgcolor: 'action.hover' },
            '&:hover .open': { opacity: 1, transform: 'translateX(2px)' },
            '&.Mui-focusVisible': { bgcolor: 'action.focus' },
          }}
        >
          <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, bgcolor: 'var(--ok-bg)', color: 'var(--ok)', flexShrink: 0 }}>{i + 1}</Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 13.5, fontWeight: 700, fontFamily: 'monospace' }}>{r.number}</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {formatDate(r.date)}
              {r.reference ? ` · ${r.reference}` : ''}
            </Typography>
          </Box>
          <Typography sx={{ ...MONEY_SX, fontWeight: 700, color: 'success.main', whiteSpace: 'nowrap' }}>{formatInrExact(r.amount)}</Typography>
          <ChevronRightIcon className="open" sx={{ fontSize: 18, color: 'text.secondary', opacity: 0.4, transition: 'opacity .15s, transform .15s' }} />
        </ButtonBase>
      ))}
      <Stack direction="row" justifyContent="space-between" sx={{ px: 2.25, pt: 1.1, borderTop: '1px solid', borderColor: 'divider', fontSize: 13 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Total · {plural(receipts.length, 'instalment')}</Typography>
        <Typography sx={{ ...MONEY_SX, fontSize: 13, fontWeight: 700, color: 'success.main', mr: 3.25 }}>{formatInrExact(total)}</Typography>
      </Stack>
    </Box>
  );
}

/** "₹93.7650" — an FX rate as stored (4 decimals), without rounding it away. */
function formatRate(rate) {
  const n = Number(rate);
  return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : '—';
}

/**
 * The foreign-currency side of an FC tranche: what the donor sends in their
 * currency, the rate the INR figures came from, and what is still to come in that currency.
 */
function ForeignContribution({ row, outstanding }) {
  const fc = row.foreign;
  const fcra = (
    <FactRow label="FCRA">
      <StatusChip label={row.fcraApplicable ? 'Applicable' : 'Not applicable'} tone={row.fcraApplicable ? 'warning' : 'outlined'} />
    </FactRow>
  );

  if (!fc) {
    return (
      <Card title="Foreign contribution">
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Saved before the currency, foreign amount and FX rate were recorded, so only INR figures are available.
          {row.fundProfileId ? (
            <>
              {' '}
              <Link component={RouterLink} to={`/funding/${row.fundProfileId}/edit`}>Add them on the funding record</Link>.
            </>
          ) : null}
        </Alert>
        {fcra}
      </Card>
    );
  }

  const rate = Number(fc.fxRate) || 0;
  const share =
    fc.expectedForeignAmount != null && Number(fc.commitmentForeignAmount) > 0
      ? Math.round((Number(fc.expectedForeignAmount) / Number(fc.commitmentForeignAmount)) * 1000) / 10
      : null;
  const outstandingForeign = outstanding > 0 && rate > 0 ? outstanding / rate : null;

  return (
    <Card title="Foreign contribution" aside={<StatusChip label={fc.currency} tone="graphite" />}>
      <FactRow label={`Expected in ${fc.currency}`}>
        {fc.expectedForeignAmount != null ? formatForeign(fc.currency, fc.expectedForeignAmount) : '—'}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>= {formatInrExact(row.expectedAmount)}</Typography>
      </FactRow>
      <FactRow label="FX rate">
        {formatRate(fc.fxRate)} / {fc.currency}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {[fc.fxRateSourceLabel, fc.fxRateDate ? formatDate(fc.fxRateDate) : null].filter(Boolean).join(' · ') || '—'}
        </Typography>
      </FactRow>
      <FactRow label="Whole commitment">
        {formatForeign(fc.currency, fc.commitmentForeignAmount)}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          = {formatInrExact(fc.commitmentInrAmount)}{share != null ? ` · this tranche ${share}%` : ''}
        </Typography>
      </FactRow>
      <FactRow label={`Outstanding in ${fc.currency}`}>
        {outstandingForeign ? `≈ ${formatForeign(fc.currency, Math.round(outstandingForeign * 100) / 100)}` : '—'}
      </FactRow>
      {fcra}
    </Card>
  );
}

/** Single grant tranche — /inflow-budget/:id. */
export function InflowDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const lineQuery = useInflowBudgetLine(id);
  const listQuery = useInflowBudgetLines();
  const row = lineQuery.data;
  const asAt = useMemo(() => new Date(), []);
  const { user } = useAuth();
  const [exportAnchor, setExportAnchor] = useState(null);
  const [exportNote, setExportNote] = useState(null);

  // Previous / next tranche in the list's order (by expected date); ← / → step to them.
  const nav = useMemo(() => {
    const all = [...(listQuery.data || [])].sort((a, b) => (a.expectedDate || '').localeCompare(b.expectedDate || '') || String(a.trancheCode).localeCompare(String(b.trancheCode)));
    const at = all.findIndex((x) => x.id === String(id));
    return { all, at, prev: at > 0 ? all[at - 1] : null, next: at >= 0 && at < all.length - 1 ? all[at + 1] : null };
  }, [listQuery.data, id]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (document.querySelector('[role="menu"], [role="dialog"]')) return;
      const to = e.key === 'ArrowLeft' ? nav.prev : e.key === 'ArrowRight' ? nav.next : null;
      if (!to) return;
      e.preventDefault();
      navigate(`/inflow-budget/${to.id}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav, navigate]);

  const back = (
    <Button startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, color: 'text.secondary' }} onClick={() => navigate('/inflow-budget')}>
      Inflow budget
    </Button>
  );

  if (lineQuery.isPending) return <LoadingState label="Loading tranche…" />;
  if (lineQuery.isError || !row) {
    return (
      <>
        {back}
        <ErrorState error={lineQuery.error || { message: `No tranche found for "${id}".` }} onRetry={lineQuery.refetch} />
      </>
    );
  }

  const view = toInflowView(row, asAt);
  const { status, expected, received, fy } = view;
  const outstanding = expected - received;
  const receipts = row.receipts || [];
  const fc = row.foreign;
  const ink = STATUS_INK[status];
  const share = expected > 0 ? Math.round((received / expected) * 100) : 0;
  const late = view.daysLate;

  // The other tranches of the same fund, in date order; and the fund's totals.
  const fundRows = row.fundProfileId != null ? nav.all.filter((x) => String(x.fundProfileId) === String(row.fundProfileId)).map((x) => toInflowView(x, asAt)) : [];
  const fundExpected = fundRows.reduce((s, x) => s + x.expected, 0);
  const fundReceived = fundRows.reduce((s, x) => s + x.received, 0);
  const trancheNo = fundRows.findIndex((x) => x.id === row.id) + 1;

  // Export: a printable tranche sheet (PDF), an Excel workbook, or the receipts as CSV.
  const fileBase = `${row.trancheCode || `tranche-${row.id}`}-${asAt.toLocaleDateString('en-CA')}`;
  const exportAs = (kind) => {
    setExportAnchor(null);
    setExportNote(null);
    if (kind === 'pdf') {
      if (!printHtml(trancheSheetHtml(view, { printedBy: user?.name, printedAt: asAt }))) {
        setExportNote('Your browser blocked the new window — allow pop-ups for this site and try again.');
      }
    } else if (kind === 'xlsx') {
      downloadXlsx(`${fileBase}.xlsx`, trancheWorkbook(view));
    } else {
      downloadCsv(`${fileBase}-receipts.csv`, inflowReceiptsCsv([view]));
    }
  };
  const addReceipt = () => navigate('/receipt-vouchers/new');
  const canAdd = outstanding > 0;

  // One line on where the tranche stands.
  const headline =
    status === RECEIPT_STATUS.RECEIVED
      ? outstanding < 0
        ? `Fully received, ${formatInrExact(-outstanding)} more than expected`
        : `Fully received${row.actualDate ? ` on ${formatDate(row.actualDate)}` : ''}`
      : late
        ? `${formatInrExact(outstanding)} is ${late} ${late === 1 ? 'day' : 'days'} late`
        : `${formatInrExact(outstanding)} due on ${formatDate(row.expectedDate)}`;
  const scale = Math.max(expected, received, 1);

  const navBtnSx = { border: '1px solid', borderColor: 'divider', borderRadius: 1.5, width: 30, height: 30 };

  return (
    <Box sx={{ maxWidth: 1400 }}>
      {/* Back, and stepping through tranches. */}
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0, fontSize: 13, color: 'text.secondary' }}>
          <Button startIcon={<ArrowBackIcon />} size="small" sx={{ color: 'text.secondary', ml: -1 }} onClick={() => navigate('/inflow-budget')}>
            Inflow budget
          </Button>
          {row.fundProfileId ? (
            <>
              <ChevronRightIcon sx={{ fontSize: 16 }} />
              <Link component={RouterLink} to={`/funding/${row.fundProfileId}`} underline="hover" color="inherit" sx={{ fontFamily: 'monospace', fontSize: 13 }}>
                {row.profileCode || `Funding #${row.fundProfileId}`}
              </Link>
            </>
          ) : null}
        </Stack>
        {nav.at >= 0 ? (
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary', ...MONEY_SX }}>{nav.at + 1} of {nav.all.length}</Typography>
            <Tooltip title={nav.prev ? `Earlier tranche (←): ${nav.prev.trancheCode || nav.prev.id}` : ''}>
              <span>
                <IconButton size="small" aria-label="Earlier tranche" disabled={!nav.prev} onClick={() => navigate(`/inflow-budget/${nav.prev.id}`)} sx={navBtnSx}>
                  <ChevronLeftIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={nav.next ? `Later tranche (→): ${nav.next.trancheCode || nav.next.id}` : ''}>
              <span>
                <IconButton size="small" aria-label="Later tranche" disabled={!nav.next} onClick={() => navigate(`/inflow-budget/${nav.next.id}`)} sx={navBtnSx}>
                  <ChevronRightIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        ) : null}
      </Stack>

      {/* Title row. */}
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'flex-start' }} gap={2} sx={{ mb: 2.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            <Typography component="h1" sx={{ fontSize: { xs: 22, md: 26 }, fontWeight: 700, lineHeight: 1.2 }}>{row.line}</Typography>
            <StatusChip label={status} tone={toneOf(status)} />
          </Stack>
          <Typography sx={{ mt: 0.5, fontSize: 13, color: 'text.secondary', display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <Box component="span" sx={{ fontFamily: 'monospace', color: 'text.primary', fontWeight: 600 }}>{row.trancheCode || row.id}</Box>
            {fy ? <span>· FY {fy}</span> : null}
            <span>·</span>
            <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{row.donor || '—'}</Box>
            <span>·</span>
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <Box component="span" sx={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', bgcolor: SOURCE_COLOR[row.fundingSource] || 'var(--muted)' }} />
              {FUNDING_SOURCE_TYPE[row.fundingSource] || row.fundingSource}
            </Box>
            <span>·</span>
            <Tooltip title={BOOK[row.book] || ''}><span>{row.book} book</span></Tooltip>
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, flexShrink: 0 }}>
          <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={(e) => setExportAnchor(e.currentTarget)} aria-haspopup="menu">
            Export
          </Button>
          <Menu anchorEl={exportAnchor} open={Boolean(exportAnchor)} onClose={() => setExportAnchor(null)}>
            <MenuItem onClick={() => exportAs('pdf')}>
              <ListItemIcon><PictureAsPdfOutlinedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary="Tranche sheet (PDF)" secondary="A4 page — figures, tranche and FX details, receipts, sign-off" />
            </MenuItem>
            <MenuItem onClick={() => exportAs('xlsx')}>
              <ListItemIcon><GridOnOutlinedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary="Excel workbook (.xlsx)" secondary="Summary with live formulas, receipts with a total" />
            </MenuItem>
            <MenuItem onClick={() => exportAs('csv')} disabled={!receipts.length}>
              <ListItemIcon><DescriptionOutlinedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary={`Receipts (CSV) · ${receipts.length}`} secondary="One row per receipt — date, UTR, amount" />
            </MenuItem>
          </Menu>
          {row.fundProfileId ? (
            <Button variant="outlined" endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />} onClick={() => navigate(`/funding/${row.fundProfileId}`)}>
              Funding record
            </Button>
          ) : null}
          {canAdd ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={addReceipt}>
              New receipt
            </Button>
          ) : null}
        </Stack>
      </Stack>

      {exportNote ? (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setExportNote(null)}>{exportNote}</Alert>
      ) : null}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 340px' }, alignItems: 'start' }}>
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {/* Hero: where the money stands, a collection bar and the dates. */}
          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', position: 'relative' }}>
            <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, bgcolor: ink }} />
            <Box sx={{ px: 2.75, pt: 2.25, pb: 2 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 700, color: ink, lineHeight: 1.3 }}>{headline}</Typography>
              {outstanding > 0 ? (
                <Typography sx={{ fontSize: 12.5, color: 'text.secondary', fontStyle: 'italic', mt: 0.25 }}>{amountInWords(outstanding)} still to come</Typography>
              ) : null}

              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 2, mt: 2 }}>
                <Figure
                  label="Expected"
                  value={formatInrExact(expected)}
                  note={fc?.expectedForeignAmount != null ? formatForeign(fc.currency, fc.expectedForeignAmount) : `due ${formatDate(row.expectedDate)}`}
                />
                <Figure
                  label="Received"
                  value={formatInrExact(received)}
                  color={received ? 'success.main' : undefined}
                  note={receipts.length ? `${plural(receipts.length, 'instalment')} · last ${formatDate(row.actualDate)}` : 'nothing yet'}
                />
                <Figure
                  label={outstanding < 0 ? 'Received extra' : 'Outstanding'}
                  value={outstanding === 0 ? '—' : formatInrExact(Math.abs(outstanding))}
                  color={outstanding > 0 ? ink : undefined}
                  note={outstanding > 0 ? 'still to come from the donor' : outstanding < 0 ? 'more than expected' : 'fully received'}
                />
              </Box>

              <Stack direction="row" justifyContent="space-between" sx={{ mt: 2, mb: 0.5 }}>
                <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Collected</Typography>
                <Typography sx={{ ...MONEY_SX, fontSize: 12, fontWeight: 700, color: share >= 100 ? 'success.main' : 'text.primary' }}>{share}%</Typography>
              </Stack>
              <Tooltip title={`${formatInrExact(received)} of ${formatInrExact(expected)}`} arrow>
                <Box sx={{ position: 'relative', height: 10, borderRadius: 5, bgcolor: 'var(--line2)', overflow: 'hidden' }}>
                  <Box sx={{ height: '100%', width: `${Math.min(100, (received / scale) * 100)}%`, bgcolor: 'var(--ok)', borderRadius: 5, transition: 'width .3s ease' }} />
                  {received > expected ? <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: `${(expected / scale) * 100}%`, width: 2, bgcolor: 'background.paper' }} /> : null}
                </Box>
              </Tooltip>
            </Box>
            {row.expectedDate ? (
              <Box sx={{ px: 2.75, pt: 1.75, pb: 1, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'var(--card2)' }}>
                <DueTimeline expectedDate={row.expectedDate} receipts={receipts} asAt={asAt} owed={outstanding > 0} lateInk={ink} daysLate={late} />
              </Box>
            ) : null}
          </Paper>

          <Card
            title={`Receipts${receipts.length ? ` · ${receipts.length}` : ''}`}
            aside={
              <Button size="small" onClick={() => navigate('/receipt-vouchers')} sx={{ color: 'text.secondary', my: -0.5 }}>
                All receipts
              </Button>
            }
          >
            <ReceiptList receipts={receipts} onOpen={(r) => navigate(`/receipt-vouchers/${r.voucherId}`)} onAdd={addReceipt} canAdd={canAdd} />
          </Card>
        </Stack>

        {/* Side rail: the fund's tranches, FX, details. */}
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {fundRows.length ? (
            <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
              <Box sx={{ px: 2.25, pt: 2, pb: 1.25 }}>
                <Typography component="h2" sx={SMALL_CAPS}>This fund&apos;s tranches</Typography>
                <Typography sx={{ ...MONEY_SX, fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>
                  {trancheNo > 0 ? `Tranche ${trancheNo} of ${fundRows.length} · ` : ''}
                  {formatInrExact(fundReceived)} of {formatInrExact(fundExpected)} received
                </Typography>
                <Box sx={{ display: 'flex', gap: '2px', height: 6, mt: 1, borderRadius: 1, overflow: 'hidden' }}>
                  {fundRows.map((x) => (
                    <Box key={x.id} sx={{ flex: `${Math.max(x.expected, 1)} 1 0`, bgcolor: 'var(--line2)', position: 'relative' }}>
                      <Box sx={{ position: 'absolute', inset: 0, right: 'auto', width: `${Math.min(100, x.expected ? (x.received / x.expected) * 100 : 0)}%`, bgcolor: 'var(--ok)' }} />
                    </Box>
                  ))}
                </Box>
              </Box>
              {fundRows.map((x, i) => {
                const current = x.id === row.id;
                return (
                  <ButtonBase
                    key={x.id}
                    disabled={current}
                    onClick={() => navigate(`/inflow-budget/${x.id}`)}
                    aria-current={current ? 'page' : undefined}
                    sx={{
                      display: 'flex',
                      width: '100%',
                      gap: 1.25,
                      px: 2.25,
                      py: 1,
                      textAlign: 'left',
                      borderTop: '1px solid',
                      borderColor: 'divider',
                      bgcolor: current ? 'action.selected' : 'transparent',
                      '&:hover': { bgcolor: 'action.hover' },
                      '&.Mui-disabled': { opacity: 1 },
                    }}
                  >
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STATUS_INK[x.status], flexShrink: 0 }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: current ? 700 : 600 }}>
                        T{i + 1} · {formatDate(x.expectedDate)}
                      </Typography>
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                        {x.status}
                        {current ? ' · this one' : ''}
                      </Typography>
                    </Box>
                    <Typography sx={{ ...MONEY_SX, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{formatInrExact(x.expected)}</Typography>
                    {current ? <Box sx={{ width: 18 }} /> : <ChevronRightIcon sx={{ fontSize: 18, color: 'text.disabled' }} />}
                  </ButtonBase>
                );
              })}
            </Paper>
          ) : null}

          {row.book === 'FC' ? <ForeignContribution row={row} outstanding={outstanding} /> : null}

          <Card title="Details">
            <FactRow label="Tranche">
              <Box component="span" sx={{ fontFamily: 'monospace' }}>{row.trancheCode || row.id}</Box>
            </FactRow>
            {row.fundProfileId ? (
              <FactRow label="Funding record">
                <Link component={RouterLink} to={`/funding/${row.fundProfileId}`} underline="hover" sx={{ fontFamily: 'monospace' }}>
                  {row.profileCode || `#${row.fundProfileId}`}
                </Link>
              </FactRow>
            ) : null}
            <FactRow label="Donor">{row.donor || '—'}</FactRow>
            <FactRow label="Funding source">{FUNDING_SOURCE_TYPE[row.fundingSource] || row.fundingSource}</FactRow>
            <FactRow label="Book">{row.book} · {BOOK[row.book] || ''}</FactRow>
            <FactRow label="Expected date">{formatDate(row.expectedDate)}</FactRow>
          </Card>
        </Stack>
      </Box>
    </Box>
  );
}
