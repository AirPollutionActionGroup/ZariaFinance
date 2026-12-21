import { useCallback, useMemo, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { isCashOrBankLedger } from '../../payment-master/lib/accountStore.js';
import { accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { formatINR, ledgerBalances, validateVoucher } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { JournalEntries } from './JournalEntries.jsx';

const cfg = VOUCHER_TYPES.journal;
let nextKey = 0;
const withKeys = (entries) => entries.map((e) => ({ ...e, key: e.key || `imp${(nextKey += 1)}` }));

/**
 * Change one journal before it is imported: date, Tally type and no., narration,
 * and its entries (donor / fund, ledgers, amounts) as on New Journal.
 * row: the import row (voucher from the file, form as planned); onSave(form); onReset() drops the changes.
 */
export function ImportJournalEditor({ row, master, vouchers, book, hasNext = false, onSave, onReset, onClose }) {
  const [form, setForm] = useState(() => ({ ...row.form, entries: withKeys(row.form.entries) }));
  const balances = useMemo(() => ledgerBalances(master, vouchers || []), [master, vouchers]);
  const ledgerFilter = useCallback((l) => !isCashOrBankLedger(master.groups, l) && (!l.book || l.book === book), [master.groups, book]);
  const errors = validateVoucher('journal', { ...form, book }, master);
  const setField = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setEntries = (next) => setForm((f) => ({ ...f, entries: typeof next === 'function' ? next(f.entries) : next }));
  const save = (next = false) => onSave({ ...form, book, entries: form.entries.map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'key'))) }, { next });
  const errorCount = Object.keys(errors).length;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" aria-labelledby="import-jv-edit-title">
      <DialogTitle id="import-jv-edit-title" sx={{ pb: 0.5 }}>
        Edit {row.voucher.type} {row.voucher.number}
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25, textTransform: 'none' }}>
          Changes are used for this import only; the Tally file is not changed. Row {row.voucher.fileRow} of the file.
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {row.status === 'ERROR' && !row.edited ? (
            <Alert severity="error" sx={{ fontSize: 13 }}>
              <b>To fix:</b> {row.reasons.join(' · ')}
            </Alert>
          ) : null}
          {/* What Tally has, for reference: names as in the file. */}
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, px: 1.5, pt: 1 }}>In the Tally file</Typography>
            <Table size="small" aria-label="Lines in the Tally file">
              <TableHead>
                <TableRow>
                  <TableCell>Ledger</TableCell>
                  <TableCell>Cost centre</TableCell>
                  <TableCell>Note</TableCell>
                  <TableCell align="right">Debit</TableCell>
                  <TableCell align="right">Credit</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {row.voucher.lines.map((l) => (
                  <TableRow key={l.fileRow}>
                    <TableCell sx={{ fontSize: 13 }}>{l.ledger}</TableCell>
                    <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>{l.costCentres.map((c) => `${c.name} ${formatINR(c.amount)} ${c.side}`).join(' · ') || '—'}</TableCell>
                    <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>{l.note || '—'}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {l.dr ? formatINR(l.dr) : ''}
                    </TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {l.cr ? formatINR(l.cr) : ''}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr' }, gap: 1.5 }}>
            <TextField size="small" type="date" label="Date" value={form.date} onChange={setField('date')} error={Boolean(errors.date)} helperText={errors.date} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select size="small" label="Tally voucher type" value={form.tallyVoucherType} onChange={setField('tallyVoucherType')}>
              {cfg.tallyTypes.map((t) => (
                <MenuItem key={t} value={t}>
                  {t}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Tally voucher no." value={form.tallyVoucherNo} onChange={setField('tallyVoucherNo')} error={Boolean(errors.tallyVoucherNo)} helperText={errors.tallyVoucherNo} />
          </Box>
          <TextField size="small" label="Narration" value={form.narration} onChange={setField('narration')} multiline minRows={2} error={Boolean(errors.narration)} helperText={errors.narration} />

          <JournalEntries entries={form.entries} onChange={setEntries} hue={cfg.hue} master={master} balances={balances} ledgerFilter={ledgerFilter} book={book} errors={errors} />

          {errorCount ? (
            <Alert severity="warning" sx={{ fontSize: 13 }}>
              {errorCount === 1 ? 'One thing still needs fixing' : `${errorCount} things still need fixing`} before this journal can be imported. You can save now and fix it later.
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        {row.edited ? (
          <Button color="inherit" onClick={onReset} sx={{ ...plainButtonSx, mr: 'auto', color: 'text.secondary' }}>
            Undo my changes
          </Button>
        ) : null}
        <Button onClick={onClose} sx={plainButtonSx}>
          Cancel
        </Button>
        {hasNext ? (
          <Button variant="outlined" onClick={() => save(true)} sx={plainButtonSx}>
            Save &amp; fix next
          </Button>
        ) : null}
        <Button variant="contained" onClick={() => save(false)} sx={accentButtonSx}>
          Save changes
        </Button>
      </DialogActions>
    </Dialog>
  );
}
