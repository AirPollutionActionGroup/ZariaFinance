import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  IconButton,
  LinearProgress,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  InputAdornment,
  Tooltip,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import HubOutlinedIcon from '@mui/icons-material/HubOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import AssignmentReturnOutlinedIcon from '@mui/icons-material/AssignmentReturnOutlined';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import SearchIcon from '@mui/icons-material/Search';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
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
import { MappingDialog, ReceiptDonorDialog, describeMapping } from '../components/MappingDialog.jsx';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MONEY_SX = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const HEAD_SX = { '& th': { color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap', bgcolor: 'var(--card2)' } };
const OVERLINE_SX = { fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'text.secondary' };
const today = () => new Date().toLocaleDateString('en-CA');
const KIND_ORDER = { BANK: 0, PAYMENT: 1, RECEIPT: 2, COST_CENTRE: 3 };
const KIND_ICON = {
  BANK: AccountBalanceOutlinedIcon,
  PAYMENT: StorefrontOutlinedIcon,
  RECEIPT: VolunteerActivismOutlinedIcon,
  COST_CENTRE: HubOutlinedIcon,
};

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

/** A Tally key, drawn like a keyboard key. */
function Kbd({ children }) {
  return (
    <Box
      component="kbd"
      sx={{
        display: 'inline-block',
        px: 0.75,
        py: 0.1,
        mx: 0.25,
        fontSize: 12,
        fontWeight: 700,
        fontFamily: 'inherit',
        lineHeight: 1.6,
        borderRadius: 1,
        border: '1px solid',
        borderColor: 'divider',
        borderBottomWidth: 2,
        bgcolor: 'var(--card)',
      }}
    >
      {children}
    </Box>
  );
}

function SectionCard({ icon: Icon, title, subtitle, action, children, sx }) {
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 2.5 }, ...sx }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' }, mb: 2 }}>
        <Stack direction="row" spacing={1.5} sx={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
          {Icon ? (
            <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: 'var(--card2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Icon sx={{ fontSize: 20, color: 'text.secondary' }} />
            </Box>
          ) : null}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
              {title}
            </Typography>
            {subtitle == null ? null : typeof subtitle === 'string' ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {subtitle}
              </Typography>
            ) : (
              <Box sx={{ mt: 0.25 }}>{subtitle}</Box>
            )}
          </Box>
        </Stack>
        {action}
      </Stack>
      {children}
    </Card>
  );
}

/** Where the person is: upload → map ledgers → check & import. */
function ImportSteps({ step, unmapped }) {
  const steps = [
    { label: 'Upload the Tally export', caption: '.xlsx or .csv' },
    { label: 'Map Tally ledgers', caption: step >= 1 ? (unmapped ? `${unmapped} still to map` : 'All mapped') : 'once per ledger' },
    { label: 'Check & import', caption: 'in the note imports' },
  ];
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, px: { xs: 1, sm: 2 }, py: 1.75, mb: 2.5 }}>
      <Stepper activeStep={step} alternativeLabel>
        {steps.map((s, i) => (
          <Step key={s.label} completed={i < step}>
            <StepLabel
              optional={
                <Typography variant="caption" sx={{ color: i === 1 && step === 1 && unmapped ? 'warning.main' : 'text.secondary', display: 'block', textAlign: 'center' }}>
                  {s.caption}
                </Typography>
              }
            >
              {s.label}
            </StepLabel>
          </Step>
        ))}
      </Stepper>
    </Card>
  );
}

/** What each Tally voucher type becomes. */
function VoucherFlow() {
  const rows = [
    { from: 'Receipt', to: 'Credit note', color: 'var(--ok)', bg: 'var(--ok-bg)' },
    { from: 'Payment', to: 'Debit note', color: 'var(--err)', bg: 'var(--err-bg)' },
    { from: 'Contra · Journal · others', to: 'Left out', color: 'var(--muted)', bg: 'var(--card2)' },
  ];
  return (
    <Stack spacing={1}>
      {rows.map((r) => (
        <Stack key={r.from} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Box sx={{ flex: 1, px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: 'var(--card2)', fontSize: 13, fontWeight: 600 }}>{r.from}</Box>
          <ArrowForwardIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
          <Box sx={{ flex: 1, px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: r.bg, color: r.color, fontSize: 13, fontWeight: 700 }}>{r.to}</Box>
        </Stack>
      ))}
    </Stack>
  );
}

/** Upload drop zone, with how to export from Tally. */
function UploadCard({ onFile, reading, error }) {
  const [dragging, setDragging] = useState(false);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '7fr 5fr' }, gap: 2.5 }}>
      <SectionCard
        icon={UploadFileIcon}
        title="Upload the Tally export"
        subtitle="Day Book or a Payment / Receipt Register — nothing is saved at this step."
        sx={{ display: 'flex', flexDirection: 'column' }}
      >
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
            py: { xs: 5, md: 8 },
            px: 2,
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            textAlign: 'center',
            gap: 1.25,
            borderRadius: 3,
            border: '2px dashed',
            borderColor: error ? 'error.main' : dragging ? 'success.main' : 'divider',
            bgcolor: dragging ? 'var(--ok-bg)' : 'var(--card2)',
            color: dragging ? 'success.main' : 'text.secondary',
            cursor: reading ? 'progress' : 'pointer',
            transition: 'all .15s ease',
            '&:hover': { borderColor: 'success.main', color: 'success.main', bgcolor: 'var(--ok-bg)' },
          }}
        >
          <Box sx={{ width: 56, height: 56, borderRadius: '50%', bgcolor: 'var(--card)', display: 'grid', placeItems: 'center', boxShadow: 'var(--shadow)' }}>
            <UploadFileIcon sx={{ fontSize: 28 }} />
          </Box>
          <Typography sx={{ fontWeight: 700, fontSize: 16, color: 'text.primary' }}>
            {reading ? 'Reading the file…' : 'Drop the Tally export here'}
          </Typography>
          <Typography variant="body2">
            or <Box component="span" sx={{ color: 'success.main', fontWeight: 600, textDecoration: 'underline' }}>choose a file</Box> · .xlsx or .csv, up to 5 MB · 500 vouchers
          </Typography>
          {reading ? <LinearProgress color="success" sx={{ width: 200, mt: 1, borderRadius: 2 }} /> : null}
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

      <Stack spacing={2.5}>
        <SectionCard title="Export from Tally" subtitle="Four steps in Tally Prime or ERP 9.">
          <Box component="ol" sx={{ m: 0, pl: 2.5, '& li': { mb: 1.1, fontSize: 13.5, lineHeight: 1.7 }, '& li::marker': { fontWeight: 700, color: 'text.secondary' } }}>
            <li>
              Open <b>Day Book</b>, or <b>Payment</b> / <b>Receipt Register</b>
            </li>
            <li>
              Set the period with <Kbd>F2</Kbd>
            </li>
            <li>
              <Kbd>Alt</Kbd>+<Kbd>F12</Kbd> → turn on <b>Narration</b>, <b>Detailed</b> and <b>Cost Centres</b>
            </li>
            <li>
              <Kbd>Alt</Kbd>+<Kbd>E</Kbd> → Format <b>Excel (Spreadsheet)</b> → Export
            </li>
          </Box>
        </SectionCard>
        <SectionCard title="What becomes what" subtitle="Each Tally voucher is imported once — the note keeps its voucher no.">
          <VoucherFlow />
        </SectionCard>
      </Stack>
    </Box>
  );
}

/** The file read, as a row of numbers. */
function FileSummary({ name, vouchers, debit, credit, skipped, onReplace }) {
  const stats = [
    { label: 'Vouchers read', value: vouchers },
    { label: 'Receipts → credit notes', value: credit, color: 'var(--ok)' },
    { label: 'Payments → debit notes', value: debit, color: 'var(--err)' },
    { label: 'Left out', value: skipped, color: 'var(--muted)' },
  ];
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: '1.4fr repeat(4, 1fr) auto' }, alignItems: 'stretch' }}>
        <Stack direction="row" spacing={1.25} sx={{ p: 2, alignItems: 'center', gridColumn: { xs: '1 / -1', md: 'auto' }, minWidth: 0 }}>
          <InsertDriveFileOutlinedIcon sx={{ color: 'success.main' }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: 14 }} noWrap title={name}>
              {name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {vouchers} vouchers read
            </Typography>
          </Box>
        </Stack>
        {stats.map((s) => (
          <Box key={s.label} sx={{ p: 2, borderLeft: { md: '1px solid var(--line)' }, borderTop: { xs: '1px solid var(--line)', md: 'none' } }}>
            <Typography sx={OVERLINE_SX}>{s.label}</Typography>
            <Typography sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.3, color: s.value ? s.color || 'text.primary' : 'text.disabled' }}>{s.value}</Typography>
          </Box>
        ))}
        <Box sx={{ p: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'center', borderLeft: { md: '1px solid var(--line)' }, borderTop: { xs: '1px solid var(--line)', md: 'none' }, gridColumn: { xs: '1 / -1', md: 'auto' } }}>
          <Button color="inherit" startIcon={<UploadFileIcon />} onClick={onReplace}>
            Choose another file
          </Button>
        </Box>
      </Box>
    </Card>
  );
}

const PAGE = 50;
const norm = (v) => String(v ?? '').toLowerCase();
/** A converted row that still needs something: a required field, or (receipt) its donor fund. */
const needsWork = (e) => e.missing.length > 0 || Boolean(e.noDonor);

/** Search box + a filter toggle + actions on the right, above a panel's table. */
function FilterBar({ search, onSearch, placeholder, filter, onFilter, options, children }) {
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' }, mb: 2 }}>
      <TextField
        size="small"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder={placeholder}
        sx={{ width: { xs: '100%', md: 300 } }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
      <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_, v) => v && onFilter(v)} sx={{ flexWrap: 'wrap' }}>
        {options.map((o) => (
          <ToggleButton key={o.value} value={o.value} sx={{ textTransform: 'none', fontWeight: 600, px: 1.5, color: o.color }}>
            {o.label}
            <Box component="span" sx={{ ml: 0.75, fontWeight: 400, opacity: 0.75 }}>
              {o.count}
            </Box>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Box sx={{ flex: 1 }} />
      {children}
    </Stack>
  );
}

/** "Showing 50 of 170 · Show 50 more" under a long table. */
function ShowMore({ shown, total, onMore, noun }) {
  if (total <= shown) return null;
  return (
    <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'center', alignItems: 'center', mt: 1.5 }}>
      <Typography variant="body2" color="text.secondary">
        Showing {shown} of {total} {noun}
      </Typography>
      <Button size="small" onClick={onMore}>
        Show {Math.min(PAGE, total - shown)} more
      </Button>
    </Stack>
  );
}

function EmptyRow({ colSpan, children }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} sx={{ textAlign: 'center', py: 4, color: 'text.secondary' }}>
        {children}
      </TableCell>
    </TableRow>
  );
}

/** Tab: the Tally ledgers / cost centres the file uses, not-yet-mapped first. */
function LedgersPanel({ needed, onMap }) {
  const unmapped = needed.filter((n) => !n.mapping).length;
  const mapped = needed.length - unmapped;
  const [show, setShow] = useState(unmapped ? 'unmapped' : 'all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const rows = [...needed]
    .sort((a, b) => Boolean(a.mapping) - Boolean(b.mapping) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name))
    .filter((n) => (show === 'unmapped' ? !n.mapping : show === 'mapped' ? Boolean(n.mapping) : true))
    .filter((n) => !search.trim() || norm(n.name).includes(norm(search.trim())) || norm(KIND_LABEL[n.kind]).includes(norm(search.trim())));

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' }, mb: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          Map each ledger once — the mapping is saved for everyone and fills the next Tally file by itself.
        </Typography>
        <Box sx={{ minWidth: 240 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: unmapped ? 'warning.main' : 'success.main' }}>
              {unmapped ? `${unmapped} of ${needed.length} not mapped` : `All ${needed.length} mapped`}
            </Typography>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              {mapped}/{needed.length}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={needed.length ? (100 * mapped) / needed.length : 100}
            color={unmapped ? 'warning' : 'success'}
            sx={{ height: 6, borderRadius: 3, bgcolor: 'var(--line2)' }}
          />
        </Box>
      </Stack>

      <FilterBar
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setLimit(PAGE);
        }}
        placeholder="Search ledgers…"
        filter={show}
        onFilter={(v) => {
          setShow(v);
          setLimit(PAGE);
        }}
        options={[
          { value: 'unmapped', label: 'Not mapped', count: unmapped, color: 'warning.main' },
          { value: 'mapped', label: 'Mapped', count: mapped, color: 'success.main' },
          { value: 'all', label: 'All', count: needed.length },
        ]}
      />

      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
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
            {rows.slice(0, limit).map((n) => {
              const Icon = KIND_ICON[n.kind] || HubOutlinedIcon;
              return (
                <TableRow key={`${n.kind}|${n.name}`} hover sx={{ '& td:first-of-type': { boxShadow: n.mapping ? 'none' : 'inset 3px 0 0 var(--warn)' } }}>
                  <TableCell sx={{ fontWeight: 600 }}>{n.name === DEFAULT_BANK ? <i>Default bank / cash</i> : n.name}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary' }}>
                      <Icon sx={{ fontSize: 16 }} />
                      <span>{KIND_LABEL[n.kind]}</span>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">{n.vouchers}</TableCell>
                  <TableCell>
                    {n.mapping ? (
                      n.mapping.ignored ? (
                        <Chip size="small" label="Left out" variant="outlined" />
                      ) : (
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                          <CheckCircleRoundedIcon sx={{ fontSize: 16, color: 'success.main' }} />
                          <Typography variant="body2">{describeMapping(n.mapping)}</Typography>
                        </Stack>
                      )
                    ) : (
                      <Chip size="small" color="warning" variant="outlined" label="Not mapped" />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" variant={n.mapping ? 'text' : 'contained'} color={n.mapping ? 'inherit' : 'success'} onClick={() => onMap(n)} sx={{ minWidth: 64 }}>
                      {n.mapping ? 'Edit' : 'Map'}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {!rows.length ? (
              <EmptyRow colSpan={5}>
                {show === 'unmapped' && !search ? '✓ Every ledger in this file is mapped.' : 'No ledgers match.'}
              </EmptyRow>
            ) : null}
          </TableBody>
        </Table>
      </TableContainer>
      <ShowMore shown={Math.min(limit, rows.length)} total={rows.length} onMore={() => setLimit((l) => l + PAGE)} noun="ledgers" />
    </>
  );
}

/** Tab: the converted rows of one note type, what's still missing, and the way on to the note import. */
function NotesPanel({ noun, entries, fileSlug, toCsv, importPath, fileName, partyHeader, renderTarget, onMapLedger, onSetDonor }) {
  const navigate = useNavigate();
  const [show, setShow] = useState('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const rows = entries.map((e) => e.row);
  const total = rows.reduce((t, r) => t + (Number(r.amountInr) || 0), 0);
  const ready = entries.filter((e) => !needsWork(e)).length;
  const toFill = entries.length - ready;
  const q = norm(search.trim());
  const shown = entries
    .filter((e) => (show === 'complete' ? !needsWork(e) : show === 'fill' ? needsWork(e) : true))
    .filter(
      (e) =>
        !q ||
        [e.voucher.type, e.voucher.number, e.party, e.voucher.narration, renderTarget(e.row)].some((v) => norm(v).includes(q)),
    );

  if (!entries.length) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
        No {noun}s in this file.
      </Typography>
    );
  }

  return (
    <>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' }, mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 700 }}>
            {entries.length} {entries.length === 1 ? noun : `${noun}s`} · {formatInrExact(total)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Check &amp; import opens the {noun} import with these rows — each is checked against the masters and can be fixed there. Nothing is saved
            until you import.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Button color="inherit" startIcon={<FileDownloadOutlinedIcon />} onClick={() => downloadCsv(`${fileSlug}-from-tally-${today()}.csv`, toCsv(rows))}>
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
      </Stack>

      <FilterBar
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setLimit(PAGE);
        }}
        placeholder="Search voucher, ledger, narration…"
        filter={show}
        onFilter={(v) => {
          setShow(v);
          setLimit(PAGE);
        }}
        options={[
          { value: 'all', label: 'All', count: entries.length },
          { value: 'complete', label: 'Complete', count: ready, color: 'success.main' },
          { value: 'fill', label: 'To fix', count: toFill, color: 'warning.main' },
        ]}
      />

      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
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
            {shown.slice(0, limit).map((e) => {
              const target = renderTarget(e.row);
              return (
                <TableRow key={e.row.rowNumber} hover sx={{ verticalAlign: 'top' }}>
                  <TableCell sx={{ color: 'text.secondary' }}>{e.row.rowNumber}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {e.voucher.type} <Box component="span" sx={{ fontFamily: 'monospace' }}>{e.voucher.number || ''}</Box>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {e.voucher.date ? formatDate(e.voucher.date) : e.voucher.dateText || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ minWidth: 240 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {e.party}
                    </Typography>
                    <Typography variant="caption" color={target ? 'text.secondary' : 'warning.main'} sx={{ display: 'block' }}>
                      {target || 'Not mapped yet'}
                    </Typography>
                    {e.voucher.narration ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontStyle: 'italic' }}>
                        “{e.voucher.narration}”
                      </Typography>
                    ) : null}
                  </TableCell>
                  <TableCell align="right" sx={{ ...MONEY_SX, fontWeight: 600 }}>
                    {formatInrExact(Number(e.row.amountInr) || 0)}
                  </TableCell>
                  <TableCell sx={{ minWidth: 260 }}>
                    {e.missing.length ? (
                      <>
                        <Chip size="small" color="warning" variant="outlined" label="Fields to fill" />
                        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
                          {e.missing.map((m) => (
                            <Box key={m} component="code" sx={{ fontSize: 11, px: 0.75, py: 0.25, borderRadius: 1, bgcolor: 'var(--warn-bg)', color: 'var(--warn)' }}>
                              {m}
                            </Box>
                          ))}
                        </Stack>
                      </>
                    ) : e.noDonor ? null : (
                      <Chip size="small" color="success" variant="outlined" label="Complete" />
                    )}
                    {e.noDonor ? (
                      <Box sx={{ mt: e.missing.length ? 1 : 0 }}>
                        <Chip size="small" color="warning" variant="outlined" label="No donor fund" />
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                          {e.partyMapped ? 'Set the donor for this receipt' : 'Map the ledger, or set the donor for this receipt'}
                        </Typography>
                      </Box>
                    ) : null}
                    {e.overridden ? (
                      <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: 'info.main' }}>
                        Donor set for this receipt
                      </Typography>
                    ) : null}
                    {(onMapLedger && !e.partyMapped) || onSetDonor ? (
                      <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.75 }}>
                        {onMapLedger && !e.partyMapped ? (
                          <Button size="small" variant="outlined" color="warning" onClick={() => onMapLedger(e)} sx={{ py: 0.25 }}>
                            Map ledger
                          </Button>
                        ) : null}
                        {onSetDonor ? (
                          <Button size="small" variant={e.noDonor ? 'contained' : 'text'} color={e.noDonor ? 'success' : 'inherit'} onClick={() => onSetDonor(e)} sx={{ py: 0.25 }}>
                            {e.overridden ? 'Change donor' : 'Set donor'}
                          </Button>
                        ) : null}
                      </Stack>
                    ) : null}
                    {e.warnings.map((w) => (
                      <Stack key={w} direction="row" spacing={0.5} sx={{ mt: 0.75, alignItems: 'flex-start' }}>
                        <WarningAmberRoundedIcon sx={{ fontSize: 14, color: 'text.secondary', mt: '2px' }} />
                        <Typography variant="caption" color="text.secondary">
                          {w}
                        </Typography>
                      </Stack>
                    ))}
                  </TableCell>
                </TableRow>
              );
            })}
            {!shown.length ? <EmptyRow colSpan={5}>No {noun}s match.</EmptyRow> : null}
          </TableBody>
        </Table>
      </TableContainer>
      <ShowMore shown={Math.min(limit, shown.length)} total={shown.length} onMore={() => setLimit((l) => l + PAGE)} noun={`${noun}s`} />
    </>
  );
}

/** Tab: the vouchers left out and the total / balance rows ignored, counted by why. */
function SkippedPanel({ skipped, ignoredRows }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const typeOf = (v) => v.type || 'No type';
  const counts = {};
  for (const { voucher } of skipped) counts[typeOf(voucher)] = (counts[typeOf(voucher)] || 0) + 1;
  const types = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const q = norm(search.trim());
  const rows = skipped
    .filter(({ voucher }) => type === 'all' || typeOf(voucher) === type)
    .filter(({ voucher: v, reason }) => !q || [v.type, v.number, reason, ...v.lines.map((l) => l.ledger)].some((x) => norm(x).includes(q)));

  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Only Receipt and Payment vouchers become notes. These are left out
        {ignoredRows.length ? ` — and ${ignoredRows.length} total / balance row${ignoredRows.length === 1 ? ' was' : 's were'} ignored` : ''}.
      </Typography>
      <FilterBar
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setLimit(PAGE);
        }}
        placeholder="Search voucher or ledger…"
        filter={type}
        onFilter={(v) => {
          setType(v);
          setLimit(PAGE);
        }}
        options={[{ value: 'all', label: 'All', count: skipped.length }, ...types.slice(0, 5).map(([t, c]) => ({ value: t, label: t, count: c }))]}
      />
      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow sx={HEAD_SX}>
              <TableCell>File row</TableCell>
              <TableCell>Voucher</TableCell>
              <TableCell>Ledgers</TableCell>
              <TableCell>Why</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.slice(0, limit).map(({ voucher: v, reason }) => (
              <TableRow key={v.key + v.fileRow} hover>
                <TableCell sx={{ color: 'text.secondary' }}>{v.fileRow}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {v.type} <Box component="span" sx={{ fontFamily: 'monospace' }}>{v.number || ''}</Box>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {v.date ? formatDate(v.date) : '—'}
                  </Typography>
                </TableCell>
                <TableCell>{v.lines.map((l) => l.ledger).join(', ')}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{reason}</TableCell>
              </TableRow>
            ))}
            {!rows.length ? <EmptyRow colSpan={4}>{skipped.length ? 'No vouchers match.' : 'Nothing was left out.'}</EmptyRow> : null}
          </TableBody>
        </Table>
      </TableContainer>
      <ShowMore shown={Math.min(limit, rows.length)} total={rows.length} onMore={() => setLimit((l) => l + PAGE)} noun="vouchers" />
    </>
  );
}

/** Tab label with its count. */
function TabLabel({ icon: Icon, label, count, tone }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Icon sx={{ fontSize: 18 }} />
      <span>{label}</span>
      <Box
        component="span"
        sx={{
          px: 0.9,
          py: 0.1,
          borderRadius: 10,
          fontSize: 12,
          fontWeight: 700,
          bgcolor: tone === 'warn' ? 'var(--warn-bg)' : 'var(--card2)',
          color: tone === 'warn' ? 'var(--warn)' : 'text.secondary',
        }}
      >
        {count}
      </Box>
    </Stack>
  );
}

/** The file's results in tabs: ledgers to map, debit notes, credit notes, what was left out. */
function ResultsTabs({ converted, file, onMap, onSetDonor }) {
  const { debit, credit, skipped, needed } = converted;
  const unmapped = needed.filter((n) => !n.mapping).length;
  const [tab, setTab] = useState(unmapped ? 'ledgers' : credit.length ? 'credit' : 'debit');
  const tabs = [
    { value: 'ledgers', label: 'Map Tally ledgers', icon: HubOutlinedIcon, count: unmapped ? `${unmapped} to map` : needed.length, tone: unmapped ? 'warn' : null },
    { value: 'credit', label: 'Credit notes', icon: AssignmentReturnOutlinedIcon, count: credit.length, tone: credit.some(needsWork) ? 'warn' : null },
    { value: 'debit', label: 'Debit notes', icon: ReceiptLongOutlinedIcon, count: debit.length, tone: debit.some(needsWork) ? 'warn' : null },
    { value: 'skipped', label: 'Left out', icon: RemoveCircleOutlineIcon, count: skipped.length },
  ];
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ px: 1.5, borderBottom: 1, borderColor: 'divider', bgcolor: 'var(--card2)', '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, minHeight: 56 } }}
      >
        {tabs.map((t) => (
          <Tab key={t.value} value={t.value} label={<TabLabel icon={t.icon} label={t.label} count={t.count} tone={t.tone} />} />
        ))}
      </Tabs>
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        {tab === 'ledgers' ? <LedgersPanel needed={needed} onMap={onMap} /> : null}
        {tab === 'debit' ? (
          <NotesPanel
            noun="debit note"
            entries={debit}
            fileSlug="debit-notes"
            toCsv={debitRowsToCsv}
            importPath="/debit-notes/import"
            fileName={file.name}
            partyHeader="Tally ledger → payee · line"
            renderTarget={(r) => [r.payeeCode, r.outflowLineId, r.paidVia].filter(Boolean).join(' · ')}
            onMapLedger={(e) => onMap({ kind: e.partyKind, name: e.party, mapping: null })}
          />
        ) : null}
        {tab === 'credit' ? (
          <NotesPanel
            noun="credit note"
            entries={credit}
            fileSlug="credit-notes"
            toCsv={creditRowsToCsv}
            importPath="/credit-notes/import"
            fileName={file.name}
            partyHeader="Tally ledger → donor · fund"
            renderTarget={(r) => [r.donorCode, r.fundProfileCode, r.trancheCode, r.book, r.receivedVia].filter(Boolean).join(' · ')}
            onMapLedger={(e) => onMap({ kind: e.partyKind, name: e.party, mapping: null })}
            onSetDonor={onSetDonor}
          />
        ) : null}
        {tab === 'skipped' ? <SkippedPanel skipped={skipped} ignoredRows={file.ignoredRows} /> : null}
      </Box>
    </Card>
  );
}

function ConvertTab({ mappings, onMap }) {
  const [file, setFile] = useState(null); // { name, vouchers, ignoredRows }
  const [error, setError] = useState(null);
  const [reading, setReading] = useState(false);
  // A receipt's own donor / fund / tranche / book, by voucher key — for this file only.
  const [overrides, setOverrides] = useState({});
  const [donorFor, setDonorFor] = useState(null); // the credit entry whose donor is being set
  const converted = useMemo(() => (file ? convertVouchers(file.vouchers, mappings, overrides) : null), [file, mappings, overrides]);
  const setOverride = (key, value) =>
    setOverrides((o) => {
      const next = { ...o };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });

  const onFile = async (f) => {
    if (!f) return;
    setError(null);
    setReading(true);
    try {
      const res = await readTallyFile(f);
      if (res.error) setError(res.error);
      else {
        setOverrides({});
        setFile({ name: f.name.replace(/\.(csv|xlsx)$/i, ''), vouchers: res.vouchers, ignoredRows: res.ignoredRows });
      }
    } finally {
      setReading(false);
    }
  };

  if (!converted) {
    return (
      <>
        <ImportSteps step={0} />
        <UploadCard onFile={onFile} reading={reading} error={error} />
      </>
    );
  }

  const { debit, credit, skipped, needed } = converted;
  const unmapped = needed.filter((n) => !n.mapping).length;
  return (
    <>
      <ImportSteps step={unmapped ? 1 : 2} unmapped={unmapped} />
      <Stack spacing={2.5}>
        <FileSummary
          name={file.name}
          vouchers={file.vouchers.length}
          debit={debit.length}
          credit={credit.length}
          skipped={skipped.length}
          onReplace={() => setFile(null)}
        />
        {!debit.length && !credit.length ? (
          <Alert severity="info">No Receipt or Payment vouchers in this file — nothing to convert.</Alert>
        ) : null}
        {/* Keyed by file so a new file starts on its own first tab. */}
        <ResultsTabs key={`${file.name}-${file.vouchers.length}`} converted={converted} file={file} onMap={onMap} onSetDonor={setDonorFor} />
      </Stack>
      {donorFor ? (
        <ReceiptDonorDialog
          key={donorFor.voucher.key}
          open
          entry={donorFor}
          initial={overrides[donorFor.voucher.key] || null}
          onClose={() => setDonorFor(null)}
          onSave={(values) => {
            setOverride(donorFor.voucher.key, values);
            setDonorFor(null);
          }}
          onClear={() => {
            setOverride(donorFor.voucher.key, null);
            setDonorFor(null);
          }}
        />
      ) : null}
    </>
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
        subtitle="Turn Tally Receipt and Payment vouchers into credit and debit notes. Rows are checked before anything is saved."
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
