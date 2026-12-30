import { Fragment, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { ErrorState, LoadingState, SearchField } from '../../../shared/components/index.js';
import { useAuth } from '../../../core/auth/index.js';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { fundingService } from '../../funding-agreements/services/fundingService.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { ACCOUNT_BOOKS, isCashOrBankLedger, masterForBook } from '../../payment-master/lib/accountStore.js';
import { ACCENT, accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { useCreateLedgers, usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useImportVouchers, useVouchers } from '../hooks/useVouchers.js';
import { costCentresOf, guessDayBookBook, isPendingLedger, journalTallyType, suggestLedgerGroups, withNewLedgers, ledgerKey, missingLedgers, planJournalImport, rowAmount, rowTotal } from '../lib/tallyJournalImport.js';
import { formatINR } from '../lib/voucherStore.js';
import { isContraVoucher, isPaymentVoucher, planPaymentImport } from '../lib/tallyPaymentImport.js';
import { isReceiptVoucher, planReceiptImport } from '../lib/tallyReceiptImport.js';
import { PAYMENT_MODES } from '../lib/voucherTypes.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { ImportJournalEditor } from '../components/ImportJournalEditor.jsx';
import { ImportPaymentEditor } from '../components/ImportPaymentEditor.jsx';
import { CostCentres, DropZone, MissingLedgers, SummaryCards } from '../components/TallyImportParts.jsx';
import { readDayBookFile, rememberDayBook, rememberedDayBook } from '../lib/dayBookFile.js';
import { formatDate, VoucherHeader } from '../components/VoucherParts.jsx';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Choices remembered in this browser, keyed 'BOOK|name': a donor per cost centre, a chart ledger per Tally ledger.
const DONOR_KEY = 'zariya_tally_cost_centre_donors_v1'; // 'BOOK|centre' → { donorId, fundId } (older: donorId)
const SPLIT_KEY = 'zariya_tally_split_by_cost_centre';
const MODE_KEY = 'zariya_tally_bank_mode'; // the mode of an imported bank payment
const LINK_KEY = 'zariya_tally_link_payables';
// Bank modes that need no cheque / DD number (the Day Book has none).
const BANK_MODES = PAYMENT_MODES.filter((m) => m !== 'Cash' && m !== 'Cheque' && m !== 'Demand Draft');
const LEDGER_KEY = 'zariya_tally_ledger_map_v1';
const readSaved = (key) => {
  try {
    return JSON.parse(window.localStorage.getItem(key) || '{}') || {};
  } catch {
    return {};
  }
};
const save = (key, value) => window.localStorage.setItem(key, JSON.stringify(value));

/** Query results reduced to what the page uses, so they stay the same object while nothing changes. */
const combineFunds = (results) => results.map((r) => ({ pending: r.isPending, failed: r.isError, data: r.data }));

const STATUS = {
  READY: { label: 'Ready', color: 'success' },
  ERROR: { label: 'Needs fixing', color: 'error' },
  DUPLICATE: { label: 'Already in', color: 'default' },
  OTHER: { label: 'Left out', color: 'default' },
};

const FILTERS = (noun) => [
  ['JOURNALS', `All ${noun}s`],
  ['READY', 'Ready'],
  ['ERROR', 'Needs fixing'],
  ['EDITED', 'Edited'],
  ['DUPLICATE', 'Already in'],
  ['OTHER', `Not ${noun}s`],
];

/** A step's heading: its number (a tick once done), the title, and what is left on the right. */
const sectionTitle = (n, text, status = null) => (
  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.25 }}>
    <Box
      aria-hidden
      sx={{
        width: 22,
        height: 22,
        borderRadius: '50%',
        display: 'grid',
        placeItems: 'center',
        fontSize: 12,
        fontWeight: 700,
        flexShrink: 0,
        color: status?.done ? '#fff' : ACCENT,
        bgcolor: status?.done ? 'success.main' : `${ACCENT}1A`,
      }}
    >
      {status?.done ? <CheckRoundedIcon sx={{ fontSize: 15 }} /> : n}
    </Box>
    <Typography component="h2" sx={{ fontSize: 15, fontWeight: 600, flex: 1 }}>
      {text}
    </Typography>
    {status?.label ? <Chip size="small" label={status.label} color={status.done ? 'success' : status.tone || 'default'} variant="outlined" sx={{ fontWeight: 600 }} /> : null}
  </Stack>
);

/** The Tally Import module's page; each import goes back there. */
export const TALLY_IMPORT_PATH = '/tally-import';

/** Import journals from a Tally Day Book — /tally-import/journal. */
export const TallyJournalImportPage = () => <TallyVoucherImportPage type="journal" />;
/** Import payments from a Tally Day Book — /tally-import/payment. */
export const TallyPaymentImportPage = () => <TallyVoucherImportPage type="payment" />;
/** Import receipts from a Tally Day Book — /tally-import/receipt. */
export const TallyReceiptImportPage = () => <TallyVoucherImportPage type="receipt" />;
/** Import contras from a Tally Day Book — /tally-import/contra. */
export const TallyContraImportPage = () => <TallyVoucherImportPage type="contra" />;

// Which Day Book vouchers each import takes.
const IS_MINE = { journal: (v) => Boolean(journalTallyType(v.type)), payment: isPaymentVoucher, receipt: isReceiptVoucher, contra: isContraVoucher };
const LEFT_OUT = { journal: 'payments, receipts and contras', payment: 'journals, receipts and contras', receipt: 'journals, payments and contras', contra: 'journals, payments and receipts' };

/**
 * Import vouchers of one type (journal | payment | receipt) from a Tally Day Book: choose the file,
 * match names, check and edit each voucher, import — /tally-import/journal, /tally-import/payment, ….
 */
export function TallyVoucherImportPage({ type }) {
  const cfg = VOUCHER_TYPES[type];
  const isJournal = type === 'journal';
  const isReceipt = type === 'receipt';
  // Journals and receipts link to a donor through Tally's cost centres.
  const usesCentres = isJournal || isReceipt || type === 'payment';
  const isMine = IS_MINE[type];
  const noun = cfg.label.toLowerCase();
  const navigate = useNavigate();
  const { user } = useAuth();
  const masterQuery = usePaymentMaster();
  const vouchersQuery = useVouchers();
  const donorsQuery = useDonors();
  const importVouchers = useImportVouchers();
  const createLedgers = useCreateLedgers();

  // The Day Book chosen on the Tally Import page (or another import) earlier in this visit.
  const [file, setFile] = useState(() => rememberedDayBook()); // { name, dayBook }
  const [readError, setReadError] = useState(null);
  const [reading, setReading] = useState(false);
  const [book, setBook] = useState(() => (rememberedDayBook() ? guessDayBookBook(rememberedDayBook().dayBook.company) : 'LC'));
  const [donorChoice, setDonorChoice] = useState(() => readSaved(DONOR_KEY));
  const [ledgerChoice, setLedgerChoice] = useState(() => readSaved(LEDGER_KEY));
  const [edits, setEdits] = useState({}); // fileRow → edited form
  const [skipped, setSkipped] = useState({}); // fileRow → true: ready but left out by the user
  const [filter, setFilter] = useState('JOURNALS');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState({}); // fileRow → lines shown
  const [editingId, setEditingId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [ledgerMode, setLedgerMode] = useState({}); // Tally ledger → 'create' | 'existing'
  const [ledgerGroup, setLedgerGroup] = useState({}); // Tally ledger → group chosen for a new ledger
  const [importing, setImporting] = useState(false);
  const [split, setSplit] = useState(() => window.localStorage.getItem(SPLIT_KEY) !== 'no');
  const [bankMode, setBankMode] = useState(() => (BANK_MODES.includes(window.localStorage.getItem(MODE_KEY)) ? window.localStorage.getItem(MODE_KEY) : 'NEFT'));
  const [link, setLink] = useState(() => window.localStorage.getItem(LINK_KEY) !== 'no');

  const master = masterQuery.data;
  const vouchers = vouchersQuery.data;

  const bookDonors = useMemo(
    () => (donorsQuery.data || []).filter((d) => donorBook(d) === book).sort((a, b) => (a.donorName || '').localeCompare(b.donorName || '')),
    [donorsQuery.data, book],
  );
  // A cost centre's donor and fund: the ones chosen here.
  const choiceOf = useCallback(
    (centre) => {
      const own = donorChoice[`${book}|${centre}`];
      if (own !== undefined && own !== null) return typeof own === 'object' ? { donorId: own.donorId ?? '', fundId: own.fundId ?? '', fundCode: '' } : { donorId: own, fundId: '', fundCode: '' };
      return { donorId: '', fundId: '', fundCode: '' };
    },
    [donorChoice, book],
  );
  // Fund profiles of every donor chosen for a cost centre (the same cache as the journal form's fund picker).
  const centreNames = useMemo(() => (file && usesCentres ? [...new Set(file.dayBook.vouchers.filter(isMine).flatMap((v) => costCentresOf(v)))] : []), [file, usesCentres, isMine]);
  const donorKey = [...new Set(centreNames.map((c) => choiceOf(c).donorId).filter((id) => id !== '' && id != null).map(String))].join(',');
  const fundResults = useQueries({
    queries: (donorKey ? donorKey.split(',') : []).map((donorId) => ({ queryKey: queryKeys.funding.list({ donorId }), queryFn: () => fundingService.list({ donorId }) })),
    combine: combineFunds,
  });
  const fundsByDonor = useMemo(() => {
    const ids = donorKey ? donorKey.split(',') : [];
    return new Map(
      ids.map((id, i) => [
        id,
        {
          loading: fundResults[i]?.pending ?? true,
          failed: fundResults[i]?.failed ?? false,
          options: (fundResults[i]?.data || [])
            .filter((r) => r.profileId != null)
            .map((r) => ({ value: r.profileId, code: r.profileCode, label: [r.profileCode, r.title || (r.classCode ? `Class ${r.classCode}` : 'Fund profile')].filter(Boolean).join(' · ') })),
        },
      ]),
    );
  }, [donorKey, fundResults]);
  // → { donorId, donorName, fundId, fundLabel } for a cost centre, or null without a donor of this book.
  const fundingFor = useMemo(() => {
    const byId = new Map(bookDonors.map((d) => [String(d.id), d]));
    return (centre) => {
      const c = choiceOf(centre);
      const d = byId.get(String(c.donorId));
      if (!d) return null;
      const options = fundsByDonor.get(String(d.id))?.options || [];
      const fund = options.find((o) => String(o.value) === String(c.fundId)) || (c.fundCode ? options.find((o) => o.code === c.fundCode) : null);
      return { donorId: d.id, donorName: d.donorName, fundId: fund?.value ?? '', fundLabel: fund?.label ?? '' };
    };
  }, [bookDonors, choiceOf, fundsByDonor]);
  const ledgerFor = useCallback((name) => ledgerChoice[`${book}|${ledgerKey(name)}`] || '', [ledgerChoice, book]);

  // Tally ledgers not in the chart: made at import under a group (suggested from the name), or posted to an existing ledger.
  const missing = useMemo(() => (file && master ? missingLedgers(file.dayBook, master, book, isMine) : []), [file, master, book, isMine]);
  const suggestions = useMemo(() => (master ? suggestLedgerGroups(missing, master, book) : new Map()), [missing, master, book]);
  const modeOf = useCallback((n) => ledgerMode[n] || (ledgerFor(n) ? 'existing' : 'create'), [ledgerMode, ledgerFor]);
  const groupFor = useCallback((n) => ledgerGroup[n] ?? suggestions.get(n)?.groupId ?? '', [ledgerGroup, suggestions]);
  const newLedgers = useMemo(() => new Map(missing.filter((n) => modeOf(n) === 'create' && groupFor(n)).map((n) => [n, groupFor(n)])), [missing, modeOf, groupFor]);
  // The chart as it will be after the import: what the editor and the line view show.
  const planMaster = useMemo(() => (master ? withNewLedgers(master, book, newLedgers) : master), [master, book, newLedgers]);
  // A Tally ledger posted to an existing one is matched by name only while that mode is on.
  const ledgerForPlan = useCallback((n) => (modeOf(n) === 'existing' ? ledgerFor(n) : ''), [modeOf, ledgerFor]);

  const rows = useMemo(() => {
    if (!file || !master) return [];
    const editMap = new Map(Object.entries(edits).map(([k, v]) => [Number(k), v]));
    if (isReceipt) return planReceiptImport(file.dayBook, master, book, { existing: vouchers || [], donorFor: fundingFor, ledgerFor: ledgerForPlan, newLedgers, edits: editMap, mode: bankMode });
    if (!isJournal) return planPaymentImport(file.dayBook, master, book, { existing: vouchers || [], ledgerFor: ledgerForPlan, newLedgers, edits: editMap, mode: bankMode, link, type, donorFor: fundingFor });
    return planJournalImport(file.dayBook, master, book, {
      existing: vouchers || [],
      donorFor: fundingFor,
      split,
      ledgerFor: ledgerForPlan,
      newLedgers,
      edits: editMap,
    });
  }, [file, master, book, vouchers, fundingFor, split, ledgerForPlan, newLedgers, edits, isJournal, isReceipt, bankMode, link, type]);

  // Tally ledgers not in the chart (all of them, also those already matched), and how many journals use each.
  const usedBy = useMemo(() => {
    const count = new Map();
    rows.filter((r) => r.status !== 'OTHER').forEach((r) => new Set(r.voucher.lines.map((l) => ledgerKey(l.ledger))).forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
    return count;
  }, [rows]);
  const ledgerFilter = useCallback((l) => master && (!isJournal || !isCashOrBankLedger(master.groups, l)) && (!l.book || l.book === book), [master, book, isJournal]);
  const chartLedgers = useMemo(() => (master ? masterForBook(master, book).ledgers.length : 0), [master, book]);

  if (masterQuery.isPending || vouchersQuery.isPending) return <LoadingState label="Loading…" />;
  if (masterQuery.isError || vouchersQuery.isError) return <ErrorState error={masterQuery.error || vouchersQuery.error} onRetry={() => (masterQuery.refetch(), vouchersQuery.refetch())} />;

  const journals = rows.filter((r) => r.status !== 'OTHER');
  const count = (key) => (key === 'JOURNALS' ? journals.length : key === 'EDITED' ? journals.filter((r) => r.edited).length : rows.filter((r) => r.status === key).length);
  const ready = journals.filter((r) => r.status === 'READY');
  const others = rows.filter((r) => r.status === 'OTHER');
  const chosen = ready.filter((r) => !skipped[r.id]);
  const sum = (list) => list.reduce((t, r) => t + rowAmount(r), 0);
  const errorRows = journals.filter((r) => r.status === 'ERROR');
  const nextToFix = (id) => {
    const after = errorRows.find((r) => r.id > id && r.id !== id);
    return (after || errorRows.find((r) => r.id !== id))?.id ?? null;
  };
  const centres = centreNames.map((name) => {
    const uses = journals.map((r) => costCentresOf(r.voucher)).filter((c) => c.includes(name));
    return { name, only: uses.filter((c) => c.length === 1).length, shared: uses.filter((c) => c.length > 1).length };
  });
  // What is left in step 2: Tally ledgers with no group / ledger yet, cost centres with no donor (optional).
  const ledgersOpen = missing.filter((n) => (modeOf(n) === 'create' ? !groupFor(n) : !ledgerFor(n))).length;
  const centresOpen = centres.filter((c) => !fundingFor(c.name)).length;
  const q = search.trim().toLowerCase();
  const shown = rows
    .filter((r) => (filter === 'JOURNALS' ? r.status !== 'OTHER' : filter === 'EDITED' ? r.edited : r.status === filter))
    .filter((r) => !q || [r.voucher.number, r.voucher.narration, r.donorName, ...r.voucher.lines.map((l) => l.ledger)].some((t) => String(t || '').toLowerCase().includes(q)));
  const shownReady = shown.filter((r) => r.status === 'READY');
  const allShownChosen = shownReady.length > 0 && shownReady.every((r) => !skipped[r.id]);
  const editingRow = editingId != null ? rows.find((r) => r.id === editingId) : null;

  const choose = async (picked) => {
    setReading(true);
    setReadError(null);
    try {
      const read = await readDayBookFile(picked);
      rememberDayBook(read);
      setFile(read);
      setBook(guessDayBookBook(read.dayBook.company));
      setEdits({});
      setSkipped({});
      setOpen({});
      setFilter('JOURNALS');
      setNotice(null);
    } catch (err) {
      setFile(null);
      setReadError(err.message || 'This file could not be read.');
    } finally {
      setReading(false);
    }
  };

  const changeBook = (next) => {
    // Ledgers and donors differ by book, so edits made for the other book are dropped.
    setBook(next);
    setEdits({});
    setSkipped({});
  };
  const pickFunding = (centre, choice) => {
    const next = { ...donorChoice, [`${book}|${centre}`]: choice };
    setDonorChoice(next);
    save(DONOR_KEY, next);
  };
  const pickLedger = (name, ledgerId) => {
    const next = { ...ledgerChoice, [`${book}|${ledgerKey(name)}`]: ledgerId || undefined };
    setLedgerChoice(next);
    save(LEDGER_KEY, next);
  };
  const toggleShown = (on) => setSkipped((s) => ({ ...s, ...Object.fromEntries(shownReady.map((r) => [r.id, !on])) }));

  // Ledgers the chosen journals need that are made at import.
  const toCreate = [...new Set(chosen.flatMap((r) => r.creates || []))];

  const submit = async () => {
    setImporting(true);
    setReadError(null);
    try {
      // 1. Make the missing ledgers the chosen journals use, then put their real ids on the journals.
      let forms = chosen.map((r) => r.form);
      let ledgerFailed = [];
      let made = 0;
      if (toCreate.length) {
        const pending = planMaster.ledgers.filter((l) => l.pending && toCreate.includes(l.name));
        const result = await createLedgers.mutateAsync(pending.map((l) => ({ name: l.name, groupId: l.groupId, book, openingBalance: '', drCr: '' })));
        made = result.created.length;
        ledgerFailed = result.failed;
        const realId = new Map(pending.map((l) => [l.id, result.created.find((c) => ledgerKey(c.name) === ledgerKey(l.name))?.id || '']));
        const real = (id) => (isPendingLedger(id) ? realId.get(id) || '' : id);
        const fixLines = (lines) => lines.map((l) => ({ ...l, ledgerId: real(l.ledgerId) }));
        forms = forms.map((f) => (f.entries ? { ...f, entries: f.entries.map((e) => ({ ...e, lines: fixLines(e.lines) })) } : { ...f, accountId: real(f.accountId), lines: fixLines(f.lines) }));
      }
      // A voucher whose new ledger couldn't be made is left out.
      const ok = forms.filter((f) => (f.entries ? f.entries.every((e) => e.lines.every((l) => l.ledgerId)) : f.accountId && f.lines.every((l) => l.ledgerId)));
      const { added, failed } = await importVouchers.mutateAsync({ type, forms: ok, actor: user?.name || 'You' });
      const notSaved = failed.length + (forms.length - ok.length);
      const firstReason = failed[0]?.message || (ledgerFailed[0] ? `ledger “${ledgerFailed[0].form.name}” not created — ${ledgerFailed[0].message}` : '');
      navigate(TALLY_IMPORT_PATH, {
        state: {
          toast: {
            severity: notSaved ? 'warning' : 'success',
            message: `${plural(added.length, noun)} imported from Tally into ${book}${made ? `; ${plural(made, 'new ledger')} added to the chart` : ''}${notSaved ? `; ${notSaved} not saved: ${firstReason}` : ''}.`,
          },
        },
      });
    } catch (err) {
      setReadError(err.message);
      setImporting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 1360, pb: file ? 10 : 0 }}>
      <VoucherHeader
        type={type}
        title={`Import ${noun}s from Tally`}
        subtitle={`Tally’s Day Book or ${cfg.label} Register exported to Excel. Check every ${noun}, fix or edit what you need, then import. Your matching choices are remembered in this browser.`}
        actions={
          <Button size="small" startIcon={<ArrowBackIcon />} onClick={() => navigate(TALLY_IMPORT_PATH)} sx={plainButtonSx}>
            Tally Import
          </Button>
        }
      />

      <Stack spacing={2}>
        {readError ? <Alert severity="error">{readError}</Alert> : null}

        {/* 1. File and book */}
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
          {sectionTitle(1, 'Choose the Tally file', file ? { done: true, label: file.name } : null)}
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.5 }}>
            In Tally: Display › Day Book, show Vch Type and Vch No., then export to Excel. Only {noun}s are taken; {LEFT_OUT[type]} are left
            out.
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: file ? '1fr 260px' : '1fr' }, gap: 1.5, alignItems: 'center' }}>
            <DropZone file={file} reading={reading} onFile={choose} />
            {file ? (
              <TextField select label="Into the book" value={book} onChange={(e) => changeBook(e.target.value)} helperText={`${plural(chartLedgers, 'ledger')} in its chart`}>
                {ACCOUNT_BOOKS.map((b) => (
                  <MenuItem key={b.value} value={b.value}>
                    {b.label}
                  </MenuItem>
                ))}
              </TextField>
            ) : null}
          </Box>
        </Paper>

        {file ? (
          <>
            <SummaryCards
              active={filter}
              onPick={setFilter}
              cards={[
                { key: 'JOURNALS', label: `${cfg.label}s in file`, value: journals.length, sub: others.length ? `${others.length} other vouchers left out` : `All vouchers are ${noun}s` },
                { key: 'READY', label: 'Ready to import', value: ready.length, sub: formatINR(sum(ready)), tone: 'ok' },
                { key: 'ERROR', label: 'Need fixing', value: errorRows.length, sub: errorRows.length ? (ledgersOpen ? `Place ${plural(ledgersOpen, 'ledger')} in step 2 first` : 'Open a row and Fix') : 'Nothing to fix', tone: errorRows.length ? 'bad' : 'muted' },
                { key: 'DUPLICATE', label: 'Already imported', value: count('DUPLICATE'), sub: 'Same Tally type and no.', tone: 'muted' },
              ]}
            />

            {notice ? (
              <Alert severity={notice.severity} onClose={() => setNotice(null)}>
                {notice.message}
              </Alert>
            ) : null}

            {/* 2. Names in Tally → this app */}
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
              {sectionTitle(
                2,
                'Match Tally names',
                ledgersOpen
                  ? { label: `${plural(ledgersOpen, 'ledger')} to place`, tone: 'warning' }
                  : { done: true, label: centresOpen ? `Ledgers done · ${centresOpen} cost centre${centresOpen === 1 ? '' : 's'} without a donor` : 'Done' },
              )}
              <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.5 }}>
                Ledgers are matched by name in the {book} chart. Choices here apply to every {noun} and are remembered in this browser.
              </Typography>
              <Box sx={{ mb: centres.length || !isJournal ? 2.5 : 0 }}>
                <MissingLedgers
                  key={book}
                  names={missing}
                  usedBy={usedBy}
                  master={master}
                  book={book}
                  suggestions={suggestions}
                  modeOf={modeOf}
                  groupFor={groupFor}
                  ledgerFor={ledgerFor}
                  onMode={(n, m) => setLedgerMode((x) => ({ ...x, [n]: m }))}
                  onGroup={(n, g) => setLedgerGroup((x) => ({ ...x, [n]: g }))}
                  onMatch={pickLedger}
                  ledgerFilter={ledgerFilter}
                  noun={noun}
                />
              </Box>

              {!isJournal ? (
                <PaymentSettings
                  noun={noun}
                  mode={bankMode}
                  onMode={(m) => {
                    setBankMode(m);
                    window.localStorage.setItem(MODE_KEY, m);
                  }}
                  link={link}
                  onLink={(on) => {
                    setLink(on);
                    window.localStorage.setItem(LINK_KEY, on ? 'yes' : 'no');
                  }}
                  linked={journals.filter((r) => r.linked && r.status !== 'DUPLICATE').length}
                  canLink={type === 'payment'}
                  spaced={centres.length > 0}
                  book={book}
                />
              ) : null}

              {centres.length ? (
                <CostCentres
                  book={book}
                  centres={centres}
                  donors={bookDonors}
                  donorsLoading={donorsQuery.isPending}
                  choiceOf={choiceOf}
                  fundingFor={fundingFor}
                  fundsOf={(donorId) => fundsByDonor.get(String(donorId)) || { loading: true, options: [] }}
                  onPick={pickFunding}
                  noun={noun}
                  split={split}
                  onSplit={
                    isJournal
                      ? (on) => {
                          setSplit(on);
                          window.localStorage.setItem(SPLIT_KEY, on ? 'yes' : 'no');
                        }
                      : null
                  }
                />
              ) : null}
            </Paper>

            {/* 3. Preview */}
            <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
              <Box sx={{ p: 2, pb: 1.5 }}>
                {sectionTitle(
                  3,
                  'Check and edit',
                  errorRows.length ? { label: `${errorRows.length} need fixing`, tone: 'error' } : journals.length ? { done: true, label: `${ready.length} ready` } : null,
                )}
                <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.5 }}>
                  Open a row to see its lines; Edit to change {isJournal ? 'the date, narration, ledgers, amounts or donor' : `the date, account, mode, reference, ledgers or amounts${isReceipt ? ', donor or fund profile' : ''}`}. Untick a ready {noun} to leave it out.
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                  {FILTERS(noun).filter(([key]) => key === 'JOURNALS' || key === filter || count(key)).map(([key, label]) => (
                    <Chip
                      key={key}
                      label={`${label} · ${count(key)}`}
                      onClick={() => setFilter(key)}
                      variant={filter === key ? 'filled' : 'outlined'}
                      color={key === 'ERROR' ? 'error' : key === 'READY' ? 'success' : 'default'}
                      sx={{ fontWeight: filter === key ? 600 : 400 }}
                    />
                  ))}
                  <Box sx={{ flex: 1 }} />
                  <Box sx={{ width: { xs: '100%', sm: 280 } }}>
                    <SearchField value={search} onChange={setSearch} placeholder="Search vch no., ledger, narration" />
                  </Box>
                </Box>
              </Box>
              <Box sx={{ maxHeight: 640, overflow: 'auto', borderTop: 1, borderColor: 'divider' }}>
                <Table size="small" stickyHeader aria-label={`${cfg.label}s to import`}>
                  <TableHead>
                    <TableRow>
                      <TableCell padding="checkbox">
                        <Checkbox
                          size="small"
                          checked={allShownChosen}
                          indeterminate={!allShownChosen && shownReady.some((r) => !skipped[r.id])}
                          disabled={!shownReady.length}
                          onChange={(e) => toggleShown(e.target.checked)}
                          slotProps={{ input: { 'aria-label': `Import every ready ${noun} shown` } }}
                        />
                      </TableCell>
                      <TableCell padding="none" sx={{ width: 32 }} />
                      <TableCell>Vch No.</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Ledgers · narration</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell>{isJournal ? 'Donor · fund' : isReceipt ? 'Received in · donor' : `${cfg.accountLabel} · mode`}</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right" />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {shown.map((r) => {
                      const isOpen = Boolean(open[r.id]);
                      const canEdit = r.status === 'READY' || r.status === 'ERROR';
                      return (
                        <Fragment key={r.id}>
                          <TableRow hover sx={{ verticalAlign: 'top', bgcolor: r.status === 'ERROR' ? 'rgba(211,47,47,0.035)' : undefined, '& > td': { borderBottom: isOpen ? 0 : undefined } }}>
                            <TableCell padding="checkbox">
                              <Checkbox
                                size="small"
                                checked={r.status === 'READY' && !skipped[r.id]}
                                disabled={r.status !== 'READY'}
                                onChange={(e) => setSkipped((s) => ({ ...s, [r.id]: !e.target.checked }))}
                                slotProps={{ input: { 'aria-label': `Import ${r.voucher.type} ${r.voucher.number}` } }}
                              />
                            </TableCell>
                            <TableCell padding="none">
                              <IconButton size="small" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))} aria-label={`${isOpen ? 'Hide' : 'Show'} lines of ${r.voucher.type} ${r.voucher.number}`}>
                                {isOpen ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
                              </IconButton>
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {r.form?.tallyVoucherType || r.voucher.type} {r.form?.tallyVoucherNo ?? r.voucher.number}
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{(r.form?.date || r.voucher.date) ? formatDate(r.form?.date || r.voucher.date) : '—'}</TableCell>
                            <TableCell sx={{ fontSize: 12.5, maxWidth: 340 }}>
                              {(() => {
                                // A payment's / receipt's bank is in its own column; here only the other side.
                                const named = isJournal ? r.voucher.lines : r.voucher.lines.filter((l) => (isReceipt ? l.cr : l.dr));
                                return `${named[0]?.ledger || ''}${named.length > 1 ? ` +${named.length - 1} more` : ''}`;
                              })()}
                              {(r.form?.narration ?? r.voucher.narration) ? (
                                <Typography noWrap title={r.form?.narration ?? r.voucher.narration} sx={{ fontSize: 12, color: 'text.secondary' }}>
                                  {r.form?.narration ?? r.voucher.narration}
                                </Typography>
                              ) : null}
                            </TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                              {rowTotal(r)}
                            </TableCell>
                            <TableCell sx={{ fontSize: 12.5, maxWidth: 200 }}>
                              <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                                {!isJournal ? (
                                  <Box component="span" sx={{ minWidth: 0 }}>
                                    {r.accountName || <Box component="span" sx={{ color: 'text.secondary' }}>—</Box>}
                                    {r.form ? (
                                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                                        {r.form.mode}
                                        {isReceipt ? (r.donorName ? ` · ${[r.donorName, r.fundLabel].filter(Boolean).join(' · ')}` : ' · No donor') : null}
                                        {r.linked ? (
                                          <Box component="span" sx={{ color: ACCENT, fontWeight: 600 }} title={[...new Set(r.form.lines.filter((l) => l.against).map((l) => l.against.number))].join(', ')}>
                                            {` · pays ${[...new Set(r.form.lines.filter((l) => l.against).map((l) => l.against.number))].join(', ')}`}
                                          </Box>
                                        ) : null}
                                      </Typography>
                                    ) : null}
                                  </Box>
                                ) : (
                                <Box component="span" sx={{ minWidth: 0 }}>
                                  {r.donorName || <Box component="span" sx={{ color: 'text.secondary' }}>No donor</Box>}
                                  {r.fundLabel ? (
                                    <Typography noWrap title={r.fundLabel} sx={{ fontSize: 11.5, color: 'text.secondary', maxWidth: 190 }}>
                                      {r.fundLabel}
                                    </Typography>
                                  ) : null}
                                </Box>
                                )}
                                {r.notes.length ? (
                                  <Tooltip title={r.notes.join(' · ')}>
                                    <WarningAmberRoundedIcon aria-label={r.notes.join(' · ')} sx={{ fontSize: 16, color: 'warning.main' }} />
                                  </Tooltip>
                                ) : null}
                              </Stack>
                            </TableCell>
                            <TableCell sx={{ fontSize: 12.5, width: 240, maxWidth: 240 }}>
                              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                                <Chip size="small" label={STATUS[r.status].label} color={STATUS[r.status].color} variant="outlined" />
                                {r.edited ? <Chip size="small" label="Edited" sx={{ bgcolor: `${ACCENT}14`, color: ACCENT }} /> : null}
                                {r.creates?.length && r.status !== 'DUPLICATE' ? (
                                  <Tooltip title={`New in the ${book} chart at import: ${r.creates.join(', ')}`}>
                                    <Chip size="small" label={`+${r.creates.length} new ledger${r.creates.length === 1 ? '' : 's'}`} variant="outlined" sx={{ color: ACCENT, borderColor: `${ACCENT}66` }} />
                                  </Tooltip>
                                ) : null}
                              </Stack>
                              {r.status !== 'READY' && r.reasons.length ? (
                                <Tooltip title={<Box sx={{ whiteSpace: 'pre-line' }}>{r.reasons.join('\n')}</Box>}>
                                  <Typography noWrap sx={{ fontSize: 11.5, color: r.status === 'ERROR' ? 'error.main' : 'text.secondary', mt: 0.4, lineHeight: 1.35 }}>
                                    {r.reasons.length > 1 ? <Box component="span" sx={{ fontWeight: 600 }}>{`${r.reasons.length} problems · `}</Box> : null}
                                    {r.reasons[0]}
                                  </Typography>
                                </Tooltip>
                              ) : null}
                            </TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                              {r.status === 'ERROR' ? (
                                <Button size="small" variant="outlined" color="error" startIcon={<EditOutlinedIcon sx={{ fontSize: 16 }} />} onClick={() => setEditingId(r.id)} aria-label={`Fix ${r.voucher.type} ${r.voucher.number}`} sx={{ textTransform: 'none', py: 0.25 }}>
                                  Fix
                                </Button>
                              ) : canEdit ? (
                                <Tooltip title={`Edit this ${noun}`}>
                                  <IconButton size="small" onClick={() => setEditingId(r.id)} aria-label={`Edit ${r.voucher.type} ${r.voucher.number}`}>
                                    <EditOutlinedIcon sx={{ fontSize: 18 }} />
                                  </IconButton>
                                </Tooltip>
                              ) : null}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell colSpan={9} sx={{ py: 0, bgcolor: 'action.hover' }}>
                              <Collapse in={isOpen} unmountOnExit>
                                {isJournal ? <JournalLines row={r} master={planMaster} /> : <PaymentLines type={type} row={r} master={planMaster} />}
                              </Collapse>
                            </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })}
                    {!shown.length ? (
                      <TableRow>
                        <TableCell colSpan={9} sx={{ color: 'text.secondary', textAlign: 'center', py: 4 }}>
                          Nothing here.
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </Box>
            </Paper>
          </>
        ) : null}
      </Stack>

      {/* Import bar */}
      {file ? (
        <Paper
          elevation={6}
          sx={{ position: 'sticky', bottom: 16, mt: 2, px: 2.5, py: 1.5, borderRadius: 2.5, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', zIndex: 2 }}
        >
          <Typography sx={{ fontSize: 14 }}>
            <b>{chosen.length}</b> of {plural(journals.length, noun)} will be imported into {book} · <b>{formatINR(sum(chosen))}</b>
            {toCreate.length ? <Box component="span" sx={{ color: ACCENT }}> · creates {plural(toCreate.length, 'new ledger')}</Box> : null}
            {count('ERROR') ? (
              <Box component="span" sx={{ color: 'error.main' }}>
                {' '}
                · {count('ERROR')} need fixing
              </Box>
            ) : null}
            {ready.length - chosen.length ? <Box component="span" sx={{ color: 'text.secondary' }}> · {ready.length - chosen.length} left out by you</Box> : null}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Button onClick={() => navigate(TALLY_IMPORT_PATH)} disabled={importing} sx={plainButtonSx}>
            Cancel
          </Button>
          <Button variant="contained" onClick={submit} disabled={!chosen.length || importing} sx={accentButtonSx}>
            {importing ? (toCreate.length ? 'Creating ledgers and importing…' : 'Importing…') : `Import ${plural(chosen.length, noun)}`}
          </Button>
        </Paper>
      ) : null}

      {editingRow && !isJournal ? (
        <ImportPaymentEditor
          type={type}
          key={editingRow.id}
          row={editingRow}
          master={planMaster}
          vouchers={vouchers}
          book={book}
          onClose={() => setEditingId(null)}
          hasNext={nextToFix(editingRow.id) != null}
          onSave={(form, { next } = {}) => {
            setEdits((e) => ({ ...e, [editingRow.id]: form }));
            setEditingId(next ? nextToFix(editingRow.id) : null);
          }}
          onReset={() => {
            setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => Number(k) !== editingRow.id)));
            setEditingId(null);
          }}
        />
      ) : null}
      {editingRow && isJournal ? (
        <ImportJournalEditor
          key={editingRow.id}
          row={editingRow}
          master={planMaster}
          vouchers={vouchers}
          book={book}
          onClose={() => setEditingId(null)}
          hasNext={nextToFix(editingRow.id) != null}
          onSave={(form, { next } = {}) => {
            setEdits((e) => ({ ...e, [editingRow.id]: form }));
            setEditingId(next ? nextToFix(editingRow.id) : null);
          }}
          onReset={() => {
            setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => Number(k) !== editingRow.id)));
            setEditingId(null);
          }}
        />
      ) : null}
    </Box>
  );
}

/** A journal's lines as they will be saved: the file's Tally names beside the chart ledgers they post to. */
function JournalLines({ row, master }) {
  const nameOf = new Map(master.ledgers.map((l) => [l.id, l.name]));
  const entries = row.form?.entries || [];
  const many = entries.length > 1;
  return (
    <Box sx={{ py: 1.5, pl: 7, pr: 2 }}>
      <Table size="small" aria-label={`Lines of ${row.voucher.type} ${row.voucher.number}`}>
        <TableHead>
          <TableRow>
            {many ? <TableCell>Cost centre · donor</TableCell> : null}
            <TableCell>{row.edited ? 'Ledger' : 'Ledger in Tally → in this app'}</TableCell>
            <TableCell>Cost centre</TableCell>
            <TableCell>Note</TableCell>
            <TableCell align="right">Debit</TableCell>
            <TableCell align="right">Credit</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {entries.flatMap((e, ei) =>
            e.lines.map((l, i) => {
              const tally = row.edited ? null : row.voucher.lines[row.lineSource?.[ei]?.[i] ?? i];
              const centre = row.entryCentres?.[ei];
              const chart = nameOf.get(l.ledgerId);
              const same = tally && chart && ledgerKey(chart) === ledgerKey(tally.ledger);
              return (
                <TableRow key={`${ei}-${i}`}>
                  {many ? (
                    <TableCell sx={{ fontSize: 12.5, verticalAlign: 'top' }}>
                      {i === 0 ? (
                        <>
                          <b>{row.entryCentres?.[ei] || `Entry ${ei + 1}`}</b>
                          <Typography sx={{ fontSize: 11.5, color: e.donorName ? 'text.secondary' : 'warning.dark' }}>{[e.donorName || 'No donor', e.fundLabel].filter(Boolean).join(' · ')}</Typography>
                        </>
                      ) : null}
                    </TableCell>
                  ) : null}
                  <TableCell sx={{ fontSize: 13 }}>
                    {tally && !same ? (
                      <>
                        {tally.ledger}
                        <Box component="span" sx={{ color: chart ? 'text.secondary' : 'error.main' }}>
                          {' → '}
                          {chart || 'not in the chart'}
                        </Box>
                      </>
                    ) : (
                      chart || <Box component="span" sx={{ color: 'error.main' }}>No ledger</Box>
                    )}
                    {isPendingLedger(l.ledgerId) ? (
                      <Chip size="small" label="new ledger" variant="outlined" sx={{ ml: 0.75, height: 18, fontSize: 10.5, color: ACCENT, borderColor: `${ACCENT}66` }} />
                    ) : null}
                  </TableCell>
                  <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                    {centre ? `${centre} (share)` : tally ? tally.costCentres.map((c) => `${c.name} ${formatINR(c.amount)}`).join(' · ') || '—' : '—'}
                  </TableCell>
                  <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>{l.note || '—'}</TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {l.debit ? formatINR(Number(l.debit)) : ''}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {l.credit ? formatINR(Number(l.credit)) : ''}
                  </TableCell>
                </TableRow>
              );
            }),
          )}
        </TableBody>
      </Table>
      {row.form?.narration ? <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 1 }}>Narration: {row.form.narration}</Typography> : null}
    </Box>
  );
}

/** How imported payments are filled in where the Day Book says nothing: the bank mode, and the journals they pay. */
function PaymentSettings({ noun = 'payment', mode, onMode, link, onLink, linked, book, canLink = true, spaced = false }) {
  const into = noun === 'receipt' ? 'into' : 'from';
  return (
    <Box sx={{ mb: spaced ? 2.5 : 0 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{noun.charAt(0).toUpperCase() + noun.slice(1)} details</Typography>
      <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.25 }}>
        The Day Book gives the account and the ledgers, but no mode or UTR. A {noun} {into} a cash account is Cash; one {into} a bank takes the mode below (change any one with Edit).
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: canLink ? '260px 1fr' : '260px' }, gap: 2, alignItems: 'center' }}>
        <TextField select size="small" label={`Mode for bank ${noun}s`} value={mode} onChange={(e) => onMode(e.target.value)}>
          {BANK_MODES.map((m) => (
            <MenuItem key={m} value={m}>
              {m}
            </MenuItem>
          ))}
        </TextField>
        {canLink ? (
        <Box sx={{ border: 1, borderColor: link ? `${ACCENT}80` : 'divider', bgcolor: link ? `${ACCENT}0a` : 'transparent', borderRadius: 2, px: 1.5, py: 0.25 }}>
          <Stack direction="row" sx={{ alignItems: 'center' }}>
            <Checkbox checked={link} onChange={(e) => onLink(e.target.checked)} slotProps={{ input: { 'aria-label': 'Link payments to the journals they pay' } }} />
            <Box>
              <Typography sx={{ fontSize: 13.5, fontWeight: 500 }}>Link each payment to the journal it pays</Typography>
              <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                {link
                  ? `A line is linked to an open payable of a posted ${book} journal with the same ledger and enough still open (oldest first, exact amount preferred). ${linked} payments are linked.`
                  : 'Off: payments come in without links; journals stay unpaid until you link them.'}
              </Typography>
            </Box>
          </Stack>
        </Box>
        ) : null}
      </Box>
    </Box>
  );
}

/** A payment as it will be saved: the account, then each line (Tally name → chart ledger) and the journal it pays. */
function PaymentLines({ type = 'payment', row, master }) {
  const nameOf = new Map(master.ledgers.map((l) => [l.id, l.name]));
  const form = row.form;
  if (!form) return null;
  const receipt = type === 'receipt';
  const cfg = VOUCHER_TYPES[type];
  // The lines' side in Tally, and the bank's.
  const debits = row.edited ? [] : row.voucher.lines.filter((l) => (receipt ? l.cr : l.dr));
  const credit = row.edited ? null : row.voucher.lines.find((l) => (receipt ? l.dr : l.cr));
  const named = (id, tallyName) => {
    const chart = nameOf.get(id);
    const same = tallyName && chart && ledgerKey(chart) === ledgerKey(tallyName);
    return (
      <>
        {tallyName && !same ? (
          <>
            {tallyName}
            <Box component="span" sx={{ color: chart ? 'text.secondary' : 'error.main' }}>
              {' → '}
              {chart || 'not in the chart'}
            </Box>
          </>
        ) : (
          chart || <Box component="span" sx={{ color: 'error.main' }}>No ledger</Box>
        )}
        {isPendingLedger(id) ? <Chip size="small" label="new ledger" variant="outlined" sx={{ ml: 0.75, height: 18, fontSize: 10.5, color: ACCENT, borderColor: `${ACCENT}66` }} /> : null}
      </>
    );
  };
  return (
    <Box sx={{ py: 1.5, pl: 7, pr: 2 }}>
      <Typography sx={{ fontSize: 13, mb: 1 }}>
        <Box component="span" sx={{ color: 'text.secondary' }}>{cfg.accountLabel} </Box>
        {named(form.accountId, credit?.ledger)}
        <Box component="span" sx={{ color: 'text.secondary' }}>{` · ${form.mode}${form.reference ? ` · ${form.reference}` : ''}`}</Box>
      </Typography>
      {receipt ? (
        <Typography sx={{ fontSize: 13, mb: 1 }}>
          <Box component="span" sx={{ color: 'text.secondary' }}>Cost centre </Box>
          {row.donorName ? [row.donorName, row.fundLabel || 'no fund profile'].join(' · ') : <Box component="span" sx={{ color: 'warning.dark' }}>No donor</Box>}
          {!row.edited && costCentresOf(row.voucher).length ? <Box component="span" sx={{ color: 'text.secondary' }}>{` (Tally: ${costCentresOf(row.voucher).join(', ')})`}</Box> : null}
        </Typography>
      ) : null}
      <Table size="small" aria-label={`Lines of ${row.voucher.type} ${row.voucher.number}`}>
        <TableHead>
          <TableRow>
            <TableCell>{row.edited ? cfg.linesLabel : `${cfg.linesLabel} (Tally → in this app)`}</TableCell>
            {type === 'payment' ? <TableCell>Pays journal</TableCell> : null}
            <TableCell>Note</TableCell>
            <TableCell align="right">Amount</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {form.lines.map((l, i) => (
            <TableRow key={i}>
              <TableCell sx={{ fontSize: 13 }}>{named(l.ledgerId, debits[i]?.ledger)}</TableCell>
              {type !== 'payment' ? null : (
                <TableCell sx={{ fontSize: 12.5, color: l.against ? ACCENT : 'text.secondary', fontWeight: l.against ? 600 : 400 }}>
                  {l.against ? `${l.against.number}${l.against.entry > 0 ? ` · Entry ${l.against.entry + 1}` : ''}` : '—'}
                </TableCell>
              )}
              <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>{l.note || '—'}</TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatINR(Number(l.amount) || 0)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {form.narration ? <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 1 }}>Narration: {form.narration}</Typography> : null}
    </Box>
  );
}
