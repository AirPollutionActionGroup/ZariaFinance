import { useMemo, useRef, useState } from 'react';
import { Alert, Autocomplete, Link, Box, Button, Card, Divider, Grid, IconButton, InputAdornment, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import CloseIcon from '@mui/icons-material/Close';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SaveIcon from '@mui/icons-material/Save';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../core/auth/index.js';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { fundingService } from '../../funding-agreements/services/fundingService.js';
import { ErrorState, LoadingState, PageHeader, StatusChip } from '../../../shared/components/index.js';
import { SearchableSelect } from '../../../components/SearchableSelect.jsx';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { useOutflowRows } from '../../outflow-budget/hooks/useOutflow.js';
import { rowRemaining, rowSpent } from '../../outflow-budget/lib/spent.js';
import { BUDGET_TYPE, BUDGET_TYPE_TONE } from '../../budget/constants.js';
import { usePaymentModes } from '../../payment-mode/hooks/usePaymentModes.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { useBankDetails } from '../../bank-details/hooks/useBankDetails.js';
import { useFundingRecord } from '../../funding-agreements/hooks/useFunding.js';
import { BOOKS } from '../../donor-management/lib/donorBook.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { computeGrantBalance } from '../lib/grantBalance.js';
import { FundBalanceStrip } from '../components/FundBalanceStrip.jsx';
import { NOT_SPECIFIED, notSpecifiedMode } from '../lib/paymentModeFallback.js';
import { useCreateDebitNote, useDebitNotes } from '../hooks/useDebitNotes.js';
import { debitTotalsByLine } from '../lib/debitTotals.js';
import { useJournalEntries } from '../../journal-entries/hooks/useJournalEntries.js';
import { JOURNAL_STATUS } from '../../journal-entries/lib/journalStore.js';
import { journalTotal, mappedJournalCodes, MAX_MAPPED_JOURNALS, splitIntoNotes } from '../lib/journalMapping.js';
import { useCreditNotes } from '../../credit-notes/hooks/useCreditNotes.js';
import { Fact, Figure, FormSection, MONEY_SX } from '../../credit-notes/components/NoteLayout.jsx';
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES, PAYEE_CATEGORIES } from '../constants.js';

const MAX_MB = ATTACHMENT_MAX_BYTES / (1024 * 1024);
const todayLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

/** Field → label, for the "still needed" summary. */
const FIELD_LABELS = {
  journalCodes: 'Journal entries',
  date: 'Date',
  amount: 'Amount',
  reason: 'Over-budget reason (from the journal entry)',
  book: 'Book',
  payee: 'Payee (from the journal entry)',
  paymentModeId: 'Payment mode',
  groupId: 'Group',
};

/**
 * The outflow line, donor and fund profile are not picked on this form: they
 * come from the journal entries the note is mapped to (journalCodes — they all share them), and are kept
 * in `line`, `donorId` and `fundId` so the budget and fund checks work as before.
 */
function initialForm() {
  return {
    journalCodes: [],
    line: null,
    date: todayLocal(),
    amount: '',
    book: 'LC',
    paymentModeId: '',
    bankAccountId: '',
    groupId: '',
    donorId: '',
    fundId: '',
    tallyVoucherType: '',
    tallyVoucherNo: '',
    remarks: '',
    file: null,
  };
}

/** { value, label } option → the { id, name } snapshot stored on the note. */
const snapshot = (options, value) => {
  const opt = options.find((o) => o.value === value);
  return opt ? { id: opt.value, name: opt.name ?? opt.label } : null;
};

const payeeCategoryLabel = (code) => PAYEE_CATEGORIES.find((c) => c.value === code)?.label || '';

const CAPS_SX = { textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 10.5, fontWeight: 600, color: 'text.secondary' };

/** One picked journal entry: code link, date / Tally / remarks, amount and a remove button. */
function JournalEntryRow({ entry: e, divider, onRemove }) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{ px: 2, py: 1.25, borderTop: divider ? '1px solid' : 'none', borderColor: 'divider', '&:hover': { bgcolor: 'var(--card2)' } }}
    >
      <Box sx={{ width: 4, alignSelf: 'stretch', borderRadius: 2, bgcolor: 'primary.main', opacity: 0.7, flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Link
          component={RouterLink}
          to={`/journal-entries/${e.id}`}
          target="_blank"
          rel="noopener"
          underline="hover"
          sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13.5 }}
        >
          {e.id}
        </Link>
        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
          {[formatDate(e.date), e.tallyVoucherNo ? `Tally ${e.tallyVoucherType ? `${e.tallyVoucherType} ` : ''}#${e.tallyVoucherNo}` : null, e.remarks]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      </Box>
      <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 700, flexShrink: 0 }}>
        {formatInrExact(e.amount)}
      </Typography>
      <Tooltip title="Remove">
        <IconButton size="small" onClick={() => onRemove(e.id)} aria-label={`Remove ${e.id}`}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

/**
 * The journal entries picked, with their total. When they differ in outflow line, payee,
 * donor or fund they are shown under the debit note each one will go on.
 */
function JournalEntryList({ notes, onRemove }) {
  const multi = notes.length > 1;
  const entries = notes.flatMap((n) => n.entries);
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
      {notes.map((n, gi) => (
        <Box key={n.key} sx={{ borderTop: gi ? '1px solid' : 'none', borderColor: 'divider' }}>
          {multi ? (
            <Stack
              direction="row"
              spacing={1.25}
              alignItems="center"
              sx={{ px: 2, py: 0.875, bgcolor: 'var(--card2)', borderBottom: '1px solid', borderColor: 'divider' }}
            >
              <Typography sx={{ ...CAPS_SX, flexShrink: 0 }}>Debit note {gi + 1}</Typography>
              <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0 }}>
                <Box component="span" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                  {n.first.outflowLineId}
                </Box>
                {' · '}
                {[n.first.payee?.name, n.first.fundProfile?.name || 'No fund'].filter(Boolean).join(' · ')}
              </Typography>
              <Typography variant="caption" sx={{ ...MONEY_SX, fontWeight: 700, mr: 5, flexShrink: 0 }}>
                {formatInrExact(n.total)}
              </Typography>
            </Stack>
          ) : null}
          {n.entries.map((e, i) => (
            <JournalEntryRow key={e.id} entry={e} divider={i > 0} onRemove={onRemove} />
          ))}
        </Box>
      ))}
      <Stack direction="row" alignItems="center" sx={{ px: 2, py: 1, bgcolor: 'var(--card2)', borderTop: '1px solid', borderColor: 'divider' }}>
        <Typography sx={{ ...CAPS_SX, flex: 1 }}>
          {entries.length === 1 ? '1 journal entry' : `${entries.length} journal entries`}
          {multi ? ` · ${notes.length} debit notes` : ''}
        </Typography>
        <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 700, mr: 5 }}>
          {formatInrExact(journalTotal(entries))}
        </Typography>
      </Stack>
    </Box>
  );
}

/** When several debit notes will be issued: each one's outflow line and its budget before and after. */
function NotesBudgetTable({ notes }) {
  const money = (v) => (v < 0 ? `−${formatInrExact(-v)}` : formatInrExact(v));
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 2fr) repeat(3, minmax(0, 1fr))',
          gap: 1.5,
          px: 2,
          py: 0.875,
          bgcolor: 'var(--card2)',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography sx={CAPS_SX}>Outflow line</Typography>
        <Typography sx={{ ...CAPS_SX, textAlign: 'right' }}>Remaining</Typography>
        <Typography sx={{ ...CAPS_SX, textAlign: 'right' }}>This note</Typography>
        <Typography sx={{ ...CAPS_SX, textAlign: 'right' }}>After</Typography>
      </Box>
      {notes.map((n, i) => (
        <Box
          key={n.key}
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 2fr) repeat(3, minmax(0, 1fr))',
            gap: 1.5,
            px: 2,
            py: 1,
            alignItems: 'center',
            borderTop: i ? '1px solid' : 'none',
            borderColor: 'divider',
            bgcolor: n.over ? 'var(--warn-bg)' : undefined,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }}>
              {n.first.outflowLineId}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
              Note {i + 1} · {n.line?.line || n.first.lineDescription || 'Line not found'}
            </Typography>
          </Box>
          <Typography variant="body2" sx={{ ...MONEY_SX, textAlign: 'right' }}>
            {n.line ? money(n.remainingBefore) : '—'}
          </Typography>
          <Typography variant="body2" sx={{ ...MONEY_SX, textAlign: 'right', color: 'error.main' }}>
            + {formatInrExact(n.total)}
          </Typography>
          <Typography variant="body2" sx={{ ...MONEY_SX, textAlign: 'right', fontWeight: 700, color: n.over ? 'error.main' : 'success.main' }}>
            {n.line ? money(n.remainingAfter) : '—'}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

/** Shown before any journal entry is picked: what picking one fills in. */
function JournalEmptyHint() {
  return (
    <Box sx={{ px: 2.5, py: 2, borderRadius: 2, border: '1px dashed', borderColor: 'divider', bgcolor: 'var(--card2)' }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        Start by picking the journal entries this payment settles
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Only entries in the book above are listed, and any of them can be picked together. Entries with a different outflow line, payee, donor or fund go on a
        debit note of their own.
      </Typography>
    </Box>
  );
}

/** Right-hand panel: what the note will record, and what's still needed before it can be issued. */
function NoteSummary({ notes, entry, line, date, book, paymentMode, group, checklist, submitted }) {
  const multi = notes.length > 1;
  const done = checklist.filter((c) => c.done).length;
  const empty = (
    <Typography variant="body2" color="text.disabled">
      —
    </Typography>
  );
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 1.75, bgcolor: 'var(--card2)', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography sx={CAPS_SX}>{multi ? `Issues ${notes.length} debit notes` : 'This note records'}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.25 }}>
          {date ? formatDate(date) : 'No date'} · {book || 'No book'}
        </Typography>
      </Box>
      <Stack spacing={1.75} sx={{ px: 2.5, py: 2 }}>
        {multi ? (
          <Stack spacing={1}>
            {notes.map((n, i) => (
              <Stack key={n.key} direction="row" spacing={1.25} alignItems="flex-start">
                <Box
                  sx={{
                    width: 20,
                    height: 20,
                    mt: 0.25,
                    flexShrink: 0,
                    borderRadius: '50%',
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {i + 1}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }}>
                    {n.first.outflowLineId}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                    {[n.first.payee?.name, n.first.donor?.name, n.first.fundProfile?.name || 'No fund'].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
                <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 700, flexShrink: 0 }}>
                  {formatInrExact(n.total)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        ) : null}
        {multi ? null : (
          <>
            <Fact label="Outflow line">
              {line ? (
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }} noWrap>
                    {line.id}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }} title={line.line}>
                    {line.line}
                  </Typography>
                </Box>
              ) : (
                empty
              )}
            </Fact>
            <Fact label="Payee">
              {entry?.payee ? (
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={entry.payee.name}>
                    {entry.payee.name}
                  </Typography>
                  {payeeCategoryLabel(entry.payeeCategory) ? (
                    <Typography variant="caption" color="text.secondary">
                      {payeeCategoryLabel(entry.payeeCategory)}
                    </Typography>
                  ) : null}
                </Box>
              ) : (
                empty
              )}
            </Fact>
          </>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.75 }}>
          {multi ? null : (
            <>
              <Fact label="Donor">{entry?.donor?.name || empty}</Fact>
              <Fact label="Fund profile">{entry ? entry.fundProfile?.name || 'Not charged to a fund' : empty}</Fact>
            </>
          )}
          <Fact label="Payment mode">{paymentMode || 'Not specified'}</Fact>
          <Fact label="Group">{group || empty}</Fact>
        </Box>
      </Stack>
      <Divider />
      <Box sx={{ px: 2.5, py: 2 }}>
        <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
          <Typography sx={{ ...CAPS_SX, flex: 1 }}>Before you issue</Typography>
          <Typography variant="caption" sx={{ fontWeight: 700, color: done === checklist.length ? 'success.main' : 'text.secondary' }}>
            {done} of {checklist.length}
          </Typography>
        </Stack>
        <Box sx={{ height: 4, borderRadius: 2, bgcolor: 'var(--line2)', overflow: 'hidden', mb: 1.5 }}>
          <Box
            sx={{
              height: '100%',
              width: `${(done / checklist.length) * 100}%`,
              bgcolor: done === checklist.length ? 'success.main' : 'primary.main',
              transition: 'width .25s ease',
            }}
          />
        </Box>
        <Stack spacing={0.75}>
          {checklist.map((c) => (
            <Stack key={c.key} direction="row" spacing={1} alignItems="center">
              {c.done ? (
                <CheckCircleIcon sx={{ fontSize: 17, color: 'success.main' }} />
              ) : (
                <RadioButtonUncheckedIcon sx={{ fontSize: 17, color: submitted ? 'error.main' : 'text.disabled' }} />
              )}
              <Typography
                variant="body2"
                sx={{ fontSize: 13, color: c.done ? 'text.secondary' : submitted ? 'error.main' : 'text.primary', fontWeight: c.done ? 400 : 600 }}
              >
                {c.label}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Box>
    </Card>
  );
}

/** Compact budget effect for the chosen line: figures + a thin spent / this-note bar. */
function BudgetStrip({ line, spentBefore, thisNote, remainingAfter }) {
  const budget = line.expectedAmount;
  const scale = Math.max(budget, spentBefore + thisNote, 1);
  const pct = (v) => `${Math.max(0, (v / scale) * 100)}%`;
  const over = remainingAfter < 0;
  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
        borderRadius: 2,
        bgcolor: over ? 'var(--warn-bg)' : 'var(--card2)',
        border: '1px solid',
        borderColor: over ? 'warning.main' : 'divider',
      }}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
          <StatusChip label={BUDGET_TYPE[line.budgetType]} tone={BUDGET_TYPE_TONE[line.budgetType]} />
          <Typography variant="caption" color="text.secondary">
            {line.scope} · due {formatDate(line.expectedDate)}
          </Typography>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 2, flex: 1 }}>
          <Figure label="Budgeted" value={formatInrExact(budget)} />
          <Figure label="Spent so far" value={formatInrExact(spentBefore)} />
          <Figure label="This note" value={thisNote ? `+ ${formatInrExact(thisNote)}` : '—'} color="error.main" />
          <Figure
            label="Remaining after"
            strong
            value={over ? `−${formatInrExact(-remainingAfter)}` : formatInrExact(remainingAfter)}
            color={over ? 'error.main' : 'success.main'}
          />
        </Box>
      </Stack>
      <Box sx={{ position: 'relative', mt: 1.25, height: 6, borderRadius: 3, bgcolor: 'var(--line2)', overflow: 'hidden', display: 'flex' }}>
        <Box sx={{ width: pct(spentBefore), bgcolor: 'text.secondary', opacity: 0.5 }} />
        <Box sx={{ width: pct(thisNote), bgcolor: 'error.main', transition: 'width .25s ease' }} />
        {over ? <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: pct(budget), width: 2, bgcolor: 'text.primary' }} /> : null}
      </Box>
    </Box>
  );
}

/**
 * Raise a debit note — /debit-notes/new (optionally ?line=BUD-2026-001-BL01-Q2
 * to preselect the outflow row). Waits for the outflow rows and existing notes
 * so the preselected row and its Spent are known before the form starts.
 */
export function DebitNoteCreatePage() {
  const linesQuery = useOutflowRows();
  const debitNotesQuery = useDebitNotes();
  const creditNotesQuery = useCreditNotes();
  const failed = [linesQuery, debitNotesQuery, creditNotesQuery].find((q) => q.isError);

  if (failed) return <ErrorState error={failed.error} onRetry={failed.refetch} />;
  if (linesQuery.isPending || debitNotesQuery.isPending || creditNotesQuery.isPending) {
    return <LoadingState label="Loading outflow lines…" />;
  }
  return <DebitNoteForm lines={linesQuery.data} allNotes={debitNotesQuery.data} allCredits={creditNotesQuery.data} />;
}

/** The form itself. Party, payment mode, bank account and Group ▸ Ledger come from the server-backed master data. */
function DebitNoteForm({ lines, allNotes, allCredits }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const createNote = useCreateDebitNote();
  const queryClient = useQueryClient();
  const [issuing, setIssuing] = useState(false);
  const debitTotals = useMemo(() => debitTotalsByLine(allNotes), [allNotes]);
  const [form, setForm] = useState(initialForm);
  const fileInputRef = useRef(null);
  const [submitted, setSubmitted] = useState(false);
  // Fields the user has left — their errors show straight away, before submit.
  const [touched, setTouched] = useState({});
  const touch = (field) => () => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const [saveError, setSaveError] = useState(null);
  const [fileError, setFileError] = useState(null);

  const setValue = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const set = (field) => (e) => setValue(field, e.target.value);

  // ── Master data (server-backed) ─────────────────────────────────────────
  const paymentModesQuery = usePaymentModes();
  const paymentModeOptions = useMemo(
    () => (paymentModesQuery.data || []).filter((m) => m.status === 'ACTIVE').map((m) => ({ value: m.id, label: m.name })),
    [paymentModesQuery.data],
  );
  // No payment mode picked: the "Not specified" master when there is one, else just its name.
  const notSpecifiedMaster = notSpecifiedMode(paymentModesQuery.data);
  const notSpecifiedRef = notSpecifiedMaster ? { id: notSpecifiedMaster.id, name: notSpecifiedMaster.name } : { id: null, name: NOT_SPECIFIED };

  const groupsQuery = usePaymentTypeGroups();
  const groupOptions = useMemo(
    () => (groupsQuery.data || []).filter((g) => g.status === 'ACTIVE').map((g) => ({ value: g.id, label: g.name })),
    [groupsQuery.data],
  );

  // Each bank account is booked LC or FC — only offer accounts matching the note's Book.
  const bankDetailsQuery = useBankDetails();
  const bankAccountOptions = useMemo(
    () =>
      (bankDetailsQuery.data || [])
        .filter((b) => b.status === 'ACTIVE' && b.book === form.book)
        .map((b) => ({ value: b.id, label: `${b.bankName} — ****${String(b.accountNumber).slice(-4)}` })),
    [bankDetailsQuery.data, form.book],
  );

  // ── Journal entry (saved in this browser) ──
  // Posted entries not already mapped to a debit note (a mapped note carries the code in its reference).
  // From an outflow line's page (?line=…), only that line's entries are offered.
  const journalQuery = useJournalEntries();
  const lineFilter = searchParams.get('line');
  const journals = useMemo(
    () => form.journalCodes.map((code) => (journalQuery.data || []).find((e) => e.id === code)).filter(Boolean),
    [form.journalCodes, journalQuery.data],
  );
  // Any entries in the Book can be picked together; each group sharing outflow line, payee, donor and fund
  // becomes its own debit note. With one group, the first entry gives the note its line, payee, donor and fund.
  const journal = journals[0] || null;
  const journalOptions = useMemo(() => {
    const mapped = mappedJournalCodes(allNotes);
    return (journalQuery.data || []).filter(
      (e) => e.status === JOURNAL_STATUS.POSTED && e.book === form.book && !mapped.has(e.id) && (!lineFilter || e.outflowLineId === lineFilter),
    );
  }, [journalQuery.data, allNotes, lineFilter, form.book]);
  const journalLimitReached = journals.length >= MAX_MAPPED_JOURNALS;
  // Grouped by outflow line in the list, so sorted by line, then code.
  const sortedJournalOptions = useMemo(
    () => [...journalOptions].sort((a, b) => String(a.outflowLineId).localeCompare(String(b.outflowLineId)) || a.id.localeCompare(b.id)),
    [journalOptions],
  );

  // A fund profile backs at most one grant agreement — shown read-only, not picked.
  const fundRecord = useFundingRecord(form.fundId || undefined);
  const grantQuery = fundRecord.query;
  const assignedGrant = form.fundId ? fundRecord.grant : null;

  // Available balance on the chosen fund: received on its tranches (Inflow Budget) − debit notes already charged to it.
  const inflowLinesQuery = useInflowBudgetLines();
  const inflowLinesById = useMemo(() => {
    const map = new Map();
    (inflowLinesQuery.data || []).forEach((line) => map.set(Number(line.id), line));
    return map;
  }, [inflowLinesQuery.data]);
  const currentFundProfile = form.fundId ? fundRecord.profile : null;

  const grantBalance = currentFundProfile
    ? computeGrantBalance({
        fundProfile: currentFundProfile,
        grant: assignedGrant,
        inflowLinesById,
        notes: allNotes,
        credits: allCredits,
      })
    : null;

  // ── Validation ──────────────────────────────────────────────────────────
  const amount = Number(form.amount);
  const spentNow = form.line ? rowSpent(form.line, debitTotals) : 0;
  const thisNote = amount > 0 ? amount : 0;
  const remainingAfter = form.line ? rowRemaining(form.line, debitTotals) - thisNote : 0;
  // The debit notes Issue creates: one per group of entries sharing outflow line, payee, donor and fund.
  // Notes on the same line use its remaining budget in turn.
  const notes = useMemo(() => {
    const used = new Map();
    return splitIntoNotes(journals).map((n) => {
      const line = lines.find((l) => l.id === n.first.outflowLineId) || null;
      const remainingBefore = line ? rowRemaining(line, debitTotals) - (used.get(line.id) || 0) : 0;
      if (line) used.set(line.id, (used.get(line.id) || 0) + n.total);
      return { ...n, line, remainingBefore, remainingAfter: remainingBefore - n.total, over: Boolean(line) && remainingBefore - n.total < 0 };
    });
  }, [journals, lines, debitTotals]);
  const multi = notes.length > 1;
  const overCount = notes.filter((n) => n.over).length;
  // A note that takes its line over budget needs a reason (the server requires one). It isn't picked
  // here: it comes from the note's journal entries, which record it when they are entered over budget.
  const isOverBudget = multi ? overCount > 0 : Boolean(form.line) && remainingAfter < 0;
  const reasonOf = (entries) => entries.find((e) => e.overBudgetReason)?.overBudgetReason || null;
  const overNotes = multi ? notes.filter((n) => n.over) : isOverBudget && notes.length ? [notes[0]] : [];
  const noReason = overNotes.find((n) => !reasonOf(n.entries));
  // A debit charged to a fund can't be for more than the fund has available (the server checks the same).
  const fundAvailable = grantBalance && !inflowLinesQuery.isLoading && !inflowLinesQuery.isError ? Math.max(grantBalance.available, 0) : null;
  // With several notes each amount is its entries' total, so the amount isn't edited (the server checks fund balances).
  const amountError = multi
    ? null
    : amount > 0
      ? fundAvailable != null && amount > fundAvailable
        ? fundAvailable > 0
          ? `Only ${formatInrExact(fundAvailable)} available on this fund`
          : 'No balance available on this fund'
        : null
      : 'Enter an amount greater than zero';

  // Keys in on-page order — the "Still needed" summary lists them this way.
  const errors = {
    date: form.date ? null : 'Required',
    book: form.book ? null : 'Required',
    journalCodes: !form.journalCodes.length
      ? 'Select at least one journal entry'
      : notes.find((n) => !n.line)
        ? `The outflow line of ${notes.find((n) => !n.line).first.id} no longer exists`
        : null,
    amount: amountError,
    reason: noReason ? `${noReason.first.outflowLineId} goes over budget, but none of its journal entries has an over-budget reason` : null,
    // The payee comes from the journal entry too (the server requires one).
    payee: notes.find((n) => !n.first.payee) ? `${notes.find((n) => !n.first.payee).first.id} has no payee` : null,
    groupId: form.groupId ? null : 'Select a group',
  };
  const isValid = Object.values(errors).every((e) => !e);
  const show = (field) => (submitted || touched[field] ? errors[field] : null);
  const missing = Object.keys(errors)
    .filter((k) => errors[k])
    .map((k) => FIELD_LABELS[k]);
  // The summary panel's checklist: required fields in page order (payee only when the entry lacks one).
  const checklist = ['book', 'journalCodes', 'date', 'amount', ...(isOverBudget ? ['reason'] : []), ...(errors.payee ? ['payee'] : []), 'groupId'].map(
    (key) => ({ key, label: FIELD_LABELS[key], done: !errors[key] }),
  );

  // ── Handlers ────────────────────────────────────────────────────────────
  /**
   * Mapping journal entries sets the outflow line, donor, fund and payee they share (not editable here)
   * and the Book; the amount fills in as their total and the group as the first entry's — those two can
   * still be changed.
   */
  const handleJournalChange = (entries) =>
    setForm((f) => {
      const picked = (entries || []).slice(0, MAX_MAPPED_JOURNALS);
      if (!picked.length) return { ...f, journalCodes: [], line: null, donorId: '', fundId: '', amount: '' };
      const [first] = picked;
      const single = splitIntoNotes(picked).length === 1;
      const groupKnown = first.group && (groupsQuery.data || []).some((g) => g.id === first.group.id && g.status === 'ACTIVE');
      return {
        ...f,
        journalCodes: picked.map((e) => e.id),
        line: single ? lines.find((l) => l.id === first.outflowLineId) || null : null,
        donorId: single ? (first.donor?.id ?? '') : '',
        fundId: single ? (first.fundProfile?.id ?? '') : '',
        amount: String(journalTotal(picked)),
        groupId: f.journalCodes.length && f.groupId ? f.groupId : groupKnown ? first.group.id : f.groupId,
      };
    });
  // The Book is picked first and filters the journal entries; changing it drops entries picked in the old book.
  const handleBookChange = (opt) =>
    setForm((f) => {
      const book = opt?.value || '';
      if (book === f.book) return f;
      const cleared = f.journalCodes.length ? { journalCodes: [], line: null, donorId: '', fundId: '', amount: '' } : {};
      return { ...f, ...cleared, book, bankAccountId: '' };
    });
  const handleGroupChange = (opt) => setForm((f) => ({ ...f, groupId: opt?.value || '' }));
  const removeJournal = (code) => handleJournalChange(journals.filter((e) => e.id !== code));

  const [dragOver, setDragOver] = useState(false);
  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    e.target.value = ''; // allow re-picking the same file after removing it
    acceptFile(file);
  };
  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    acceptFile(e.dataTransfer.files?.[0] || null);
  };
  const acceptFile = (file) => {
    if (!file) return;
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setFileError(`File is larger than ${MAX_MB} MB`);
      return;
    }
    setFileError(null);
    setValue('file', file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setSaveError(null);
    if (!isValid) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // The grant on a fund profile, for notes other than the form's own fund (fetched once, then cached).
    const grantFor = async (fundId) => {
      if (fundId == null || fundId === '') return null;
      const data = await queryClient.fetchQuery({ queryKey: queryKeys.funding.detail(fundId), queryFn: () => fundingService.get(fundId) });
      return data?.grant || null;
    };
    const toInput = (n, index, grant) => ({
      outflowLineId: n.line.id,
      date: form.date,
      // One note: the amount as entered. Several: each note is its own entries' total.
      amount: multi ? n.total : amount,
      overBudgetReasonId: (multi ? n.over : isOverBudget) ? (reasonOf(n.entries)?.id ?? null) : null, // from the journal entries
      book: form.book,
      // Outflow line, payee, donor and fund come from the note's journal entries.
      payeeCategory: n.first.payeeCategory || null,
      payee: n.first.payee || null,
      // Optional here; the server needs a name, so a note without one is saved as "Not specified".
      paymentMode: snapshot(paymentModeOptions, form.paymentModeId) || notSpecifiedRef,
      bankAccount: snapshot(bankAccountOptions, form.bankAccountId),
      group: snapshot(groupOptions, form.groupId),
      ledger: null,
      donor: n.first.donor || null,
      fundProfile: n.first.fundProfile || null,
      grant: grant ? { id: grant.id, name: grant.agreementName || 'Grant agreement' } : null,
      // The journal entries' codes are the note's reference: it links them without a server change.
      reference: n.entries.map((e) => e.id).join(', '),
      // A Tally voucher can be on one debit note only, so it goes on the first.
      tallyVoucherType: index === 0 ? form.tallyVoucherType : '',
      tallyVoucherNo: index === 0 ? form.tallyVoucherNo : '',
      remarks: form.remarks,
      // Only the file name is saved for now — there's no file upload service yet.
      attachment: form.file ? { name: form.file.name } : null,
    });

    const issued = [];
    setIssuing(true);
    try {
      for (const [index, n] of notes.entries()) {
        const grant = multi ? await grantFor(n.first.fundProfile?.id) : assignedGrant;
        const note = await createNote.mutateAsync({ actor: user?.name || 'You', input: toInput(n, index, grant) });
        issued.push({ note, n });
      }
      if (issued.length === 1) navigate(`/debit-notes/${issued[0].note.id}`, { state: { justIssued: true } });
      else navigate('/debit-notes');
    } catch (err) {
      // Server rule failures (e.g. an over-budget note without a reason) come back readable.
      const fieldMessage = err.fieldErrors ? Object.values(err.fieldErrors).find(Boolean) : null;
      const message = fieldMessage || err.message || 'Could not issue the debit note.';
      if (issued.length) {
        // Notes already issued keep their entries; leave only the rest on the form to try again.
        const done = new Set(issued.flatMap((x) => x.n.entries.map((e) => e.id)));
        handleJournalChange(journals.filter((e) => !done.has(e.id)));
        setSaveError(
          `Issued ${issued.map((x) => x.note.id).join(', ')}. The next debit note was not issued: ${message} Its journal entries are still on the form.`,
        );
      } else {
        setSaveError(message);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIssuing(false);
    }
  };

  const backTo = searchParams.get('line') ? `/outflow-budget/${searchParams.get('line')}` : '/debit-notes';
  const mastersFailed = paymentModesQuery.isError || groupsQuery.isError || bankDetailsQuery.isError;

  return (
    <Box>
      <PageHeader
        title="New Debit Note"
        subtitle="Record a debit (out) payment mapped to journal entries. It is added to the Spent of their outflow line."
        actions={
          <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={() => navigate(backTo)}>
            {searchParams.get('line') ? `Back to ${searchParams.get('line')}` : 'Back to List'}
          </Button>
        }
      />

      {mastersFailed ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Could not load payment modes, groups or bank accounts from the server. Check the connection and reload this page.
        </Alert>
      ) : null}
      {submitted && !isValid ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          Still needed: {missing.join(', ')}.
        </Alert>
      ) : null}
      {saveError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {saveError}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate>
        <Grid container spacing={2.5} alignItems="flex-start">
          <Grid size={{ xs: 12, lg: 8 }}>
            <FormSection
              color="primary"
              number="01"
              icon={MenuBookOutlinedIcon}
              title="Book & Journal Entries"
              description="Choose the book, then the journal entries this payment settles."
            >
              <Grid size={{ xs: 12, sm: 5 }}>
                <SearchableSelect
                  label="Book *"
                  options={BOOKS}
                  value={BOOKS.find((o) => o.value === form.book) || null}
                  onChange={handleBookChange}
                  error={show('book')}
                  helperText={journals.length ? 'Changing it clears the entries picked' : 'Only entries in this book are listed'}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 7 }}>
                <Autocomplete
                  multiple
                  disableCloseOnSelect
                  filterSelectedOptions
                  options={journalLimitReached ? [] : sortedJournalOptions}
                  groupBy={(e) => e.outflowLineId || 'No outflow line'}
                  loading={journalQuery.isLoading}
                  value={journals}
                  onChange={(_, entries) => handleJournalChange(entries)}
                  onBlur={touch('journalCodes')}
                  getOptionLabel={(e) => `${e.id} ${e.outflowLineId || ''} ${e.payee?.name || ''} ${e.lineDescription || ''}`}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  noOptionsText={
                    journalLimitReached
                      ? `A debit note can map at most ${MAX_MAPPED_JOURNALS} journal entries`
                      : journal
                        ? `No other unmapped ${form.book} journal entries`
                        : lineFilter
                          ? `No unmapped ${form.book} journal entries on ${lineFilter}`
                          : `No unmapped journal entries in the ${form.book} book`
                  }
                  // The picked entries are listed below the field, so no chips inside it.
                  renderTags={() => null}
                  renderGroup={(params) => (
                    <li key={params.key}>
                      <Box
                        sx={{
                          position: 'sticky',
                          top: -8,
                          zIndex: 1,
                          px: 2,
                          py: 0.75,
                          bgcolor: 'var(--card2)',
                          borderBottom: '1px solid',
                          borderColor: 'divider',
                        }}
                      >
                        <Typography sx={{ ...CAPS_SX, fontFamily: 'monospace', letterSpacing: '0.02em' }}>{params.group}</Typography>
                      </Box>
                      <Box component="ul" sx={{ p: 0 }}>
                        {params.children}
                      </Box>
                    </li>
                  )}
                  renderOption={({ key, ...props }, e) => (
                    <Box component="li" key={key} {...props} sx={{ display: 'block !important', py: '8px !important' }}>
                      <Stack direction="row" spacing={1.25} alignItems="baseline">
                        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, flexShrink: 0 }}>
                          {e.id}
                        </Typography>
                        <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 500 }}>
                          {e.payee?.name || 'No payee'}
                        </Typography>
                        <Typography variant="body2" sx={{ ...MONEY_SX, fontWeight: 700, flexShrink: 0 }}>
                          {formatInrExact(e.amount)}
                        </Typography>
                      </Stack>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                        {[formatDate(e.date), e.fundProfile?.name || 'No fund', e.tallyVoucherNo ? `Tally #${e.tallyVoucherNo}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </Typography>
                    </Box>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={journals.length ? `Journal entries · ${journals.length} picked` : 'Journal entries'}
                      required
                      placeholder={journals.length ? 'Add more entries' : 'Search JE code, line or payee'}
                      error={Boolean(show('journalCodes'))}
                      helperText={
                        show('journalCodes') ||
                        (multi
                          ? `Makes ${notes.length} debit notes — one per line, payee, donor and fund`
                          : 'A different line, payee, donor or fund makes its own note')
                      }
                    />
                  )}
                />
                {journalQuery.isSuccess && !journals.length && !journalOptions.length ? (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -1 }}>
                    No posted {form.book} journal entries are waiting to be mapped. Try the other book, or{' '}
                    <Link component={RouterLink} to="/journal-entries/new">
                      create a journal entry
                    </Link>
                    . (Journal entries are saved in this browser only.)
                  </Typography>
                ) : null}
              </Grid>
              <Grid size={12}>{journals.length ? <JournalEntryList notes={notes} onRemove={removeJournal} /> : <JournalEmptyHint />}</Grid>
            </FormSection>

            <FormSection
              color="primary"
              number="02"
              icon={PaymentsOutlinedIcon}
              title="Payment"
              description="When and how it was paid, and what it does to the budget."
            >
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  fullWidth
                  required
                  type="date"
                  label="Date"
                  value={form.date}
                  onChange={set('date')}
                  error={Boolean(show('date'))}
                  helperText={show('date') || ' '}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField
                  fullWidth
                  required
                  type="number"
                  label={multi ? 'Total amount' : 'Amount'}
                  value={form.amount}
                  onChange={set('amount')}
                  onBlur={touch('amount')}
                  disabled={multi}
                  error={Boolean(show('amount'))}
                  helperText={show('amount') || (multi ? "Each note is its entries' total" : "Starts as the entries' total")}
                  slotProps={{
                    htmlInput: { min: 0, step: 'any' },
                    input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <SearchableSelect
                  label="Payment mode"
                  options={paymentModeOptions}
                  value={paymentModeOptions.find((o) => o.value === form.paymentModeId) || null}
                  onChange={(opt) => setValue('paymentModeId', opt?.value || '')}
                  loading={paymentModesQuery.isLoading}
                  placeholder="Optional"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  label="Bank account"
                  options={bankAccountOptions}
                  value={bankAccountOptions.find((o) => o.value === form.bankAccountId) || null}
                  onChange={(opt) => setValue('bankAccountId', opt?.value || '')}
                  loading={bankDetailsQuery.isLoading}
                  disabled={!bankDetailsQuery.isLoading && bankAccountOptions.length === 0}
                  placeholder={!bankDetailsQuery.isLoading && bankAccountOptions.length === 0 ? `No active ${form.book} accounts` : undefined}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  label="Group / payment group *"
                  options={groupOptions}
                  value={groupOptions.find((o) => o.value === form.groupId) || null}
                  onChange={handleGroupChange}
                  loading={groupsQuery.isLoading}
                  error={show('groupId')}
                />
              </Grid>
              {overNotes.length ? (
                <Grid size={12}>
                  <Box
                    sx={{
                      px: 2,
                      py: 1.25,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: noReason ? 'error.main' : 'warning.main',
                      bgcolor: noReason ? 'var(--err-bg)' : 'var(--warn-bg)',
                    }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
                      Over budget — reason from the journal {overNotes.length === 1 && overNotes[0].entries.length === 1 ? 'entry' : 'entries'}
                    </Typography>
                    {overNotes.map((n) => {
                      const reason = reasonOf(n.entries);
                      const from = n.entries.find((e) => e.overBudgetReason);
                      return (
                        <Typography key={n.key} variant="body2" sx={{ color: reason ? 'text.primary' : 'error.main' }}>
                          <Box component="span" sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }}>
                            {n.first.outflowLineId}
                          </Box>
                          {reason
                            ? ` · ${reason.name} (from ${from.id})`
                            : ` · none of ${n.entries.map((e) => e.id).join(', ')} has a reason. Cancel the entry and record it again with an over-budget reason.`}
                        </Typography>
                      );
                    })}
                  </Box>
                </Grid>
              ) : null}
              {multi ? (
                <Grid size={12}>
                  <NotesBudgetTable notes={notes} />
                </Grid>
              ) : null}
              {form.line ? (
                <Grid size={12}>
                  <BudgetStrip line={form.line} spentBefore={spentNow} thisNote={thisNote} remainingAfter={remainingAfter} />
                </Grid>
              ) : null}
              {grantBalance ? (
                <Grid size={12}>
                  <FundBalanceStrip
                    balance={grantBalance}
                    thisNote={thisNote}
                    loading={inflowLinesQuery.isLoading || (Boolean(form.fundId) && grantQuery.isLoading)}
                    failed={inflowLinesQuery.isError}
                  />
                </Grid>
              ) : null}
            </FormSection>

            <FormSection
              color="primary"
              number="03"
              icon={DescriptionOutlinedIcon}
              title="Tally, Notes & Attachment"
              description="All optional: the Tally voucher, remarks and the supporting bill."
            >
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Tally voucher no."
                  placeholder="e.g. 118"
                  value={form.tallyVoucherNo}
                  onChange={set('tallyVoucherNo')}
                  error={Boolean(form.tallyVoucherType.trim() && !form.tallyVoucherNo.trim())}
                  helperText={
                    form.tallyVoucherType.trim() && !form.tallyVoucherNo.trim()
                      ? 'Enter the voucher number too'
                      : multi
                        ? 'Goes on debit note 1 only'
                        : 'Optional · one debit note per voucher'
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Tally voucher type"
                  placeholder="e.g. Payment"
                  value={form.tallyVoucherType}
                  onChange={set('tallyVoucherType')}
                  helperText="If it is already in Tally"
                />
              </Grid>
              <Grid size={{ xs: 12, md: 7 }}>
                <TextField
                  fullWidth
                  multiline
                  minRows={3}
                  maxRows={8}
                  label="Remarks"
                  placeholder="Anything the approver should know"
                  value={form.remarks}
                  onChange={set('remarks')}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 5 }}>
                {form.file ? (
                  <Stack
                    direction="row"
                    spacing={1.5}
                    alignItems="center"
                    sx={{ height: '100%', minHeight: 100, px: 2, borderRadius: 2, border: '1px solid', borderColor: 'success.main', bgcolor: 'var(--ok-bg)' }}
                  >
                    <InsertDriveFileOutlinedIcon sx={{ color: 'success.main' }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={form.file.name}>
                        {form.file.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {Math.max(1, Math.round(form.file.size / 1024))} KB · attached
                      </Typography>
                    </Box>
                    <Tooltip title="Remove file">
                      <IconButton size="small" onClick={() => setValue('file', null)} aria-label="Remove file">
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                ) : (
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), fileInputRef.current?.click())}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    sx={{
                      height: '100%',
                      minHeight: 100,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 0.5,
                      px: 2,
                      textAlign: 'center',
                      cursor: 'pointer',
                      borderRadius: 2,
                      border: '1.5px dashed',
                      borderColor: dragOver ? 'primary.main' : 'divider',
                      bgcolor: dragOver ? 'var(--info-bg)' : 'var(--card2)',
                      transition: 'border-color .15s ease, background-color .15s ease',
                      '&:hover, &:focus-visible': { borderColor: 'primary.main', outline: 'none' },
                    }}
                  >
                    <UploadFileIcon sx={{ color: 'text.secondary' }} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      Attach bill / receipt
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Drop a file here or click · PDF, JPG or PNG, up to {MAX_MB} MB
                    </Typography>
                  </Box>
                )}
                <input ref={fileInputRef} type="file" hidden accept={ATTACHMENT_ACCEPT} onChange={handleFileChange} aria-label="Bill or receipt file" />
                {fileError ? (
                  <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
                    {fileError}
                  </Typography>
                ) : null}
              </Grid>
            </FormSection>

            {/* Total + actions, kept in view at the bottom of the screen (as on the credit note form) */}
            <Card
              variant="outlined"
              sx={{
                position: 'sticky',
                bottom: 16,
                zIndex: 2,
                mt: 0.5,
                px: { xs: 2, md: 2.5 },
                py: 1.5,
                borderRadius: 3,
                display: 'flex',
                gap: 2,
                alignItems: 'center',
                flexWrap: 'wrap',
                boxShadow: 'var(--shadow)',
              }}
            >
              <Box sx={{ flex: 1, minWidth: 200 }}>
                <Typography sx={CAPS_SX}>
                  {multi ? `${notes.length} debit notes` : 'Debit note'} total · {form.book}
                  {journals.length ? ` · ${journals.length === 1 ? '1 journal entry' : `${journals.length} journal entries`}` : ''}
                </Typography>
                <Typography sx={{ ...MONEY_SX, fontSize: 22, fontWeight: 700, color: thisNote ? 'error.main' : 'text.disabled' }}>
                  {formatInrExact(thisNote || 0)}
                </Typography>
              </Box>
              <Button variant="outlined" size="large" onClick={() => navigate(backTo)} sx={{ px: 3, fontWeight: 700 }}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="contained"
                size="large"
                startIcon={<SaveIcon />}
                disabled={issuing}
                sx={{ px: 4, fontWeight: 700, borderRadius: 2 }}
              >
                {issuing ? 'Issuing…' : multi ? `Issue ${notes.length} Debit Notes` : 'Issue Debit Note'}
              </Button>
            </Card>
          </Grid>

          <Grid
            size={{ xs: 12, lg: 4 }}
            sx={{ position: { lg: 'sticky' }, top: { lg: 72 }, maxHeight: { lg: 'calc(100vh - 88px)' }, overflowY: { lg: 'auto' } }}
          >
            <NoteSummary
              notes={notes}
              entry={journal}
              line={form.line}
              date={form.date}
              book={BOOKS.find((o) => o.value === form.book)?.label || form.book}
              paymentMode={paymentModeOptions.find((o) => o.value === form.paymentModeId)?.label}
              group={groupOptions.find((o) => o.value === form.groupId)?.label}
              checklist={checklist}
              submitted={submitted}
            />
          </Grid>
        </Grid>
      </form>
    </Box>
  );
}
