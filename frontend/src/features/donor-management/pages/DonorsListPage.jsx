import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  FormControl,
  MenuItem,
  Select,
  Stack,
  TableCell,
  TableFooter,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { STAGES } from '../../funding-agreements/lib/fundingRecords.js';
import { downloadCsv } from '../../../lib/export/csv.js';
import { formatInr, formatInrExact } from '../../../lib/format/currency.js';
import { useDocumentTypeName } from '../../masters/hooks/useDocumentTypes.js';
import { donorsCsv } from '../lib/donorExport.js';
import { useNavigate } from 'react-router-dom';
import { ACTIONS, PermissionGate } from '../../../core/permissions/index.js';
import { DataTable, PageHeader, SearchField } from '../../../shared/components/index.js';
import { useDonors } from '../hooks/useDonors.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { MODULE_ID } from '../constants.js';

const MONEY_SX = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

/** A small inline tag (FCRA, Inactive) — the same look as the funding register's tags. */
const TAG_SX = {
  display: 'inline-block',
  px: 0.6,
  py: 0.1,
  borderRadius: 1,
  fontSize: 10.5,
  fontWeight: 700,
  letterSpacing: 0.3,
  lineHeight: 1.5,
  whiteSpace: 'nowrap',
  verticalAlign: 'middle',
};

/** Lower-case stage words for the Agreements breakdown ("1 approved · 1 pending"). */
const STAGE_WORD = { terms: 'terms only', pending: 'pending', approved: 'approved', onhold: 'on hold', completed: 'completed', terminated: 'terminated' };

const emptyFunding = () => ({ agreements: 0, committed: 0, received: 0, terminated: 0, terminatedCommitted: 0, stages: {} });

const pct = (part, whole) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0);

/** ₹ received per fund profile — the inflow lines' actuals (the same source as /funding). */
function useReceivedByProfile() {
  const linesQuery = useInflowBudgetLines();
  const byProfile = useMemo(() => {
    const map = new Map();
    for (const line of linesQuery.data || []) {
      if (line.fundProfileId == null || line.actualAmount == null) continue;
      map.set(line.fundProfileId, (map.get(line.fundProfileId) || 0) + (Number(line.actualAmount) || 0));
    }
    return map;
  }, [linesQuery.data]);
  return { byProfile, isPending: linesQuery.isPending, failed: linesQuery.isError };
}

/** Status tabs; `match` picks the donors each one shows. */
const STATUS_TABS = [
  { value: 'all', label: 'All', match: () => true },
  { value: 'active', label: 'Active', match: (d) => d.isActive, color: 'var(--ok)' },
  { value: 'inactive', label: 'Inactive', match: (d) => !d.isActive, color: 'var(--muted)' },
];

/**
 * Funding per donor from the funding register: agreements per stage and committed ₹.
 * A terminated agreement no longer commits anything, so it is left out of `committed`
 * (the same rule as /funding) and kept aside in `terminatedCommitted`.
 */
function useFundingByDonor() {
  const { records, isPending, error } = useFundingRecords();
  const receipts = useReceivedByProfile();
  const byDonor = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      if (r.donorId == null || !r.href) continue;
      const entry = map.get(r.donorId) || emptyFunding();
      entry.agreements += 1;
      entry.stages[r.stage] = (entry.stages[r.stage] || 0) + 1;
      const amount = r.hasSchedule ? Number(r.committed) || 0 : 0;
      if (r.stage === 'terminated') {
        entry.terminated += 1;
        entry.terminatedCommitted += amount;
      } else {
        entry.committed += amount;
        entry.received += r.profileId != null ? receipts.byProfile.get(r.profileId) || 0 : 0;
      }
      map.set(r.donorId, entry);
    }
    return map;
  }, [records, receipts.byProfile]);
  return { byDonor, isPending, failed: Boolean(error), receivedReady: !receipts.isPending && !receipts.failed };
}

const SUMMARY_LABEL_SX = { fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary' };

/** A thin bar split into coloured parts ({ value, color }); empty parts are skipped. */
function SplitBar({ parts, label }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <Box role="img" aria-label={label} sx={{ display: 'flex', gap: '2px', height: 6, borderRadius: 3, overflow: 'hidden', bgcolor: 'var(--line)', my: 1 }}>
      {total > 0
        ? parts.filter((p) => p.value > 0).map((p, i) => <Box key={i} sx={{ flex: p.value, bgcolor: p.color }} />)
        : null}
    </Box>
  );
}

/** A legend entry that also filters the table; pressed while its filter is on. */
function LegendButton({ color, label, count, selected, onClick, hint }) {
  return (
    <Tooltip title={hint} describeChild>
      <Box
        component="button"
        type="button"
        aria-pressed={selected}
        onClick={onClick}
        sx={{
          font: 'inherit',
          fontSize: 12,
          border: 0,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.6,
          px: 0.75,
          py: 0.2,
          ml: -0.75,
          mr: 0.75,
          borderRadius: 1,
          whiteSpace: 'nowrap',
          color: selected ? 'text.primary' : 'text.secondary',
          fontWeight: selected ? 700 : 500,
          bgcolor: selected ? 'var(--card2)' : 'transparent',
          '&:hover': { color: 'text.primary', bgcolor: 'var(--card2)' },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
        }}
      >
        <Box component="span" aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: color }} />
        {label}
        <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{count}</Box>
      </Box>
    </Tooltip>
  );
}

function SummaryCell({ label, value, color, children }) {
  return (
    <Box sx={{ px: 2.5, py: 1.75, minWidth: 0 }}>
      <Typography sx={SUMMARY_LABEL_SX}>{label}</Typography>
      <Typography sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.3, color: color || 'text.primary', fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
      {children}
    </Box>
  );
}

/**
 * The headline card over the register: who the donors are (active / inactive,
 * domestic / foreign — click a legend entry to filter), and the money (committed,
 * and how much of it has come in).
 */
function DonorSummary({ donors, funding, statusFilter, onStatus, sourceFilter, onSource }) {
  const active = donors.filter((d) => d.isActive).length;
  const foreign = donors.filter((d) => d.fundSourceDomicile === 'FOREIGN').length;
  const fcra = donors.filter((d) => d.fcraApplicable).length;
  const totals = donors.reduce(
    (t, d) => {
      const f = funding.byDonor.get(d.id);
      if (!f) return t;
      // Same rule as the profile codes: FCRA or a foreign source puts the money in the FC book.
      const fc = d.fcraApplicable || d.fundSourceDomicile === 'FOREIGN';
      return {
        committed: t.committed + f.committed,
        fc: t.fc + (fc ? f.committed : 0),
        received: t.received + f.received,
        terminated: t.terminated + f.terminated,
        funded: t.funded + (f.agreements ? 1 : 0),
      };
    },
    { committed: 0, fc: 0, received: 0, terminated: 0, funded: 0 },
  );
  const share = pct(totals.received, totals.committed);
  const toggle = (current, value, set) => set(current === value ? 'all' : value);
  const money = (v) => (funding.failed ? '—' : formatInr(v));

  return (
    <Card sx={{ mb: 3 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
          '& > *:not(:last-child)': { borderRight: { lg: '1px solid' }, borderColor: { lg: 'divider' } },
        }}
      >
        <SummaryCell label="Donors" value={donors.length}>
          <SplitBar label={`${active} active, ${donors.length - active} inactive`} parts={[{ value: active, color: 'var(--ok)' }, { value: donors.length - active, color: 'var(--muted)' }]} />
          <Box>
            <LegendButton color="var(--ok)" label="Active" count={active} selected={statusFilter === 'active'} onClick={() => toggle(statusFilter, 'active', onStatus)} hint="Show active donors only" />
            <LegendButton color="var(--muted)" label="Inactive" count={donors.length - active} selected={statusFilter === 'inactive'} onClick={() => toggle(statusFilter, 'inactive', onStatus)} hint="Show inactive donors only" />
          </Box>
        </SummaryCell>

        <SummaryCell label="Domestic · foreign" value={`${donors.length - foreign} · ${foreign}`}>
          <SplitBar label={`${donors.length - foreign} domestic, ${foreign} foreign`} parts={[{ value: donors.length - foreign, color: 'var(--muted)' }, { value: foreign, color: 'var(--info)' }]} />
          <Box>
            <LegendButton color="var(--muted)" label="Domestic" count={donors.length - foreign} selected={sourceFilter === 'DOMESTIC'} onClick={() => toggle(sourceFilter, 'DOMESTIC', onSource)} hint="Local contribution (LC) — show domestic donors only" />
            <LegendButton color="var(--info)" label="Foreign" count={foreign} selected={sourceFilter === 'FOREIGN'} onClick={() => toggle(sourceFilter, 'FOREIGN', onSource)} hint={`Foreign contribution (FC) · ${fcra} under the FCRA — show foreign donors only`} />
          </Box>
        </SummaryCell>

        <SummaryCell
          label="Total committed"
          value={
            <Tooltip
              describeChild
              title={
                funding.failed
                  ? 'Funding could not be loaded'
                  : `From ${totals.funded} of ${donors.length} donors${totals.terminated ? ` · ${totals.terminated} terminated agreement${totals.terminated === 1 ? '' : 's'} not counted` : ''}`
              }
            >
              <span>{money(totals.committed)}</span>
            </Tooltip>
          }
          color="success.main"
        >
          <SplitBar label="Committed by book: local and foreign contribution" parts={[{ value: totals.committed - totals.fc, color: 'var(--muted)' }, { value: totals.fc, color: 'var(--info)' }]} />
          <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: '21px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <Box component="span" aria-hidden sx={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', bgcolor: 'var(--muted)', mr: 0.6 }} />
            LC <b>{money(totals.committed - totals.fc)}</b>
            <Box component="span" aria-hidden sx={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', bgcolor: 'var(--info)', ml: 1.5, mr: 0.6 }} />
            FC <b>{money(totals.fc)}</b>
          </Typography>
        </SummaryCell>

        <SummaryCell label="Received" value={funding.receivedReady ? money(totals.received) : '…'}>
          <SplitBar label={`${share}% of committed received`} parts={[{ value: share, color: 'var(--ok)' }, { value: 100 - share, color: 'transparent' }]} />
          <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: '21px' }}>
            {funding.receivedReady
              ? `${share}% · ${formatInr(Math.max(0, totals.committed - totals.received))} still to come`
              : 'Loading receipts…'}
          </Typography>
        </SummaryCell>
      </Box>
    </Card>
  );
}

/** "1 approved · 1 pending" — each stage with its colour dot, in lifecycle order. */
function StageBreakdown({ stages }) {
  const parts = STAGES.filter((s) => stages[s.key]);
  return (
    <Typography variant="caption" color="text.secondary" component="div" sx={{ ...MONEY_SX, lineHeight: 1.5 }}>
      {parts.map((s, i) => (
        <Box component="span" key={s.key} sx={{ ml: i ? 1 : 0 }}>
          <Box component="span" aria-hidden sx={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', bgcolor: s.color, mr: 0.5, verticalAlign: 'middle' }} />
          <span>{`${stages[s.key]} ${STAGE_WORD[s.key] || s.label.toLowerCase()}`}</span>
        </Box>
      ))}
    </Typography>
  );
}

/** Segmented tabs with a count per tab — the same style as the budget lists. */
function StatusTabs({ value, onChange, counts }) {
  return (
    <Box
      role="tablist"
      aria-label="Filter by status"
      sx={{ display: 'inline-flex', height: 36, boxSizing: 'border-box', p: '3px', gap: 0.25, borderRadius: 2, bgcolor: 'var(--card2)', border: '1px solid', borderColor: 'divider' }}
    >
      {STATUS_TABS.map((t) => {
        const selected = value === t.value;
        return (
          <Box
            key={t.value}
            component="button"
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(t.value)}
            sx={{
              font: 'inherit',
              border: 0,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              px: 1.5,
              py: 0,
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
            {t.color ? <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: t.color }} /> : null}
            {t.label}
            <Box component="span" sx={{ fontSize: 11.5, color: 'text.secondary', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
              {counts[t.value]}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

/** Donor register — /donors. */
export function DonorsListPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const donorsQuery = useDonors(search);
  const navigate = useNavigate();
  const funding = useFundingByDonor();

  // While a new search loads, keep showing the last result so the page doesn't
  // jump (the summary strip would vanish and the search box would move).
  const [lastDonors, setLastDonors] = useState(null);
  if (donorsQuery.data && donorsQuery.data !== lastDonors) setLastDonors(donorsQuery.data);
  const shown = donorsQuery.data || lastDonors;
  const donors = useMemo(() => shown || [], [shown]);

  // Donor types present in the register, for the type filter.
  const donorTypes = useMemo(
    () => [...new Set(donors.map((d) => d.donorTypeLabel).filter((t) => t && t !== '—'))].sort(),
    [donors],
  );

  // Source + type narrow the register; the status tabs then count within that.
  const scoped = useMemo(
    () =>
      donors.filter(
        (d) =>
          (sourceFilter === 'all' || d.fundSourceDomicile === sourceFilter) &&
          (typeFilter === 'all' || d.donorTypeLabel === typeFilter),
      ),
    [donors, sourceFilter, typeFilter],
  );
  const rows = useMemo(() => {
    const tab = STATUS_TABS.find((t) => t.value === statusFilter) || STATUS_TABS[0];
    return scoped
      .filter(tab.match)
      .map((d) => ({ ...d, funding: funding.byDonor.get(d.id) || emptyFunding() }));
  }, [scoped, statusFilter, funding.byDonor]);
  const tabCounts = Object.fromEntries(STATUS_TABS.map((t) => [t.value, scoped.filter(t.match).length]));

  const filtersActive = Boolean(search.trim()) || statusFilter !== 'all' || sourceFilter !== 'all' || typeFilter !== 'all';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSourceFilter('all');
    setTypeFilter('all');
  };

  // Export what the list shows (search + filters), in the import template's layout.
  const documentTypeName = useDocumentTypeName();
  const handleExport = () => {
    const today = new Date().toLocaleDateString('en-CA');
    downloadCsv(`donors-${today}.csv`, donorsCsv(rows, documentTypeName));
  };

  const fundingCell = (render) => (row) =>
    funding.isPending ? <Typography variant="caption" color="text.disabled">…</Typography> : render(row);

  const columns = [
    {
      key: 'donorName',
      header: 'Donor',
      sortValue: (row) => row.donorName,
      render: (row) => (
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 220 }}>
          <Box
            aria-hidden
            sx={{
              width: 34,
              height: 34,
              flexShrink: 0,
              borderRadius: 1.5,
              display: 'grid',
              placeItems: 'center',
              bgcolor: 'var(--card2)',
              color: 'text.secondary',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            {(row.donorName || '?').trim().charAt(0).toUpperCase()}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.35, color: row.isActive ? 'text.primary' : 'text.secondary' }}>
              {row.donorName}
              {/* Only the exception is flagged — the status tabs already filter by Active / Inactive. */}
              {row.isActive ? null : (
                <Box component="span" sx={{ ...TAG_SX, ml: 0.75, color: 'var(--muted)', bgcolor: 'var(--card2)', border: '1px solid var(--line)' }}>
                  Inactive
                </Box>
              )}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div" noWrap sx={{ maxWidth: { xs: 220, lg: 340 } }}>
              <Box component="span" sx={{ fontFamily: 'monospace' }}>{row.donorCode}</Box>
              {row.email ? ` · ${row.email}` : ''}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      key: 'fundSourceDomicile',
      header: 'Source · type',
      sortValue: (row) => `${row.fundSourceDomicileLabel} ${row.donorTypeLabel}`,
      // Domestic / Foreign (+ the blue FCRA tag used on /funding) on top, the donor type underneath.
      render: (row) => (
        <Box sx={{ whiteSpace: 'nowrap' }}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.fundSourceDomicileLabel}</Typography>
            {row.fcraApplicable ? (
              <Tooltip title="Foreign contribution — kept separate under the FCRA" describeChild>
                <Box component="span" sx={{ ...TAG_SX, color: 'var(--info)', bgcolor: 'var(--info-bg)' }}>FCRA</Box>
              </Tooltip>
            ) : null}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>{row.donorTypeLabel}</Typography>
        </Box>
      ),
    },
    {
      key: 'agreements',
      header: 'Agreements',
      align: 'right',
      sortValue: (row) => row.funding.agreements,
      render: fundingCell((row) =>
        row.funding.agreements ? (
          <Box>
            <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 600 }}>{row.funding.agreements}</Typography>
            <StageBreakdown stages={row.funding.stages} />
          </Box>
        ) : (
          <Typography variant="caption" color="text.disabled">None yet</Typography>
        ),
      ),
    },
    {
      key: 'committed',
      header: 'Committed',
      align: 'right',
      sortValue: (row) => row.funding.committed,
      render: fundingCell((row) =>
        row.funding.committed || row.funding.terminated ? (
          <Box>
            <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 700 }}>
              {row.funding.committed ? formatInrExact(row.funding.committed) : '—'}
            </Typography>
            {row.funding.terminatedCommitted ? (
              <Tooltip title="Terminated agreements no longer commit anything, so they are left out of the total" describeChild>
                <Typography variant="caption" color="text.secondary" sx={{ ...MONEY_SX, display: 'block' }}>
                  + {formatInrExact(row.funding.terminatedCommitted)} terminated
                </Typography>
              </Tooltip>
            ) : null}
          </Box>
        ) : (
          <Typography variant="caption" color="text.disabled">—</Typography>
        ),
      ),
    },
    {
      key: 'open',
      header: '',
      width: 40,
      render: () => <ChevronRightRoundedIcon aria-hidden sx={{ color: 'text.disabled', fontSize: 20, display: 'block' }} />,
    },
  ];

  const rowsCommitted = rows.reduce((s, r) => s + r.funding.committed, 0);
  const rowsAgreements = rows.reduce((s, r) => s + r.funding.agreements, 0);
  const rowsTerminated = rows.reduce((s, r) => s + r.funding.terminated, 0);
  const footer =
    rows.length > 1 && !funding.isPending ? (
      <TableFooter>
        <TableRow sx={{ '& td': { borderBottom: 'none', bgcolor: 'var(--card2)', color: 'text.primary', fontSize: 13 } }}>
          <TableCell colSpan={2} sx={{ fontWeight: 600 }}>
            Total · {rows.length} donors
            {filtersActive ? (
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                (filtered from {donors.length})
              </Typography>
            ) : null}
          </TableCell>
          <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 700 }}>{rowsAgreements}</TableCell>
          <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 700 }}>
            {formatInrExact(rowsCommitted)}
            {rowsTerminated ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
                {rowsTerminated} terminated, not counted
              </Typography>
            ) : null}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    ) : null;

  return (
    <>
      <PageHeader
        eyebrow="Donor & grants"
        title="Donors"
        subtitle="Everyone who funds the organisation — their details, and the funding agreed with each."
        actions={
          <PermissionGate action={ACTIONS.EDIT} moduleId={MODULE_ID}>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => navigate('/donors/import')}>
                Import
              </Button>
              <Button id="tour-new-donor" variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/donors/new')}>
                New donor
              </Button>
            </Stack>
          </PermissionGate>
        }
      />
      {/* The summary describes the whole register (search aside); its legends double as filters. */}
      {donors.length ? (
        <DonorSummary
          donors={donors}
          funding={funding}
          statusFilter={statusFilter}
          onStatus={setStatusFilter}
          sourceFilter={sourceFilter}
          onSource={setSourceFilter}
        />
      ) : null}

      {/* Kept outside the DataTable: the table swaps to a loading state while a
          new search runs, which would otherwise unmount the search box. */}
      <Box id="tour-donors-filters">
        {/* One toolbar row: status tabs, search, the two filters, then Export on the right. */}
        <Stack direction="row" sx={{ mb: 1.5, gap: 1, alignItems: 'center', flexWrap: 'wrap', '& .MuiInputBase-root': { height: 36, fontSize: 13 } }}>
          <StatusTabs value={statusFilter} onChange={setStatusFilter} counts={tabCounts} />
          <Box sx={{ flex: { xs: '1 1 100%', sm: '1 1 220px' }, maxWidth: { sm: 320 } }}>
            <SearchField value={search} onChange={setSearch} placeholder="Search name, code or email…" />
          </Box>
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <Select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} inputProps={{ 'aria-label': 'Fund source' }}>
              <MenuItem value="all">All fund sources</MenuItem>
              <MenuItem value="DOMESTIC">Domestic (LC)</MenuItem>
              <MenuItem value="FOREIGN">Foreign (FC)</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 170 }}>
            <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} inputProps={{ 'aria-label': 'Donor type' }}>
              <MenuItem value="all">All donor types</MenuItem>
              {donorTypes.map((t) => (
                <MenuItem key={t} value={t}>{t}</MenuItem>
              ))}
            </Select>
          </FormControl>
          {filtersActive ? (
            <Typography
              component="button"
              type="button"
              onClick={clearFilters}
              sx={{ font: 'inherit', fontSize: 13, border: 0, bgcolor: 'transparent', color: 'text.secondary', cursor: 'pointer', px: 1, '&:hover': { color: 'text.primary' } }}
            >
              Clear filters
            </Typography>
          ) : null}
          <Button
            variant="outlined"
            startIcon={<FileDownloadOutlinedIcon />}
            onClick={handleExport}
            disabled={!rows.length}
            title={`Download the ${rows.length} donor${rows.length === 1 ? '' : 's'} shown as a CSV file`}
            sx={{ height: 36, ml: 'auto' }}
          >
            Export {rows.length}
          </Button>
        </Stack>
      </Box>

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        isLoading={donorsQuery.isPending && !shown}
        error={donorsQuery.isError ? donorsQuery.error : null}
        onRetry={donorsQuery.refetch}
        footer={footer}
        emptyTitle={donors.length ? 'No donors match these filters' : 'No donors registered'}
        emptyDescription={donors.length ? 'Try clearing the filters.' : 'Create the first donor record to start mapping funding sources.'}
        onRowClick={(row) => navigate(`/donors/${row.id}`)}
      />
    </>
  );
}
