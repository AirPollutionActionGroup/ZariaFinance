import { useMemo, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useAuth } from '../../../core/auth/index.js';
import { ConfirmDialog, DataTable } from '../../../shared/components/index.js';
import { MasterToolbar, NameCell, actionsColumn, applyStatusFilter, statusColumn, toggleDialogText } from '../../masters/components/MasterListParts.jsx';
import { useCreateGeography, useGeographyLifecycle, useGeographyMasters, useUpdateGeography } from '../hooks/useGeographyMasters.js';

/** The four levels, each under the one before it. */
export const GEOGRAPHY_LEVELS = {
  countries: {
    noun: 'country',
    plural: 'countries',
    codeRequired: true,
    codeHint: 'Short code, e.g. FR — unique',
    childHeader: 'States',
    namePlaceholder: 'e.g. France',
  },
  states: {
    noun: 'state',
    plural: 'states',
    parent: 'country',
    codeRequired: true,
    codeHint: 'Short code, e.g. MH — unique across all countries',
    childHeader: 'Districts',
    namePlaceholder: 'e.g. Maharashtra',
  },
  districts: {
    noun: 'district',
    plural: 'districts',
    parent: 'state',
    codeHint: 'Leave blank for the next code under the state, e.g. MH-003',
    childHeader: 'Cities',
    namePlaceholder: 'e.g. Pune',
  },
  cities: {
    noun: 'city',
    plural: 'cities',
    parent: 'district',
    codeHint: 'Leave blank for the next code under the district, e.g. MH-002-003',
    namePlaceholder: 'e.g. Pune City',
  },
};

const isActive = (r) => r.status === 'ACTIVE';
const byName = (a, b) => a.name.localeCompare(b.name);

/**
 * Masters → Countries / States / Districts / Cities (/api/v1/geography/masters).
 * A list for one level, narrowed by the levels above it (India first), with
 * add, rename and (de)activate. Entries are never deleted — donors, employees
 * and programmes use them; an inactive one is no longer offered in the forms.
 */
export function GeographyTab({ level, createOpen, onCreate, onCreateClose }) {
  const spec = GEOGRAPHY_LEVELS[level];
  const { user } = useAuth();
  const countriesQuery = useGeographyMasters('countries');
  const statesQuery = useGeographyMasters('states');
  const districtsQuery = useGeographyMasters('districts');
  const rowsQuery = useGeographyMasters(level);
  const createEntry = useCreateGeography(level);
  const updateEntry = useUpdateGeography(level);
  const lifecycle = useGeographyLifecycle(level);

  const countries = useMemo(() => [...(countriesQuery.data || [])].sort(byName), [countriesQuery.data]);
  const states = useMemo(() => [...(statesQuery.data || [])].sort(byName), [statesQuery.data]);
  const districts = useMemo(() => [...(districtsQuery.data || [])].sort(byName), [districtsQuery.data]);
  const stateById = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const districtById = useMemo(() => new Map(districts.map((d) => [d.id, d])), [districts]);

  // Filters: country (India until changed), then state, then district — '' is all.
  const [countryPick, setCountryPick] = useState(null);
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const countryId = countryPick ?? countries.find((c) => c.name === 'India')?.id ?? '';

  // Where a row sits: its state and country ids.
  const placeOf = (r) => {
    if (level === 'states') return { countryId: r.parentId, stateId: r.id };
    if (level === 'districts') return { countryId: stateById.get(r.parentId)?.parentId, stateId: r.parentId, districtId: r.id };
    if (level === 'cities') {
      const d = districtById.get(r.parentId);
      return { countryId: stateById.get(d?.parentId)?.parentId, stateId: d?.parentId, districtId: r.parentId };
    }
    return {};
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const inPlace = (rows) =>
      rows.filter((r) => {
        if (level === 'countries') return true;
        const p = placeOf(r);
        if (countryId && p.countryId !== countryId) return false;
        if (level !== 'states' && stateId && p.stateId !== stateId) return false;
        if (level === 'cities' && districtId && p.districtId !== districtId) return false;
        return true;
      });
    const matches = (r) => !q || r.name.toLowerCase().includes(q) || (r.code || '').toLowerCase().includes(q);
    return inPlace(rowsQuery.data || []).filter(matches);
    // placeOf reads the maps listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsQuery.data, search, countryId, stateId, districtId, level, stateById, districtById]);
  const rows = useMemo(() => applyStatusFilter(filtered, statusFilter), [filtered, statusFilter]);

  const statesOfCountry = states.filter((s) => !countryId || s.parentId === countryId);
  const districtsOfState = districts.filter((d) => (stateId ? d.parentId === stateId : !countryId || stateById.get(d.parentId)?.parentId === countryId));

  // ── Add / edit ──────────────────────────────────────────────────────────
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', code: '', parentId: '', status: 'ACTIVE' });
  const saving = createEntry.isPending || updateEntry.isPending;
  const saveError = createEntry.error || updateEntry.error;
  const dialogOpen = createOpen || Boolean(editing);
  const [toToggle, setToToggle] = useState(null);

  const parentOptions =
    spec.parent === 'country'
      ? countries.filter(isActive).map((c) => ({ value: c.id, label: c.name }))
      : spec.parent === 'state'
        ? statesOfCountry.filter(isActive).map((s) => ({ value: s.id, label: `${s.name} · ${s.parentName}` }))
        : spec.parent === 'district'
          ? districtsOfState.filter(isActive).map((d) => ({ value: d.id, label: `${d.name} · ${d.path}` }))
          : [];
  const defaultParent = { country: countryId, state: stateId, district: districtId }[spec.parent] || '';

  const openCreate = () => {
    createEntry.reset();
    setForm({ name: '', code: '', parentId: parentOptions.some((o) => o.value === defaultParent) ? defaultParent : '', status: 'ACTIVE' });
    onCreate();
  };
  const openEdit = (row) => {
    updateEntry.reset();
    setForm({ name: row.name, code: row.code || '', parentId: row.parentId ?? '', status: row.status });
    setEditing(row);
  };
  const closeDialog = () => {
    setEditing(null);
    createEntry.reset();
    updateEntry.reset();
    onCreateClose();
  };
  const handleSave = async (e) => {
    e.preventDefault();
    const actor = user?.name || 'You';
    try {
      if (editing) await updateEntry.mutateAsync({ id: editing.id, values: { name: form.name, code: form.code, actor } });
      else {
        await createEntry.mutateAsync({
          name: form.name,
          code: form.code,
          parentId: spec.parent ? form.parentId || null : null,
          active: form.status === 'ACTIVE',
          actor,
        });
      }
      closeDialog();
    } catch {
      // Shown in the dialog via saveError.
    }
  };
  const canSave = form.name.trim() && (!spec.codeRequired || form.code.trim()) && (!spec.parent || editing || form.parentId);

  const handleConfirmToggle = async () => {
    if (!toToggle) return;
    await lifecycle.mutateAsync({ id: toToggle.id, action: isActive(toToggle) ? 'deactivate' : 'activate' });
    setToToggle(null);
  };

  const columns = [
    {
      key: 'name',
      header: spec.noun[0].toUpperCase() + spec.noun.slice(1),
      sortValue: (r) => r.name,
      render: (r) => <NameCell name={r.name} sub={r.code} mono />,
    },
    ...(level === 'countries'
      ? []
      : [
          {
            key: 'under',
            header: level === 'cities' ? 'District · state' : level === 'districts' ? 'State · country' : 'Country',
            sortValue: (r) => (level === 'cities' ? `${r.parentName} ${r.path}` : r.path || ''),
            render: (r) => (
              <Typography variant="body2" color="text.secondary">
                {level === 'cities' ? `${r.parentName} · ${r.path}` : r.path}
              </Typography>
            ),
          },
        ]),
    ...(spec.childHeader
      ? [
          {
            key: 'children',
            header: spec.childHeader,
            width: 110,
            sortValue: (r) => r.childCount,
            render: (r) => (
              <Typography variant="body2" color={r.childCount ? 'text.primary' : 'text.secondary'}>
                {r.childCount || '—'}
              </Typography>
            ),
          },
        ]
      : []),
    statusColumn,
    actionsColumn({ onEdit: openEdit, onToggle: setToToggle }),
  ];

  const toggleText = toggleDialogText(
    toToggle,
    spec.noun,
    'Donors, employees and programmes that already use it keep it, but it will no longer be offered in the forms and imports.',
  );

  const filterSelect = (label, value, onChange, options, allLabel) => (
    <TextField select size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} sx={{ minWidth: 190 }}>
      {allLabel ? <MenuItem value="">{allLabel}</MenuItem> : null}
      {options.map((o) => (
        <MenuItem key={o.id} value={o.id}>
          {o.name}
          {isActive(o) ? '' : ' (inactive)'}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <Box>
      {level !== 'countries' ? (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ px: { xs: 2, md: 3 }, pt: 2 }}>
          {filterSelect(
            'Country',
            countryId,
            (v) => {
              setCountryPick(v);
              setStateId('');
              setDistrictId('');
            },
            countries,
            'All countries',
          )}
          {level !== 'states'
            ? filterSelect(
                'State',
                stateId,
                (v) => {
                  setStateId(v);
                  setDistrictId('');
                },
                statesOfCountry,
                'All states',
              )
            : null}
          {level === 'cities' ? filterSelect('District', districtId, setDistrictId, districtsOfState, 'All districts') : null}
        </Stack>
      ) : null}

      <MasterToolbar
        search={search}
        onSearch={setSearch}
        placeholder={`Search ${spec.plural} by name or code…`}
        status={statusFilter}
        onStatus={setStatusFilter}
        rows={filtered}
        action={
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            New {spec.noun}
          </Button>
        }
      />

      <DataTable
        dense
        flat
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        defaultSort={{ key: 'name', direction: 'asc' }}
        isLoading={rowsQuery.isPending}
        error={rowsQuery.isError ? rowsQuery.error : null}
        onRetry={rowsQuery.refetch}
        emptyTitle={`No ${spec.plural} found`}
        emptyDescription={
          spec.parent ? `Change the filters above, or add a ${spec.noun} with “New ${spec.noun}”.` : `Add one with “New ${spec.noun}”.`
        }
      />

      <Dialog open={dialogOpen} onClose={saving ? undefined : closeDialog} maxWidth="xs" fullWidth>
        <form onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 700 }}>
            {editing ? `Edit ${spec.noun}` : `New ${spec.noun}`}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {spec.parent ? (
                editing ? (
                  <Typography variant="body2" color="text.secondary">
                    Under {level === 'cities' ? `${editing.parentName} district · ${editing.path}` : editing.path} — this can’t be changed.
                  </Typography>
                ) : (
                  <TextField
                    select
                    required
                    size="small"
                    fullWidth
                    label={spec.parent[0].toUpperCase() + spec.parent.slice(1)}
                    value={form.parentId}
                    onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
                    helperText={
                      parentOptions.length
                        ? spec.parent === 'district'
                          ? 'A city is saved under a district. No district yet? Add it in Districts first.'
                          : ' '
                        : `No active ${spec.parent} for the filters above — change them, or add one first.`
                    }
                  >
                    {parentOptions.map((o) => (
                      <MenuItem key={o.value} value={o.value}>
                        {o.label}
                      </MenuItem>
                    ))}
                  </TextField>
                )
              ) : null}
              <TextField
                label="Name"
                placeholder={spec.namePlaceholder}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
                fullWidth
                size="small"
                autoFocus
                slotProps={{ htmlInput: { maxLength: 255 } }}
              />
              <TextField
                label="Code"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                required={spec.codeRequired}
                fullWidth
                size="small"
                helperText={spec.codeHint}
                slotProps={{ htmlInput: { maxLength: 10, style: { fontFamily: 'monospace' } } }}
              />
              {!editing ? (
                <TextField
                  select
                  label="Status"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  fullWidth
                  size="small"
                >
                  <MenuItem value="ACTIVE">Active</MenuItem>
                  <MenuItem value="INACTIVE">Inactive</MenuItem>
                </TextField>
              ) : null}
              {saveError ? <Alert severity="error">{saveError.message || `Could not save the ${spec.noun}.`}</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, pt: 1 }}>
            <Button onClick={closeDialog} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={!canSave || saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : `Save ${spec.noun}`}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toToggle)}
        title={toggleText.title}
        description={toggleText.description}
        confirmLabel={toggleText.confirmLabel}
        confirmColor={toToggle && isActive(toToggle) ? 'warning' : 'primary'}
        busy={lifecycle.isPending}
        onConfirm={handleConfirmToggle}
        onClose={() => setToToggle(null)}
      />
    </Box>
  );
}
