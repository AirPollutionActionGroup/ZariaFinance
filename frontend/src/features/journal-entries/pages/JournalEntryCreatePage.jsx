import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import SaveIcon from '@mui/icons-material/Save';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../core/auth/index.js';
import { SearchableSelect } from '../../../components/SearchableSelect.jsx';
import { ErrorState, LoadingState, PageHeader } from '../../../shared/components/index.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { useOutflowRows } from '../../outflow-budget/hooks/useOutflow.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { useDonorFunding, useFundingRecord } from '../../funding-agreements/hooks/useFunding.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { useCreditNotes } from '../../credit-notes/hooks/useCreditNotes.js';
import { computeGrantBalance } from '../../debit-notes/lib/grantBalance.js';
import { FundBalanceStrip } from '../../debit-notes/components/FundBalanceStrip.jsx';
import { BOOKS, donorBook } from '../../donor-management/lib/donorBook.js';
import { useEmployees } from '../../employee-list/hooks/useEmployees.js';
import { useVendors } from '../../vendor-registration/hooks/useVendors.js';
import { FundSuggestionBanner } from '../../debit-notes/components/FundSuggestionBanner.jsx';
import { FundSuggestionsDialog } from '../../debit-notes/components/FundSuggestionsDialog.jsx';
import { PAYEE_CATEGORIES } from '../../debit-notes/constants.js';
import { Fact, FormSection, MONEY_SX } from '../../credit-notes/components/NoteLayout.jsx';
import { useCreateJournalEntry, useJournalEntries, useJournalEntry, useJournalNoteLinks, useUpdateJournalEntry } from '../hooks/useJournalEntries.js';
import { JOURNAL_STATUS } from '../lib/journalStore.js';
import { useDebitNotes } from '../../debit-notes/hooks/useDebitNotes.js';
import { debitTotalsByLine } from '../../debit-notes/lib/debitTotals.js';
import { mappedJournalCodes } from '../../debit-notes/lib/journalMapping.js';
import { rowRemaining } from '../../outflow-budget/lib/spent.js';
import { useActiveOverBudgetReasons } from '../../masters/hooks/useOverBudgetReasons.js';
import { duplicateWarnings, grantLimitMessage } from '../lib/journalRules.js';
import { readAttachment, toJournalForm, toStoredEntry } from '../mappers/journalMapper.js';
import {
  attachmentError,
  FIELD_LABELS,
  emptyJournalForm,
  isValidJournal,
  JOURNAL_ATTACHMENT_ACCEPT,
  JOURNAL_ATTACHMENT_MAX_BYTES,
  missingFields,
  validateJournal,
} from '../lib/validateJournal.js';

/** Employee Master statuses that can still be paid (same as Debit Notes). */
const PAYABLE_EMPLOYEE_STATUSES = ['Active', 'On Notice'];
const MAX_KB = JOURNAL_ATTACHMENT_MAX_BYTES / 1024;
const todayLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

const CAPS_SX = { textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 10.5, fontWeight: 600, color: 'text.secondary' };
const money = (v) => (v < 0 ? `−${formatInrExact(-v)}` : formatInrExact(v));

/** Right side of an outflow line option: what's available on it, out of its budget. */
function LineAvailable({ available, budget }) {
  if (available == null) return null;
  const none = available <= 0;
  return (
    <Box sx={{ flexShrink: 0, textAlign: 'right', ...MONEY_SX }}>
      <Typography variant="body2" sx={{ fontWeight: 700, color: available < 0 ? 'error.main' : none ? 'text.disabled' : 'success.main' }}>
        {available < 0 ? `${formatInrExact(-available)} over` : formatInrExact(available)}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {available < 0 ? 'over budget' : 'available'}
        {budget != null ? ` of ${formatInrExact(Number(budget) || 0)}` : ''}
      </Typography>
    </Box>
  );
}

/** The fund doesn't have enough for this entry: say what that means, without stopping the save. */
function FundShortNotice({ fund, available, shortBy, nothingReceived, grantTotal, grantLeft, amount }) {
  // Past the grant total: that one stops the save (see validateJournal), so it's said in red.
  if (grantLeft != null && amount > grantLeft) {
    return (
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <InfoOutlinedIcon sx={{ fontSize: 19, color: 'error.main', mt: 0.15 }} />
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 700, color: 'error.main' }}>
            {grantLimitMessage(fund, Math.max(grantLeft, 0), grantTotal)}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            An entry can&apos;t be for more than what&apos;s left of the grant (after debit notes and entries waiting). Lower the amount or pick another fund.
          </Typography>
        </Box>
      </Stack>
    );
  }
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start">
      <InfoOutlinedIcon sx={{ fontSize: 19, color: 'warning.main', mt: 0.15 }} />
      <Box>
        <Typography variant="body2" sx={{ fontWeight: 700, color: 'warning.main' }}>
          {nothingReceived
            ? `Nothing received on ${fund} yet`
            : available > 0
              ? `${fund} has ${formatInrExact(available)} available — ${formatInrExact(shortBy)} short`
              : `${fund} has no balance left`}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          You can still save this entry. Its debit note can be issued once the fund receives {formatInrExact(shortBy)} more, or you can pick another fund.
        </Typography>
      </Box>
    </Stack>
  );
}

/** Right-hand panel: what the entry records, its effect on the line, and what's still needed. */
function EntrySummary({ form, amount, budget, overBudget, payee, group, donor, fund, fundShortBy = 0, overGrant = false, reason, checklist, submitted }) {
  const done = checklist.filter((c) => c.done).length;
  const empty = (
    <Typography variant="body2" color="text.disabled">
      —
    </Typography>
  );
  const payeeCategory = PAYEE_CATEGORIES.find((c) => c.value === form.payeeCategory)?.label;
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 1.75, bgcolor: 'var(--card2)', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography sx={CAPS_SX}>This entry records</Typography>
        <Typography sx={{ ...MONEY_SX, fontSize: 26, fontWeight: 700, lineHeight: 1.25, color: amount ? 'text.primary' : 'text.disabled' }}>
          {formatInrExact(amount || 0)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {form.date ? formatDate(form.date) : 'No date'} · {BOOKS.find((b) => b.value === form.book)?.label || form.book || 'No book'}
        </Typography>
      </Box>
      <Stack spacing={1.75} sx={{ px: 2.5, py: 2 }}>
        <Fact label="Outflow line">
          {form.line ? (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5 }}>
                {form.line.id}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }} title={form.line.line}>
                {form.line.line}
              </Typography>
            </Box>
          ) : (
            empty
          )}
        </Fact>
        {budget ? (
          <Box
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 2,
              bgcolor: overBudget ? 'var(--warn-bg)' : 'var(--card2)',
              border: '1px solid',
              borderColor: overBudget ? 'warning.main' : 'divider',
            }}
          >
            <Stack direction="row" justifyContent="space-between" sx={MONEY_SX}>
              <Typography variant="caption" color="text.secondary">
                Left on the line
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {money(budget.remaining)}
              </Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between" sx={MONEY_SX}>
              <Typography variant="caption" color="text.secondary">
                After this entry
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 700, color: overBudget ? 'error.main' : 'success.main' }}>
                {money(budget.after)}
              </Typography>
            </Stack>
            {overBudget ? (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.5, fontWeight: 600, color: reason ? 'warning.main' : 'error.main' }}>
                Over budget · {reason || 'reason needed'}
              </Typography>
            ) : null}
          </Box>
        ) : null}
        <Fact label="Payee">
          {payee ? (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={payee}>
                {payee}
              </Typography>
              {payeeCategory ? (
                <Typography variant="caption" color="text.secondary">
                  {payeeCategory}
                </Typography>
              ) : null}
            </Box>
          ) : (
            empty
          )}
        </Fact>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.75 }}>
          <Fact label="Group">{group || empty}</Fact>
          <Fact label="Fund">{fund ? `${fund}${donor ? ` · ${donor}` : ''}` : donor ? `${donor} · pick a fund` : 'Not charged to a fund'}</Fact>
        </Box>
        {overGrant ? (
          <Typography variant="caption" sx={{ display: 'block', mt: -0.75, fontWeight: 600, color: 'error.main' }}>
            More than what&apos;s left of the grant · lower the amount
          </Typography>
        ) : fundShortBy ? (
          <Typography variant="caption" sx={{ display: 'block', mt: -0.75, fontWeight: 600, color: 'warning.main' }}>
            Fund {formatInrExact(fundShortBy)} short · debit note waits for receipts
          </Typography>
        ) : null}
      </Stack>
      <Divider />
      <Box sx={{ px: 2.5, py: 2 }}>
        <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
          <Typography sx={{ ...CAPS_SX, flex: 1 }}>Before you save</Typography>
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

/** New journal entry — /journal-entries/new. Saved in this browser only (no server API yet). */
export function JournalEntryCreatePage() {
  return <JournalEntryForm />;
}

/**
 * Edit a journal entry — /journal-entries/:id/edit. Waits for the entry and the outflow lines
 * (to find its line) before the form starts. Cancelled entries, and entries already on a debit
 * note (the issued note would no longer match), can't be edited.
 */
export function JournalEntryEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const entryQuery = useJournalEntry(id);
  const linesQuery = useOutflowRows();
  const { links, ready } = useJournalNoteLinks();
  const back = (
    <Button startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 2, color: 'text.secondary' }} onClick={() => navigate(`/journal-entries/${id}`)}>
      {id}
    </Button>
  );
  if (entryQuery.isError || linesQuery.isError) {
    const failed = entryQuery.isError ? entryQuery : linesQuery;
    return (
      <>
        {back}
        <ErrorState error={failed.error} onRetry={failed.refetch} />
      </>
    );
  }
  if (entryQuery.isPending || linesQuery.isPending || !ready) return <LoadingState label="Loading journal entry…" />;
  const entry = entryQuery.data;
  const noteCode = links.get(entry.id);
  if (entry.status === JOURNAL_STATUS.CANCELLED || noteCode) {
    return (
      <>
        {back}
        <Alert severity="info">
          {noteCode ? (
            <>
              {entry.id} is on debit note{' '}
              <RouterLink to={`/debit-notes/${noteCode}`} style={{ fontWeight: 700 }}>
                {noteCode}
              </RouterLink>
              , so it can&apos;t be edited — the issued note would no longer match it.
            </>
          ) : (
            `${entry.id} is cancelled, so it can't be edited.`
          )}
        </Alert>
      </>
    );
  }
  return <JournalEntryForm entry={entry} initial={toJournalForm(entry, linesQuery.data || [])} />;
}

/** The journal entry form: a new entry, or `entry` (with its `initial` form state) being edited. */
function JournalEntryForm({ entry = null, initial = null }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const createEntry = useCreateJournalEntry();
  const updateEntry = useUpdateJournalEntry();
  const saving = createEntry.isPending || updateEntry.isPending;
  const editing = Boolean(entry);
  const backTo = editing ? `/journal-entries/${entry.id}` : '/journal-entries';
  const [form, setForm] = useState(() => initial || emptyJournalForm(todayLocal()));
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const fileInputRef = useRef(null);

  const setValue = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const set = (field) => (e) => setValue(field, e.target.value);
  const touch = (field) => () => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));

  // ── Master data (server-backed, read only) ──
  const linesQuery = useOutflowRows();
  const lines = useMemo(() => linesQuery.data || [], [linesQuery.data]);

  const groupsQuery = usePaymentTypeGroups();
  const groupOptions = useMemo(
    () => (groupsQuery.data || []).filter((g) => g.status === 'ACTIVE').map((g) => ({ value: g.id, label: g.name })),
    [groupsQuery.data],
  );

  const employeesQuery = useEmployees();
  const vendorsQuery = useVendors();
  const payeeQuery = form.payeeCategory === 'EMPLOYEE' ? employeesQuery : vendorsQuery;
  const payeeOptions = useMemo(() => {
    if (form.payeeCategory === 'EMPLOYEE') {
      return (employeesQuery.data || [])
        .filter((e) => PAYABLE_EMPLOYEE_STATUSES.includes(e.status))
        .map((e) => ({ value: e.id, name: e.name, label: e.empId ? `${e.name} (${e.empId})` : e.name }));
    }
    if (form.payeeCategory === 'VENDOR') {
      return (vendorsQuery.data || [])
        .filter((v) => v.status === 'Active')
        .map((v) => ({ value: v.id, name: v.legalName, label: v.vendorCode ? `${v.legalName} (${v.vendorCode})` : v.legalName }));
    }
    return [];
  }, [form.payeeCategory, employeesQuery.data, vendorsQuery.data]);

  // A donor is booked LC or FC — only offer donors booked the same as the entry.
  const donorsQuery = useDonors();
  const donorOptions = useMemo(
    () => (donorsQuery.data || []).filter((d) => donorBook(d) === form.book).map((d) => ({ value: d.id, label: d.donorName })),
    [donorsQuery.data, form.book],
  );
  const fundProfilesQuery = useDonorFunding(form.donorId || undefined);
  const fundOptions = useMemo(
    () =>
      (fundProfilesQuery.data || [])
        .filter((r) => r.profileId != null)
        .map((r) => ({
          value: r.profileId,
          label: [r.profileCode, r.title || (r.classCode ? `Class ${r.classCode}` : 'Fund profile')].filter(Boolean).join(' · '),
        })),
    [fundProfilesQuery.data],
  );

  // ── Budget check ──
  // What's left on the line: its remaining budget after debit notes, less the posted journal
  // entries on it that no debit note has picked up yet (they will be noted too).
  const amount = Number(form.amount) > 0 ? Number(form.amount) : 0;
  const debitNotesQuery = useDebitNotes();
  const journalQuery = useJournalEntries();
  const budget = useMemo(() => {
    if (!form.line || !debitNotesQuery.data) return null;
    const mapped = mappedJournalCodes(debitNotesQuery.data);
    const pending = (journalQuery.data || []).filter(
      (e) => e.status === JOURNAL_STATUS.POSTED && e.outflowLineId === form.line.id && !mapped.has(e.id) && e.id !== entry?.id,
    );
    const pendingTotal = pending.reduce((sum, e) => sum + e.amount, 0);
    const remaining = rowRemaining(form.line, debitTotalsByLine(debitNotesQuery.data)) - pendingTotal;
    return { remaining, pendingCount: pending.length, pendingTotal, after: remaining - amount };
  }, [form.line, debitNotesQuery.data, journalQuery.data, amount, entry?.id]);
  const overBudget = Boolean(budget) && amount > 0 && budget.after < 0;
  // What's available on every line, for the outflow line list — worked out as above (before this entry).
  const availableByLine = useMemo(() => {
    if (!debitNotesQuery.data) return null;
    const mapped = mappedJournalCodes(debitNotesQuery.data);
    const debitTotals = debitTotalsByLine(debitNotesQuery.data);
    const pending = new Map();
    (journalQuery.data || [])
      .filter((e) => e.status === JOURNAL_STATUS.POSTED && !mapped.has(e.id) && e.id !== entry?.id)
      .forEach((e) => pending.set(e.outflowLineId, (pending.get(e.outflowLineId) || 0) + e.amount));
    return new Map((lines || []).map((l) => [l.id, rowRemaining(l, debitTotals) - (pending.get(l.id) || 0)]));
  }, [lines, debitNotesQuery.data, journalQuery.data, entry?.id]);
  // Over-budget reasons come from Masters → Over-budget reasons (active ones).
  const reasonsQuery = useActiveOverBudgetReasons();
  const reasonOptions = useMemo(() => (reasonsQuery.data || []).map((r) => ({ value: String(r.id), label: r.name })), [reasonsQuery.data]);

  // ── Fund balance ──
  // What the chosen fund has left: received on its tranches − debit notes charged to it (same as the
  // debit note form), less posted entries on the fund that no debit note has picked up yet.
  const fundRecord = useFundingRecord(form.fundId || undefined);
  const inflowLinesQuery = useInflowBudgetLines();
  const creditNotesQuery = useCreditNotes();
  const fundBalance = useMemo(() => {
    if (!form.fundId || !fundRecord.profile || !debitNotesQuery.data) return null;
    const inflowLinesById = new Map((inflowLinesQuery.data || []).map((l) => [Number(l.id), l]));
    const balance = computeGrantBalance({
      fundProfile: fundRecord.profile,
      grant: fundRecord.grant,
      inflowLinesById,
      notes: debitNotesQuery.data,
      credits: creditNotesQuery.data || [],
    });
    const mapped = mappedJournalCodes(debitNotesQuery.data);
    const waiting = (journalQuery.data || []).filter(
      (e) => e.status === JOURNAL_STATUS.POSTED && String(e.fundProfile?.id) === String(form.fundId) && !mapped.has(e.id) && e.id !== entry?.id,
    );
    return { balance, waiting: { count: waiting.length, total: waiting.reduce((sum, e) => sum + e.amount, 0) } };
  }, [form.fundId, fundRecord.profile, fundRecord.grant, inflowLinesQuery.data, debitNotesQuery.data, creditNotesQuery.data, journalQuery.data, entry?.id]);
  const fundLoading = Boolean(form.fundId) && (fundRecord.query.isLoading || inflowLinesQuery.isLoading || creditNotesQuery.isLoading);
  // An entry may be for more than the fund has available — it's saved, with a warning: its debit note
  // can't be issued until the fund has received enough (the server checks this at issue).
  // Unknown while loading or when receipts failed.
  const fundAvailable = fundBalance && !fundLoading && !inflowLinesQuery.isError ? fundBalance.balance.available - fundBalance.waiting.total : null;
  const fundShortBy = fundAvailable != null && amount > 0 && amount > fundAvailable ? amount - Math.max(fundAvailable, 0) : 0;
  const fundLabel = fundOptions.find((o) => o.value === form.fundId)?.label?.split(' · ')[0] || 'This fund';

  // ── Validation ──
  // The grant total is a hard limit: an entry can't take the fund past its grant (other debits and
  // waiting entries included). Not checked while loading, or when the fund has no grant agreement.
  const grantTotal = fundBalance?.balance.total ?? null;
  const grantLeft = grantTotal != null && !fundLoading ? grantTotal - fundBalance.balance.debited - fundBalance.waiting.total : null;
  const errors = validateJournal(form, { overBudget, grantLeft, grantTotal, fundCode: fundLabel });
  const overGrant = grantLeft != null && amount > 0 && amount > grantLeft;
  // Possible duplicates of saved entries (as the import warns): same Tally voucher, or same date + line + amount.
  const duplicates = duplicateWarnings(
    { date: form.date, outflowLineId: form.line?.id, amount, tallyVoucherNo: form.tallyVoucherNo, tallyVoucherType: form.tallyVoucherType },
    journalQuery.data || [],
    entry?.id,
  );
  const isValid = isValidJournal(errors);
  const show = (field) => (submitted || touched[field] ? errors[field] : null);

  // ── Handlers ──
  // An outflow line is booked LC or FC: picking one sets the Book, and a new Book clears donor and fund.
  const handleLineChange = (line) =>
    setForm((f) => {
      const book = line?.book || f.book;
      const bookChanged = book !== f.book;
      return { ...f, line, book, donorId: bookChanged ? '' : f.donorId, fundId: bookChanged ? '' : f.fundId };
    });
  const handleBookChange = (opt) => setForm((f) => ({ ...f, book: opt?.value || '', donorId: '', fundId: '' }));
  const handleDonorChange = (opt) => setForm((f) => ({ ...f, donorId: opt?.value || '', fundId: '' }));
  const handleSuggestionPick = (s) => setForm((f) => ({ ...f, donorId: s.donorId, fundId: s.fundProfileId }));
  const handleCategoryChange = (opt) => setForm((f) => ({ ...f, payeeCategory: opt?.value || '', payeeId: '' }));

  const [dragOver, setDragOver] = useState(false);
  const acceptFile = (file) => {
    if (!file) return;
    const problem = attachmentError(file);
    setFileError(problem);
    if (!problem) setValue('file', file);
  };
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setSaveError(null);
    if (!isValid) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    try {
      // A new file replaces the saved one; otherwise the saved one stays unless it was removed.
      const attachment = form.file ? await readAttachment(form.file) : form.existingAttachment || null;
      const stored = toStoredEntry(form, { payeeOptions, groupOptions, donorOptions, fundOptions, reasonOptions, overBudget }, attachment);
      const actor = user?.name || 'You';
      const saved = editing ? await updateEntry.mutateAsync({ code: entry.id, entry: stored, actor }) : await createEntry.mutateAsync({ entry: stored, actor });
      navigate(`/journal-entries/${saved.id}`, { state: editing ? { justEdited: true } : { justPosted: true } });
    } catch (err) {
      setSaveError(err.message || 'Could not save the journal entry.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // The summary panel's checklist: required fields (the reason only when over budget, the fund only with a donor).
  const checklist = ['line', 'amount', ...(overBudget ? ['reasonId'] : []), 'date', 'book', 'payeeId', 'groupId', ...(form.donorId ? ['fundId'] : [])].map(
    (key) => ({
      key,
      label: FIELD_LABELS[key],
      done: !errors[key],
    }),
  );
  const mastersFailed = linesQuery.isError || groupsQuery.isError || donorsQuery.isError || employeesQuery.isError || vendorsQuery.isError;
  const payeeNoun = form.payeeCategory === 'EMPLOYEE' ? 'employees' : 'vendors';

  return (
    <Box>
      <PageHeader
        title={editing ? `Edit ${entry.id}` : 'New Journal Entry'}
        subtitle={
          editing
            ? `Recorded by ${entry.createdBy || '—'} on ${formatDate(entry.createdAt)}. Its code stays the same.`
            : 'Record a payment against an outflow budget line. A debit note is raised from it later.'
        }
        actions={
          <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={() => navigate(backTo)}>
            {editing ? `Back to ${entry.id}` : 'Back to List'}
          </Button>
        }
      />

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2, mt: -1, color: 'text.secondary' }}>
        <InfoOutlinedIcon sx={{ fontSize: 16 }} />
        <Typography variant="caption">
          Saved in this browser only — not shared with other users, and doesn&apos;t change Spent, fund balances, reports or Tally.
        </Typography>
      </Stack>
      {mastersFailed ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Could not load outflow lines, employees, vendors, donors or groups from the server. Check the connection and reload this page.
        </Alert>
      ) : null}
      {submitted && !isValid ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          Still needed: {missingFields(errors).join(', ')}.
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
              icon={AccountBalanceWalletOutlinedIcon}
              title="Outflow Line & Amount"
              description="The budget line this payment is for, how much, and when."
            >
              <Grid size={{ xs: 12, md: 8 }}>
                <Autocomplete
                  options={lines}
                  loading={linesQuery.isLoading}
                  value={form.line}
                  onChange={(_, line) => handleLineChange(line)}
                  onBlur={touch('line')}
                  getOptionLabel={(l) => `${l.budgetCode} · ${l.lineCode} · Q${l.quarter} — ${l.line}`}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  // Wider than the field, so line names and the amount available sit on one row.
                  slotProps={{ popper: { placement: 'bottom-start', sx: { minWidth: { sm: 600 } } } }}
                  renderOption={({ key, ...props }, l) => (
                    <Box component="li" key={key} {...props} sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          <Box component="span" sx={{ fontFamily: 'monospace', mr: 1 }}>
                            {l.budgetCode} · {l.lineCode} · Q{l.quarter}
                          </Box>
                          {l.line}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[l.scope, l.categoryName, l.book, l.expectedDate ? `due ${formatDate(l.expectedDate)}` : null].filter(Boolean).join(' · ')}
                        </Typography>
                      </Box>
                      <LineAvailable available={availableByLine?.get(l.id)} budget={l.expectedAmount} />
                    </Box>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Outflow line"
                      required
                      placeholder="Search by line ID or description"
                      error={Boolean(show('line'))}
                      helperText={show('line') || ' '}
                    />
                  )}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <TextField
                  fullWidth
                  required
                  type="number"
                  label="Amount"
                  value={form.amount}
                  onChange={set('amount')}
                  onBlur={touch('amount')}
                  error={Boolean(show('amount'))}
                  helperText={show('amount') || ' '}
                  slotProps={{ htmlInput: { min: 0, step: 'any' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  type="date"
                  label="Date"
                  value={form.date}
                  onChange={set('date')}
                  onBlur={touch('date')}
                  error={Boolean(show('date'))}
                  helperText={show('date') || ' '}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  label="Book *"
                  options={BOOKS}
                  value={BOOKS.find((o) => o.value === form.book) || null}
                  onChange={handleBookChange}
                  error={show('book')}
                  helperText={form.line?.book ? 'Set from the outflow line' : undefined}
                />
              </Grid>
              {budget ? (
                <Grid size={12}>
                  <Box
                    sx={{
                      px: 2,
                      py: 1.25,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: overBudget ? 'warning.main' : 'divider',
                      bgcolor: overBudget ? 'var(--warn-bg)' : 'var(--card2)',
                    }}
                  >
                    <Stack direction="row" spacing={3} useFlexGap sx={{ flexWrap: 'wrap', ...MONEY_SX }}>
                      <Typography variant="body2" color="text.secondary">
                        Left on the line{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                          {budget.remaining < 0 ? `−${formatInrExact(-budget.remaining)}` : formatInrExact(budget.remaining)}
                        </Box>
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        This entry{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: 'error.main' }}>
                          {amount ? `− ${formatInrExact(amount)}` : '—'}
                        </Box>
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        After{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: overBudget ? 'error.main' : 'success.main' }}>
                          {budget.after < 0 ? `−${formatInrExact(-budget.after)}` : formatInrExact(budget.after)}
                        </Box>
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color={overBudget ? 'warning.main' : 'text.secondary'} sx={{ display: 'block', mt: 0.25 }}>
                      {overBudget ? 'This entry takes the line over budget — give a reason below. ' : ''}
                      {budget.pendingCount
                        ? `Counts debit notes issued and ${budget.pendingCount} other journal ${budget.pendingCount === 1 ? 'entry' : 'entries'} not yet on a debit note (${formatInrExact(budget.pendingTotal)}).`
                        : 'Counts the debit notes already issued on this line.'}
                    </Typography>
                  </Box>
                </Grid>
              ) : null}
              {overBudget ? (
                <Grid size={{ xs: 12, md: 8 }}>
                  <TextField
                    select
                    fullWidth
                    required
                    label="Over-budget reason"
                    value={form.reasonId}
                    onChange={set('reasonId')}
                    onBlur={touch('reasonId')}
                    error={Boolean(show('reasonId'))}
                    helperText={show('reasonId') || 'The debit note for this entry uses this reason'}
                  >
                    {reasonOptions.length ? (
                      reasonOptions.map((r) => (
                        <MenuItem key={r.value} value={r.value}>
                          {r.label}
                        </MenuItem>
                      ))
                    ) : (
                      <MenuItem value="" disabled>
                        No active reasons — add some in Masters → Over-budget reasons
                      </MenuItem>
                    )}
                  </TextField>
                </Grid>
              ) : null}
            </FormSection>

            <FormSection color="primary" number="02" icon={PersonOutlineIcon} title="Payee & Group" description="Who was paid, and the payment group.">
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <SearchableSelect
                  label="Payee category *"
                  options={PAYEE_CATEGORIES}
                  value={PAYEE_CATEGORIES.find((o) => o.value === form.payeeCategory) || null}
                  onChange={handleCategoryChange}
                  error={show('payeeCategory')}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 5 }}>
                <SearchableSelect
                  label="Payee *"
                  options={payeeOptions}
                  value={payeeOptions.find((o) => o.value === form.payeeId) || null}
                  onChange={(opt) => setValue('payeeId', opt?.value || '')}
                  loading={payeeQuery.isLoading}
                  disabled={!form.payeeCategory || (!payeeQuery.isLoading && payeeOptions.length === 0)}
                  placeholder={
                    !form.payeeCategory ? 'Select a category first' : !payeeQuery.isLoading && payeeOptions.length === 0 ? `No active ${payeeNoun}` : undefined
                  }
                  error={show('payeeId')}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <SearchableSelect
                  label="Group *"
                  options={groupOptions}
                  value={groupOptions.find((o) => o.value === form.groupId) || null}
                  onChange={(opt) => setValue('groupId', opt?.value || '')}
                  loading={groupsQuery.isLoading}
                  error={show('groupId')}
                />
              </Grid>
            </FormSection>

            <FormSection
              color="primary"
              number="03"
              icon={VolunteerActivismOutlinedIcon}
              title="Donor & Fund"
              description="Optional — the donor fund this payment is charged to."
            >
              <Grid size={12} sx={{ mb: 0.5 }}>
                <FundSuggestionBanner
                  line={form.line}
                  amount={amount}
                  date={form.date}
                  book={form.book}
                  fundPicked={Boolean(form.fundId)}
                  onUse={handleSuggestionPick}
                  onSeeAll={() => setSuggestOpen(true)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  label="Donor"
                  options={donorOptions}
                  value={donorOptions.find((o) => o.value === form.donorId) || null}
                  onChange={handleDonorChange}
                  loading={donorsQuery.isLoading}
                  disabled={!donorsQuery.isLoading && donorOptions.length === 0}
                  placeholder={!donorsQuery.isLoading && donorOptions.length === 0 ? `No ${form.book} donors` : undefined}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <SearchableSelect
                  label={form.donorId ? 'Fund profile *' : 'Fund profile'}
                  options={fundOptions}
                  value={fundOptions.find((o) => o.value === form.fundId) || null}
                  onChange={(opt) => setValue('fundId', opt?.value || '')}
                  loading={Boolean(form.donorId) && fundProfilesQuery.isLoading}
                  disabled={!form.donorId || (!fundProfilesQuery.isLoading && fundOptions.length === 0)}
                  placeholder={
                    !form.donorId
                      ? 'Select donor first'
                      : !fundProfilesQuery.isLoading && fundOptions.length === 0
                        ? 'No fund profiles for this donor'
                        : undefined
                  }
                  error={show('fundId')}
                />
              </Grid>
              {form.fundId && (fundBalance || fundLoading) ? (
                <Grid size={12}>
                  <FundBalanceStrip
                    balance={fundBalance?.balance || { total: null, received: 0, debited: 0, credited: 0, available: 0 }}
                    waiting={fundBalance?.waiting || { count: 0, total: 0 }}
                    thisNote={amount}
                    loading={fundLoading || !fundBalance}
                    failed={inflowLinesQuery.isError}
                    afterLabel="After this entry"
                    noun="entry"
                    shortMessage={
                      fundShortBy ? (
                        <FundShortNotice
                          fund={fundLabel}
                          available={Math.max(fundAvailable, 0)}
                          shortBy={fundShortBy}
                          nothingReceived={!fundBalance.balance.received}
                          grantTotal={grantTotal}
                          grantLeft={grantLeft}
                          amount={amount}
                        />
                      ) : null
                    }
                  />
                </Grid>
              ) : null}
              <FundSuggestionsDialog
                open={suggestOpen}
                onClose={() => setSuggestOpen(false)}
                onSelect={handleSuggestionPick}
                line={form.line}
                amount={amount}
                date={form.date}
                book={form.book}
              />
            </FormSection>

            <FormSection
              color="primary"
              number="04"
              icon={DescriptionOutlinedIcon}
              title="Tally, Remarks & Attachment"
              description="All optional: the Tally voucher, a remark and the bill or receipt."
            >
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Tally voucher no."
                  placeholder="e.g. 118"
                  value={form.tallyVoucherNo}
                  onChange={set('tallyVoucherNo')}
                  error={Boolean(errors.tallyVoucherNo)}
                  helperText={errors.tallyVoucherNo || 'Optional'}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Tally voucher type"
                  placeholder="e.g. Journal"
                  value={form.tallyVoucherType}
                  onChange={set('tallyVoucherType')}
                  helperText="e.g. Journal or Payment"
                />
              </Grid>
              <Grid size={{ xs: 12, md: 7 }}>
                <TextField
                  fullWidth
                  multiline
                  minRows={3}
                  maxRows={8}
                  label="Remarks"
                  placeholder="What the entry is for"
                  value={form.remarks}
                  onChange={set('remarks')}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 5 }}>
                {form.file || form.existingAttachment ? (
                  <Stack
                    direction="row"
                    spacing={1.5}
                    alignItems="center"
                    sx={{ height: '100%', minHeight: 100, px: 2, borderRadius: 2, border: '1px solid', borderColor: 'success.main', bgcolor: 'var(--ok-bg)' }}
                  >
                    <InsertDriveFileOutlinedIcon sx={{ color: 'success.main' }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={(form.file || form.existingAttachment).name}>
                        {(form.file || form.existingAttachment).name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {form.file ? `${Math.max(1, Math.round(form.file.size / 1024))} KB · attached` : 'Saved with the entry'}
                      </Typography>
                    </Box>
                    <Tooltip title="Remove file">
                      <IconButton
                        size="small"
                        aria-label="Remove file"
                        onClick={() => (form.file ? setValue('file', null) : setValue('existingAttachment', null))}
                      >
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
                      Drop a file here or click · PDF, JPG or PNG, up to {MAX_KB} KB
                    </Typography>
                  </Box>
                )}
                <input ref={fileInputRef} type="file" hidden accept={JOURNAL_ATTACHMENT_ACCEPT} onChange={handleFileChange} aria-label="Bill or receipt file" />
                {fileError ? (
                  <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
                    {fileError}
                  </Typography>
                ) : null}
              </Grid>
            </FormSection>

            {duplicates.length ? (
              <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                {duplicates.map((d) => (
                  <Box key={d}>{d}</Box>
                ))}
                <Box sx={{ mt: 0.5, color: 'text.secondary' }}>You can still save it if it isn&apos;t a duplicate.</Box>
              </Alert>
            ) : null}

            {/* Total + actions, kept in view at the bottom of the screen */}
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
                  Journal entry total · {form.book || '—'}
                  {form.line ? ` · ${form.line.id}` : ''}
                </Typography>
                <Typography sx={{ ...MONEY_SX, fontSize: 22, fontWeight: 700, color: amount ? 'text.primary' : 'text.disabled' }}>
                  {formatInrExact(amount || 0)}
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
                disabled={saving}
                sx={{ px: 4, fontWeight: 700, borderRadius: 2 }}
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Save Journal Entry'}
              </Button>
            </Card>
          </Grid>

          <Grid
            size={{ xs: 12, lg: 4 }}
            sx={{ position: { lg: 'sticky' }, top: { lg: 72 }, maxHeight: { lg: 'calc(100vh - 88px)' }, overflowY: { lg: 'auto' } }}
          >
            <EntrySummary
              form={form}
              amount={amount}
              budget={budget}
              overBudget={overBudget}
              payee={payeeOptions.find((o) => o.value === form.payeeId)?.name}
              group={groupOptions.find((o) => o.value === form.groupId)?.label}
              donor={donorOptions.find((o) => o.value === form.donorId)?.label}
              fund={fundOptions.find((o) => o.value === form.fundId)?.label}
              fundShortBy={fundShortBy}
              overGrant={overGrant}
              reason={reasonOptions.find((o) => o.value === form.reasonId)?.label}
              checklist={checklist}
              submitted={submitted}
            />
          </Grid>
        </Grid>
      </form>
    </Box>
  );
}
