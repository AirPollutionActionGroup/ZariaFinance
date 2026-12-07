import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useAuth } from '../../../core/auth/index.js';
import { SuggestField as CodeField } from '../../../shared/components/form/SuggestField.jsx';
import { usePaymentModes } from '../../payment-mode/hooks/usePaymentModes.js';
import { useBankDetails } from '../../bank-details/hooks/useBankDetails.js';
import { usePaymentTypeGroups } from '../../payment-type/hooks/usePaymentTypeGroups.js';
import { usePaymentTypeLedgers } from '../../payment-type/hooks/usePaymentTypeLedgers.js';
import { useEmployees } from '../../employee-list/hooks/useEmployees.js';
import { useVendors } from '../../vendor-registration/hooks/useVendors.js';
import { useOutflowRows } from '../../outflow-budget/hooks/useOutflow.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { DEFAULT_BANK, KIND_LABEL } from '../lib/tallyConvert.js';
import { useSaveTallyMapping } from '../hooks/useTallyMappings.js';

const FIELDS = [
  'payeeCategory', 'payeeCode', 'paymentGroup', 'ledger', 'outflowLineId', 'paidVia', 'bankAccount',
  'donorCode', 'fundProfileCode', 'trancheCode', 'book',
];
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

function BankFields({ form, set }) {
  const modes = usePaymentModes();
  const banks = useBankDetails();
  const modeOptions = useMemo(
    () => (modes.data || []).filter((m) => m.status === 'ACTIVE').map((m) => ({ value: m.name, label: '' })),
    [modes.data],
  );
  const bankOptions = useMemo(
    () =>
      (banks.data || [])
        .filter((b) => b.status === 'ACTIVE')
        .map((b) => ({ value: String(b.accountNumber), label: `${b.bankName}${b.book ? ` · ${b.book}` : ''}` })),
    [banks.data],
  );
  return (
    <>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CodeField label="Paid / received via *" value={form.paidVia} onChange={set('paidVia')} options={modeOptions} loading={modes.isPending} helperText="Payment mode, e.g. NEFT or Cash" />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CodeField label="Bank account" value={form.bankAccount} onChange={set('bankAccount')} options={bankOptions} loading={banks.isPending} helperText="Blank for cash" />
      </Grid>
    </>
  );
}

/**
 * Donor + fund profile, the fund list narrowed to the donor once one is chosen.
 * With `tranche` (receipts) the tranche is asked too, and the Book follows the donor's.
 */
export function DonorFundFields({ form, set, tranche }) {
  const donorsQuery = useDonors();
  const { records, isPending } = useFundingRecords();
  const linesQuery = useInflowBudgetLines();
  const donors = useMemo(() => donorsQuery.data || [], [donorsQuery.data]);
  const donorOptions = useMemo(
    () => donors.filter((d) => d.donorCode).map((d) => ({ value: d.donorCode, label: d.donorName })),
    [donors],
  );
  const donorId = donors.find((d) => same(d.donorCode, form.donorCode))?.id;
  const fundOptions = useMemo(
    () =>
      records
        .filter((r) => r.profileCode && (donorId == null || r.donorId === donorId))
        .map((r) => ({ value: r.profileCode, label: [r.donorName, r.title].filter(Boolean).join(' · ') })),
    [records, donorId],
  );
  // The fund's tranches (Inflow Budget lines), with what is still to come on each.
  const trancheOptions = useMemo(
    () =>
      (linesQuery.data || [])
        .filter((l) => l.trancheCode && form.fundProfileCode && same(l.profileCode, form.fundProfileCode))
        .map((l) => {
          const left = Math.max(0, Number(l.expectedAmount || 0) - Number(l.actualAmount || 0));
          return { value: l.trancheCode, label: `${formatInrExact(left)} still to come${l.expectedDate ? ` · due ${l.expectedDate}` : ''}` };
        }),
    [linesQuery.data, form.fundProfileCode],
  );
  const setDonor = (value) => {
    set('donorCode')(value);
    const donor = donors.find((d) => same(d.donorCode, value));
    if (tranche && donor && donorBook(donor)) set('book')(donorBook(donor));
  };
  // A fund picked before the donor fills the donor in.
  const setFund = (value) => {
    set('fundProfileCode')(value);
    if (!form.donorCode) {
      const fundDonorId = records.find((r) => same(r.profileCode, value))?.donorId;
      const code = donors.find((d) => d.id === fundDonorId)?.donorCode;
      if (code) setDonor(code);
    }
  };
  return (
    <>
      <Grid size={{ xs: 12, sm: tranche ? 4 : 6 }}>
        <CodeField label="Donor" value={form.donorCode} onChange={setDonor} options={donorOptions} loading={donorsQuery.isPending} helperText="e.g. DNR-CD-001" />
      </Grid>
      <Grid size={{ xs: 12, sm: tranche ? 4 : 6 }}>
        <CodeField label="Fund profile" value={form.fundProfileCode} onChange={setFund} options={fundOptions} loading={isPending} helperText={donorId != null && !fundOptions.length ? 'This donor has no fund profiles' : 'e.g. FP-2026-001'} />
      </Grid>
      {tranche ? (
        <Grid size={{ xs: 12, sm: 4 }}>
          <CodeField
            label="Tranche"
            value={form.trancheCode}
            onChange={set('trancheCode')}
            options={trancheOptions}
            loading={Boolean(form.fundProfileCode) && linesQuery.isPending}
            helperText={form.fundProfileCode && !linesQuery.isPending && !trancheOptions.length ? 'No tranches on this fund' : 'For a fund paid in tranches'}
          />
        </Grid>
      ) : null}
    </>
  );
}

function OutflowLineField({ form, set, helperText }) {
  const lines = useOutflowRows();
  const options = useMemo(
    () => (lines.data || []).map((l) => ({ value: l.id, label: [l.budgetCode, l.lineCode, l.quarter ? `Q${l.quarter}` : null, l.line].filter(Boolean).join(' · ') })),
    [lines.data],
  );
  return <CodeField label="Outflow line" value={form.outflowLineId} onChange={set('outflowLineId')} options={options} loading={lines.isPending} helperText={helperText} />;
}

function PaymentFields({ form, set }) {
  const employees = useEmployees();
  const vendors = useVendors();
  const groups = usePaymentTypeGroups();
  const ledgers = usePaymentTypeLedgers();
  const payeeOptions = useMemo(() => {
    if (same(form.payeeCategory, 'Employee')) {
      return (employees.data || [])
        .filter((e) => e.empId && ['Active', 'On Notice'].includes(e.status))
        .map((e) => ({ value: e.empId, label: e.name }));
    }
    if (same(form.payeeCategory, 'Vendor')) {
      return (vendors.data || []).filter((v) => v.vendorCode && v.status === 'Active').map((v) => ({ value: v.vendorCode, label: v.legalName }));
    }
    return [];
  }, [form.payeeCategory, employees.data, vendors.data]);
  const groupList = groups.data || [];
  const groupOptions = groupList.filter((g) => g.status === 'ACTIVE').map((g) => ({ value: g.name, label: '' }));
  const groupId = groupList.find((g) => same(g.name, form.paymentGroup))?.id;
  const ledgerOptions = (ledgers.data || [])
    .filter((l) => l.status === 'ACTIVE' && (groupId == null || l.groupId === groupId))
    .map((l) => ({ value: l.name, label: '' }));
  return (
    <>
      <Grid size={{ xs: 12, sm: 4 }}>
        <TextField
          select
          fullWidth
          size="small"
          label="Payee type"
          value={form.payeeCategory || ''}
          onChange={(e) => set('payeeCategory')(e.target.value)}
          helperText=" "
          slotProps={{ inputLabel: { shrink: true } }}
        >
          <MenuItem value="">—</MenuItem>
          <MenuItem value="Employee">Employee</MenuItem>
          <MenuItem value="Vendor">Vendor</MenuItem>
        </TextField>
      </Grid>
      <Grid size={{ xs: 12, sm: 8 }}>
        <CodeField
          label="Payee"
          value={form.payeeCode}
          onChange={set('payeeCode')}
          options={payeeOptions}
          loading={employees.isPending || vendors.isPending}
          helperText="Employee ID (EMP-001) or vendor code (VEN-001)"
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CodeField label="Payment group" value={form.paymentGroup} onChange={set('paymentGroup')} options={groupOptions} loading={groups.isPending} />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CodeField label="Ledger" value={form.ledger} onChange={set('ledger')} options={ledgerOptions} loading={ledgers.isPending} helperText="Under that group" />
      </Grid>
      <Grid size={12}>
        <OutflowLineField form={form} set={set} helperText="The budget line these payments are charged to — a cost centre mapping overrides it" />
      </Grid>
      <DonorFundFields form={form} set={set} />
    </>
  );
}

function ReceiptFields({ form, set }) {
  return (
    <>
      <DonorFundFields form={form} set={set} tranche />
      <Grid size={{ xs: 12, sm: 4 }}>
        <TextField
          select
          fullWidth
          size="small"
          label="Book"
          value={form.book || 'LC'}
          onChange={(e) => set('book')(e.target.value)}
          helperText="FC rows need currency and FX rate on the import page"
          slotProps={{ inputLabel: { shrink: true } }}
        >
          <MenuItem value="LC">LC</MenuItem>
          <MenuItem value="FC">FC</MenuItem>
        </TextField>
      </Grid>
    </>
  );
}

function CostCentreFields({ form, set }) {
  return (
    <>
      <Grid size={12}>
        <OutflowLineField form={form} set={set} helperText="Payments with this cost centre are charged to this line" />
      </Grid>
      <DonorFundFields form={form} set={set} />
    </>
  );
}

const HELP = {
  BANK: 'The bank or cash ledger money went out of (payments) or came into (receipts).',
  PAYMENT: 'Who a Payment voucher paid and what it was for. Fields left blank stay blank in the debit note rows — fill them on the import page.',
  RECEIPT: 'Who a Receipt voucher came from — the credit note is booked on this donor’s fund.',
  COST_CENTRE: 'A Tally cost centre — its outflow line and fund win over the ledger’s.',
};

/**
 * Map one Tally ledger / cost centre. Saving replaces any mapping for the same
 * name and kind, and the converted rows refresh straight away.
 */
export function MappingDialog({ open, kind, name, mapping, onClose }) {
  const { user } = useAuth();
  const save = useSaveTallyMapping();
  const [form, setForm] = useState(() => ({
    ignored: Boolean(mapping?.ignored),
    ...Object.fromEntries(FIELDS.map((f) => [f, mapping?.[f] ?? ''])),
  }));
  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const isDefaultBank = name === DEFAULT_BANK;
  const canIgnore = !isDefaultBank && kind !== 'COST_CENTRE';

  const submit = async (e) => {
    e.preventDefault();
    try {
      await save.mutateAsync({ ...form, tallyName: name, kind, actor: user?.name || 'You' });
      onClose();
    } catch {
      // shown below
    }
  };

  return (
    <Dialog open={open} onClose={save.isPending ? undefined : onClose} maxWidth="md" fullWidth component="form" onSubmit={submit}>
      <DialogTitle sx={{ pb: 0.5 }}>
        {isDefaultBank ? 'Default bank / cash' : name}
        <Typography variant="body2" color="text.secondary" sx={{ textTransform: 'none', mt: 0.5 }}>
          {isDefaultBank ? 'Used when a voucher in the file has no bank or cash line (e.g. a register with one row per voucher).' : `${KIND_LABEL[kind]} — ${HELP[kind]}`}
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pt: '12px !important' }}>
        {canIgnore ? (
          <FormControlLabel
            sx={{ mb: 1.5 }}
            control={<Switch checked={form.ignored} onChange={(e) => set('ignored')(e.target.checked)} />}
            label={
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Leave these lines out
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {kind === 'BANK'
                    ? 'Not a bank or cash account — e.g. TDS payable, round-off. The note amount is the real bank line.'
                    : kind === 'RECEIPT'
                      ? 'Not the donor — e.g. bank interest, round-off. The note is booked on the other ledger.'
                      : 'Not the payee — e.g. TDS, bank charges, GST. The note is booked on the other ledger.'}
                </Typography>
              </Box>
            }
          />
        ) : null}
        {!form.ignored ? (
          <Grid container spacing={1.5}>
            {kind === 'BANK' ? <BankFields form={form} set={set} /> : null}
            {kind === 'PAYMENT' ? <PaymentFields form={form} set={set} /> : null}
            {kind === 'RECEIPT' ? <ReceiptFields form={form} set={set} /> : null}
            {kind === 'COST_CENTRE' ? <CostCentreFields form={form} set={set} /> : null}
          </Grid>
        ) : null}
        {save.isError ? (
          <Alert severity="error" sx={{ mt: 1 }}>
            {save.error?.message || 'Could not save the mapping.'}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="success" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save mapping'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** One line saying what a saved mapping fills. */
export function describeMapping(m) {
  if (!m) return null;
  if (m.ignored) return 'Left out';
  const parts = [
    m.paidVia && `${m.paidVia}${m.bankAccount ? ` · a/c ${m.bankAccount}` : ''}`,
    m.payeeCode && `${m.payeeCategory ? `${m.payeeCategory} ` : ''}${m.payeeCode}`,
    m.paymentGroup && `${m.paymentGroup}${m.ledger ? ` ▸ ${m.ledger}` : ''}`,
    m.outflowLineId,
    m.donorCode,
    m.fundProfileCode,
    m.trancheCode,
    m.kind === 'RECEIPT' && m.book,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Saved — nothing filled';
}

/**
 * One receipt's own donor / fund / tranche / book — for a Tally ledger that holds
 * many donors' money (the narration names the donor). Used for this voucher
 * only; nothing is saved until the credit notes are imported.
 */
export function ReceiptDonorDialog({ open, entry, initial, onSave, onClear, onClose }) {
  const [form, setForm] = useState(() => ({
    donorCode: initial?.donorCode || '',
    fundProfileCode: initial?.fundProfileCode || '',
    trancheCode: initial?.trancheCode || '',
    book: initial?.book || 'LC',
  }));
  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const v = entry?.voucher;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(form);
      }}
    >
      <DialogTitle sx={{ pb: 0.5 }}>
        Donor for {v?.type} {v?.number}
        <Typography variant="body2" color="text.secondary" sx={{ textTransform: 'none', mt: 0.5 }}>
          {entry?.party} · ₹{entry?.row?.amountInr}
          {v?.narration ? ` · “${v.narration}”` : ''} — for this receipt only; the ledger's mapping stays as it is.
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ pt: '12px !important' }}>
        <Grid container spacing={1.5}>
          <DonorFundFields form={form} set={set} tranche />
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              select
              fullWidth
              size="small"
              label="Book"
              value={form.book || 'LC'}
              onChange={(e) => set('book')(e.target.value)}
              helperText="Follows the donor"
              slotProps={{ inputLabel: { shrink: true } }}
            >
              <MenuItem value="LC">LC</MenuItem>
              <MenuItem value="FC">FC</MenuItem>
            </TextField>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {initial ? (
          <Button color="inherit" onClick={onClear} sx={{ mr: 'auto' }}>
            Use the ledger's mapping
          </Button>
        ) : null}
        <Button color="inherit" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="success" disabled={!form.donorCode}>
          Set donor
        </Button>
      </DialogActions>
    </Dialog>
  );
}
