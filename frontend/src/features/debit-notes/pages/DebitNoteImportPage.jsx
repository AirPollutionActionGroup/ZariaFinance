import { Typography } from '@mui/material';
import { CsvImportPage } from '../../../shared/components/import/CsvImportPage.jsx';
import { useTallyHandOver } from '../../tally-import/hooks/useTallyHandOver.js';
import { useImportDebitNotesWithJournals } from '../hooks/useDebitNoteJournalImport.js';
import { useDebitNoteImportOptions } from '../hooks/useDebitNoteImportOptions.js';
import { IMPORT_COLUMNS, errorReportCsv, readImportFile, rowsToCsv, templateCsv } from '../lib/debitNoteImport.js';

const SPEC = {
  noun: 'debit note',
  nounPlural: 'debit notes',
  listPath: '/debit-notes',
  backLabel: 'Debit Notes',
  fileSlug: 'debit-notes',
  title: 'Import debit notes',
  subtitle:
    'Add many debit notes at once from a CSV file, as on New Debit Note: each row pays journal entries — named by code, or found by the Tally voucher no. — and takes their outflow line, payee, donor and fund. Every row is checked first and nothing is saved until you import.',
  templateDescription:
    'One row per debit note. Give its journal entry codes in journal_entries, or leave that blank and give the Tally voucher no. that is on the journal entry — the rest comes from the entries. Payment mode, bank account, group and ledger are matched by name.',
  columns: IMPORT_COLUMNS,
  templateCsv,
  readImportFile,
  errorReportCsv,
  rowsToCsv,
  // Journal entries, payment mode, bank account and group / ledger are picked from lists.
  useEditorOptions: useDebitNoteImportOptions,
  // Row messages that don't name their column → the field they're about ('_row': the whole row).
  messageField: (m) =>
    /^No journal entry has Tally voucher|^Connected by Tally voucher|^Tally voucher .* is on JE-|'s (payee|donor|fund) \(/.test(m)
        ? 'journalEntries'
        : /^Amount .* more than its journal entries/.test(m)
          ? 'amountInr'
          : // Server messages about what came from the entries (line, payee, donor, fund, reason).
            /outflow_line_id|payee_|donor_code|fund_profile_code|^reason |over budget|available|is not an active vendor|can't be paid/.test(m)
            ? 'journalEntries'
            : null,
  editorClears: {
    paymentGroup: ['ledger'],
  },
  editorLayout: [
    // As on New Debit Note: Book & journal entries, payment, then Tally & remarks.
    { field: 'book', md: 3 },
    { field: 'journalEntries', md: 6, xs: 12 },
    { field: 'date', md: 3 },
    { field: 'amountInr', md: 3 },
    { field: 'paidVia', md: 3 },
    { field: 'bankAccount', md: 3 },
    { field: 'paymentGroup', md: 3 },
    { field: 'ledger', md: 3 },
    { field: 'tallyVoucherNo', md: 3 },
    { field: 'tallyVoucherType', md: 3 },
    { field: 'remarks', md: 6, xs: 12 },
  ],
  partyHeader: 'Outflow line · payee · fund',
  renderParty: (r) => (
    <>
      <Typography variant="body2">{r.lineName || '—'}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace' }}>
        {r.outflowLineId}
      </Typography>
      {r.payeeName ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {r.payeeCategory} · {r.payeeName}
        </Typography>
      ) : null}
      {r.journalCodes?.length ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace' }}>
          {r.journalCodes.join(', ')}
        </Typography>
      ) : null}
      {r.fundProfileCode ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {r.donorName} · <span style={{ fontFamily: 'monospace' }}>{r.fundProfileCode}</span>
        </Typography>
      ) : null}
    </>
  ),
};

/** Import debit notes from a CSV file — /debit-notes/import. */
export function DebitNoteImportPage() {
  const importNotes = useImportDebitNotesWithJournals();
  const fromTally = useTallyHandOver();
  return <CsvImportPage spec={SPEC} importNotes={importNotes} initialRows={fromTally} />;
}
