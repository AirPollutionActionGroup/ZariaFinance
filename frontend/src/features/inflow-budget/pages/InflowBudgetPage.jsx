import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Chip,
  IconButton,
  Divider,
  FormControl,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Stack,
  TableCell,
  TableFooter,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import GridOnOutlinedIcon from '@mui/icons-material/GridOnOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useNavigate } from 'react-router-dom';
import { downloadCsv } from '../../../lib/export/csv.js';
import { inflowReceiptsCsv, inflowTranchesCsv } from '../lib/inflowExport.js';
import { DataTable, SearchField, StatusChip } from '../../../shared/components/index.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { BOOK } from '../../../shared/constants/book.js';
import { QUARTERS } from '../../budget/constants.js';
import { financialYearOf } from '../../budget/lib/financialYear.js';
import { useInflowBudgetLines } from '../hooks/useInflowBudget.js';
import { quarterOf, toInflowView, trancheParts } from '../lib/inflowView.js';
import { InflowSummary, SEGMENT_COLOR } from '../components/InflowSummary.jsx';
import { printHtml, scheduleSheetHtml, scheduleWorkbook } from '../lib/inflowSheet.js';
import { downloadXlsx } from '../../../lib/export/xlsx.js';
import { useAuth } from '../../../core/auth/index.js';
import { FUNDING_SOURCE_TYPE, OVERDUE_THRESHOLD_DAYS, RECEIPT_STATUS, RECEIPT_STATUS_TONE } from '../constants.js';

const MONEY_SX = { fontVariantNumeric: 'tabular-nums' };
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const sumOf = (list, pick) => list.reduce((s, r) => s + pick(r), 0);

/** Status code (RECEIVED…) for a status label ("Received"…) — the tone map is keyed by code. */
const STATUS_CODE = Object.fromEntries(Object.entries(RECEIPT_STATUS).map(([code, label]) => [label, code]));
const toneOf = (label) => RECEIPT_STATUS_TONE[STATUS_CODE[label]];

/** Funding source as a coloured dot (restricted money stands out). */
const SOURCE_COLOR = { RESTRICTED: 'var(--warn)', UNRESTRICTED: 'var(--muted)', CORPUS: 'var(--info)' };

/** Status tabs, most urgent first. */
const STATUS_TABS = [
  { code: 'All', label: 'All' },
  { code: RECEIPT_STATUS.OVERDUE, label: 'Overdue', color: SEGMENT_COLOR.overdue, hint: `${OVERDUE_THRESHOLD_DAYS}+ days past the expected date` },
  { code: RECEIPT_STATUS.PENDING, label: 'Pending', color: SEGMENT_COLOR.pending, hint: `1–${OVERDUE_THRESHOLD_DAYS} days past the expected date` },
  { code: RECEIPT_STATUS.PARTIAL, label: 'Part received', color: SEGMENT_COLOR.partial, hint: 'Some of the expected amount has come in' },
  { code: RECEIPT_STATUS.DUE, label: 'Due', color: SEGMENT_COLOR.due, hint: 'Expected date not reached yet' },
  { code: RECEIPT_STATUS.RECEIVED, label: 'Received', color: SEGMENT_COLOR.received, hint: 'The expected amount has come in' },
];


/** Segmented tabs with a count (and optional coloured dot) per tab. */
function Tabs({ label, items, value, onChange }) {
  return (
    <Box
      role="tablist"
      aria-label={label}
      sx={{
        display: 'inline-flex',
        p: 0.5,
        gap: 0.25,
        borderRadius: 2,
        bgcolor: 'var(--card2)',
        border: '1px solid',
        borderColor: 'divider',
        overflowX: 'auto',
        maxWidth: '100%',
      }}
    >
      {items.map((item) => {
        const selected = value === item.code;
        return (
          // describeChild: the hint describes the tab; the tab's own text stays its accessible name.
          <Tooltip key={item.code} title={item.hint || ''} disableHoverListener={!item.hint} describeChild>
            <Box
              component="button"
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(item.code)}
              sx={{
                font: 'inherit',
                border: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.5,
                py: 0.6,
                borderRadius: 1.5,
                fontSize: 13,
                fontWeight: selected ? 700 : 500,
                whiteSpace: 'nowrap',
                color: selected ? 'text.primary' : 'text.secondary',
                bgcolor: selected ? 'background.paper' : 'transparent',
                boxShadow: selected ? 'var(--shadow)' : 'none',
                '&:hover': { color: 'text.primary' },
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 },
              }}
            >
              {item.color ? <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: item.color }} /> : null}
              {item.label}
              {item.count != null ? (
                <Box component="span" sx={{ ...MONEY_SX, fontSize: 11.5, color: 'text.secondary', fontWeight: 500 }}>
                  {item.count}
                </Box>
              ) : null}
            </Box>
          </Tooltip>
        );
      })}
    </Box>
  );
}

/** A left edge on each row, coloured by how urgent its money is. */
const STATUS_EDGE = {
  [RECEIPT_STATUS.OVERDUE]: SEGMENT_COLOR.overdue,
  [RECEIPT_STATUS.PENDING]: SEGMENT_COLOR.pending,
  [RECEIPT_STATUS.PARTIAL]: SEGMENT_COLOR.partial,
  [RECEIPT_STATUS.DUE]: 'var(--muted)',
  [RECEIPT_STATUS.RECEIVED]: SEGMENT_COLOR.received,
};

/** Props that make a span act as a button inside a clickable row (it can still shorten with "…"). */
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

/**
 * ‹ FY 2026-27 › — step a year back or forward; the label opens every year (and "All years").
 * Years are oldest → newest; "All" sits outside the steps.
 */
function YearSwitcher({ value, options, current, onChange }) {
  const [anchor, setAnchor] = useState(null);
  const at = options.indexOf(value);
  const older = at > 0 ? options[at - 1] : null;
  const newer = at >= 0 && at < options.length - 1 ? options[at + 1] : null;
  const stepSx = { width: 32, height: 36, borderRadius: 0, color: 'text.secondary', '&:hover': { color: 'text.primary' } };
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'stretch', height: 36, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', overflow: 'hidden' }}>
      <Tooltip title={older ? `FY ${older}` : ''}>
        <span>
          <IconButton aria-label="Earlier year" disabled={!older} onClick={() => onChange(older)} sx={stepSx}>
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <ButtonBase
        aria-label="Financial year"
        aria-haspopup="menu"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ px: 1.25, gap: 0.75, fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap', borderLeft: '1px solid', borderRight: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}
      >
        {value === 'All' ? 'All years' : `FY ${value}`}
        {value === current ? (
          <Box component="span" sx={{ fontSize: 10.5, fontWeight: 700, px: 0.75, py: 0.1, borderRadius: 1, bgcolor: 'var(--ok-bg)', color: 'var(--ok)' }}>Current</Box>
        ) : null}
        <ExpandMoreIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
      </ButtonBase>
      <Tooltip title={newer ? `FY ${newer}` : ''}>
        <span>
          <IconButton aria-label="Later year" disabled={!newer} onClick={() => onChange(newer)} sx={stepSx}>
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {[...options].reverse().map((label) => (
          <MenuItem key={label} selected={label === value} onClick={() => { onChange(label); setAnchor(null); }} sx={{ fontSize: 13.5, gap: 1 }}>
            FY {label}
            {label === current ? <Box component="span" sx={{ fontSize: 11, color: 'text.secondary' }}>current</Box> : null}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem selected={value === 'All'} onClick={() => { onChange('All'); setAnchor(null); }} sx={{ fontSize: 13.5 }}>All years</MenuItem>
      </Menu>
    </Box>
  );
}

function ActiveFilter({ label, onClear }) {
  return <Chip size="small" label={label} onDelete={onClear} deleteIcon={<CloseIcon />} sx={{ borderRadius: 1.5, height: 24, fontSize: 12, fontWeight: 500 }} />;
}

/** Inflow schedule — /inflow-budget. One row per grant tranche; receipts are recorded on the row. */
export function InflowBudgetPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const linesQuery = useInflowBudgetLines();
  const rows = useMemo(() => linesQuery.data || [], [linesQuery.data]);
  const asAt = useMemo(() => new Date(), []);

  const allRows = useMemo(() => rows.map((row) => toInflowView(row, asAt)), [rows, asAt]);

  // Year: the current FY when it has tranches, else all years. Years come from the tranches' expected dates.
  const fyOptions = useMemo(() => [...new Set(allRows.map((r) => r.fy).filter(Boolean))].sort(), [allRows]);
  const currentFy = financialYearOf(asAt);
  const [fyChoice, setFyChoice] = useState(null);
  const fy = fyChoice ?? (fyOptions.includes(currentFy) ? currentFy : 'All');
  // Each fund's tranches (all years) in date order, for the tranche stepper.
  const fundTranches = useMemo(() => {
    const m = new Map();
    for (const r of allRows) {
      if (r.fundProfileId == null) continue;
      const key = String(r.fundProfileId);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(r);
    }
    for (const list of m.values()) list.sort((a, b) => (a.expectedDate || '').localeCompare(b.expectedDate || '') || String(a.trancheCode).localeCompare(String(b.trancheCode)));
    return m;
  }, [allRows]);
  const yearRows = useMemo(() => allRows.filter((r) => fy === 'All' || r.fy === fy), [allRows, fy]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [quarterFilter, setQuarterFilter] = useState('All');
  const [bookFilter, setBookFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [donorFilter, setDonorFilter] = useState('All'); // a donor's name
  const [fundFilter, setFundFilter] = useState('All'); // a fund profile id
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

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearRows.filter((row) => {
      const matchesSearch =
        !q || [row.trancheCode, row.profileCode, row.line, row.donor, String(row.id)].some((t) => (t || '').toLowerCase().includes(q));
      return (
        matchesSearch &&
        (statusFilter === 'All' || row.status === statusFilter) &&
        (quarterFilter === 'All' || row.quarter === quarterFilter) &&
        (bookFilter === 'All' || row.book === bookFilter) &&
        (sourceFilter === 'All' || row.fundingSource === sourceFilter) &&
        (donorFilter === 'All' || (row.donor || '—') === donorFilter) &&
        (fundFilter === 'All' || String(row.fundProfileId) === fundFilter)
      );
    });
  }, [yearRows, searchQuery, statusFilter, quarterFilter, bookFilter, sourceFilter, donorFilter, fundFilter]);

  const filtersActive =
    Boolean(searchQuery.trim()) || statusFilter !== 'All' || quarterFilter !== 'All' || bookFilter !== 'All' || sourceFilter !== 'All' || donorFilter !== 'All' || fundFilter !== 'All';
  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setQuarterFilter('All');
    setBookFilter('All');
    setSourceFilter('All');
    setDonorFilter('All');
    setFundFilter('All');
    setSearchKey((k) => k + 1);
  };

  const statusTabs = STATUS_TABS.map((t) => ({
    ...t,
    count: t.code === 'All' ? yearRows.length : yearRows.filter((r) => r.status === t.code).length,
  }));
  const bookTabs = [{ code: 'All', label: 'All books' }, ...Object.entries(BOOK).map(([code, label]) => ({ code, label: code, hint: label }))];
  const currentQuarter = fy === currentFy ? quarterOf(asAt) : null;
  const quarterLabel = (key) => QUARTERS.find((q) => q.key === key)?.label || key;

  const columns = [
    {
      key: 'tranche',
      header: 'Tranche',
      sortValue: (row) => row.trancheCode || row.id,
      render: (row) => {
        const { subject } = trancheParts(row);
        const fundKey = row.fundProfileId != null ? String(row.fundProfileId) : null;
        const siblings = (fundKey && fundTranches.get(fundKey)) || [row];
        const at = siblings.findIndex((x) => x.id === row.id);
        // Without a programme the line names the donor; say so rather than repeat the donor column.
        const general = !subject || subject === row.donor;
        const fundOn = fundFilter === fundKey;
        return (
          <Box sx={{ minWidth: 190, maxWidth: 270 }}>
            <Typography
              variant="body2"
              title={general ? `General grant from ${row.donor} (no programme)` : subject}
              sx={{ fontWeight: 700, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {general ? 'General grant' : subject}
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, whiteSpace: 'nowrap' }}>
              {/* The fund's tranches as a stepper: this one in its status colour. Hover lists them; click shows only this fund. */}
              <Tooltip
                arrow
                placement="bottom-start"
                title={
                  <Box sx={{ py: 0.25 }}>
                    <Box sx={{ fontWeight: 700, mb: 0.5 }}>{row.profileCode || 'Fund'} · {siblings.length} {siblings.length === 1 ? 'tranche' : 'tranches'}</Box>
                    {siblings.map((x, i) => (
                      <Box key={x.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontWeight: x.id === row.id ? 700 : 400, opacity: x.id === row.id ? 1 : 0.85 }}>
                        <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: STATUS_EDGE[x.status] || 'var(--muted)' }} />
                        T{i + 1} · {formatDate(x.expectedDate)} · {formatInrExact(x.expected)} · {x.status}
                      </Box>
                    ))}
                    {fundKey ? <Box sx={{ mt: 0.5, opacity: 0.75 }}>{fundOn ? 'Click to show every fund' : 'Click to show only this fund'}</Box> : null}
                  </Box>
                }
              >
                <Box
                  {...(fundKey ? inlineButton(() => setFundFilter(fundOn ? 'All' : fundKey)) : {})}
                  aria-label={`Tranche ${at + 1} of ${siblings.length}${fundKey ? ` — ${fundOn ? 'show every fund' : 'show only this fund'}` : ''}`}
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.6,
                    px: 0.6,
                    py: 0.25,
                    mx: -0.6,
                    borderRadius: 1,
                    cursor: fundKey ? 'pointer' : 'default',
                    bgcolor: fundOn ? 'action.selected' : 'transparent',
                    '&:hover': fundKey ? { bgcolor: 'action.hover' } : {},
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
                  }}
                >
                  <Box sx={{ display: 'flex', gap: '2px' }}>
                    {siblings.slice(0, 6).map((x) => (
                      <Box
                        key={x.id}
                        sx={{
                          width: siblings.length > 4 ? 7 : 11,
                          height: 5,
                          borderRadius: 0.5,
                          bgcolor: x.id === row.id ? STATUS_EDGE[x.status] || 'var(--muted)' : 'var(--line2)',
                        }}
                      />
                    ))}
                  </Box>
                  <Box component="span" sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', ...MONEY_SX }}>
                    T{at + 1}/{siblings.length}
                  </Box>
                </Box>
              </Tooltip>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: 'monospace', fontSize: 11 }}>{row.trancheCode || row.id}</Typography>
              <Tooltip title={BOOK[row.book] || ''} describeChild>
                <Box component="span" sx={{ fontSize: 10, fontWeight: 700, px: 0.5, borderRadius: 0.75, border: '1px solid', borderColor: 'divider', color: row.book === 'FC' ? 'text.primary' : 'text.secondary' }}>{row.book}</Box>
              </Tooltip>
            </Stack>
          </Box>
        );
      },
    },
    {
      key: 'donor',
      header: 'Donor · source',
      sortValue: (row) => row.donor,
      render: (row) => (
        <Box sx={{ minWidth: 140, maxWidth: 190 }}>
          {row.donor ? (
            <Typography
              variant="body2"
              {...inlineButton(() => setDonorFilter(donorFilter === row.donor ? 'All' : row.donor))}
              title={`Show only ${row.donor}'s tranches`}
              sx={{
                display: 'block',
                fontWeight: 600,
                lineHeight: 1.35,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                '&:hover': { textDecoration: 'underline' },
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', borderRadius: 0.5 },
              }}
            >
              {row.donor}
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>—</Typography>
          )}
          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.25 }}>
            <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: SOURCE_COLOR[row.fundingSource] || 'var(--muted)' }} />
            <Typography variant="caption" color="text.secondary">{FUNDING_SOURCE_TYPE[row.fundingSource] || row.fundingSource}</Typography>
          </Stack>
        </Box>
      ),
    },
    {
      key: 'expectedDate',
      header: 'Expected',
      sortValue: (row) => row.expectedDate,
      render: (row) => {
        const q = QUARTERS.find((x) => x.key === row.quarter);
        const received = row.status === RECEIPT_STATUS.RECEIVED;
        const lateColor = row.status === RECEIPT_STATUS.OVERDUE ? 'error.main' : row.status === RECEIPT_STATUS.PENDING ? 'warning.main' : 'text.secondary';
        return (
          <Box sx={{ whiteSpace: 'nowrap' }}>
            <Typography variant="body2" sx={{ lineHeight: 1.35 }}>
              {q ? <Box component="span" sx={{ fontWeight: 700 }}>{q.label} · </Box> : null}
              {formatDate(row.expectedDate)}
            </Typography>
            <Typography variant="caption" sx={{ color: received ? 'success.main' : lateColor }}>
              {received
                ? `Received ${formatDate(row.actualDate)}`
                : row.daysLate
                  ? `${row.daysLate} ${row.daysLate === 1 ? 'day' : 'days'} late`
                  : 'On track'}
            </Typography>
          </Box>
        );
      },
    },
    {
      key: 'expected',
      header: 'Expected',
      align: 'right',
      sortValue: (row) => row.expected,
      render: (row) => <Box sx={{ ...MONEY_SX, fontWeight: 600 }}>{formatInrExact(row.expected)}</Box>,
    },
    {
      key: 'received',
      header: 'Received',
      align: 'right',
      sortValue: (row) => row.received,
      // Amount and a bar for how much of the tranche has come in (can exceed 100%).
      render: (row) => {
        const share = pct(row.received, row.expected);
        return (
          <Box sx={{ minWidth: 84, ml: 'auto' }}>
            <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: row.received ? 600 : 400, color: row.received ? 'success.main' : 'text.disabled' }}>
              {row.received ? formatInrExact(row.received) : '—'}
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="flex-end">
              <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'var(--line2)', overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${Math.min(100, share)}%`, bgcolor: 'var(--ok)' }} />
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ ...MONEY_SX, width: 32, textAlign: 'right' }}>{share}%</Typography>
            </Stack>
          </Box>
        );
      },
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      sortValue: (row) => row.outstanding,
      render: (row) => (
        <Box sx={{ ...MONEY_SX, color: row.outstanding ? 'text.primary' : 'text.secondary', fontWeight: row.outstanding ? 600 : 400 }}>
          {row.outstanding ? formatInrExact(row.outstanding) : '—'}
        </Box>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) => [RECEIPT_STATUS.OVERDUE, RECEIPT_STATUS.PENDING, RECEIPT_STATUS.PARTIAL, RECEIPT_STATUS.DUE, RECEIPT_STATUS.RECEIVED].indexOf(row.status),
      render: (row) => <StatusChip label={row.status} tone={toneOf(row.status)} />,
    },
    {
      key: 'open',
      header: '',
      align: 'right',
      render: () => <ChevronRightIcon className="row-open" sx={{ fontSize: 18, mx: -1, color: 'text.disabled', display: 'block', ml: 'auto' }} />,
    },
  ];

  const footer =
    filteredRows.length > 0 ? (
      <TableFooter>
        <TableRow sx={{ '& td': { borderBottom: 'none', bgcolor: 'var(--card2)', color: 'text.primary', fontSize: 13 } }}>
          <TableCell colSpan={3} sx={{ fontWeight: 600 }}>
            Total · {filteredRows.length} {filteredRows.length === 1 ? 'tranche' : 'tranches'}
            {filtersActive ? (
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                (filtered from {yearRows.length})
              </Typography>
            ) : null}
          </TableCell>
          <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 700 }}>{formatInrExact(sumOf(filteredRows, (r) => r.expected))}</TableCell>
          <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 700 }}>{formatInrExact(sumOf(filteredRows, (r) => r.received))}</TableCell>
          <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 700 }}>{formatInrExact(sumOf(filteredRows, (r) => r.outstanding))}</TableCell>
          <TableCell colSpan={2} />
        </TableRow>
      </TableFooter>
    ) : null;

  const fyLabel = fy === 'All' ? 'all years' : `FY ${fy}`;

  // Export what's shown (year + filters): one row per tranche, or one row per receipt.
  const [exportAnchor, setExportAnchor] = useState(null);
  const fileTag = `${fy === 'All' ? 'all-years' : `fy-${fy}`}-${asAt.toLocaleDateString('en-CA')}`;
  const [exportNote, setExportNote] = useState(null);
  const exportAs = (kind) => {
    setExportAnchor(null);
    setExportNote(null);
    const sheetFy = fy === 'All' ? 'All years' : `FY ${fy}`;
    if (kind === 'pdf') {
      const filterNote = filtersActive ? `filtered: ${filteredRows.length} of ${yearRows.length} tranches` : '';
      if (!printHtml(scheduleSheetHtml(filteredRows, { fyLabel: sheetFy, filterNote, printedBy: user?.name, printedAt: asAt }))) {
        setExportNote('Your browser blocked the new window — allow pop-ups for this site and try again.');
      }
    } else if (kind === 'xlsx') {
      downloadXlsx(`inflow-schedule-${fileTag}.xlsx`, scheduleWorkbook(filteredRows, { fyLabel: sheetFy, asAt }));
    } else if (kind === 'receipts') {
      downloadCsv(`inflow-receipts-${fileTag}.csv`, inflowReceiptsCsv(filteredRows));
    } else {
      downloadCsv(`inflow-tranches-${fileTag}.csv`, inflowTranchesCsv(filteredRows));
    }
  };
  const receiptCount = filteredRows.reduce((n, r) => n + (r.receipts || []).length, 0);

  const chips = [
    statusFilter !== 'All' && { key: 'status', label: `Status: ${statusFilter}`, clear: () => setStatusFilter('All') },
    quarterFilter !== 'All' && { key: 'quarter', label: `Quarter: ${quarterLabel(quarterFilter)}`, clear: () => setQuarterFilter('All') },
    fundFilter !== 'All' && { key: 'fund', label: `Fund: ${fundTranches.get(fundFilter)?.[0]?.profileCode || fundFilter}`, clear: () => setFundFilter('All') },
    donorFilter !== 'All' && { key: 'donor', label: `Donor: ${donorFilter}`, clear: () => setDonorFilter('All') },
    sourceFilter !== 'All' && { key: 'source', label: `Source: ${FUNDING_SOURCE_TYPE[sourceFilter] || sourceFilter}`, clear: () => setSourceFilter('All') },
    bookFilter !== 'All' && { key: 'book', label: `Book: ${bookFilter}`, clear: () => setBookFilter('All') },
    searchQuery.trim() && { key: 'search', label: `Search: “${searchQuery.trim()}”`, clear: () => { setSearchQuery(''); setSearchKey((k) => k + 1); } },
  ].filter(Boolean);

  return (
    <Box sx={{ maxWidth: 1400 }}>
      {/* Header: title and count; the year and export on the right. */}
      <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ md: 'center' }} justifyContent="space-between" gap={1.5} sx={{ mb: 2.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={1.25}>
            <Typography component="h1" sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 700, lineHeight: 1.15 }}>Inflow budget</Typography>
            <Box component="span" sx={{ ...MONEY_SX, fontSize: 12, fontWeight: 700, px: 1, py: 0.3, borderRadius: 5, bgcolor: 'action.selected', color: 'text.secondary', whiteSpace: 'nowrap' }}>
              {yearRows.length} {yearRows.length === 1 ? 'tranche' : 'tranches'}
            </Box>
          </Stack>
          <Typography sx={{ fontSize: 13.5, color: 'text.secondary', mt: 0.5 }}>
            What each grant tranche should bring in, and what has come — as at {formatDate(asAt)}.
          </Typography>
        </Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
            <YearSwitcher value={fy} options={fyOptions} current={currentFy} onChange={setFyChoice} />
            <Button
              variant="outlined"
              startIcon={<FileDownloadOutlinedIcon />}
              onClick={(e) => setExportAnchor(e.currentTarget)}
              disabled={!filteredRows.length}
              aria-haspopup="menu"
              sx={{ whiteSpace: 'nowrap', height: 36 }}
            >
              Export {filteredRows.length}
            </Button>
            <Menu anchorEl={exportAnchor} open={Boolean(exportAnchor)} onClose={() => setExportAnchor(null)}>
              <MenuItem onClick={() => exportAs('pdf')}>
                <ListItemIcon><PictureAsPdfOutlinedIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary="Schedule report (PDF)" secondary="Landscape A4 — key figures, by quarter and status, every tranche" />
              </MenuItem>
              <MenuItem onClick={() => exportAs('xlsx')}>
                <ListItemIcon><GridOnOutlinedIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary="Excel workbook (.xlsx)" secondary="Summary dashboard, tranches with formulas and filters, receipts" />
              </MenuItem>
              <Divider />
              <MenuItem onClick={() => exportAs('tranches')}>
                <ListItemIcon><DescriptionOutlinedIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary="Tranches (CSV)" secondary="One row per tranche — expected, received, outstanding, status, FX" />
              </MenuItem>
              <MenuItem onClick={() => exportAs('receipts')} disabled={!receiptCount}>
                <ListItemIcon><DescriptionOutlinedIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary={`Receipts (CSV) · ${receiptCount}`} secondary="One row per receipt — date, UTR, amount" />
              </MenuItem>
            </Menu>
          </Stack>
      </Stack>

      {yearRows.length ? (
        <InflowSummary
          rows={yearRows}
          fyLabel={fyLabel}
          statusFilter={statusFilter}
          onStatus={setStatusFilter}
          quarterFilter={quarterFilter}
          onQuarter={setQuarterFilter}
          donorFilter={donorFilter}
          onDonor={setDonorFilter}
          currentQuarter={currentQuarter}
        />
      ) : null}

      {/* Row 1: status and book. Row 2: search, source, and what is filtered. */}
      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.5} alignItems={{ lg: 'center' }} justifyContent="space-between" sx={{ mb: 1.25 }}>
        <Tabs label="Filter by status" items={statusTabs} value={statusFilter} onChange={setStatusFilter} />
        <Tabs label="Filter by book" items={bookTabs} value={bookFilter} onChange={setBookFilter} />
      </Stack>
      <Stack
        direction="row"
        sx={{ mb: 1.5, gap: 1, alignItems: 'center', flexWrap: 'wrap', '& .MuiInputBase-root': { height: 36, fontSize: 13 } }}
      >
        <Box sx={{ flex: { xs: '1 1 100%', sm: '0 1 340px' } }}>
          <SearchField
            key={searchKey}
            inputRef={searchRef}
            ariaLabel="Search tranches"
            placeholder="Search tranche, donor or code…"
            value={searchQuery}
            onChange={setSearchQuery}
            endAdornment={
              <Box component="kbd" sx={{ fontSize: 11, fontFamily: 'inherit', px: 0.6, borderRadius: 0.75, border: '1px solid', borderColor: 'divider', color: 'text.secondary' }}>/</Box>
            }
          />
        </Box>
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <Select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} inputProps={{ 'aria-label': 'Funding source' }}>
            <MenuItem value="All">All funding sources</MenuItem>
            {Object.entries(FUNDING_SOURCE_TYPE).map(([code, label]) => (
              <MenuItem key={code} value={code}>{label}</MenuItem>
            ))}
          </Select>
        </FormControl>
        {chips.map((c) => <ActiveFilter key={c.key} label={c.label} onClear={c.clear} />)}
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary', whiteSpace: 'nowrap' }}>
          <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>{filteredRows.length}</Box> of {yearRows.length} tranches shown
        </Typography>
        {filtersActive ? (
          <Button size="small" onClick={clearFilters} sx={{ height: 28 }}>Clear all</Button>
        ) : null}
      </Stack>

      {exportNote ? (
        <Typography variant="body2" color="warning.main" sx={{ mb: 1 }}>{exportNote}</Typography>
      ) : null}

      <Box sx={{ '& tbody tr .row-open': { opacity: 0.35, transition: 'opacity .15s, transform .15s' }, '& tbody tr:hover .row-open': { opacity: 1, transform: 'translateX(2px)', color: 'text.primary' } }}>
        <DataTable
          dense
          columns={columns}
          rows={filteredRows}
          getRowKey={(row) => row.id}
          isLoading={linesQuery.isPending}
          error={linesQuery.isError ? linesQuery.error : null}
          onRetry={linesQuery.refetch}
          defaultSort={{ key: 'expectedDate', direction: 'asc' }}
          footer={footer}
          emptyTitle={yearRows.length ? 'No tranches match these filters' : `No tranches expected in ${fyLabel}`}
          emptyDescription={yearRows.length ? 'Try clearing the filters.' : 'Tranches appear here from funding agreements.'}
          emptyAction={filtersActive ? <Button onClick={clearFilters}>Clear filters</Button> : null}
          onRowClick={(row) => navigate(`/inflow-budget/${row.id}`)}
        />
      </Box>
    </Box>
  );
}
