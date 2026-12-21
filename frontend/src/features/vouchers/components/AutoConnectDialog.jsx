import { useMemo, useState } from 'react';
import { Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import LinkIcon from '@mui/icons-material/Link';
import { accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { MATCH_KINDS } from '../lib/journalConnect.js';
import { formatINR, round2 } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { formatDate, ledgerName } from './VoucherParts.jsx';

const JV_HUE = VOUCHER_TYPES.journal.hue;
// Part matches leave money unlinked, so they start unticked.
const ON_AT_START = new Set(['exact', 'sum', 'oldest']);

/**
 * Preview of the links suggestConnections found: payment amounts paid directly that open journal
 * payables of the same ledger can take. Tick which to keep. Mount afresh on each open (key).
 * onApply(chosen suggestions).
 */
export function AutoConnectDialog({ open, suggestions, master, saving = false, onApply, onClose }) {
  const [picked, setPicked] = useState(() => new Set(suggestions.filter((s) => ON_AT_START.has(s.kind)).map((s) => s.key)));
  const [kind, setKind] = useState('ALL');
  const counts = useMemo(() => {
    const c = {};
    suggestions.forEach((s) => (c[s.kind] = (c[s.kind] || 0) + 1));
    return c;
  }, [suggestions]);
  const shown = kind === 'ALL' ? suggestions : suggestions.filter((s) => s.kind === kind);
  const chosen = suggestions.filter((s) => picked.has(s.key));
  const chosenTotal = round2(chosen.reduce((t, s) => t + s.allocations.reduce((a, x) => a + x.amount, 0), 0));
  const allShown = shown.length > 0 && shown.every((s) => picked.has(s.key));
  const toggle = (key) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleAll = () =>
    setPicked((p) => {
      const next = new Set(p);
      shown.forEach((s) => (allShown ? next.delete(s.key) : next.add(s.key)));
      return next;
    });
  const payments = new Set(chosen.map((s) => s.payment.id)).size;

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="lg" aria-labelledby="auto-connect-title">
      <DialogTitle id="auto-connect-title" sx={{ pb: 0.5, textTransform: 'none' }}>
        Connect payments to journals
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25 }}>
          Payments (or parts of them) paid directly that an open journal payable of the same ledger and book can take, dated on or before the payment. Nothing changes until you
          connect.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pt: '12px !important' }}>
        {!suggestions.length ? (
          <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>
            Nothing to connect: no payment paid directly matches an open journal payable. Use “Connect to journals” on a payment to choose by hand.
          </Box>
        ) : (
          <>
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
              {['ALL', ...Object.keys(MATCH_KINDS).filter((k) => counts[k])].map((k) => (
                <Tooltip key={k} title={k === 'ALL' ? '' : MATCH_KINDS[k].help}>
                  <Chip
                    label={`${k === 'ALL' ? 'All' : MATCH_KINDS[k].label} · ${k === 'ALL' ? suggestions.length : counts[k]}`}
                    onClick={() => setKind(k)}
                    color={kind === k ? 'primary' : 'default'}
                    variant={kind === k ? 'filled' : 'outlined'}
                    size="small"
                  />
                </Tooltip>
              ))}
            </Box>
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
              <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.25, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider', cursor: 'pointer' }}>
                <Checkbox size="small" checked={allShown} indeterminate={!allShown && shown.some((s) => picked.has(s.key))} onChange={toggleAll} slotProps={{ input: { 'aria-label': 'Select all suggestions' } }} />
                <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}>
                  {allShown ? 'Clear all' : 'Select all'} ({shown.length})
                </Typography>
              </Box>
              {shown.map((s, i) => {
                const on = picked.has(s.key);
                const paid = round2(s.allocations.reduce((t, a) => t + a.amount, 0));
                return (
                  <Box
                    key={s.key}
                    component="label"
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '36px 1fr', md: '36px 150px minmax(0, 1.1fr) 120px minmax(0, 1.6fr) 110px' },
                      gap: 1,
                      alignItems: 'center',
                      px: 1,
                      py: 0.9,
                      borderTop: i ? 1 : 0,
                      borderColor: 'divider',
                      cursor: 'pointer',
                      bgcolor: on ? alpha(JV_HUE, 0.05) : 'transparent',
                      '&:hover': { bgcolor: alpha(JV_HUE, 0.08) },
                    }}
                  >
                    <Checkbox size="small" checked={on} onChange={() => toggle(s.key)} slotProps={{ input: { 'aria-label': `Connect ${s.payment.number} ${ledgerName(master, s.group.ledgerId)}` } }} />
                    <Box>
                      <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: VOUCHER_TYPES.payment.hue }}>{s.payment.number}</Typography>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{formatDate(s.payment.date)}</Typography>
                    </Box>
                    <Typography noWrap title={ledgerName(master, s.group.ledgerId)} sx={{ fontSize: 13.5, gridColumn: { xs: '2', md: 'auto' } }}>
                      {ledgerName(master, s.group.ledgerId)}
                    </Typography>
                    <Box sx={{ textAlign: { xs: 'left', md: 'right' }, gridColumn: { xs: '2', md: 'auto' } }}>
                      <Typography sx={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatINR(s.amount)}</Typography>
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>paid directly</Typography>
                    </Box>
                    <Box sx={{ minWidth: 0, gridColumn: { xs: '2', md: 'auto' } }}>
                      {s.allocations.map((a) => (
                        <Typography key={a.item.key} noWrap sx={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                          <Box component="span" sx={{ color: JV_HUE, fontWeight: 600 }}>
                            → {a.item.number}
                            {a.item.entryCount > 1 ? ` · Entry ${a.item.entry + 1}` : ''}
                          </Box>{' '}
                          <Box component="span" sx={{ color: 'text.secondary' }}>
                            {formatDate(a.item.date)} ·
                          </Box>{' '}
                          {formatINR(a.amount)}
                        </Typography>
                      ))}
                      {s.kind === 'part' ? (
                        <Typography sx={{ fontSize: 11.5, color: 'warning.dark' }}>{formatINR(s.amount - paid)} stays paid directly</Typography>
                      ) : null}
                    </Box>
                    <Box sx={{ gridColumn: { xs: '2', md: 'auto' } }}>
                      <Tooltip title={MATCH_KINDS[s.kind].help}>
                        <Chip size="small" label={MATCH_KINDS[s.kind].label} variant="outlined" color={s.kind === 'part' ? 'warning' : s.kind === 'exact' ? 'success' : 'default'} sx={{ height: 20, fontSize: 11.5 }} />
                      </Tooltip>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Typography sx={{ flex: 1, fontSize: 13.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
          {chosen.length ? (
            <>
              {payments} payment{payments === 1 ? '' : 's'} · <b>{formatINR(chosenTotal)}</b> to journals
            </>
          ) : null}
        </Typography>
        <Button variant="text" disabled={saving} onClick={onClose} sx={{ ...plainButtonSx, color: 'text.secondary' }}>
          Cancel
        </Button>
        <Button variant="contained" startIcon={<LinkIcon />} disabled={saving || !chosen.length} onClick={() => onApply(chosen)} sx={accentButtonSx}>
          {saving ? 'Connecting…' : `Connect ${chosen.length || ''}`.trim()}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
