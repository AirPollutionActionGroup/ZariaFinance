import { useCallback, useMemo, useState } from 'react';
import { Box, Button, Card, IconButton, Link, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import AddIcon from '@mui/icons-material/Add';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { DataTable, PageHeader, SearchField, StatusChip } from '../../../shared/components/index.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { downloadCsv, toCsv } from '../../../lib/export/csv.js';
import { BOOK_TONE } from '../../../shared/constants/book.js';
import { useFinancialYears } from '../../financial-year/hooks/useFinancialYears.js';
import { BookSplitBar, FigureStrip, FigureTile, MONEY_SX, plural } from '../../credit-notes/components/NoteLayout.jsx';
import { JOURNAL_STATUS_LABEL } from '../constants.js';
import { useJournalEntries, useJournalNoteLinks } from '../hooks/useJournalEntries.js';
import { EMPTY_FILTERS, filterJournalEntries, hasActiveFilters } from '../lib/filterJournalEntries.js';
import { JOURNAL_STATUS } from '../lib/journalStore.js';
import { PAYEE_CATEGORIES } from '../../debit-notes/constants.js';

const payeeCategoryLabel = (code) => PAYEE_CATEGORIES.find((c) => c.value === code)?.label || '';
const tallyText = (e) => (e.tallyVoucherNo ? `Tally ${[e.tallyVoucherType, e.tallyVoucherNo].filter(Boolean).join(' ')}` : null);
const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** Where an entry stands: waiting for a debit note, on one, or cancelled. */
const STAGES = [
  { value: 'All', label: 'All' },
  { value: 'WAITING', label: 'Waiting for a debit note' },
  { value: 'NOTED', label: 'On a debit note' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

/** All journal entries in this browser — /journal-entries. */
export function JournalEntriesPage() {
  const navigate = useNavigate();
  const entriesQuery = useJournalEntries();
  const entries = useMemo(() => entriesQuery.data || [], [entriesQuery.data]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const [stage, setStage] = useState('All');

  // Financial year: null = follow the year marked current; 'All' or an id once picked.
  const [fyChoice, setFyChoice] = useState(null);
  const financialYearsQuery = useFinancialYears();
  const financialYears = useMemo(() => financialYearsQuery.data || [], [financialYearsQuery.data]);
  const currentFy = financialYears.find((fy) => fy.current) || null;
  const fyValue = fyChoice ?? (currentFy ? String(currentFy.id) : 'All');
  const selectedFy = financialYears.find((fy) => String(fy.id) === fyValue) || null;

  // Entries already on a debit note (JE code → DN code); they, and cancelled ones, can't be edited.
  const { links } = useJournalNoteLinks();
  const stageOf = useCallback((e) => (e.status === JOURNAL_STATUS.CANCELLED ? 'CANCELLED' : links.has(e.id) ? 'NOTED' : 'WAITING'), [links]);

  // The filters, then the stage tab: the figures and tab counts follow the filters, not the tab.
  const inScope = useMemo(() => filterJournalEntries(entries, { ...filters, fy: selectedFy }), [entries, filters, selectedFy]);
  const filtered = useMemo(() => (stage === 'All' ? inScope : inScope.filter((e) => stageOf(e) === stage)), [inScope, stage, stageOf]);
  const anyFilter = hasActiveFilters(filters) || fyChoice !== null || stage !== 'All';
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setFyChoice(null);
    setStage('All');
  };

  // Cancelled entries are counted apart and left out of the totals.
  const summary = useMemo(() => {
    const sum = (list) => list.reduce((s, e) => s + e.amount, 0);
    const by = { WAITING: [], NOTED: [], CANCELLED: [] };
    inScope.forEach((e) => by[stageOf(e)].push(e));
    const live = [...by.WAITING, ...by.NOTED];
    const toFund = live.filter((e) => e.fundProfile);
    return {
      liveCount: live.length,
      liveTotal: sum(live),
      lineCount: new Set(live.map((e) => e.outflowLineId)).size,
      waitingCount: by.WAITING.length,
      waitingTotal: sum(by.WAITING),
      notedCount: by.NOTED.length,
      notedTotal: sum(by.NOTED),
      noteCount: new Set(by.NOTED.map((e) => links.get(e.id))).size,
      cancelledCount: by.CANCELLED.length,
      toFundCount: toFund.length,
      toFundTotal: sum(toFund),
      lc: sum(live.filter((e) => e.book === 'LC')),
      fc: sum(live.filter((e) => e.book === 'FC')),
      counts: { All: inScope.length, WAITING: by.WAITING.length, NOTED: by.NOTED.length, CANCELLED: by.CANCELLED.length },
    };
  }, [inScope, stageOf, links]);

  const handleExport = () => {
    const csv = toCsv(
      [
        { header: 'Journal entry', value: (e) => e.id },
        { header: 'Date', value: (e) => e.date },
        { header: 'Book', value: (e) => e.book },
        { header: 'Outflow line', value: (e) => e.outflowLineId },
        { header: 'Line description', value: (e) => e.lineDescription },
        { header: 'Amount (INR)', value: (e) => e.amount },
        { header: 'Over-budget reason', value: (e) => e.overBudgetReason?.name },
        { header: 'Donor', value: (e) => e.donor?.name },
        { header: 'Fund profile', value: (e) => e.fundProfile?.name },
        { header: 'Payee category', value: (e) => payeeCategoryLabel(e.payeeCategory) },
        { header: 'Payee', value: (e) => e.payee?.name },
        { header: 'Group', value: (e) => e.group?.name },
        { header: 'Tally voucher no.', value: (e) => e.tallyVoucherNo },
        { header: 'Tally voucher type', value: (e) => e.tallyVoucherType },
        { header: 'Remarks', value: (e) => e.remarks },
        { header: 'Attachment', value: (e) => e.attachment?.name },
        { header: 'Status', value: (e) => JOURNAL_STATUS_LABEL[e.status] },
        { header: 'Debit note', value: (e) => links.get(e.id) || '' },
        { header: 'Recorded by', value: (e) => e.createdBy },
      ],
      filtered,
    );
    downloadCsv(`journal-entries-${new Date().toLocaleDateString('en-CA')}.csv`, csv);
  };

  const editBlock = (e) =>
    e.status === JOURNAL_STATUS.CANCELLED ? 'Cancelled — it can’t be edited' : links.has(e.id) ? `On debit note ${links.get(e.id)} — it can’t be edited` : null;

  const columns = [
    {
      key: 'id',
      header: 'Entry',
      sortValue: (e) => `${e.date} ${e.id}`,
      render: (e) => (
        <Box sx={{ whiteSpace: 'nowrap' }}>
          <Typography variant="body2" sx={{ fontWeight: 700, fontFamily: 'monospace', fontSize: 12.5 }}>
            {e.id}
          </Typography>
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.25 }}>
            <Typography variant="caption" color="text.secondary">
              {formatDate(e.date)}
            </Typography>
            {e.book ? <StatusChip label={e.book} tone={BOOK_TONE[e.book]} /> : null}
          </Stack>
        </Box>
      ),
    },
    {
      key: 'outflowLineId',
      header: 'Outflow line',
      sortValue: (e) => e.outflowLineId,
      render: (e) => (
        <Box sx={{ maxWidth: 230 }}>
          <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap' }}>
            {e.outflowLineId || '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', ...ELLIPSIS }} title={e.lineDescription || ''}>
            {e.lineDescription || ''}
          </Typography>
        </Box>
      ),
    },
    {
      key: 'payee',
      header: 'Payee · group',
      sortValue: (e) => e.payee?.name,
      render: (e) => (
        <Box sx={{ maxWidth: 240 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, ...ELLIPSIS }} title={e.payee?.name || ''}>
            {e.payee?.name || '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', ...ELLIPSIS }}>
            {[e.group?.name, tallyText(e)].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
      ),
    },
    {
      key: 'fund',
      header: 'Fund',
      sortValue: (e) => e.fundProfile?.name || null,
      render: (e) =>
        e.fundProfile || e.donor ? (
          <Box sx={{ maxWidth: 220 }}>
            <Typography variant="body2" sx={ELLIPSIS} title={e.fundProfile?.name || ''}>
              {e.fundProfile?.name?.split(' · ')[0] || '—'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', ...ELLIPSIS }} title={e.donor?.name || ''}>
              {e.donor?.name || ''}
            </Typography>
          </Box>
        ) : (
          <Typography variant="body2" color="text.disabled">
            No fund
          </Typography>
        ),
    },
    {
      key: 'stage',
      header: 'Debit note',
      sortValue: (e) => stageOf(e),
      render: (e) => {
        const st = stageOf(e);
        return (
          <Box sx={{ whiteSpace: 'nowrap' }}>
            {st === 'NOTED' ? (
              <Link
                component={RouterLink}
                to={`/debit-notes/${links.get(e.id)}`}
                onClick={(ev) => ev.stopPropagation()}
                underline="hover"
                sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }}
              >
                {links.get(e.id)}
              </Link>
            ) : (
              <StatusChip label={st === 'CANCELLED' ? 'Cancelled' : 'Waiting'} tone={st === 'CANCELLED' ? 'neutral' : 'warning'} />
            )}
            {e.overBudgetReason && st !== 'CANCELLED' ? (
              <Typography variant="caption" sx={{ display: 'block', color: 'warning.main', fontWeight: 600, mt: 0.25 }}>
                Over budget
              </Typography>
            ) : null}
          </Box>
        );
      },
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (e) => e.amount,
      render: (e) => {
        const cancelled = e.status === JOURNAL_STATUS.CANCELLED;
        return (
          <Box
            sx={{
              ...MONEY_SX,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              color: cancelled ? 'text.disabled' : 'text.primary',
              textDecoration: cancelled ? 'line-through' : 'none',
            }}
          >
            {formatInrExact(e.amount)}
          </Box>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (e) => {
        const blocked = editBlock(e);
        return (
          <Tooltip title={blocked || `Edit ${e.id}`}>
            <span>
              <IconButton
                size="small"
                aria-label={`Edit ${e.id}`}
                disabled={Boolean(blocked)}
                onClick={(ev) => {
                  ev.stopPropagation();
                  navigate(`/journal-entries/${e.id}/edit`);
                }}
              >
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        );
      },
    },
  ];

  return (
    <Box sx={{ maxWidth: 1400 }}>
      <PageHeader
        title="Journal Entries"
        subtitle="Payments recorded against outflow budget lines, waiting to be settled by a debit note. Saved in this browser only."
        actions={
          <Stack direction="row" spacing={1.25}>
            <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => navigate('/journal-entries/import')}>
              Import
            </Button>
            <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={handleExport} disabled={!filtered.length}>
              Export
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/journal-entries/new')}>
              New journal entry
            </Button>
          </Stack>
        }
      />

      <FigureStrip
        period={selectedFy ? `${selectedFy.code} · ${formatDate(selectedFy.startDate)} – ${formatDate(selectedFy.endDate)}` : 'All financial years'}
        count={inScope.length}
        noun={['entry', 'entries']}
        filtered={anyFilter}
        onClearFilters={clearFilters}
      >
        <FigureTile
          label="Posted"
          value={formatInrExact(summary.liveTotal)}
          sub={`${plural(summary.liveCount, 'entry', 'entries')} · ${plural(summary.lineCount, 'line')} · LC ${formatInrExact(summary.lc)} · FC ${formatInrExact(summary.fc)}`}
        >
          <BookSplitBar lc={summary.lc} fc={summary.fc} />
        </FigureTile>
        <FigureTile
          label="Waiting for a debit note"
          value={formatInrExact(summary.waitingTotal)}
          color={summary.waitingCount ? 'warning.main' : 'text.disabled'}
          sub={summary.waitingCount ? plural(summary.waitingCount, 'entry', 'entries') : 'Nothing waiting'}
        >
          {summary.waitingCount ? (
            <Button size="small" startIcon={<ReceiptLongOutlinedIcon />} onClick={() => navigate('/debit-notes/new')} sx={{ mt: 0.5, ml: -0.75 }}>
              Raise debit note
            </Button>
          ) : null}
        </FigureTile>
        <FigureTile
          label="On debit notes"
          value={formatInrExact(summary.notedTotal)}
          color={summary.notedCount ? 'info.main' : 'text.disabled'}
          sub={
            summary.notedCount ? `${plural(summary.notedCount, 'entry', 'entries')} · ${plural(summary.noteCount, 'debit note')}` : 'None on a debit note yet'
          }
        />
        <FigureTile
          label="Charged to funds"
          value={formatInrExact(summary.toFundTotal)}
          sub={summary.toFundCount ? plural(summary.toFundCount, 'entry', 'entries') : 'None charged to a donor fund'}
        />
      </FigureStrip>

      <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        {/* Filters on one row */}
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.25} useFlexGap sx={{ p: 1.5, alignItems: { lg: 'center' }, flexWrap: 'wrap' }}>
          <Box sx={{ flex: 1, minWidth: 260 }}>
            <SearchField placeholder="Search entry, line, payee, fund, Tally no. or remarks" value={filters.query} onChange={setFilter('query')} />
          </Box>
          <TextField
            select
            size="small"
            value={fyValue}
            onChange={(e) => setFyChoice(e.target.value)}
            disabled={financialYearsQuery.isLoading}
            sx={{ minWidth: 170 }}
            slotProps={{ htmlInput: { 'aria-label': 'Financial year' } }}
          >
            <MenuItem value="All">All financial years</MenuItem>
            {financialYears.map((fy) => (
              <MenuItem key={fy.id} value={String(fy.id)}>
                {fy.code}
                {fy.current ? ' · current' : ''}
              </MenuItem>
            ))}
          </TextField>
          <ToggleButtonGroup exclusive size="small" value={filters.book} onChange={(_, v) => v && setFilter('book')(v)} aria-label="Book">
            {['All', 'LC', 'FC'].map((b) => (
              <ToggleButton key={b} value={b} sx={{ px: 1.5, fontWeight: 600, textTransform: 'none' }}>
                {b === 'All' ? 'All books' : b}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              size="small"
              type="date"
              label="From"
              value={filters.from}
              onChange={(e) => setFilter('from')(e.target.value)}
              sx={{ width: 150 }}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: filters.to || undefined } }}
            />
            <TextField
              size="small"
              type="date"
              label="To"
              value={filters.to}
              onChange={(e) => setFilter('to')(e.target.value)}
              sx={{ width: 150 }}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: filters.from || undefined } }}
            />
          </Stack>
        </Stack>
        {/* Stage tabs, with counts */}
        <Stack
          direction="row"
          spacing={0.5}
          useFlexGap
          sx={{ px: 1.5, borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', bgcolor: 'var(--card2)' }}
        >
          {STAGES.map((t) => {
            const active = stage === t.value;
            return (
              <Button
                key={t.value}
                onClick={() => setStage(t.value)}
                color="inherit"
                sx={{
                  borderRadius: 0,
                  px: 1.5,
                  py: 1.1,
                  fontWeight: active ? 700 : 500,
                  color: active ? 'text.primary' : 'text.secondary',
                  borderBottom: '2px solid',
                  borderColor: active ? 'primary.main' : 'transparent',
                  textTransform: 'none',
                }}
              >
                {t.label}
                <Box
                  component="span"
                  sx={{
                    ml: 0.75,
                    px: 0.75,
                    borderRadius: 1,
                    fontSize: 11.5,
                    fontWeight: 700,
                    bgcolor: active ? 'primary.main' : 'var(--line2)',
                    color: active ? 'primary.contrastText' : 'text.secondary',
                  }}
                >
                  {summary.counts[t.value]}
                </Box>
              </Button>
            );
          })}
        </Stack>
        <DataTable
          flat
          columns={columns}
          rows={filtered}
          getRowKey={(e) => e.id}
          isLoading={entriesQuery.isPending}
          error={entriesQuery.isError ? entriesQuery.error : null}
          onRetry={entriesQuery.refetch}
          defaultSort={{ key: 'id', direction: 'desc' }}
          onRowClick={(e) => navigate(`/journal-entries/${e.id}`)}
          emptyTitle={entries.length ? 'No journal entries match these filters' : 'No journal entries yet'}
          emptyDescription={
            !entries.length
              ? 'Record a journal entry against an outflow budget line, or import many from a CSV file.'
              : 'Try another tab or financial year, widen the date range, or clear the filters.'
          }
        />
      </Card>
    </Box>
  );
}
