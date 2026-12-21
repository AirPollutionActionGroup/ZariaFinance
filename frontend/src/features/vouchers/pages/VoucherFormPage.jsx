import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Snackbar } from '@mui/material';
import { ErrorState, LoadingState } from '../../../shared/components/index.js';
import { useAuth } from '../../../core/auth/index.js';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useCreateVoucher, useUpdateVoucher, useVouchers } from '../hooks/useVouchers.js';
import { VOUCHER_STATUS } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { VoucherForm } from '../components/VoucherForm.jsx';
import { VoucherHeader } from '../components/VoucherParts.jsx';

/** New voucher (no :id) or edit an existing one (/:id/edit). */
export function VoucherFormPage({ type }) {
  const cfg = VOUCHER_TYPES[type];
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const masterQuery = usePaymentMaster();
  const vouchersQuery = useVouchers();
  const create = useCreateVoucher();
  const update = useUpdateVoucher();
  const [toast, setToast] = useState(null);

  if (masterQuery.isPending || vouchersQuery.isPending) return <LoadingState label="Loading…" />;
  if (masterQuery.isError || vouchersQuery.isError) return <ErrorState error={masterQuery.error || vouchersQuery.error} onRetry={() => (masterQuery.refetch(), vouchersQuery.refetch())} />;

  const editing = id ? vouchersQuery.data.find((v) => v.id === id && v.type === type) : null;
  if (id && !editing) return <ErrorState error={new Error('This voucher was not found in this browser.')} />;
  if (editing && editing.status !== VOUCHER_STATUS.POSTED) return <ErrorState error={new Error('A cancelled voucher can’t be edited.')} />;

  const actor = user?.name || 'You';
  const onSubmit = async (form, { andNew }) => {
    const saved = editing ? await update.mutateAsync({ id: editing.id, form, actor }) : await create.mutateAsync({ type, form, actor });
    if (andNew) setToast(`${saved.number} saved.`);
    else navigate(`${cfg.path}/${saved.id}`, { replace: Boolean(editing) });
  };

  return (
    <Box sx={{ maxWidth: 1180 }}>
      <VoucherHeader type={type} title={editing ? `Edit ${editing.number}` : `New ${cfg.label.toLowerCase()} voucher`} subtitle={cfg.subtitle} />
      <VoucherForm
        key={editing?.id || 'new'}
        type={type}
        master={masterQuery.data}
        vouchers={vouchersQuery.data}
        editing={editing}
        saving={create.isPending || update.isPending}
        onSubmit={onSubmit}
        onCancel={() => navigate(editing ? `${cfg.path}/${editing.id}` : cfg.path)}
      />
      <Snackbar open={Boolean(toast)} autoHideDuration={3500} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? (
          <Alert severity="success" variant="filled" onClose={() => setToast(null)}>
            {toast}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
