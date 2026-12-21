import { useMemo, useState } from 'react';
import { Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import SearchIcon from '@mui/icons-material/Search';
import LinkIcon from '@mui/icons-material/Link';
import { accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { formatINR, fundingText } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { formatDate, ledgerName } from './VoucherParts.jsx';

/** "JV/24-25/0003 · Entry 2" (no entry when the journal has only one). */
export function againstLabel(item) {
  return item.entryCount > 1 || item.entry > 0 ? `${item.number} · Entry ${item.entry + 1}` : item.number;
}

/**
 * Choose which open journal payables this payment pays. items: payableItems(…, { openOnly }) for the payment's book.
 * added: keys already on the payment (they start ticked; untick to take them off).
 * onApply({ add, remove }): items to add as lines, keys whose lines to remove.
 * Mount it afresh on each open (key) so the ticks start from the payment's lines.
 */
export function PayAgainstDialog({ open, items, added, master, book, onApply, onClose }) {
  const [picked, setPicked] = useState(() => new Set(items.filter((item) => added.has(item.key)).map((item) => item.key)));
  const [query, setQuery] = useState('');
  const hue = VOUCHER_TYPES.journal.hue;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => [item.number, ledgerName(master, item.ledgerId), fundingText(item.funding)].some((t) => String(t || '').toLowerCase().includes(q)));
  }, [items, query, master]);

  const toggle = (key) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const close = () => {
    setQuery('');
    onClose();
  };
  const chosen = items.filter((item) => picked.has(item.key));
  const chosenTotal = chosen.reduce((t, item) => t + item.open, 0);
  const toAdd = chosen.filter((item) => !added.has(item.key));
  const toRemove = items.filter((item) => added.has(item.key) && !picked.has(item.key)).map((item) => item.key);
  const plural = (n) => (n > 1 ? `${n} lines` : 'line');
  const applyLabel = toAdd.length && toRemove.length ? 'Update lines' : toRemove.length ? `Remove ${plural(toRemove.length)}` : toAdd.length > 1 ? `Add ${toAdd.length} lines` : 'Add line';
  // Select all acts on what the search shows.
  const allShown = shown.length > 0 && shown.every((item) => picked.has(item.key));
  const someShown = shown.some((item) => picked.has(item.key));
  const toggleAll = () =>
    setPicked((p) => {
      const next = new Set(p);
      shown.forEach((item) => (allShown ? next.delete(item.key) : next.add(item.key)));
      return next;
    });

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby="pay-against-title">
      <DialogTitle id="pay-against-title" sx={{ pb: 0.5, textTransform: 'none' }}>
        Pay against a journal
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.25, textTransform: 'none' }}>
          Amounts journals put into payables ({book} book) that are not yet paid. Tick to add a payment line; untick to remove it.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pt: '12px !important' }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search journal no., ledger or donor"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18 }} />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Search open journals' },
          }}
          sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
        />
        {!items.length ? (
          <Box sx={{ py: 5, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>No journal in the {book} book has an unpaid payable.</Box>
        ) : !shown.length ? (
          <Box sx={{ py: 5, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>Nothing matches “{query}”.</Box>
        ) : (
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
            <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.25, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider', cursor: 'pointer' }}>
              <Checkbox size="small" checked={allShown} indeterminate={someShown && !allShown} onChange={toggleAll} slotProps={{ input: { 'aria-label': 'Select all' } }} />
              <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}>
                {allShown ? 'Clear all' : 'Select all'} ({shown.length})
              </Typography>
            </Box>
            {shown.map((item, i) => {
              const isAdded = added.has(item.key);
              const checked = picked.has(item.key);
              return (
                <Box
                  key={item.key}
                  component="label"
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '36px 1fr', sm: '36px minmax(0, 1.4fr) minmax(0, 1.2fr) 130px' },
                    gap: 1,
                    alignItems: 'center',
                    px: 1,
                    py: 1,
                    borderTop: i ? 1 : 0,
                    borderColor: 'divider',
                    cursor: 'pointer',
                    bgcolor: checked ? alpha(hue, 0.05) : 'transparent',
                    '&:hover': { bgcolor: alpha(hue, 0.08) },
                  }}
                >
                  <Checkbox size="small" checked={checked} onChange={() => toggle(item.key)} slotProps={{ input: { 'aria-label': `Pay ${againstLabel(item)} ${ledgerName(master, item.ledgerId)}` } }} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: 14, fontWeight: 600, color: hue, fontVariantNumeric: 'tabular-nums' }}>
                      {againstLabel(item)}
                      <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary', fontSize: 12.5, ml: 1 }}>
                        {formatDate(item.date)}
                      </Box>
                    </Typography>
                    <Typography noWrap sx={{ fontSize: 13.5 }}>
                      {ledgerName(master, item.ledgerId)}
                    </Typography>
                  </Box>
                  <Typography noWrap title={fundingText(item.funding)} sx={{ fontSize: 12.5, color: 'text.secondary', gridColumn: { xs: '2', sm: 'auto' } }}>
                    {fundingText(item.funding) || 'No donor'}
                  </Typography>
                  <Box sx={{ textAlign: { xs: 'left', sm: 'right' }, gridColumn: { xs: '2', sm: 'auto' } }}>
                    <Typography sx={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatINR(item.open)}</Typography>
                    {isAdded ? (
                      <Chip
                        size="small"
                        label={checked ? 'On this payment' : 'Will be removed'}
                        color={checked ? 'default' : 'warning'}
                        variant={checked ? 'filled' : 'outlined'}
                        sx={{ height: 18, fontSize: 11 }}
                      />
                    ) : item.paid > 0 ? (
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                        open of {formatINR(item.amount)}
                      </Typography>
                    ) : null}
                  </Box>
                </Box>
              );
            })}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Typography sx={{ flex: 1, fontSize: 13.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
          {chosen.length ? (
            <>
              {chosen.length} selected · <b>{formatINR(chosenTotal)}</b>
            </>
          ) : null}
        </Typography>
        <Button variant="text" onClick={close} sx={{ ...plainButtonSx, color: 'text.secondary' }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          startIcon={<LinkIcon />}
          disabled={!toAdd.length && !toRemove.length}
          onClick={() => {
            onApply({ add: toAdd, remove: toRemove });
            close();
          }}
          sx={accentButtonSx}
        >
          {applyLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
