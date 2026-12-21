import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import LinkIcon from '@mui/icons-material/Link';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import { accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { againstOf, linesFromGroups, matchAmount, MATCH_KINDS, openItemsFor, paymentForm, paymentGroups } from '../lib/journalConnect.js';
import { formatINR, fundingText, isPayableLedger, parseAmount, round2 } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { formatDate, ledgerName } from './VoucherParts.jsx';

const JV_HUE = VOUCHER_TYPES.journal.hue;
const SHOW = 8;
const amt = (s) => {
  const n = parseAmount(s);
  return Number.isNaN(n) ? 0 : n;
};

/**
 * Connect one posted payment to the journals it pays. Its lines are grouped by ledger (and note);
 * for each, tick the open journal payables of that ledger and say how much of the line pays each.
 * What is not given to a journal stays paid directly. The payment's total never changes.
 * Mount afresh on each open (key). onSave(form) gets the payment as a form with the new lines.
 */
export function ConnectJournalDialog({ open, payment, master, vouchers, saving = false, error = '', onSave, onClose }) {
  const start = useMemo(() => paymentGroups(payment.lines), [payment]);
  const items = useMemo(() => openItemsFor(master, vouchers, payment), [master, vouchers, payment]);
  // group key → Map(item key → amount typed)
  const [picks, setPicks] = useState(() => new Map(start.map((g) => [g.key, new Map(g.allocations.map((a) => [`${a.against.voucherId}:${a.against.lineId}`, String(a.amount)]))])));
  const [showAll, setShowAll] = useState(() => new Set());
  const [hint, setHint] = useState(() => new Map());

  const itemByKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  // How much of an item the other groups already take.
  const takenElsewhere = (groupKey, itemKey) => {
    let t = 0;
    picks.forEach((m, gk) => {
      if (gk !== groupKey && m.has(itemKey)) t += amt(m.get(itemKey));
    });
    return round2(t);
  };
  const setGroup = (groupKey, fn) =>
    setPicks((p) => {
      const next = new Map(p);
      next.set(groupKey, fn(new Map(p.get(groupKey))));
      return next;
    });

  const view = start.map((g) => {
    const m = picks.get(g.key);
    const linked = round2([...m.values()].reduce((t, s) => t + amt(s), 0));
    const cands = items.filter((item) => item.ledgerId === g.ledgerId);
    const errors = new Map();
    m.forEach((s, key) => {
      const item = itemByKey.get(key);
      const free = item ? round2(item.open - takenElsewhere(g.key, key)) : 0;
      const n = parseAmount(s);
      if (!item) errors.set(key, 'This journal is no longer open (cancelled or changed).');
      else if (Number.isNaN(n) || n <= 0) errors.set(key, 'Enter an amount.');
      else if (n > free + 0.004) errors.set(key, `Only ${formatINR(free)} is open.`);
    });
    const over = linked > g.total + 0.004;
    return { g, m, linked, direct: round2(g.total - linked), cands, errors, over, payable: isPayableLedger(master, g.ledgerId) };
  });
  const hasErrors = view.some((v) => v.over || v.errors.size);
  const totalLinked = round2(view.reduce((t, v) => t + v.linked, 0));
  const totalDirect = round2(view.reduce((t, v) => t + v.direct, 0));
  const changed = view.some((v) => {
    const before = new Map(v.g.allocations.map((a) => [`${a.against.voucherId}:${a.against.lineId}`, a.amount]));
    return before.size !== v.m.size || [...v.m].some(([k, s]) => !before.has(k) || Math.abs(before.get(k) - amt(s)) > 0.004);
  });

  const toggle = (v, item) =>
    setGroup(v.g.key, (m) => {
      if (m.has(item.key)) m.delete(item.key);
      else {
        const free = round2(item.open - takenElsewhere(v.g.key, item.key));
        const need = round2(v.g.total - v.linked);
        m.set(item.key, String(Math.max(Math.min(free, need), 0) || free));
      }
      return m;
    });
  const suggest = (v) => {
    const need = round2(v.g.total - v.linked);
    const left = new Map(v.cands.map((item) => [item.key, round2(item.open - takenElsewhere(v.g.key, item.key) - amt(v.m.get(item.key)))]));
    const onTime = matchAmount(need, v.g.ledgerId, v.cands, left, payment.date);
    const match = onTime || matchAmount(need, v.g.ledgerId, v.cands, left, null);
    const text = !match ? 'Nothing open fits.' : `${MATCH_KINDS[match.kind].help}.${onTime ? '' : ' No journal dated on or before this payment is open, so these are dated after it.'}`;
    setHint((h) => new Map(h).set(v.g.key, text));
    if (!match) return;
    setGroup(v.g.key, (m) => {
      match.allocations.forEach((a) => m.set(a.item.key, String(round2(amt(m.get(a.item.key)) + a.amount))));
      return m;
    });
  };

  const save = () => {
    const groups = view.map((v) => ({
      ...v.g,
      allocations: [...v.m].map(([key, s]) => ({ against: againstOf(itemByKey.get(key)), amount: amt(s) })),
    }));
    onSave(paymentForm(payment, linesFromGroups(groups)));
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md" aria-labelledby="connect-jv-title">
      <DialogTitle id="connect-jv-title" sx={{ pb: 0.5, textTransform: 'none' }}>
        Connect {payment.number} to journals
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25 }}>
          {formatDate(payment.date)} · {ledgerName(master, payment.accountId)} · {formatINR(view.reduce((t, v) => t + v.g.total, 0))}. Tick the journal payables each line pays; what is left stays paid directly.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pt: '12px !important' }}>
        {error ? (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {error}
          </Alert>
        ) : null}
        {view.filter((v) => v.cands.length || v.m.size).map((v) => {
          const name = ledgerName(master, v.g.ledgerId);
          const ticked = v.cands.filter((item) => v.m.has(item.key));
          const rest = v.cands
            .filter((item) => !v.m.has(item.key))
            .sort((a, b) => Number(Math.abs(b.open - v.g.total) < 0.005) - Number(Math.abs(a.open - v.g.total) < 0.005) || Number(a.date > payment.date) - Number(b.date > payment.date) || String(b.date).localeCompare(String(a.date)));
          const all = showAll.has(v.g.key);
          const shown = [...ticked, ...(all ? rest : rest.slice(0, Math.max(SHOW - ticked.length, 3)))];
          const gone = [...v.m.keys()].filter((k) => !itemByKey.has(k));
          return (
            <Box key={v.g.key} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, mb: 1.5, overflow: 'hidden' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, bgcolor: 'action.hover', flexWrap: 'wrap' }}>
                <Box sx={{ flex: 1, minWidth: 200 }}>
                  <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{name}</Typography>
                  {v.g.note ? <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{v.g.note}</Typography> : null}
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography sx={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatINR(v.g.total)}</Typography>
                  <Typography sx={{ fontSize: 12, color: v.over ? 'error.main' : 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                    {v.over ? `${formatINR(v.linked - v.g.total)} more than the line` : `Journals ${formatINR(v.linked)} · Direct ${formatINR(v.direct)}`}
                  </Typography>
                </Box>
                {v.cands.length ? (
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <Button size="small" startIcon={<AutoFixHighOutlinedIcon sx={{ fontSize: 16 }} />} disabled={v.direct <= 0.004} onClick={() => suggest(v)} sx={{ textTransform: 'none' }} aria-label={`Suggest journals for ${name}`}>
                      Suggest
                    </Button>
                    {v.m.size ? (
                      <Button size="small" color="inherit" onClick={() => setGroup(v.g.key, () => new Map())} sx={{ textTransform: 'none', color: 'text.secondary' }}>
                        Clear
                      </Button>
                    ) : null}
                  </Box>
                ) : null}
              </Box>
              {hint.get(v.g.key) ? <Typography sx={{ fontSize: 12, color: 'text.secondary', px: 1.5, pt: 0.75 }}>{hint.get(v.g.key)}</Typography> : null}
              {gone.length ? (
                <Alert severity="warning" sx={{ m: 1, py: 0 }}>
                  A journal this line paid is no longer open (cancelled or changed).{' '}
                  <Button size="small" onClick={() =>
                      setGroup(v.g.key, (m) => {
                        gone.forEach((k) => m.delete(k));
                        return m;
                      })
                    } sx={{ textTransform: 'none', p: 0, minWidth: 0 }}>
                    Remove the link
                  </Button>
                </Alert>
              ) : null}
              {!v.cands.length ? (
                <Typography sx={{ fontSize: 13, color: 'text.secondary', px: 1.5, py: 1.25 }}>
                  {v.payable ? `No journal in the ${payment.book || ''} book has ${name} open to pay.` : `${name} is not a payable ledger, so no journal is paid through it.`}
                </Typography>
              ) : (
                shown.map((item) => {
                  const on = v.m.has(item.key);
                  const free = round2(item.open - takenElsewhere(v.g.key, item.key));
                  const later = item.date > payment.date;
                  const err = v.errors.get(item.key);
                  return (
                    <Box
                      key={item.key}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '36px 1fr', sm: '36px minmax(0, 1.3fr) minmax(0, 1fr) 120px 150px' },
                        gap: 1,
                        alignItems: 'center',
                        px: 1,
                        py: 0.75,
                        borderTop: 1,
                        borderColor: 'divider',
                        bgcolor: on ? alpha(JV_HUE, 0.05) : 'transparent',
                      }}
                    >
                      <Checkbox size="small" checked={on} onChange={() => toggle(v, item)} slotProps={{ input: { 'aria-label': `Pay ${item.number} from ${name}` } }} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: JV_HUE }}>
                          {item.number}
                          {item.entryCount > 1 ? ` · Entry ${item.entry + 1}` : ''}
                          <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary', fontSize: 12, ml: 1 }}>
                            {formatDate(item.date)}
                          </Box>
                        </Typography>
                        {later ? <Chip size="small" label="Dated after this payment" sx={{ height: 18, fontSize: 11 }} /> : null}
                      </Box>
                      <Typography noWrap title={fundingText(item.funding)} sx={{ fontSize: 12.5, color: 'text.secondary', gridColumn: { xs: '2', sm: 'auto' } }}>
                        {fundingText(item.funding) || 'No donor'}
                      </Typography>
                      <Box sx={{ textAlign: { xs: 'left', sm: 'right' }, gridColumn: { xs: '2', sm: 'auto' } }}>
                        <Typography sx={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatINR(free)}</Typography>
                        <Typography sx={{ fontSize: 11.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>open of {formatINR(item.amount)}</Typography>
                      </Box>
                      <TextField
                        size="small"
                        disabled={!on}
                        value={on ? v.m.get(item.key) : ''}
                        placeholder="—"
                        onChange={(e) => setGroup(v.g.key, (m) => m.set(item.key, e.target.value))}
                        error={Boolean(err)}
                        helperText={err || ' '}
                        slotProps={{
                          input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
                          htmlInput: { 'aria-label': `Amount paid on ${item.number} from ${name}`, inputMode: 'decimal', style: { textAlign: 'right' } },
                          formHelperText: { sx: { mx: 0, fontSize: 11, lineHeight: 1.2 } },
                        }}
                        sx={{ gridColumn: { xs: '2', sm: 'auto' }, '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13.5 } }}
                      />
                    </Box>
                  );
                })
              )}
              {!all && rest.length > shown.length - ticked.length ? (
                <Button size="small" onClick={() => setShowAll((s) => new Set(s).add(v.g.key))} sx={{ textTransform: 'none', m: 0.5 }}>
                  Show all {v.cands.length} open journals
                </Button>
              ) : null}
            </Box>
          );
        })}
        {(() => {
          const idle = view.filter((v) => !v.cands.length && !v.m.size);
          if (!idle.length) return null;
          const total = round2(idle.reduce((t, v) => t + v.g.total, 0));
          return (
            <Typography sx={{ fontSize: 13, color: 'text.secondary', px: 0.5 }} title={idle.map((v) => ledgerName(master, v.g.ledgerId)).join(', ')}>
              {idle.length === 1 ? `${ledgerName(master, idle[0].g.ledgerId)} (${formatINR(total)}) has` : `${idle.length} other lines (${formatINR(total)}) have`} no open journal to pay
              {idle.every((v) => !v.payable) ? ' (not payable ledgers)' : ''}; {idle.length === 1 ? 'it stays' : 'they stay'} paid directly.
            </Typography>
          );
        })()}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Typography sx={{ flex: 1, fontSize: 13.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
          Journals <b>{formatINR(totalLinked)}</b> · Direct <b>{formatINR(totalDirect)}</b>
        </Typography>
        <Button variant="text" disabled={saving} onClick={onClose} sx={{ ...plainButtonSx, color: 'text.secondary' }}>
          Cancel
        </Button>
        <Button variant="contained" startIcon={<LinkIcon />} disabled={saving || hasErrors || !changed} onClick={save} sx={accentButtonSx}>
          {saving ? 'Saving…' : 'Save links'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
