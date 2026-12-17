import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { ConfirmDialog, DataTable } from '../../../shared/components/index.js';
import { MasterToolbar, NameCell, actionsColumn, applyStatusFilter, statusColumn, toggleDialogText } from './MasterListParts.jsx';
import {
  useCreateReleaseCriterionType,
  useDeleteReleaseCriterionType,
  useReleaseCriterionTypeLifecycle,
  useReleaseCriterionTypes,
  useUpdateReleaseCriterionType,
} from '../hooks/useReleaseCriterionTypes.js';
import { CRITERION_FORMS } from '../services/releaseCriterionTypeService.js';

const EMPTY_FORM = { name: '', description: '', form: 'NONE', needsReminder: false, sortOrder: '', status: 'ACTIVE' };

/**
 * Masters → Release criteria (server-backed, /api/v1/release-criterion-types):
 * what must happen before a tranche is released. The funding form offers the
 * active ones, in this order. Built-in types can be renamed and reordered but
 * keep their form; a custom type no criterion uses can be deleted.
 */
export function ReleaseCriterionTypeTab({ createOpen, onCreate, onCreateClose }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [toToggle, setToToggle] = useState(null);
  const [toDelete, setToDelete] = useState(null);

  const typesQuery = useReleaseCriterionTypes(search);
  const createType = useCreateReleaseCriterionType();
  const updateType = useUpdateReleaseCriterionType();
  const deleteType = useDeleteReleaseCriterionType();
  const lifecycle = useReleaseCriterionTypeLifecycle();
  const saving = createType.isPending || updateType.isPending;
  const saveError = createType.error || updateType.error;
  const dialogOpen = createOpen || Boolean(editing);
  // A built-in type, or one already used, keeps its form.
  const formLocked = Boolean(editing && (editing.system || editing.usedCount));

  const rows = useMemo(() => applyStatusFilter(typesQuery.data || [], statusFilter), [typesQuery.data, statusFilter]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const openEdit = (type) => {
    createType.reset();
    updateType.reset();
    setForm({
      name: type.name,
      description: type.description || '',
      form: type.form,
      needsReminder: type.needsReminder,
      sortOrder: String(type.sortOrder),
      status: type.status,
    });
    setEditing(type);
  };

  const closeDialog = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    createType.reset();
    updateType.reset();
    onCreateClose();
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      if (editing) await updateType.mutateAsync({ id: editing.id, values: form });
      else await createType.mutateAsync(form);
      closeDialog();
    } catch {
      // Shown in the dialog via saveError.
    }
  };

  const handleConfirmToggle = async () => {
    if (!toToggle) return;
    await lifecycle.mutateAsync({ id: toToggle.id, action: toToggle.status === 'ACTIVE' ? 'deactivate' : 'activate' });
    setToToggle(null);
  };

  const handleConfirmDelete = async () => {
    if (!toDelete) return;
    await deleteType.mutateAsync(toDelete.id);
    setToDelete(null);
    closeDialog();
  };

  const columns = [
    {
      key: 'sortOrder',
      header: '#',
      width: 56,
      sortValue: (r) => r.sortOrder,
      render: (r) => (
        <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
          {r.sortOrder}
        </Typography>
      ),
    },
    {
      key: 'name',
      header: 'Release criterion',
      sortValue: (r) => r.name,
      render: (r) => (
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <NameCell name={r.name} sub={r.description || null} />
          {r.system ? <LockOutlinedIcon titleAccess="Built in" sx={{ fontSize: 15, color: 'text.secondary' }} /> : null}
        </Stack>
      ),
    },
    {
      key: 'form',
      header: 'Asks for',
      width: 200,
      sortValue: (r) => r.formLabel,
      render: (r) => <Typography variant="body2">{r.formLabel}</Typography>,
    },
    {
      key: 'reminder',
      header: 'Reminder',
      width: 120,
      sortValue: (r) => (r.needsReminder ? 1 : 0),
      render: (r) =>
        r.needsReminder ? (
          <Chip size="small" label="Can remind" variant="outlined" />
        ) : (
          <Typography variant="body2" color="text.secondary">—</Typography>
        ),
    },
    {
      key: 'used',
      header: 'Used on',
      width: 140,
      sortValue: (r) => r.usedCount,
      render: (r) => (
        <Typography variant="body2" color={r.usedCount ? 'text.primary' : 'text.secondary'}>
          {r.usedCount ? `${r.usedCount} ${r.usedCount === 1 ? 'criterion' : 'criteria'}` : 'Not used yet'}
        </Typography>
      ),
    },
    statusColumn,
    actionsColumn({ onEdit: openEdit, onToggle: setToToggle }),
  ];

  const toggleText = toggleDialogText(
    toToggle,
    'release criterion',
    'Tranches that already use it keep it, but it will no longer be offered on the funding form.',
  );
  const pickedForm = CRITERION_FORMS.find((f) => f.value === form.form);

  return (
    <Box>
      <MasterToolbar
        search={search}
        onSearch={setSearch}
        placeholder="Search release criteria…"
        status={statusFilter}
        onStatus={setStatusFilter}
        rows={typesQuery.data || []}
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={onCreate}>
            New criterion
          </Button>
        }
      />

      <DataTable
        dense
        flat
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        defaultSort={{ key: 'sortOrder', direction: 'asc' }}
        isLoading={typesQuery.isPending}
        error={typesQuery.isError ? typesQuery.error : null}
        onRetry={typesQuery.refetch}
        emptyTitle="No release criteria found"
        emptyDescription="What must happen before a tranche is released — On Signing, Fixed Date, Donor Approval, …"
      />

      <Dialog open={dialogOpen} onClose={saving ? undefined : closeDialog} maxWidth="sm" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 700 }}>{editing ? 'Edit release criterion' : 'New release criterion'}</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              <TextField
                label="Name"
                placeholder="e.g. Board resolution"
                value={form.name}
                onChange={set('name')}
                required
                fullWidth
                size="small"
                autoFocus
                slotProps={{ htmlInput: { maxLength: 255 } }}
              />
              <TextField
                select
                label="Asks for"
                value={form.form}
                onChange={set('form')}
                required
                fullWidth
                size="small"
                disabled={formLocked}
                helperText={
                  formLocked
                    ? editing.system
                      ? 'Built in — what it asks for stays the same'
                      : 'Already used — add a new criterion to ask for something else'
                    : pickedForm?.hint
                }
              >
                {CRITERION_FORMS.map((f) => (
                  <MenuItem key={f.value} value={f.value}>
                    {f.label}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(form.needsReminder)}
                    onChange={(e) => setForm((f) => ({ ...f, needsReminder: e.target.checked }))}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>A person acts on it</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Lets the funding form set a reminder and escalation for it
                    </Typography>
                  </Box>
                }
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Order"
                  type="number"
                  value={form.sortOrder}
                  onChange={set('sortOrder')}
                  size="small"
                  placeholder={editing ? undefined : 'Last'}
                  helperText="Lower shows first on the funding form"
                  slotProps={{ htmlInput: { min: 0, step: 1 }, inputLabel: { shrink: true } }}
                  sx={{ width: { sm: 180 } }}
                />
                {editing ? null : (
                  <TextField select label="Status" value={form.status} onChange={set('status')} required size="small" sx={{ flex: 1 }}>
                    <MenuItem value="ACTIVE">Active</MenuItem>
                    <MenuItem value="INACTIVE">Inactive</MenuItem>
                  </TextField>
                )}
              </Stack>
              <TextField
                label="Description (optional)"
                placeholder="When to use it"
                value={form.description}
                onChange={set('description')}
                fullWidth
                size="small"
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
              {editing?.usedCount ? (
                <Typography variant="caption" color="text.secondary">
                  Used on {editing.usedCount} release {editing.usedCount === 1 ? 'criterion' : 'criteria'} — they show the new name.
                </Typography>
              ) : null}
              {saveError ? <Alert severity="error">{saveError.message || 'Could not save the release criterion.'}</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, pt: 1 }}>
            {editing && !editing.system && !editing.usedCount ? (
              <Button color="error" onClick={() => setToDelete(editing)} disabled={saving} sx={{ mr: 'auto' }}>
                Delete
              </Button>
            ) : null}
            <Button onClick={closeDialog} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={!form.name.trim() || saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Save criterion'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toToggle)}
        title={toggleText.title}
        description={toggleText.description}
        confirmLabel={toggleText.confirmLabel}
        confirmColor={toToggle?.status === 'ACTIVE' ? 'warning' : 'primary'}
        busy={lifecycle.isPending}
        onConfirm={handleConfirmToggle}
        onClose={() => setToToggle(null)}
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete release criterion?"
        description={toDelete ? `“${toDelete.name}” is not used anywhere and will be removed.` : ''}
        confirmLabel="Delete"
        confirmColor="error"
        busy={deleteType.isPending}
        onConfirm={handleConfirmDelete}
        onClose={() => setToDelete(null)}
      />
    </Box>
  );
}
