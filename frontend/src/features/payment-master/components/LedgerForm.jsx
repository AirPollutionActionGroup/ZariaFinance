import { useMemo, useState } from 'react';
import { Alert, Box, Stack } from '@mui/material';
import {
  DEFAULT_SIDE,
  EXTRA_KIND,
  extraKindOf,
  groupOptions,
  isRevenueNature,
  ledgerDeleteBlocker,
  natureOfGroup,
  validateLedger,
} from '../lib/accountStore.js';
import { useSaveLedger } from '../hooks/usePaymentMaster.js';
import { Field, FormActions, groupTreeOptions, InheritedNature, pairSx, SubHeading, YES_NO } from './MasterParts.jsx';

const EMPTY = {
  name: '',
  groupId: '',
  openingBalance: '',
  drCr: 'Dr',
  bank: { holder: '', accountNumber: '', ifsc: '', branch: '' },
  party: { gstin: '', pan: '', billByBill: false },
};

function fromLedger(l) {
  return {
    ...EMPTY,
    name: l.name,
    groupId: l.groupId || '',
    openingBalance: l.openingBalance ? String(l.openingBalance) : '',
    drCr: l.drCr || 'Dr',
    bank: { ...EMPTY.bank, ...(l.bank || {}) },
    party: { ...EMPTY.party, ...(l.party || {}) },
  };
}


/**
 * Create a ledger, or edit a user-created one (editing = the ledger).
 * The parent re-mounts it with key={editing?.id} so the fields reset.
 */
export function LedgerForm({ master, book, editing = null, onDone, onDelete }) {
  const [form, setForm] = useState(() => (editing ? fromLedger(editing) : EMPTY));
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const save = useSaveLedger();

  const options = useMemo(
    () => groupTreeOptions(groupOptions(master.groups)),
    [master.groups],
  );

  const nature = form.groupId ? natureOfGroup(master.groups, form.groupId) : null;
  const kind = form.groupId ? extraKindOf(master.groups, form.groupId) : null;
  const errors = submitted ? { ...validateLedger(master, form, editing?.id), ...serverErrors } : serverErrors;
  const deleteBlocker = editing ? ledgerDeleteBlocker(master, editing.id) : null;

  const update = (fn) => {
    setServerErrors({});
    setForm(fn);
  };
  const set = (field) => (e) => {
    const value = e.target.value;
    update((f) => {
      const next = { ...f, [field]: value };
      // No opening balance is entered here; Dr / Cr follows the nature, and income / expense ledgers keep none.
      if (field === 'groupId') {
        const n = natureOfGroup(master.groups, value);
        next.drCr = DEFAULT_SIDE[n] || 'Dr';
        if (isRevenueNature(n)) next.openingBalance = '';
      }
      return next;
    });
  };
  const setNested = (section, field, transform = (v) => v) => (e) => {
    const value = transform(e.target.value);
    update((f) => ({ ...f, [section]: { ...f[section], [field]: value } }));
  };
  const upper = (v) => v.toUpperCase();

  const clear = () => {
    setForm(editing ? fromLedger(editing) : EMPTY);
    setSubmitted(false);
    setServerErrors({});
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    const found = validateLedger(master, form, editing?.id);
    if (Object.keys(found).length) {
      const first = Object.keys(found).find((k) => k !== 'form');
      if (first) document.getElementById(`pm-ledger-${first.replace('.', '-')}`)?.focus();
      return;
    }
    try {
      const saved = await save.mutateAsync({ id: editing?.id, form: { ...form, book } });
      setForm(EMPTY);
      setSubmitted(false);
      onDone?.(`Ledger “${saved.name}” ${editing ? 'updated' : 'created'}.`);
    } catch (err) {
      setServerErrors(err.errors || { form: err.message });
    }
  };

  return (
    <Box component="form" noValidate onSubmit={submit}>
      <Stack spacing={1.75}>
        {errors.form ? <Alert severity="error" sx={{ py: 0 }}>{errors.form}</Alert> : null}
        <Field id="pm-ledger-name" label="Ledger name" required placeholder="Office Rent" value={form.name} onChange={set('name')} error={errors.name} autoFocus={Boolean(editing)} />

        <Box>
          <Field id="pm-ledger-groupId" label="Under (group)" required value={form.groupId} onChange={set('groupId')} options={options} placeholder="Choose a group" error={errors.groupId} />
          <InheritedNature nature={nature} source="group" />
        </Box>

        {kind === EXTRA_KIND.BANK ? (
          <>
            <SubHeading>Bank details</SubHeading>
            <Box sx={pairSx}>
              <Field id="pm-ledger-bank-holder" label="Account holder" value={form.bank.holder} onChange={setNested('bank', 'holder')} />
              <Field
                id="pm-ledger-bank-accountNumber"
                label="Account number"
                inputMode="numeric"
                value={form.bank.accountNumber}
                onChange={setNested('bank', 'accountNumber')}
                error={errors['bank.accountNumber']}
              />
              <Field id="pm-ledger-bank-ifsc" label="IFSC" placeholder="HDFC0001234" value={form.bank.ifsc} onChange={setNested('bank', 'ifsc', upper)} error={errors['bank.ifsc']} />
              <Field id="pm-ledger-bank-branch" label="Branch" value={form.bank.branch} onChange={setNested('bank', 'branch')} />
            </Box>
          </>
        ) : null}

        {kind === EXTRA_KIND.PARTY ? (
          <>
            <SubHeading>Party details</SubHeading>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.3fr 1fr 0.8fr' }, gap: 1.5 }}>
              <Field id="pm-ledger-party-gstin" label="GSTIN" placeholder="27ABCDE1234F1Z5" value={form.party.gstin} onChange={setNested('party', 'gstin', upper)} error={errors['party.gstin']} />
              <Field id="pm-ledger-party-pan" label="PAN" placeholder="ABCDE1234F" value={form.party.pan} onChange={setNested('party', 'pan', upper)} error={errors['party.pan']} />
              <Field
                id="pm-ledger-party-billByBill"
                label="Bill-by-bill"
                value={form.party.billByBill ? 'yes' : 'no'}
                onChange={setNested('party', 'billByBill', (v) => v === 'yes')}
                options={YES_NO}
              />
            </Box>
          </>
        ) : null}

        <FormActions
          editing={Boolean(editing)}
          saving={save.isPending}
          saveLabel="Save ledger"
          onClear={clear}
          onCancel={() => onDone?.(null)}
          onDelete={() => onDelete?.({ kind: 'ledger', id: editing.id, name: editing.name })}
          deleteBlocker={deleteBlocker}
        />
      </Stack>
    </Box>
  );
}
