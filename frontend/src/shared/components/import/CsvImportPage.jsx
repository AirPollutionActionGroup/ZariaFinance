import { Fragment, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  Checkbox,
  Chip,
  Collapse,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  MenuItem,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SearchIcon from '@mui/icons-material/Search';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../core/auth/index.js';
import { PageHeader } from '../PageHeader.jsx';
import { SuggestField } from '../form/SuggestField.jsx';
import { downloadCsv } from '../../../lib/export/csv.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, defaultSelection } from '../../../lib/import/csvImport.js';

const MONEY_SX = { fontVariantNumeric: 'tabular-nums' };
const STATUS = {
  READY: { label: 'Ready', color: 'success', bar: 'var(--ok)' },
  WARNING: { label: 'Check', color: 'warning', bar: 'var(--warn)' },
  ERROR: { label: 'Error', color: 'error', bar: 'var(--err)' },
  IMPORTED: { label: 'Imported', color: 'success', bar: 'var(--ok)' },
  SKIPPED: { label: 'Skipped', color: 'default', bar: 'var(--muted)' },
};
const STEPS = [
  { label: 'Upload your file', caption: 'from the template, or with its columns' },
  { label: 'Check & fix rows', caption: 'every row checked — nothing saved' },
  { label: 'Import', caption: 'only the ticked rows' },
];
const OVERLINE_SX = { fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'text.secondary' };
/** Everything a row shows or was read from, lower-cased — for the search box. */
const rowText = (result, source) => JSON.stringify([result, source || {}]).toLowerCase();
const today = () => new Date().toLocaleDateString('en-CA');
const resolve = (v, draft) => (typeof v === 'function' ? v(draft) : v);

/**
 * @typedef {Object} ImportSpec  What differs between the note imports.
 * @property {string} noun / nounPlural   'credit note' / 'credit notes'
 * @property {string} listPath            '/credit-notes' — notes open at `${listPath}/${code}`
 * @property {string} backLabel, title, subtitle, templateDescription, fileSlug
 * @property {Array}  columns             template columns { header, field, required?, hint, options? }
 * @property {Function} templateCsv, readImportFile(text), errorReportCsv(results, rows), rowsToCsv(rows)
 * @property {Array}  editorLayout        [{ field, md, xs?, when?(draft) }] — md may be a function of the draft
 * @property {string} partyHeader         heading of the "what it resolved to" column
 * @property {Function} renderParty(row)  that column's cell content
 * @property {Function} [renderAmountExtra(row)] a second line under the amount
 * @property {{header: string, render: Function}} [firstColumn] replaces the "Date · book" column
 * @property {Function} [createdLink(row)] → { label, path } of what an imported row created (default: the note code)
 * @property {Function} [useEditorOptions(draft)] a hook → { [field]: { options: [{ value, label? }], loading?, hint?, error? } }
 *   (an entry without options only sets a column's hint, and for a pick-list column `blankLabel`: what a blank value shows):
 *                                       those fields become pick-or-type lists in the row editor
 * @property {Object} [editorClears]     { field: [dependent fields] } emptied when the field changes
 * @property {Function} [useRowCheck(draft, rowsAbove)] a hook → { pending } or { status, errors, warnings }: the row
 *                                       editor checks the draft as you type (imports checked in the browser)
 * @property {Function} [messageField(message)] the field a row message is about, when it names no column
 */

/** Default: the note code, opening `${listPath}/${code}`. */
const noteLink = (spec) => (r) => (r.noteCode ? { label: r.noteCode, path: `${spec.listPath}/${r.noteCode}` } : null);

/** Card with a numbered heading, for the two parts of the upload step. */
function StepCard({ number, title, description, action = null, children }) {
  return (
    <Card
      variant="outlined"
      sx={{ borderRadius: 3, p: { xs: 2.25, sm: 2.75 }, height: '100%', width: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' }, mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'baseline', mb: 0.5 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'success.main', letterSpacing: '0.06em' }}>
              0{number}
            </Typography>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {title}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        </Box>
        {action ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
      </Stack>
      {children}
    </Card>
  );
}

const noEditorOptions = () => ({});
const noRowCheck = () => null;

/** A column's name in plain words for the row editor: tally_voucher_no → "Tally voucher no.", amount_inr → "Amount (₹)". */
const WORDS = { no: 'no.', id: 'ID', inr: '(₹)' };
export function columnLabel(c) {
  if (c.label) return c.label;
  const words = String(c.header || c.field)
    .split('_')
    .map((w) => WORDS[w] || w);
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Which field a row message is about: spec.messageField(message) first, else the column whose name
 * appears earliest in the message (e.g. 'payee_code "VEN-9" is not a vendor code' → payeeCode).
 * null when it names no column — those are shown above the fields.
 */
export function messageField(message, columns, specField) {
  const own = specField ? specField(message) : null;
  if (own) return own;
  let best = null;
  for (const c of columns) {
    const at = message.search(new RegExp(`(^|[^a-z_])${c.header}([^a-z_]|$)`));
    if (at >= 0 && (best === null || at < best.at)) best = { at, field: c.field };
  }
  return best?.field || null;
}

/**
 * The template's columns as a small form, to fix one row on the page. Values stay text, as in the file.
 * Fields the spec's useEditorOptions(draft) returns options for are typed or picked from that list
 * (masters); spec.editorClears empties dependent fields when one changes (country → state, city).
 * The row's errors (red) and warnings (amber) show under the field they are about; a field's message
 * gives way to its hint once its value is changed, until the row is checked again.
 */
function RowEditor({ spec, row, result, rowsAbove = [], saving, onSave, onCancel }) {
  const [draft, setDraft] = useState(row);
  const setValue = (field, raw) =>
    setDraft((d) => {
      const value = raw === '' ? null : raw;
      if ((d[field] ?? null) === value) return d;
      const next = { ...d, [field]: value };
      // Only a real change (not case or spacing) empties the fields that hang off this one.
      const norm = (v) =>
        String(v ?? '')
          .trim()
          .toLowerCase();
      if (norm(d[field]) !== norm(value)) {
        for (const dependent of spec.editorClears?.[field] || []) next[dependent] = null;
      }
      return next;
    });
  const set = (field) => (e) => setValue(field, e.target.value);
  const useEditorOptions = spec.useEditorOptions || noEditorOptions;
  const suggestions = useEditorOptions(draft);
  const byField = Object.fromEntries(spec.columns.map((c) => [c.field, c]));
  const shown = new Set(spec.editorLayout.map((item) => item.field));

  const changed = (field) => String(draft[field] ?? '').trim() !== String(row[field] ?? '').trim();
  const dirty = spec.columns.some((c) => changed(c.field));
  // Live check (when the spec has one): once a value changes, the draft's own result replaces the last check's.
  const useRowCheck = spec.useRowCheck || noRowCheck;
  const live = useRowCheck(draft, rowsAbove);
  const useLive = Boolean(live) && dirty;
  const checking = useLive && live.pending;
  const current = useLive && !live.pending ? live : result;
  // Messages by field; ones that name no field on the form go at the top.
  const byFieldMsg = {};
  const general = [];
  const place = (message, tone) => {
    const field = messageField(message, spec.columns, spec.messageField);
    if (field && shown.has(field)) (byFieldMsg[field] ||= []).push({ message, tone });
    else general.push({ message, tone });
  };
  (current?.errors || []).forEach((m) => place(m, 'error'));
  (current?.warnings || []).forEach((m) => place(m, 'warning'));
  const errorCount = (current?.errors || []).length;
  const warningCount = (current?.warnings || []).length;
  // Without a live check, a changed field's old message gives way until Save & recheck.
  const fieldMessage = (field) => (!live && changed(field) ? null : byFieldMsg[field]?.[0] || null);
  const fixedCount = Object.keys(byFieldMsg).filter((f) => changed(f) && byFieldMsg[f].some((m) => m.tone === 'error')).length;
  // Can this row be imported? Yes / yes with a warning / no.
  const verdict = checking
    ? { tone: 'neutral', title: 'Checking…', text: 'Checking your changes against the rules.' }
    : errorCount
      ? {
          tone: 'error',
          title: "No — can't be imported yet",
          text: `${errorCount} ${errorCount === 1 ? 'problem' : 'problems'} to fix — marked in red below.${!live && fixedCount ? ` ${fixedCount} changed.` : ''} ${live ? 'Checked as you type.' : 'Save & recheck when done.'}`,
        }
      : warningCount
        ? { tone: 'warning', title: 'Yes — can be imported, with a warning', text: 'Read the amber note below; the row is imported anyway.' }
        : { tone: 'success', title: 'Yes — ready to import', text: dirty ? 'Save & recheck to keep your changes.' : 'Nothing to fix in this row.' };
  const VERDICT_SX = {
    error: { bg: 'var(--err-bg)', fg: 'error.main' },
    warning: { bg: 'var(--warn-bg)', fg: 'warning.main' },
    success: { bg: 'var(--ok-bg)', fg: 'success.main' },
    neutral: { bg: 'var(--line2)', fg: 'text.secondary' },
  }[verdict.tone];
  const VerdictIcon =
    verdict.tone === 'error' ? CloseRoundedIcon : verdict.tone === 'warning' ? WarningAmberRoundedIcon : verdict.tone === 'success' ? CheckCircleIcon : EditOutlinedIcon;

  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
      }}
      sx={{ px: { xs: 2, md: 3 }, py: 2.5, bgcolor: 'var(--card2)', borderTop: '1px dashed', borderColor: 'divider' }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, flexShrink: 0 }}>
          Edit row {row.rowNumber}
        </Typography>
        <Stack
          direction="row"
          spacing={1}
          aria-live="polite"
          sx={{ flex: 1, minWidth: 0, alignItems: 'center', px: 1.5, py: 0.75, borderRadius: 2, bgcolor: VERDICT_SX.bg, transition: 'background-color .2s' }}
        >
          <VerdictIcon sx={{ fontSize: 18, color: VERDICT_SX.fg, flexShrink: 0 }} />
          <Typography variant="body2" sx={{ fontWeight: 700, color: VERDICT_SX.fg, flexShrink: 0 }}>
            {verdict.title}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 0 }}>
            {verdict.text}
          </Typography>
        </Stack>
      </Stack>

      {general.length ? (
        <Stack
          spacing={0.5}
          sx={{
            mb: 2,
            px: 1.75,
            py: 1.25,
            borderRadius: 2,
            border: '1px solid',
            borderColor: general.some((g) => g.tone === 'error') ? 'error.main' : 'warning.main',
            bgcolor: general.some((g) => g.tone === 'error') ? 'var(--err-bg)' : 'var(--warn-bg)',
          }}
        >
          {general.map((g) => (
            <Stack key={g.message} direction="row" spacing={0.75} sx={{ alignItems: 'flex-start' }}>
              {g.tone === 'error' ? (
                <CloseRoundedIcon sx={{ fontSize: 16, color: 'error.main', mt: '2px', flexShrink: 0 }} />
              ) : (
                <WarningAmberRoundedIcon sx={{ fontSize: 16, color: 'warning.main', mt: '2px', flexShrink: 0 }} />
              )}
              <Typography variant="body2" sx={{ color: g.tone === 'error' ? 'error.main' : 'warning.main', fontSize: 13 }}>
                {g.message}
              </Typography>
            </Stack>
          ))}
        </Stack>
      ) : null}

      <Grid container columnSpacing={2} rowSpacing={1.5}>
        {spec.editorLayout
          .filter((item) => !item.when || item.when(draft))
          .map((item) => {
            const c = byField[item.field];
            const options = c.options;
            const suggest = suggestions[c.field];
            const msg = fieldMessage(c.field);
            const isError = msg?.tone === 'error' || Boolean(suggest?.error);
            // With a live check, a changed field with nothing wrong says so in green.
            const okNow = useLive && !checking && changed(c.field) && !msg && !suggest?.error;
            const helper = msg
              ? msg.message
              : suggest?.error ||
                (okNow ? '✓ OK' : !live && changed(c.field) && byFieldMsg[c.field] ? 'Changed — Save & recheck' : suggest?.hint || c.hint || ' ');
            // Amber for a warning; red comes from `error`.
            const helperSx = {
              mx: 0.5,
              ...(msg?.tone === 'warning' ? { color: 'warning.main', fontWeight: 600 } : {}),
              ...(isError ? { fontWeight: 600 } : {}),
              ...(okNow ? { color: 'success.main', fontWeight: 600 } : {}),
            };
            const fieldSx = msg?.tone === 'warning' ? { '& .MuiOutlinedInput-notchedOutline': { borderColor: 'warning.main' } } : undefined;
            if (suggest?.options) {
              return (
                <Grid key={c.field} size={{ xs: item.xs ?? 6, md: resolve(item.md, draft) }} sx={fieldSx}>
                  <SuggestField
                    label={columnLabel(c)}
                    required={c.required}
                    value={draft[c.field] ?? ''}
                    onChange={(v) => setValue(c.field, v)}
                    options={suggest.options}
                    loading={suggest.loading}
                    error={isError}
                    helperText={helper}
                  />
                </Grid>
              );
            }
            return (
              <Grid key={c.field} size={{ xs: item.xs ?? 6, md: resolve(item.md, draft) }}>
                <TextField
                  fullWidth
                  size="small"
                  label={columnLabel(c)}
                  required={c.required}
                  value={options ? String(draft[c.field] ?? '').toUpperCase() : (draft[c.field] ?? '')}
                  onChange={set(c.field)}
                  error={isError}
                  helperText={helper}
                  select={Boolean(options)}
                  sx={fieldSx}
                  slotProps={{
                    inputLabel: { shrink: true },
                    formHelperText: { sx: helperSx },
                    // A blank pick-list value can say what blank means (e.g. "LC — the outflow line's book").
                    ...(options && suggest?.blankLabel
                      ? {
                          select: {
                            displayEmpty: true,
                            renderValue: (v) => v || <Box component="span" sx={{ color: 'text.secondary' }}>{suggest.blankLabel}</Box>,
                          },
                        }
                      : {}),
                  }}
                >
                  {options
                    ? [
                        ...(c.required
                          ? []
                          : [
                              <MenuItem key="" value="">
                                —
                              </MenuItem>,
                            ]),
                        ...options.map((o) => (
                          <MenuItem key={o} value={o.toUpperCase()}>
                            {o}
                          </MenuItem>
                        )),
                      ]
                    : null}
                </TextField>
              </Grid>
            );
          })}
      </Grid>
      <Stack
        direction="row"
        spacing={1}
        sx={{ justifyContent: 'flex-end', alignItems: 'center', mt: 2, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
          Only this page changes — fix your file too if you upload it again.
        </Typography>
        <Button color="inherit" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="success" disabled={saving}>
          {saving ? 'Checking…' : 'Save & recheck'}
        </Button>
      </Stack>
    </Box>
  );
}

/** Each row's status, what it resolved to, and why — the preview and the result share it. */
function RowsTable({ spec, rows, selectable, selected, onToggle, onToggleAll, onOpenNote, editing, edited, sourceByRow, saving, onEdit, onSaveRow }) {
  const columns = (selectable ? 8 : 6) - (spec.hideAmount ? 1 : 0);
  const linkOf = spec.createdLink || noteLink(spec);
  const pickable = rows.filter((r) => r.status !== 'ERROR');
  const pickedHere = pickable.filter((r) => selected.has(r.rowNumber)).length;
  return (
    <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow sx={{ '& th': { color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap', bgcolor: 'var(--card2)' } }}>
            {selectable ? (
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  checked={pickable.length > 0 && pickedHere === pickable.length}
                  indeterminate={pickedHere > 0 && pickedHere < pickable.length}
                  disabled={!pickable.length}
                  onChange={() => onToggleAll(pickable.map((r) => r.rowNumber), pickedHere < pickable.length)}
                  inputProps={{ 'aria-label': 'Tick all rows shown' }}
                />
              </TableCell>
            ) : null}
            <TableCell>Row</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>{spec.firstColumn?.header || 'Date · book'}</TableCell>
            <TableCell>{spec.partyHeader}</TableCell>
            {spec.hideAmount ? null : <TableCell align="right">Amount</TableCell>}
            <TableCell>{selectable ? 'Notes' : `${spec.noun[0].toUpperCase()}${spec.noun.slice(1)} / reason`}</TableCell>
            {selectable ? <TableCell /> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => {
            const s = STATUS[r.status] || STATUS.READY;
            const isEditing = editing === r.rowNumber;
            return (
              <Fragment key={r.rowNumber}>
                <TableRow hover selected={isEditing} sx={{ verticalAlign: 'top', '& > td:first-of-type': { boxShadow: `inset 3px 0 0 ${s.bar}` } }}>
                  {selectable ? (
                    <TableCell padding="checkbox">
                      <Checkbox
                        size="small"
                        checked={selected.has(r.rowNumber)}
                        disabled={r.status === 'ERROR'}
                        onChange={() => onToggle(r.rowNumber)}
                        inputProps={{ 'aria-label': `Import row ${r.rowNumber}` }}
                      />
                    </TableCell>
                  ) : null}
                  <TableCell sx={{ color: 'text.secondary' }}>{r.rowNumber}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={s.color}
                      variant={r.status === 'IMPORTED' ? 'filled' : 'outlined'}
                      label={r.duplicate && r.status !== 'IMPORTED' && r.status !== 'SKIPPED' ? 'Duplicate?' : s.label}
                    />
                    {edited?.has(r.rowNumber) ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                        Edited
                      </Typography>
                    ) : null}
                  </TableCell>
                  {spec.firstColumn ? (
                    <TableCell>{spec.firstColumn.render(r)}</TableCell>
                  ) : (
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {r.date ? formatDate(r.date) : '—'}
                    {r.book ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {r.book}
                        {r.paidVia ? ` · ${r.paidVia}` : r.receivedVia ? ` · ${r.receivedVia}` : ''}
                      </Typography>
                    ) : null}
                    {r.tallyVoucher ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        Tally {r.tallyVoucher}
                      </Typography>
                    ) : null}
                  </TableCell>
                  )}
                  <TableCell>{spec.renderParty(r)}</TableCell>
                  {spec.hideAmount ? null : (
                  <TableCell align="right" sx={{ ...MONEY_SX, whiteSpace: 'nowrap' }}>
                    {r.amount != null ? formatInrExact(r.amount) : '—'}
                    {spec.renderAmountExtra ? spec.renderAmountExtra(r) : null}
                  </TableCell>
                  )}
                  <TableCell sx={{ minWidth: 280 }}>
                    {linkOf(r) ? (
                      <Link component="button" type="button" onClick={() => onOpenNote(linkOf(r).path)} sx={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {linkOf(r).label}
                      </Link>
                    ) : null}
                    {(r.errors || []).map((m) => (
                      <Stack key={m} direction="row" spacing={0.5} sx={{ alignItems: 'flex-start', mb: 0.25 }}>
                        <CloseRoundedIcon sx={{ fontSize: 14, color: 'error.main', mt: '2px', flexShrink: 0 }} />
                        <Typography variant="caption" sx={{ color: 'error.main' }}>
                          {m}
                        </Typography>
                      </Stack>
                    ))}
                    {(r.warnings || []).map((m) => (
                      <Stack key={m} direction="row" spacing={0.5} sx={{ alignItems: 'flex-start', mb: 0.25 }}>
                        <WarningAmberRoundedIcon sx={{ fontSize: 14, color: 'warning.main', mt: '2px', flexShrink: 0 }} />
                        <Typography variant="caption" sx={{ color: 'warning.main' }}>
                          {m}
                        </Typography>
                      </Stack>
                    ))}
                    {r.status === 'SKIPPED' ? (
                      <Typography variant="caption" color="text.secondary">
                        Not ticked — not imported
                      </Typography>
                    ) : null}
                  </TableCell>
                  {selectable ? (
                    <TableCell padding="checkbox" sx={{ pr: 1 }}>
                      <Tooltip title={r.status === 'ERROR' ? 'Fix this row' : 'Edit this row'}>
                        <IconButton
                          size="small"
                          color={r.status === 'ERROR' ? 'error' : 'default'}
                          onClick={() => onEdit(isEditing ? null : r.rowNumber)}
                          aria-label={`Edit row ${r.rowNumber}`}
                        >
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  ) : null}
                </TableRow>
                {selectable ? (
                  <TableRow>
                    <TableCell colSpan={columns} sx={{ p: 0, borderBottom: isEditing ? undefined : 'none' }}>
                      <Collapse in={isEditing} unmountOnExit>
                        <RowEditor
                          spec={spec}
                          row={sourceByRow.get(r.rowNumber)}
                          result={r}
                          rowsAbove={[...sourceByRow.values()].filter((x) => x.rowNumber < r.rowNumber)}
                          saving={saving} onSave={onSaveRow} onCancel={() => onEdit(null)} />
                      </Collapse>
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/**
 * A CSV import page for notes, in three steps: start from the template, upload
 * (every row is checked, nothing saved; rows can be fixed on the page and are
 * checked again), then import the ticked rows and see what was created.
 *
 * `initialRows` ({ fileName, rows }) starts with rows already made — e.g. by
 * Tally Import — and checks them straight away, as if that file was uploaded.
 *
 * @param {{ spec: ImportSpec, importNotes: import('@tanstack/react-query').UseMutationResult,
 *           initialRows?: { fileName: string, rows: Array } }} props
 */
export function CsvImportPage({ spec, importNotes, initialRows }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { noun, nounPlural } = spec;

  const [step, setStep] = useState(0); // 0 upload · 1 preview · 2 done
  const [fileName, setFileName] = useState('');
  const [sourceRows, setSourceRows] = useState([]);
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [fileError, setFileError] = useState(null);
  const [createdCount, setCreatedCount] = useState(0);
  const [show, setShow] = useState('ALL'); // preview filter
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(null); // row number being edited
  const [edited, setEdited] = useState(new Set());
  const [query, setQuery] = useState('');
  const [allColumns, setAllColumns] = useState(false);

  const reset = () => {
    setStep(0);
    setFileName('');
    setSourceRows([]);
    setResults([]);
    setSelected(new Set());
    setFileError(null);
    setCreatedCount(0);
    setShow('ALL');
    setQuery('');
    setEditing(null);
    setEdited(new Set());
    importNotes.reset();
  };

  const checkFile = async (file) => {
    if (!file) return;
    setFileError(null);
    if (!/\.csv$/i.test(file.name)) {
      setFileError('Choose a .csv file — in Excel use File › Save As › CSV UTF-8.');
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError('The file is larger than 1 MB — split it into smaller files.');
      return;
    }
    const { rows, error } = spec.readImportFile(await file.text());
    if (error) {
      setFileError(error);
      return;
    }
    await checkRows(rows, file.name);
  };

  /** Check rows (from a file, or handed over by Tally Import) without saving, and show the preview. */
  const checkRows = async (rows, name) => {
    setFileError(null);
    setFileName(name);
    setSourceRows(rows);
    try {
      const res = await importNotes.mutateAsync({ dryRun: true, actor: user?.name || 'You', rows });
      setResults(res.rows);
      setSelected(defaultSelection(res.rows));
      setStep(1);
    } catch (err) {
      setFileError(err.message || 'Could not check the file.');
    }
  };

  // Rows handed over (Tally Import) are checked once the page has mounted for good: started
  // straight from the effect, StrictMode's unmount / remount detaches the mutation observer and
  // the page would wait on it for ever. The timer is cleared by that unmount, so it runs once.
  useEffect(() => {
    if (!initialRows?.rows?.length) return undefined;
    const timer = setTimeout(() => checkRows(initialRows.rows, initialRows.fileName), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run for each new hand-over only
  }, [initialRows]);

  /**
   * Save one corrected row and check the whole file again (duplicates and
   * running totals are worked out across all rows). Ticks are kept; a row
   * that's fixed — no longer an error and not a duplicate — gets ticked.
   */
  const saveRow = async (updated) => {
    const nextRows = sourceRows.map((r) => (r.rowNumber === updated.rowNumber ? { ...updated } : r));
    try {
      const res = await importNotes.mutateAsync({ dryRun: true, actor: user?.name || 'You', rows: nextRows });
      const byRow = new Map(res.rows.map((r) => [r.rowNumber, r]));
      setSourceRows(nextRows);
      setResults(res.rows);
      setSelected((prev) => {
        const next = new Set([...prev].filter((n) => byRow.get(n)?.status !== 'ERROR'));
        const fixed = byRow.get(updated.rowNumber);
        if (fixed && fixed.status !== 'ERROR' && !fixed.duplicate) next.add(updated.rowNumber);
        return next;
      });
      setEdited((prev) => new Set(prev).add(updated.rowNumber));
      setEditing(null);
      setFileError(null);
    } catch (err) {
      setFileError(err.message || 'Could not check the row.');
    }
  };

  const runImport = async () => {
    try {
      const res = await importNotes.mutateAsync({
        dryRun: false,
        actor: user?.name || 'You',
        selected: [...selected],
        rows: sourceRows,
      });
      setResults(res.rows);
      setCreatedCount(res.createdCount);
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // shown from importNotes.error below
    }
  };

  /** Tick (or untick) every row given — the header box ticks the rows shown. */
  const toggleAll = (rowNumbers, tick) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const n of rowNumbers) {
        if (tick) next.add(n);
        else next.delete(n);
      }
      return next;
    });

  const toggle = (rowNumber) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });

  const count = (status) => results.filter((r) => r.status === status).length;
  const errorRows = count('ERROR');
  const imported = results.filter((r) => r.status === 'IMPORTED');
  const createdLabel = (r) => (spec.createdLink || noteLink(spec))(r)?.label;
  const sourceByRow = new Map(sourceRows.map((r) => [r.rowNumber, r]));
  const q = query.trim().toLowerCase();
  const shownRows = (show === 'ALL' ? results : results.filter((r) => r.status === show)).filter(
    (r) => !q || rowText(r, sourceByRow.get(r.rowNumber)).includes(q),
  );
  const selectedTotal = results.filter((r) => selected.has(r.rowNumber)).reduce((t, r) => t + (Number(r.amount) || 0), 0);
  const filters =
    step === 1
      ? [
          { value: 'ALL', label: 'All rows', count: results.length },
          { value: 'READY', label: 'Ready', count: count('READY'), color: 'var(--ok)' },
          { value: 'WARNING', label: 'To check', count: count('WARNING'), color: 'var(--warn)' },
          { value: 'ERROR', label: 'Errors', count: errorRows, color: 'var(--err)' },
        ]
      : [
          { value: 'ALL', label: 'All rows', count: results.length },
          { value: 'IMPORTED', label: 'Imported', count: imported.length, color: 'var(--ok)' },
          { value: 'SKIPPED', label: 'Not ticked', count: count('SKIPPED'), color: 'var(--muted)' },
          { value: 'ERROR', label: 'Errors', count: errorRows, color: 'var(--err)' },
        ];
  const downloadErrors = () => downloadCsv(`${spec.fileSlug}-import-errors-${today()}.csv`, spec.errorReportCsv(results, sourceRows));

  return (
    <Box sx={{ maxWidth: 1240 }}>
      <Button startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 2, color: 'text.secondary' }} onClick={() => navigate(spec.listPath)}>
        {spec.backLabel}
      </Button>
      <PageHeader title={spec.title} subtitle={spec.subtitle} />

      <Card variant="outlined" sx={{ borderRadius: 3, px: { xs: 1, sm: 2 }, py: 1.75, mb: 2.5 }}>
        <Stepper activeStep={step === 2 ? 3 : step} alternativeLabel>
          {STEPS.map((st, i) => (
            <Step key={st.label}>
              <StepLabel
                optional={
                  i === 0 && fileName ? (
                    <Typography
                      variant="caption"
                      title={fileName}
                      sx={{ display: 'block', textAlign: 'center', fontWeight: 600, color: 'success.main', maxWidth: 260, mx: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {fileName}
                    </Typography>
                  ) : (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center' }}>
                      {st.caption}
                    </Typography>
                  )
                }
              >
                {st.label}
              </StepLabel>
            </Step>
          ))}
        </Stepper>
      </Card>

      {/* ── 1 · Upload + template ───────────────────────────────────────── */}
      {step === 0 ? (
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 8 }} sx={{ display: 'flex' }}>
            <StepCard
              number={1}
              title="Upload your file"
              description={`A .csv file of up to ${MAX_IMPORT_ROWS} rows (1 MB). In Excel: File › Save As › CSV UTF-8.`}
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
                  checkFile(e.dataTransfer.files?.[0]);
                }}
                sx={{
                  py: { xs: 5, md: 6 },
                  px: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  gap: 1.25,
                  borderRadius: 3,
                  border: '2px dashed',
                  borderColor: fileError ? 'error.main' : dragging ? 'success.main' : 'divider',
                  bgcolor: dragging ? 'var(--ok-bg)' : 'var(--card2)',
                  color: dragging ? 'success.main' : 'text.secondary',
                  cursor: importNotes.isPending ? 'progress' : 'pointer',
                  transition: 'all .15s ease',
                  '&:hover': { borderColor: 'success.main', color: 'success.main', bgcolor: 'var(--ok-bg)' },
                }}
              >
                <Box sx={{ width: 56, height: 56, borderRadius: '50%', bgcolor: 'var(--card)', display: 'grid', placeItems: 'center', boxShadow: 'var(--shadow)' }}>
                  <UploadFileIcon sx={{ fontSize: 28 }} />
                </Box>
                <Typography sx={{ fontWeight: 700, fontSize: 16, color: 'text.primary' }}>
                  {importNotes.isPending ? 'Checking the file…' : 'Drop your CSV here'}
                </Typography>
                <Typography variant="body2">
                  or{' '}
                  <Box component="span" sx={{ color: 'success.main', fontWeight: 600, textDecoration: 'underline' }}>
                    choose a file
                  </Box>{' '}
                  · nothing is saved at this step
                </Typography>
                <input
                  type="file"
                  hidden
                  accept=".csv,text/csv"
                  disabled={importNotes.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    checkFile(file);
                  }}
                />
              </Box>
              {fileError ? (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {fileError}
                </Alert>
              ) : null}
            </StepCard>
          </Grid>

          <Grid size={{ xs: 12, md: 4 }} sx={{ display: 'flex' }}>
            <StepCard number={2} title="Use the template" description={spec.templateDescription}>
              <Button
                variant="outlined"
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={() => downloadCsv(`${spec.fileSlug}-import-template.csv`, spec.templateCsv())}
                sx={{ alignSelf: 'flex-start' }}
              >
                Download template
              </Button>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5 }}>
                Fill it in Excel, keep the header row, and save it as CSV UTF-8. Any extra column is ignored.
              </Typography>
            </StepCard>
          </Grid>

          <Grid size={12}>
            <Card variant="outlined" sx={{ borderRadius: 3, px: { xs: 2.25, sm: 2.75 }, py: 2.25 }}>
                  <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                    <Typography sx={OVERLINE_SX}>{allColumns ? `All ${spec.columns.length} columns` : 'Required columns'}</Typography>
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => setAllColumns((v) => !v)}
                      aria-expanded={allColumns}
                      endIcon={<ExpandMoreIcon sx={{ transform: allColumns ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />}
                      sx={{ color: 'text.secondary', py: 0 }}
                    >
                      {allColumns ? 'Show required only' : `View all ${spec.columns.length} columns`}
                    </Button>
                  </Stack>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 1 }}>
                    {spec.columns
                      .filter((c) => allColumns || c.required)
                      .map((c) => (
                        <Stack key={c.header} direction="row" spacing={1.25} sx={{ alignItems: 'baseline' }}>
                          <Box
                            component="code"
                            sx={{ fontSize: 12, fontWeight: 600, px: 1, py: 0.3, borderRadius: 1.5, bgcolor: 'var(--card2)', border: '1px solid', borderColor: 'divider', flexShrink: 0 }}
                          >
                            {c.header}
                            {allColumns && c.required ? (
                              <Box component="span" sx={{ color: 'error.main' }}>
                                {' '}*
                              </Box>
                            ) : null}
                          </Box>
                          <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12.5 }}>
                            {c.hint || '—'}
                          </Typography>
                        </Stack>
                      ))}
                  </Box>
                  {allColumns ? (
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: 'block' }}>
                      <Box component="span" sx={{ color: 'error.main' }}>*</Box> required — any other column in the file is ignored.
                    </Typography>
                  ) : null}
            </Card>
          </Grid>
        </Grid>
      ) : null}

      {/* ── 2 · Preview / 3 · Result ────────────────────────────────────── */}
      {step > 0 ? (
        <Stack spacing={2}>
          {step === 2 ? (
            <Alert
              severity={createdCount ? 'success' : 'info'}
              icon={<CheckCircleIcon />}
              action={
                <Stack direction="row" spacing={1}>
                  <Button color="inherit" size="small" onClick={reset}>
                    Import another file
                  </Button>
                  <Button color="inherit" size="small" variant="outlined" onClick={() => navigate(spec.listPath)}>
                    Go to {nounPlural}
                  </Button>
                </Stack>
              }
            >
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {createdCount
                  ? `${createdCount} ${createdCount === 1 ? noun : nounPlural} created${imported.length ? ` — ${createdLabel(imported[0])}${imported.length > 1 ? ` … ${createdLabel(imported[imported.length - 1])}` : ''}` : ''}`
                  : `No ${nounPlural} were created`}
              </Typography>
              {errorRows ? (
                <Typography variant="body2">
                  {errorRows} {errorRows === 1 ? 'row' : 'rows'} with errors {errorRows === 1 ? 'was' : 'were'} not imported — download them, fix and upload again.
                </Typography>
              ) : null}
            </Alert>
          ) : null}

          <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
              {filters.map((f, i) => {
                const active = show === f.value;
                return (
                  <ButtonBase
                    key={f.value}
                    onClick={() => setShow(f.value)}
                    aria-pressed={active}
                    sx={{
                      display: 'block',
                      textAlign: 'left',
                      px: 2.5,
                      py: 1.75,
                      borderLeft: { md: i ? '1px solid var(--line)' : 'none' },
                      borderTop: { xs: i > 1 ? '1px solid var(--line)' : 'none', md: 'none' },
                      bgcolor: active ? 'var(--card2)' : 'transparent',
                      boxShadow: active ? `inset 0 -3px 0 ${f.color || 'var(--ink)'}` : 'none',
                      '&:hover': { bgcolor: 'var(--card2)' },
                    }}
                  >
                    <Typography sx={OVERLINE_SX}>{f.label}</Typography>
                    <Typography sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.3, color: f.count ? f.color || 'text.primary' : 'text.disabled' }}>
                      {f.count}
                    </Typography>
                  </ButtonBase>
                );
              })}
            </Box>
          </Card>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
            <TextField
              size="small"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rows…"
              sx={{ width: { xs: '100%', sm: 320 } }}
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
            <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
              Showing {shownRows.length} of {results.length} rows
            </Typography>
            <Box sx={{ flex: 1 }} />
            {step === 1 ? (
              <Typography variant="caption" color="text.secondary" sx={{ textAlign: { sm: 'right' } }}>
                Fix a row with ✎ and it is checked again · errors are left out · possible duplicates are unticked
              </Typography>
            ) : null}
          </Stack>

          <RowsTable
            spec={spec}
            rows={shownRows}
            selectable={step === 1}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onOpenNote={(path) => navigate(path)}
            editing={editing}
            edited={edited}
            sourceByRow={sourceByRow}
            saving={importNotes.isPending}
            onEdit={setEditing}
            onSaveRow={saveRow}
          />
          {fileError && step === 1 ? <Alert severity="error">{fileError}</Alert> : null}
          {!shownRows.length ? (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
              {q ? 'No rows match the search.' : 'No rows with this status.'}
            </Typography>
          ) : null}

          {importNotes.isError && step === 1 ? (
            <Alert severity="error">{importNotes.error?.message || 'The import failed — nothing was saved.'}</Alert>
          ) : null}

          {/* Actions, kept in view */}
          <Card
            variant="outlined"
            sx={{
              position: 'sticky',
              bottom: 16,
              zIndex: 2,
              px: 2.5,
              py: 1.5,
              borderRadius: 3,
              display: 'flex',
              gap: 1.5,
              alignItems: 'center',
              flexWrap: 'wrap',
              boxShadow: 'var(--shadow)',
            }}
          >
            {step === 1 ? (
              <Box sx={{ mr: 1 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 14 }}>
                  {selected.size} of {results.length} rows ticked
                  {!spec.hideAmount && selected.size ? ` · ${formatInrExact(selectedTotal)}` : ''}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Only ticked rows are imported
                </Typography>
              </Box>
            ) : null}
            {errorRows ? (
              <Button startIcon={<FileDownloadOutlinedIcon />} onClick={downloadErrors}>
                Download rows with errors
              </Button>
            ) : null}
            {edited.size ? (
              <Button
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={() => downloadCsv(fileName.replace(/\.csv$/i, '') + '-edited.csv', spec.rowsToCsv(sourceRows))}
              >
                Download file with your edits
              </Button>
            ) : null}
            <Box sx={{ flex: 1 }} />
            {step === 1 ? (
              <>
                <Button color="inherit" onClick={reset} disabled={importNotes.isPending}>
                  Choose another file
                </Button>
                <Button
                  variant="contained"
                  color="success"
                  size="large"
                  onClick={runImport}
                  disabled={!selected.size || importNotes.isPending}
                  sx={{ px: 4, fontWeight: 700 }}
                >
                  {importNotes.isPending ? 'Importing…' : `Import ${selected.size} ${selected.size === 1 ? spec.unit || 'note' : spec.units || 'notes'}`}
                </Button>
              </>
            ) : (
              <>
                <Button color="inherit" onClick={reset}>
                  Import another file
                </Button>
                <Button component={RouterLink} to={spec.listPath} variant="contained" color="success" size="large" sx={{ px: 4, fontWeight: 700 }}>
                  Go to {nounPlural}
                </Button>
              </>
            )}
          </Card>
        </Stack>
      ) : null}
    </Box>
  );
}
