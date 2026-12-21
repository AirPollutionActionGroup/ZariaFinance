import { useMemo, useState } from 'react';
import { Alert, Box, Stack } from '@mui/material';
import {
  groupDeleteBlocker,
  groupOptions,
  isRevenueNature,
  NATURE_LABEL,
  NATURE_ORDER,
  natureOfGroup,
  validateGroup,
} from '../lib/accountStore.js';
import { useSaveGroup } from '../hooks/usePaymentMaster.js';
import { Field, FormActions, groupTreeOptions, InheritedNature, pairSx } from './MasterParts.jsx';

const EMPTY = { name: '', parentId: '', nature: '', affectsGrossProfit: '' };

function fromGroup(g) {
  return {
    name: g.name,
    parentId: g.parentId || '',
    nature: g.nature || '',
    affectsGrossProfit: g.affectsGrossProfit == null ? '' : g.affectsGrossProfit ? 'yes' : 'no',
  };
}

const NATURE_OPTIONS = NATURE_ORDER.map((n) => ({ value: n, label: NATURE_LABEL[n] }));

const GROSS_PROFIT_OPTIONS = [
  { value: 'yes', label: 'Yes — Trading (direct)' },
  { value: 'no', label: 'No — P&L (indirect)' },
];

/**
 * Create a group, or edit a user-created one (editing = the group).
 * The parent re-mounts it with key={editing?.id} so the fields reset.
 */
export function GroupForm({ master, book, editing = null, onDone, onDelete }) {
  const [form, setForm] = useState(() => (editing ? fromGroup(editing) : EMPTY));
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const save = useSaveGroup();

  const parentOptions = useMemo(
    () => groupTreeOptions(groupOptions(master.groups, { exclude: editing?.id }), [{ value: '', label: 'Primary', hint: 'top level', icon: 'top' }]),
    [master.groups, editing?.id],
  );

  const isPrimary = !form.parentId;
  const inheritedNature = isPrimary ? null : natureOfGroup(master.groups, form.parentId);
  const askGrossProfit = isPrimary && isRevenueNature(form.nature);
  const errors = submitted ? { ...validateGroup(master, form, editing?.id), ...serverErrors } : serverErrors;
  const deleteBlocker = editing ? groupDeleteBlocker(master, editing.id) : null;

  const set = (field) => (e) => {
    const value = e.target.value;
    setServerErrors({});
    setForm((f) => {
      const next = { ...f, [field]: value };
      // A sub-group inherits its nature, and only primary income / expense groups answer the gross-profit question.
      if (field === 'parentId' && value) next.nature = '';
      if (field === 'nature' && !isRevenueNature(value)) next.affectsGrossProfit = '';
      return next;
    });
  };

  const clear = () => {
    setForm(editing ? fromGroup(editing) : EMPTY);
    setSubmitted(false);
    setServerErrors({});
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    const found = validateGroup(master, form, editing?.id);
    if (Object.keys(found).length) {
      const first = Object.keys(found).find((k) => k !== 'form');
      if (first) document.getElementById(`pm-group-${first}`)?.focus();
      return;
    }
    try {
      const saved = await save.mutateAsync({ id: editing?.id, form: { ...form, book } });
      setForm(EMPTY);
      setSubmitted(false);
      onDone?.(`Group “${saved.name}” ${editing ? 'updated' : 'created'}.`);
    } catch (err) {
      setServerErrors(err.errors || { form: err.message });
    }
  };

  return (
    <Box component="form" noValidate onSubmit={submit}>
      <Stack spacing={1.75}>
        {errors.form ? <Alert severity="error" sx={{ py: 0 }}>{errors.form}</Alert> : null}
        <Field id="pm-group-name" label="Group name" required placeholder="Office Expenses" value={form.name} onChange={set('name')} error={errors.name} autoFocus={Boolean(editing)} />

        <Box>
          <Field id="pm-group-parentId" label="Under (parent group)" required value={form.parentId} onChange={set('parentId')} options={parentOptions} error={errors.parentId} />
          {isPrimary ? null : <InheritedNature nature={inheritedNature} source="parent group" />}
        </Box>

        {isPrimary ? (
          <Box sx={pairSx}>
            <Field id="pm-group-nature" label="Nature of group" required value={form.nature} onChange={set('nature')} options={NATURE_OPTIONS} placeholder="Choose nature" error={errors.nature} />
            {askGrossProfit ? (
              <Field
                id="pm-group-affectsGrossProfit"
                label="Affects gross profit?"
                required
                value={form.affectsGrossProfit}
                onChange={set('affectsGrossProfit')}
                options={GROSS_PROFIT_OPTIONS}
                placeholder="Choose one"
                error={errors.affectsGrossProfit}
              />
            ) : null}
          </Box>
        ) : null}

        <FormActions
          editing={Boolean(editing)}
          saving={save.isPending}
          saveLabel="Save group"
          onClear={clear}
          onCancel={() => onDone?.(null)}
          onDelete={() => onDelete?.({ kind: 'group', id: editing.id, name: editing.name })}
          deleteBlocker={deleteBlocker}
        />
      </Stack>
    </Box>
  );
}
