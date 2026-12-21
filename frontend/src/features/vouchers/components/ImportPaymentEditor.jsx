import { useCallback, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { isCashOrBankLedger } from '../../payment-master/lib/accountStore.js';
import { ACCENT, accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { formatINR, isCashAccount, ledgerBalances, parseAmount, validateVoucher } from '../lib/voucherStore.js';
import { PAYMENT_MODES, referenceLabel, VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { LedgerPicker } from './LedgerPicker.jsx';
import { FundingFields } from './FundingFields.jsx';
import { LineCostCentre, othersDiffer } from './LineCostCentre.jsx';

const blankLine = () => ({ ledgerId: '', amount: '', note: '' });

/**
 * Change one payment or receipt before it is imported: date, Tally type and no., the account, mode and
 * reference, narration and the lines; a receipt also its donor and fund profile. A payment line keeps the
 * journal it pays while its ledger stays; a payment line paid directly can have its own cost centre.
 * type: 'payment' | 'receipt'; row: the import row (voucher from the file, form as planned);
 * onSave(form, { next }); onReset() drops the changes.
 */
export function ImportPaymentEditor({ type = 'payment', row, master, vouchers, book, hasNext = false, onSave, onReset, onClose }) {
  const cfg = VOUCHER_TYPES[type];
  const noun = cfg.label.toLowerCase();
  const [form, setForm] = useState(() => ({ ...row.form, lines: row.form.lines.length ? row.form.lines : [blankLine()] }));
  const balances = useMemo(() => ledgerBalances(master, vouchers || []), [master, vouchers]);
  const inBook = useCallback((l) => !l.book || l.book === book, [book]);
  const isAccount = useCallback((l) => isCashOrBankLedger(master.groups, l) && inBook(l), [master.groups, inBook]);
  // A contra's lines are cash / bank accounts too; a payment's or receipt's are the other ledgers.
  const isPaid = useCallback((l) => (type === 'contra' ? isCashOrBankLedger(master.groups, l) : !isCashOrBankLedger(master.groups, l)) && inBook(l), [master.groups, inBook, type]);
  const errors = validateVoucher(type, { ...form, book }, master, { vouchers: vouchers || [] });
  const errorCount = Object.keys(errors).length;
  const cash = Boolean(form.accountId) && isCashAccount(master, form.accountId);
  const total = form.lines.reduce((t, l) => t + (parseAmount(l.amount) || 0), 0);

  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const setLine = (i, changes) =>
    setForm((f) => ({
      ...f,
      // A new ledger can't pay the same journal line, so the link goes.
      lines: f.lines.map((l, j) => (j !== i ? l : { ...l, ...changes, ...(changes.ledgerId !== undefined && changes.ledgerId !== l.ledgerId ? { against: undefined } : {}) })),
    }));
  const setAccount = (accountId) => set({ accountId, ...(accountId && isCashAccount(master, accountId) ? { mode: 'Cash', reference: '' } : form.mode === 'Cash' ? { mode: 'NEFT' } : {}) });
  // Stable: FundingFields may call it from an effect.
  const patchFunding = useCallback((changes) => setForm((f) => ({ ...f, ...changes })), []);
  const save = (next = false) => onSave({ ...form, book, lines: form.lines.map((l) => (l.against ? l : Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'against')))) }, { next });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" aria-labelledby="import-pv-edit-title">
      <DialogTitle id="import-pv-edit-title" sx={{ pb: 0.5 }}>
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
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1 }}>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.5 }}>In the Tally file</Typography>
            {row.voucher.lines.map((l) => (
              <Typography key={l.fileRow} sx={{ fontSize: 13, display: 'flex', gap: 1 }}>
                <Box component="span" sx={{ width: 26, color: 'text.secondary' }}>
                  {l.dr ? 'Dr' : 'Cr'}
                </Box>
                <Box component="span" sx={{ flex: 1 }}>
                  {l.ledger}
                  {l.note ? <Box component="span" sx={{ color: 'text.secondary' }}>{` — ${l.note}`}</Box> : null}
                </Box>
                <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatINR(l.dr || l.cr)}</Box>
              </Typography>
            ))}
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 1.5 }}>
            <TextField size="small" type="date" label="Date" value={form.date} onChange={(e) => set({ date: e.target.value })} error={Boolean(errors.date)} helperText={errors.date} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select size="small" label="Tally voucher type" value={form.tallyVoucherType} onChange={(e) => set({ tallyVoucherType: e.target.value })}>
              {cfg.tallyTypes.map((t) => (
                <MenuItem key={t} value={t}>
                  {t}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Tally voucher no." value={form.tallyVoucherNo} onChange={(e) => set({ tallyVoucherNo: e.target.value })} error={Boolean(errors.tallyVoucherNo)} helperText={errors.tallyVoucherNo} />
            <Box>
              <LedgerPicker id="ipv-accountId" label={cfg.accountLabel} master={master} value={form.accountId} onChange={setAccount} filter={isAccount} balances={balances} placeholder="Cash or bank account" error={errors.accountId} />
            </Box>
            <TextField select size="small" label="Mode" value={form.mode} onChange={(e) => set({ mode: e.target.value })} disabled={cash} error={Boolean(errors.mode)} helperText={errors.mode} sx={{ alignSelf: 'end' }}>
              {PAYMENT_MODES.map((m) => (
                <MenuItem key={m} value={m}>
                  {m}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label={referenceLabel(form.mode)} value={form.reference} onChange={(e) => set({ reference: e.target.value })} disabled={cash} error={Boolean(errors.reference)} helperText={errors.reference} sx={{ alignSelf: 'end' }} />
          </Box>
          {cfg.funding ? (
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 1.5, pt: 1, pb: 1.25 }}>
              <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.5 }}>Cost centre</Typography>
              <FundingFields value={form} onChange={patchFunding} errors={errors} withDisbursement={false} book={book} idPrefix="ipv-" />
            </Box>
          ) : null}
          <TextField size="small" label="Narration" value={form.narration} onChange={(e) => set({ narration: e.target.value })} multiline minRows={2} />

          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden' }}>
            <Box sx={{ px: 2, py: 1, borderBottom: 1, borderColor: 'divider', display: 'flex', alignItems: 'center' }}>
              <Typography sx={{ fontSize: 14.5, fontWeight: 600, color: cfg.hue, flex: 1 }}>{cfg.linesLabel}</Typography>
              <Typography sx={{ fontSize: 13.5 }}>
                Total <b>{formatINR(total)}</b>
              </Typography>
            </Box>
            <Box sx={{ px: 2, py: 1 }}>
              {form.lines.map((l, i) => (
                <Box key={i} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(0, 1.4fr) 150px 36px' }, gap: 1.25, alignItems: 'start', py: 0.75 }}>
                  <Box>
                    <LedgerPicker id={`ipv-line-${i}`} master={master} value={l.ledgerId} onChange={(id) => setLine(i, { ledgerId: id })} filter={isPaid} balances={balances} error={errors[`lines.${i}.ledgerId`]} />
                    {l.against ? (
                      <Chip size="small" label={`Pays ${l.against.number}${l.against.entry > 0 ? ` · Entry ${l.against.entry + 1}` : ''}`} onDelete={() => setLine(i, { against: undefined })} sx={{ mt: 0.5, color: ACCENT, bgcolor: `${ACCENT}12` }} />
                    ) : null}
                    {type === 'payment' && !l.against ? (
                      <LineCostCentre
                        value={l.funding}
                        onChange={(funding) => setLine(i, { funding })}
                        book={book}
                        idPrefix={`ipv-line-${i}-`}
                        errors={{ donorId: errors[`lines.${i}.donorId`], fundId: errors[`lines.${i}.fundId`] }}
                        onApplyAll={othersDiffer(form.lines, l) ? () => set({ lines: form.lines.map((x) => (x.against ? x : { ...x, funding: l.funding })) }) : null}
                      />
                    ) : null}
                  </Box>
                  <TextField size="small" placeholder="Note (optional)" value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} />
                  <TextField
                    size="small"
                    placeholder="0.00"
                    value={l.amount}
                    onChange={(e) => setLine(i, { amount: e.target.value })}
                    error={Boolean(errors[`lines.${i}.amount`])}
                    helperText={errors[`lines.${i}.amount`]}
                    slotProps={{ htmlInput: { inputMode: 'decimal', style: { textAlign: 'right' }, 'aria-label': `Amount of line ${i + 1}` } }}
                  />
                  <Tooltip title={form.lines.length > 1 ? 'Remove line' : `A ${noun} needs a line`}>
                    <span>
                      <IconButton size="small" disabled={form.lines.length <= 1} onClick={() => set({ lines: form.lines.filter((_, j) => j !== i) })} aria-label={`Remove line ${i + 1}`}>
                        <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              ))}
              <Button size="small" startIcon={<AddIcon />} onClick={() => set({ lines: [...form.lines, blankLine()] })} sx={{ textTransform: 'none', fontWeight: 600 }}>
                Add line
              </Button>
            </Box>
          </Box>

          {errorCount ? (
            <Alert severity="warning" sx={{ fontSize: 13 }}>
              {errorCount === 1 ? 'One thing still needs fixing' : `${errorCount} things still need fixing`} before this {noun} can be imported: {Object.values(errors).slice(0, 3).join(' · ')}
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
