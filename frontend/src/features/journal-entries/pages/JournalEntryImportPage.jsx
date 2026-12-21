import { Alert, Box, Typography } from '@mui/material';
import { CsvImportPage } from '../../../shared/components/import/CsvImportPage.jsx';
import { useImportJournalEntries, useJournalImportMasters, useJournalImportOptions, useJournalRowCheck } from '../hooks/useJournalImport.js';
import { IMPORT_COLUMNS, errorReportCsv, readImportFile, rowsToCsv, templateCsv } from '../lib/journalImport.js';

const SPEC = {
  noun: 'journal entry',
  nounPlural: 'journal entries',
  unit: 'entry',
  units: 'entries',
  listPath: '/journal-entries',
  backLabel: 'Journal Entries',
  fileSlug: 'journal-entries',
  title: 'Import journal entries',
  subtitle:
    'Add many journal entries at once from a CSV file. Every row is checked first, and nothing is saved until you import. Entries are saved in this browser only.',
  templateDescription:
    'One row per journal entry. Rows are matched by codes (outflow row id, employee ID or vendor code, donor and fund codes) and the payment group by name. Bills and receipts are attached afterwards, one entry at a time.',
  columns: IMPORT_COLUMNS,
  templateCsv,
  readImportFile,
  errorReportCsv,
  rowsToCsv,
  useEditorOptions: useJournalImportOptions,
  // Rows are checked in the browser, so the row editor checks as you type.
  useRowCheck: useJournalRowCheck,
  editorClears: {
    payeeCategory: ['payeeCode'],
    donorCode: ['fundProfileCode'],
  },
  editorLayout: [
    { field: 'tallyVoucherNo', md: 3 },
    { field: 'tallyVoucherType', md: 3 },
    { field: 'date', md: 3 },
    { field: 'book', md: 3 },
    { field: 'outflowLineId', md: 6 },
    { field: 'amountInr', md: 3 },
    { field: 'paymentGroup', md: 3 },
    { field: 'overBudgetReason', md: 6 },
    { field: 'donorCode', md: 3 },
    { field: 'fundProfileCode', md: 3 },
    { field: 'payeeCategory', md: 3 },
    { field: 'payeeCode', md: 3 },
    { field: 'remarks', md: 12, xs: 12 },
  ],
  // Row messages that don't name their column → the field they're about in the row editor
  // ('_row': about the whole row, shown above the fields).
  messageField: (m) =>
    /^Possible duplicate: .*same date/.test(m)
      ? '_row'
      : /^Book: /.test(m)
        ? 'book'
        : /^Possible duplicate: Tally voucher/.test(m)
          ? 'tallyVoucherNo'
          : / grant\b/.test(m)
            ? 'amountInr'
            : /^Nothing received into |of the money received — /.test(m) || /isn't a fund of/.test(m)
              ? 'fundProfileCode'
              : / book, not /.test(m)
                ? 'donorCode'
                : /can't be paid|is not an active vendor/.test(m)
                  ? 'payeeCode'
                  : null,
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
      {r.reason ? (
        <Typography variant="caption" sx={{ display: 'block', color: 'warning.main', fontWeight: 600 }}>
          Over budget · {r.reason}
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

/** Import journal entries from a CSV file — /journal-entries/import. */
export function JournalEntryImportPage() {
  const importEntries = useImportJournalEntries();
  const { failed } = useJournalImportMasters();
  return (
    <Box>
      {failed.length ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Could not load {failed.join(', ')} from the server, so rows can&apos;t be checked yet. Check the connection and reload this page.
        </Alert>
      ) : null}
      <CsvImportPage spec={SPEC} importNotes={importEntries} />
    </Box>
  );
}
