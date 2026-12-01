import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  IconButton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog, ErrorState, LoadingState, PageHeader } from '../../../shared/components/index.js';
import { downloadCsv } from '../../../lib/export/csv.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { rowsToCsv as debitRowsToCsv } from '../../debit-notes/lib/debitNoteImport.js';
import { rowsToCsv as creditRowsToCsv } from '../../credit-notes/lib/creditNoteImport.js';
import { useDeleteTallyMapping, useTallyMappings } from '../hooks/useTallyMappings.js';
import { DEFAULT_BANK, KIND_LABEL, convertVouchers } from '../lib/tallyConvert.js';
import { readTallyCsv, readTallyTable } from '../lib/tallyParser.js';
import { readXlsx } from '../lib/xlsxReader.js';
import { MappingDialog, describeMapping } from '../components/MappingDialog.jsx';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MONEY_SX = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const HEAD_SX = { '& th': { color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap', bgcolor: 'var(--card2)' } };
const today = () => new Date().toLocaleDateString('en-CA');
const KIND_ORDER = { BANK: 0, PAYMENT: 1, RECEIPT: 2, COST_CENTRE: 3 };

/** File → { vouchers, ignoredRows, error } — CSV as text, .xlsx through the small Excel reader. */
async function readTallyFile(file) {
  if (/\.xls$/i.test(file.name)) {
    return { error: 'This is an old .xls file. Open it in Excel and save it as .xlsx (Excel Workbook) or CSV, then upload that.' };
  }
  if (!/\.(csv|xlsx)$/i.test(file.name)) return { error: 'Choose a .xlsx or .csv file exported from Tally.' };
  if (file.size > MAX_FILE_BYTES) return { error: 'The file is larger than 5 MB — export a shorter period.' };
  if (/\.csv$/i.test(file.name)) return readTallyCsv(await file.text());
  try {
    return readTallyTable(await readXlsx(await file.arrayBuffer()));
  } catch {
    return { error: 'Could not read this Excel file. Save it again as .xlsx or CSV and upload that.' };
  }
}

function SectionCard({ title, subtitle, action, children }) {
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 2.5 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' }, mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        {action}
      </Stack>
      {children}
    </Card>
  );
}

/** Upload drop zone, with how to export from Tally. */
function UploadCard({ onFile, reading, error }) {
  const [dragging, setDragging] = useState(false);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '7fr 5fr' }, gap: 2.5 }}>
      <SectionCard title="Export from Tally" subtitle="Any period up to 500 vouchers.">
        <Box component="ol" sx={{ m: 0, pl: 2.5, '& li': { mb: 1, fontSize: 14 } }}>
          <li>
            Open <b>Day Book</b> (Display More Reports), or <b>Payment Register</b> / <b>Receipt Register</b> (Account Books).
          </li>
          <li>
            Set the period with <b>F2</b>.
          </li>
          <li>
            In <b>F12 / Alt+F12 (Configure)</b> turn on <b>Show Narration</b>, <b>Detailed format</b> and <b>Cost Centres</b> if you use them.
          </li>
          <li>
            <b>Alt+E (Export)</b> → Format <b>Excel (Spreadsheet)</b>. Upload the file here — .xlsx or CSV.
          </li>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Payment vouchers become debit notes, Receipt vouchers become credit notes. Contra and Journal vouchers are left out. Each Tally voucher is
          imported once — the note keeps its Tally voucher no.
        </Typography>
      </SectionCard>
      <SectionCard title="Upload the Tally file" subtitle="Nothing is saved at this step.">
        <Box
          component="label"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFile(e.dataTransfer.files?.[0]);
          }}
          sx={{
            py: 6,
            px: 2,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 1,
            borderRadius: 3,
            border: '2px dashed',
            borderColor: error ? 'error.main' : dragging ? 'success.main' : 'divider',
            bgcolor: dragging ? 'var(--ok-bg)' : 'transparent',
            color: dragging ? 'success.main' : 'text.secondary',
            cursor: reading ? 'progress' : 'pointer',
            transition: 'all .15s ease',
            '&:hover': { borderColor: 'success.main', color: 'success.main', bgcolor: 'var(--ok-bg)' },
          }}
        >
          <UploadFileIcon sx={{ fontSize: 40 }} />
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {reading ? 'Reading the file…' : 'Drop the Tally export here, or choose a file'}
          </Typography>
          <Typography variant="caption">.xlsx or .csv, up to 5 MB</Typography>
          <input
            type="file"
            hidden
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={reading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              onFile(file);
            }}
          />
        </Box>
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </SectionCard>
    </Box>
  );
}

/** The Tally ledgers / cost centres the file uses, not-yet-mapped first. */
function LedgersCard({ needed, onMap }) {
  const rows = [...needed].sort(
    (a, b) => Boolean(a.mapping) - Boolean(b.mapping) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name),
  );
  const unmapped = needed.filter((n) => !n.mapping).length;
  return (
    <SectionCard
      title="Map Tally ledgers"
      subtitle="Map each ledger once — the mapping is saved for everyone and fills the next Tally file by itself."
      action={
        <Chip
          color={unmapped ? 'warning' : 'success'}
          variant="outlined"
          label={unmapped ? `${unmapped} of ${needed.length} not mapped` : `All ${needed.length} mapped`}
          sx={{ fontWeight: 600 }}
        />
      }
    >
      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, maxHeight: 420 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow sx={HEAD_SX}>
              <TableCell>Tally ledger / cost centre</TableCell>
              <TableCell>Used as</TableCell>
              <TableCell align="right">Vouchers</TableCell>
              <TableCell>Maps to</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((n) => (
              <TableRow key={`${n.kind}|${n.name}`} hover>
                <TableCell sx={{ fontWeight: 600 }}>{n.name === DEFAULT_BANK ? <i>Default bank / cash</i> : n.name}</TableCell>
                <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{KIND_LABEL[n.kind]}</TableCell>
                <TableCell align="right">{n.vouchers}</TableCell>
                <TableCell>
                  {n.mapping ? (
                    <Typography variant="body2" color={n.mapping.ignored ? 'text.secondary' : 'text.primary'}>
                      {describeMapping(n.mapping)}
                    </Typography>
                  ) : (
                    <Chip size="small" color="warning" variant="outlined" label="Not mapped" />
                  )}
                </TableCell>
                <TableCell align="right">
                  <Button size="small" variant={n.mapping ? 'text' : 'outlined'} onClick={() => onMap(n)}>
                    {n.mapping ? 'Edit' : 'Map'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </SectionCard>
  );
}

/** The converted rows of one note type, with what's still missing, and the way on to the note import. */
function NotesCard({ title, noun, entries, fileSlug, toCsv, importPath, fileName, partyHeader, renderTarget }) {
  const navigate = useNavigate();
  const ready = entries.filter((e) => !e.missing.length).length;
  const rows = entries.map((e) => e.row);
  const total = rows.reduce((t, r) => t + (Number(r.amountInr) || 0), 0);
  if (!entries.length) return null;
  return (
    <SectionCard
      title={title}
      subtitle={`${entries.length} ${entries.length === 1 ? noun : `${noun}s`} · ${formatInrExact(total)} · ${ready} complete, ${entries.length - ready} with fields to fill`}
      action={
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Button startIcon={<FileDownloadOutlinedIcon />} onClick={() => downloadCsv(`${fileSlug}-from-tally-${today()}.csv`, toCsv(rows))}>
            Download CSV
          </Button>
          <Button
            variant="contained"
            color="success"
            endIcon={<ArrowForwardIcon />}
            onClick={() => navigate(importPath, { state: { tallyImport: { fileName: `${fileName} — ${noun}s`, rows } } })}
          >
            Check & import
          </Button>
        </Stack>
      }
    >
      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, maxHeight: 520 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow sx={HEAD_SX}>
              <TableCell>Row</TableCell>
              <TableCell>Tally voucher</TableCell>
              <TableCell>{partyHeader}</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.row.rowNumber} hover sx={{ verticalAlign: 'top' }}>
                <TableCell sx={{ color: 'text.secondary' }}>{e.row.rowNumber}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {e.voucher.type} {e.voucher.number || ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {e.voucher.date ? formatDate(e.voucher.date) : e.voucher.dateText || '—'}
                  </Typography>
                </TableCell>
                <TableCell sx={{ minWidth: 220 }}>
                  <Typography variant="body2">{e.party}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {renderTarget(e.row)}
                  </Typography>
                  {e.voucher.narration ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontStyle: 'italic' }}>
                      {e.voucher.narration}
                    </Typography>
                  ) : null}
                </TableCell>
                <TableCell align="right" sx={MONEY_SX}>
                  {formatInrExact(Number(e.row.amountInr) || 0)}
                </TableCell>
                <TableCell sx={{ minWidth: 240 }}>
                  {e.missing.length ? (
                    <Chip size="small" color="warning" variant="outlined" label="Fields to fill" />
                  ) : (
                    <Chip size="small" color="success" variant="outlined" label="Complete" />
                  )}
                  {e.missing.length ? (
                    <Typography variant="caption" sx={{ display: 'block', color: 'warning.main', mt: 0.5 }}>
                      Missing: {e.missing.join(', ')}
                    </Typography>
                  ) : null}
                  {e.warnings.map((w) => (
                    <Typography key={w} variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.5 }}>
                      {w}
                    </Typography>
                  ))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Check &amp; import opens the {noun} import with these rows: every row is checked against the masters, rows can be fixed there, a Tally voucher
        already imported is blocked, and nothing is saved until you import.
      </Typography>
    </SectionCard>
  );
}

function SkippedCard({ skipped, ignoredRows }) {
  const [open, setOpen] = useState(false);
  if (!skipped.length && !ignoredRows.length) return null;
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <Button fullWidth onClick={() => setOpen((o) => !o)} sx={{ justifyContent: 'space-between', px: 2.5, py: 1.5, color: 'text.secondary' }} endIcon={<ExpandMoreIcon sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />}>
        {skipped.length} voucher{skipped.length === 1 ? '' : 's'} left out
        {ignoredRows.length ? ` · ${ignoredRows.length} total / balance row${ignoredRows.length === 1 ? '' : 's'} ignored` : ''}
      </Button>
      <Collapse in={open}>
        <Table size="small">
          <TableHead>
            <TableRow sx={HEAD_SX}>
              <TableCell>File row</TableCell>
              <TableCell>Voucher</TableCell>
              <TableCell>Ledgers</TableCell>
              <TableCell>Why</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {skipped.map(({ voucher: v, reason }) => (
              <TableRow key={v.key + v.fileRow}>
                <TableCell sx={{ color: 'text.secondary' }}>{v.fileRow}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {v.type} {v.number || ''} {v.date ? `· ${formatDate(v.date)}` : ''}
                </TableCell>
                <TableCell>{v.lines.map((l) => l.ledger).join(', ')}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{reason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Collapse>
    </Card>
  );
}

function ConvertTab({ mappings, onMap }) {
  const [file, setFile] = useState(null); // { name, vouchers, ignoredRows }
  const [error, setError] = useState(null);
  const [reading, setReading] = useState(false);
  const converted = useMemo(() => (file ? convertVouchers(file.vouchers, mappings) : null), [file, mappings]);

  const onFile = async (f) => {
    if (!f) return;
    setError(null);
    setReading(true);
    try {
      const res = await readTallyFile(f);
      if (res.error) setError(res.error);
      else setFile({ name: f.name.replace(/\.(csv|xlsx)$/i, ''), vouchers: res.vouchers, ignoredRows: res.ignoredRows });
    } finally {
      setReading(false);
    }
  };

  if (!converted) return <UploadCard onFile={onFile} reading={reading} error={error} />;

  const { debit, credit, skipped, needed } = converted;
  return (
    <Stack spacing={2.5}>
      <Card variant="outlined" sx={{ borderRadius: 3, p: 1.5, px: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' } }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
              {file.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {file.vouchers.length} vouchers read
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Chip label={`${debit.length} payments → debit notes`} variant="outlined" />
            <Chip label={`${credit.length} receipts → credit notes`} variant="outlined" />
            {skipped.length ? <Chip label={`${skipped.length} left out`} variant="outlined" /> : null}
          </Stack>
          <Button color="inherit" onClick={() => setFile(null)}>
            Choose another file
          </Button>
        </Stack>
      </Card>

      {needed.length ? <LedgersCard needed={needed} onMap={onMap} /> : null}

      <NotesCard
        title="Debit notes — from Payment vouchers"
        noun="debit note"
        entries={debit}
        fileSlug="debit-notes"
        toCsv={debitRowsToCsv}
        importPath="/debit-notes/import"
        fileName={file.name}
        partyHeader="Tally ledger → payee · line"
        renderTarget={(r) => [r.payeeCode, r.outflowLineId, r.paidVia].filter(Boolean).join(' · ') || 'Not mapped yet'}
      />
      <NotesCard
        title="Credit notes — from Receipt vouchers"
        noun="credit note"
        entries={credit}
        fileSlug="credit-notes"
        toCsv={creditRowsToCsv}
        importPath="/credit-notes/import"
        fileName={file.name}
        partyHeader="Tally ledger → donor · fund"
        renderTarget={(r) => [r.donorCode, r.fundProfileCode, r.book, r.receivedVia].filter(Boolean).join(' · ') || 'Not mapped yet'}
      />
      {!debit.length && !credit.length ? (
        <Alert severity="info">No Payment or Receipt vouchers in this file — nothing to convert.</Alert>
      ) : null}
      <SkippedCard skipped={skipped} ignoredRows={file.ignoredRows} />
    </Stack>
  );
}

function MappingsTab({ mappings, onMap }) {
  const remove = useDeleteTallyMapping();
  const [deleting, setDeleting] = useState(null);
  const rows = [...mappings].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.tallyName.localeCompare(b.tallyName));
  if (!rows.length) {
    return (
      <Alert severity="info">No mappings yet. Upload a Tally file on the Convert tab and map its ledgers — they are saved here.</Alert>
    );
  }
  return (
    <>
      <TableContainer component={Card} variant="outlined" sx={{ borderRadius: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={HEAD_SX}>
              <TableCell>Tally ledger / cost centre</TableCell>
              <TableCell>Used as</TableCell>
              <TableCell>Maps to</TableCell>
              <TableCell>Updated</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((m) => (
              <TableRow key={m.id} hover>
                <TableCell sx={{ fontWeight: 600 }}>{m.tallyName === DEFAULT_BANK ? <i>Default bank / cash</i> : m.tallyName}</TableCell>
                <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{KIND_LABEL[m.kind]}</TableCell>
                <TableCell>{describeMapping(m)}</TableCell>
                <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                  {m.updatedAt ? formatDate(m.updatedAt.slice(0, 10)) : '—'}
                  {m.updatedBy ? ` · ${m.updatedBy}` : ''}
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title="Edit">
                    <IconButton size="small" onClick={() => onMap({ kind: m.kind, name: m.tallyName, mapping: m })} aria-label={`Edit ${m.tallyName}`}>
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Delete">
                    <IconButton size="small" onClick={() => setDeleting(m)} aria-label={`Delete ${m.tallyName}`}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this mapping?"
        description={deleting ? `"${deleting.tallyName}" (${KIND_LABEL[deleting.kind]}) will need mapping again the next time a Tally file uses it.` : ''}
        confirmLabel="Delete"
        confirmColor="error"
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await remove.mutateAsync(deleting.id);
          setDeleting(null);
        }}
      />
    </>
  );
}

/** Tally Import — /tally-import. Tally vouchers → debit / credit note import rows, through saved ledger mappings. */
export function TallyImportPage() {
  const [tab, setTab] = useState('convert');
  const [dialog, setDialog] = useState(null); // { kind, name, mapping }
  const mappingsQuery = useTallyMappings();

  if (mappingsQuery.isError) return <ErrorState error={mappingsQuery.error} onRetry={mappingsQuery.refetch} />;
  if (mappingsQuery.isPending) return <LoadingState label="Loading Tally mappings…" />;
  const mappings = mappingsQuery.data || [];

  return (
    <Box sx={{ maxWidth: 1240 }}>
      <PageHeader
        title="Tally Import"
        subtitle="Turn Tally Payment and Receipt vouchers into debit and credit notes. Rows are checked before anything is saved."
      />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="convert" label="Convert" sx={{ textTransform: 'none', fontWeight: 600 }} />
        <Tab value="mappings" label={`Ledger mappings (${mappings.length})`} sx={{ textTransform: 'none', fontWeight: 600 }} />
      </Tabs>
      {/* Kept mounted so the file read stays while mappings are edited on the other tab. */}
      <Box sx={{ display: tab === 'convert' ? 'block' : 'none' }}>
        <ConvertTab mappings={mappings} onMap={setDialog} />
      </Box>
      {tab === 'mappings' ? <MappingsTab mappings={mappings} onMap={setDialog} /> : null}
      {dialog ? (
        <MappingDialog
          key={`${dialog.kind}|${dialog.name}|${dialog.mapping?.updatedAt || ''}`}
          open
          kind={dialog.kind}
          name={dialog.name}
          mapping={dialog.mapping}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </Box>
  );
}
