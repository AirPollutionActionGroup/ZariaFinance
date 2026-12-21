import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import { ACCOUNT_BOOKS, masterAfterClear, masterForBook } from '../lib/accountStore.js';
import { readXlsx } from '../lib/xlsxReader.js';
import { guessBook, isRootKey, parseLedgerSheet, placementHints, planImport, planParentOptions } from '../lib/tallyLedgerList.js';
import { useImportTally } from '../hooks/usePaymentMaster.js';
import { ACCENT, accentButtonSx, plainButtonSx } from './MasterParts.jsx';

const bookLabel = (b) => ACCOUNT_BOOKS.find((x) => x.value === b)?.label || b;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const ACTION_NOTE = {
  create: null,
  replace: 'Replaces the unused starter ledger of this name',
  conflict: null,
};

/**
 * Import a Tally "List of Ledgers" Excel export into one book's chart:
 * pick the file, the sheet and the book, check where each new group goes, import.
 * master: both books (with usedLedgerIds); book: the book the page shows.
 */
export function TallyImportDialog({ open, master, book, onClose, onImported }) {
  const [file, setFile] = useState(null); // { name, sheets: [parsed] }
  const [readError, setReadError] = useState(null);
  const [reading, setReading] = useState(false);
  const [sheetName, setSheetName] = useState('');
  const [target, setTarget] = useState(book);
  const [parents, setParents] = useState({}); // plan group key → parent chosen by the user
  const [showSkipped, setShowSkipped] = useState(false);
  const [replace, setReplace] = useState(false); // clear the book's chart first
  const importTally = useImportTally();

  const ledgerSheets = file ? file.sheets.filter((s) => s.kind === 'ledgers') : [];
  // With "replace", the plan is made against the chart as it will be once cleared.
  const bookMaster = useMemo(() => masterForBook(replace ? masterAfterClear(master, target) : master, target), [master, target, replace]);
  const current = useMemo(() => masterForBook(master, target), [master, target]);
  const toClear = { groups: current.groups.filter((g) => !g.builtIn).length, ledgers: current.ledgers.filter((l) => !l.builtIn).length };

  // The plan for the chosen sheet and book, with the parents the user changed.
  const plan = useMemo(() => {
    const chosen = file?.sheets.find((s) => s.kind === 'ledgers' && s.name === sheetName);
    if (!chosen) return null;
    const base = planImport(bookMaster, chosen, { hints: placementHints(file.sheets, chosen.name) });
    return { ...base, groups: base.groups.map((g) => (parents[g.key] ? { ...g, parent: parents[g.key], check: false } : g)) };
  }, [bookMaster, file, sheetName, parents]);

  const newGroups = plan ? plan.groups.filter((g) => g.action === 'create' || g.action === 'replace' || g.action === 'conflict') : [];
  const renamed = plan ? plan.groups.filter((g) => g.action === 'builtin' && g.target && g.target.toLowerCase() !== g.name.toLowerCase()) : [];
  const ledgersToAdd = plan ? plan.ledgers.filter((l) => l.action === 'create') : [];
  const skipped = plan ? plan.ledgers.filter((l) => l.action === 'skip') : [];
  const toCheck = newGroups.filter((g) => g.check).length;
  const ledgerCount = (key) => plan.ledgers.filter((l) => l.groupKey === key && l.action === 'create').length;

  const reset = () => {
    setFile(null);
    setReadError(null);
    setSheetName('');
    setParents({});
    setShowSkipped(false);
    setReplace(false);
    setTarget(book);
  };

  const close = () => {
    if (importTally.isPending) return;
    reset();
    onClose();
  };

  const choose = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (!chosen) return;
    setReading(true);
    setReadError(null);
    try {
      const sheets = (await readXlsx(await chosen.arrayBuffer())).map(parseLedgerSheet);
      const lists = sheets.filter((s) => s.kind === 'ledgers');
      if (!lists.length) throw new Error('No “List of Ledgers” sheet in this file. In Tally: Display › List of Accounts, then export to Excel.');
      // Start on the sheet that matches the book on screen, if there is one.
      const match = lists.find((s) => guessBook(s) === book) || lists[0];
      setFile({ name: chosen.name, sheets });
      setSheetName(match.name);
      setTarget(guessBook(match));
      setParents({});
    } catch (err) {
      setFile(null);
      setReadError(err.message || 'This file could not be read.');
    } finally {
      setReading(false);
    }
  };

  const pickSheet = (name) => {
    setSheetName(name);
    setTarget(guessBook(ledgerSheets.find((s) => s.name === name)));
    setParents({});
  };

  const submit = async () => {
    try {
      const result = await importTally.mutateAsync({ plan, replace });
      onImported?.(result, target);
      reset();
      onClose();
    } catch (err) {
      setReadError(err.message);
    }
  };

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby="tally-import-title">
      <DialogTitle id="tally-import-title" sx={{ pb: 0.5 }}>
        Import from Tally
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25, textTransform: 'none' }}>
          Groups and ledgers from Tally’s “List of Ledgers” Excel export (Display › List of Accounts › export). Saved in this browser only.
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {readError ? <Alert severity="error">{readError}</Alert> : null}

          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
            <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={reading} sx={plainButtonSx}>
              {file ? 'Choose another file' : 'Choose Excel file'}
              <input hidden type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={choose} aria-label="Tally Excel file" />
            </Button>
            <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{reading ? 'Reading…' : file ? file.name : 'No file chosen'}</Typography>
          </Stack>

          {file ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
              <TextField select size="small" label="Sheet" value={sheetName} onChange={(e) => pickSheet(e.target.value)}>
                {ledgerSheets.map((s) => (
                  <MenuItem key={s.name} value={s.name}>
                    {s.name} · {plural(s.groups.length, 'group')}, {plural(s.ledgerCount, 'ledger')}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label="Into the chart of" value={target} onChange={(e) => (setTarget(e.target.value), setParents({}))}>
                {ACCOUNT_BOOKS.map((b) => (
                  <MenuItem key={b.value} value={b.value}>
                    {b.label}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          ) : null}

          {plan ? (
            <>
              <Box sx={{ border: 1, borderColor: replace ? 'error.main' : 'divider', borderRadius: 2, px: 1.5, py: 0.5 }}>
                <FormControlLabel
                  control={<Checkbox checked={replace} onChange={(e) => (setReplace(e.target.checked), setParents({}))} color="error" />}
                  label={
                    <Typography sx={{ fontSize: 13.5, fontWeight: 500 }}>
                      Remove everything in the {bookLabel(target)} chart first, then import
                    </Typography>
                  }
                />
                <Typography sx={{ fontSize: 12.5, color: replace ? 'error.main' : 'text.secondary', pl: 4, pb: 0.5 }}>
                  {replace
                    ? `${toClear.groups} groups and ${toClear.ledgers} ledgers now in ${target} will be removed (Tally’s built-in groups, Cash and P&L A/c stay; ledgers used in vouchers are kept). The other book is not touched. This can’t be undone.`
                    : `Leave it off to add to what ${target} already has (${toClear.groups} groups, ${toClear.ledgers} ledgers).`}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                <Chip label={`${plural(newGroups.filter((g) => g.action !== 'conflict').length, 'new group')}`} />
                <Chip label={`${plural(ledgersToAdd.length, 'ledger')} to add`} sx={{ bgcolor: `${ACCENT}14`, color: ACCENT, fontWeight: 600 }} />
                {skipped.length ? <Chip label={`${skipped.length} skipped`} onClick={() => setShowSkipped((s) => !s)} /> : null}
                {toCheck ? <Chip color="warning" variant="outlined" label={`${toCheck} to check`} /> : null}
              </Stack>

              {renamed.length ? (
                <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                  Read as Tally’s standard groups: {renamed.map((g) => `${g.name} → ${g.target}`).join(' · ')}.
                </Typography>
              ) : null}

              {toCheck ? (
                <Alert severity="warning" sx={{ py: 0.25 }}>
                  The export doesn’t say which group sits under which. Groups marked “Check” could go in two places — make sure “Under” is right.
                </Alert>
              ) : null}

              {newGroups.length ? (
                <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'auto', maxHeight: 360 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>New group</TableCell>
                        <TableCell sx={{ width: 260 }}>Under</TableCell>
                        <TableCell align="right">Ledgers</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {newGroups.map((g) => (
                        <TableRow key={g.key}>
                          <TableCell>
                            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                              <Typography sx={{ fontSize: 13, fontWeight: 500, textDecoration: g.action === 'conflict' ? 'line-through' : 'none' }}>{g.name}</Typography>
                              {g.check ? <Chip size="small" color="warning" variant="outlined" label="Check" /> : null}
                            </Stack>
                            {g.action === 'conflict' ? (
                              <Typography sx={{ fontSize: 12, color: 'error.main' }}>{g.reason}</Typography>
                            ) : ACTION_NOTE[g.action] ? (
                              <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{ACTION_NOTE[g.action]}</Typography>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {g.action === 'conflict' ? (
                              '—'
                            ) : (
                              <TextField
                                select
                                size="small"
                                fullWidth
                                value={g.parent}
                                onChange={(e) => setParents((p) => ({ ...p, [g.key]: e.target.value }))}
                                slotProps={{ htmlInput: { 'aria-label': `Under for ${g.name}` }, select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 320 } } } } } }}
                              >
                                {planParentOptions(bookMaster, plan, g.key).map((o) => (
                                  <MenuItem key={o.value} value={o.value} sx={{ fontSize: 13, fontStyle: isRootKey(o.value) ? 'italic' : 'normal' }}>
                                    {o.label}
                                  </MenuItem>
                                ))}
                              </TextField>
                            )}
                          </TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {g.action === 'conflict' ? 0 : ledgerCount(g.key)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              ) : (
                <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Every group in this sheet is already in the {bookLabel(target)} chart.</Typography>
              )}

              <Collapse in={showSkipped} unmountOnExit>
                <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'auto', maxHeight: 220 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Skipped ledger</TableCell>
                        <TableCell>Group</TableCell>
                        <TableCell>Why</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {skipped.map((l, i) => (
                        <TableRow key={`${l.name}-${i}`}>
                          <TableCell sx={{ fontSize: 13 }}>{l.name}</TableCell>
                          <TableCell sx={{ fontSize: 13, color: 'text.secondary' }}>{l.groupName}</TableCell>
                          <TableCell sx={{ fontSize: 13, color: 'text.secondary' }}>{l.reason}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </Collapse>
            </>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={close} disabled={importTally.isPending} sx={plainButtonSx}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={submit}
          disabled={!plan || importTally.isPending || (!ledgersToAdd.length && !newGroups.some((g) => g.action !== 'conflict'))}
          color={replace ? 'error' : 'primary'}
          sx={replace ? { textTransform: 'none', fontWeight: 600, borderRadius: 1.5 } : accentButtonSx}
        >
          {importTally.isPending ? 'Importing…' : plan ? (replace ? `Clear ${target} and import` : `Import into ${target}`) : 'Import'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
