import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { formatINR } from '../lib/voucherStore.js';

/**
 * Confirm deleting every voucher of one type for good.
 * label: 'payment'; count / total: what goes; onConfirm() → Promise (rejects with the reason it can't).
 */
export function DeleteAllDialog({ open, label, count, total, deleting, onConfirm, onClose }) {
  const [error, setError] = useState('');
  const plural = `${label} voucher${count === 1 ? '' : 's'}`;
  const confirm = async () => {
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err.errors?.form || err.message);
    }
  };
  return (
    <Dialog open={open} onClose={deleting ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="delete-all-title">
      <DialogTitle id="delete-all-title">Delete all {label} vouchers?</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: 14 }}>
          This deletes <b>{count} {plural}</b> ({formatINR(total)}) from this browser, cancelled ones included. It can’t be undone.
        </Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 1 }}>The Payment Master and the other voucher types stay as they are.</Typography>
        {error ? (
          <Alert severity="error" sx={{ mt: 1.5, fontSize: 13 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={deleting} sx={plainButtonSx}>
          Keep them
        </Button>
        <Button variant="contained" color="error" onClick={confirm} disabled={deleting || !count} sx={{ textTransform: 'none', fontWeight: 600 }}>
          {deleting ? 'Deleting…' : `Delete ${count} ${plural}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
