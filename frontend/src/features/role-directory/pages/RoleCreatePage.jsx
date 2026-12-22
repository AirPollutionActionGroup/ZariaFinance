import { useState } from 'react';
import { Alert, Box, Button, ButtonBase, Card, Grid, IconButton, Stack, TextField, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SaveIcon from '@mui/icons-material/Save';
import {
  Breadcrumbs,
  FormStep,
  PageHeader,
  RhfTextField,
  SaveRail,
  ShortNameField,
} from '../../../shared/components/index.js';
import { roleCreateSchema, roleCreateDefaults } from '../validation/roleCreateSchema.js';
import { useCreateRole, useVerifyRoleShortName } from '../hooks/useRoles.js';
import { PERMISSION_ROLE_DETAILS, PERMISSION_ROLE_LABEL, PERMISSION_ROLE_OPTIONS } from '../constants.js';

/**
 * What each tier can do, as yes/no marks under its card. Mirrors the POLICY
 * table in core/permissions/permissions.js — keep the two in step.
 */
const ACCESS_ABILITIES = {
  CEO: { view: true, edit: false, approve: false },
  FINANCE_OFFICER: { view: true, edit: true, approve: true },
  FUNDRAISING_LEAD: { view: true, edit: true, approve: false },
  HR: { view: true, edit: true, approve: false },
};

function Ability({ on, children }) {
  return (
    <Stack
      direction="row"
      spacing={0.4}
      sx={{ alignItems: 'center', fontSize: 12, fontWeight: 600, color: on ? 'text.primary' : 'text.disabled' }}
    >
      {on ? <CheckRoundedIcon sx={{ fontSize: 15, color: 'var(--ok)' }} /> : <CloseRoundedIcon sx={{ fontSize: 15 }} />}
      <span>{children}</span>
    </Stack>
  );
}

/** The access tiers as cards: one click picks a tier, each says what it allows. */
function AccessPicker({ value, onChange, error }) {
  return (
    <Box>
      <Box
        role="radiogroup"
        aria-label="Access"
        sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}
      >
        {PERMISSION_ROLE_OPTIONS.map((o) => {
          const on = value === o.value;
          const can = ACCESS_ABILITIES[o.value] || {};
          return (
            <ButtonBase
              key={o.value}
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                textAlign: 'left',
                p: 2,
                borderRadius: 2,
                border: '1px solid',
                borderColor: on ? 'var(--ink)' : error ? 'error.main' : 'var(--line)',
                boxShadow: on ? 'inset 0 0 0 1px var(--ink)' : 'none',
                bgcolor: on ? 'var(--card2)' : 'transparent',
                transition: 'border-color .15s, background-color .15s',
                '&:hover': { borderColor: 'var(--ink)' },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
              }}
            >
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700 }}>{PERMISSION_ROLE_LABEL[o.value] || o.label}</Typography>
                <Box
                  aria-hidden
                  sx={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    flexShrink: 0,
                    display: 'grid',
                    placeItems: 'center',
                    bgcolor: on ? 'var(--ink)' : 'transparent',
                    border: on ? 'none' : '2px solid var(--line)',
                    color: 'var(--card)',
                  }}
                >
                  {on ? <CheckRoundedIcon sx={{ fontSize: 14 }} /> : null}
                </Box>
              </Stack>
              <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5, mb: 1.25, flex: 1 }}>
                {PERMISSION_ROLE_DETAILS[o.value]}
              </Typography>
              <Stack direction="row" spacing={1.75} sx={{ pt: 1.25, borderTop: '1px dashed var(--line)' }}>
                <Ability on={can.view}>View</Ability>
                <Ability on={can.edit}>Edit</Ability>
                <Ability on={can.approve}>Approve</Ability>
              </Stack>
            </ButtonBase>
          );
        })}
      </Box>
      {error ? <Typography sx={{ color: 'error.main', fontSize: 12, mt: 0.75, ml: 1.75 }}>{error}</Typography> : null}
    </Box>
  );
}

/** − [ n ] + for the user limit. The value stays a string, as the API expects. */
function SeatStepper({ value, onChange, error }) {
  const n = Number.parseInt(value, 10);
  const set = (next) => onChange(String(Math.max(1, next)));
  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <IconButton
          aria-label="One seat fewer"
          onClick={() => set((Number.isNaN(n) ? 1 : n) - 1)}
          disabled={Number.isNaN(n) || n <= 1}
          sx={{ border: '1px solid var(--line)', borderRadius: 2, width: 44, height: 44 }}
        >
          <RemoveRoundedIcon />
        </IconButton>
        <TextField
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
          placeholder="0"
          error={Boolean(error)}
          slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': 'User limit', style: { textAlign: 'center', fontSize: 20, fontWeight: 700 } } }}
          sx={{ width: 96 }}
        />
        <IconButton
          aria-label="One seat more"
          onClick={() => set((Number.isNaN(n) ? 0 : n) + 1)}
          sx={{ border: '1px solid var(--line)', borderRadius: 2, width: 44, height: 44 }}
        >
          <AddRoundedIcon />
        </IconButton>
        <Typography sx={{ fontSize: 14, color: 'text.secondary', pl: 0.5 }}>
          {Number.isNaN(n) ? 'people at a time' : n === 1 ? 'person at a time' : 'people at a time'}
        </Typography>
      </Stack>
      <Typography sx={{ fontSize: 12, mt: 0.75, color: error ? 'error.main' : 'text.secondary' }}>
        {error || 'When every seat is taken, the role stops showing on the sign-up page.'}
      </Typography>
    </Box>
  );
}

export function RoleCreatePage() {
  const navigate = useNavigate();
  const createRole = useCreateRole();
  const verifyShortName = useVerifyRoleShortName();
  // status: 'idle' | 'checking' | 'available' | 'taken' | 'error'; value is the
  // short name that status refers to — any edit afterwards invalidates it.
  const [shortNameCheck, setShortNameCheck] = useState({ status: 'idle', value: '' });

  const { control, handleSubmit, watch, setValue } = useForm({
    resolver: zodResolver(roleCreateSchema),
    defaultValues: roleCreateDefaults,
  });

  const shortNameValue = watch('shortName');
  const roleName = String(watch('roleName') ?? '').trim();
  const userLimit = String(watch('userLimit') ?? '').trim();
  const permissionRole = watch('permissionRole');
  // The backend stores and checks short names trimmed and lower-case ("CFO " → "cfo"),
  // so the check result is compared against the same normalised value.
  const normalizedShortName = (shortNameValue || '').trim().toLowerCase();
  const shortNameVerified =
    shortNameCheck.value === normalizedShortName && Boolean(normalizedShortName) && shortNameCheck.status === 'available';

  const handleVerifyShortName = async () => {
    const value = normalizedShortName;
    if (!value) return;
    setShortNameCheck({ status: 'checking', value });
    try {
      const available = await verifyShortName.mutateAsync(value);
      setShortNameCheck({ status: available ? 'available' : 'taken', value });
    } catch {
      setShortNameCheck({ status: 'error', value });
    }
  };

  const onSubmit = async (values) => {
    await createRole.mutateAsync(values);
    navigate('/role-directory');
  };

  const steps = [
    { id: 'step-role', title: 'Role', hint: 'Name and short name', status: roleName.length >= 2 && shortNameVerified ? 'done' : 'todo' },
    { id: 'step-seats', title: 'Seats', hint: 'How many people', status: userLimit ? 'done' : 'todo' },
    { id: 'step-access', title: 'Access', hint: 'What they can do', status: permissionRole ? 'done' : 'todo' },
  ];
  const facts = [
    { label: 'Role', value: roleName },
    { label: 'Short name', value: normalizedShortName, mono: true },
    { label: 'Seats', value: userLimit },
    { label: 'Access', value: permissionRole ? PERMISSION_ROLE_LABEL[permissionRole] : '' },
  ];
  const note = shortNameVerified
    ? 'New roles show on the sign-up page straight away.'
    : 'Check the short name to turn Save on.';
  const cancel = () => navigate('/role-directory');

  return (
    <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
      <Breadcrumbs items={[{ label: 'Role Directory', onClick: cancel }, { label: 'New role' }]} />
      <PageHeader title="New role" subtitle="A job someone can hold in your organisation, and the access it gives them." />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 320px' }, gap: 3, alignItems: 'start' }}>
        <Stack spacing={2.5}>
          {createRole.isError ? (
            <Alert severity="error">Nothing was saved: {createRole.error?.message || 'the role could not be created.'}</Alert>
          ) : null}

          <FormStep
            id="step-role"
            step={1}
            total={3}
            title="Role"
            subtitle="What people call it, and a short name that starts their username — hr gives hr@apag."
            status={steps[0].status}
          >
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 7 }}>
                <RhfTextField name="roleName" control={control} label="Role name" placeholder="e.g. HR Manager" required />
              </Grid>
              <Grid size={{ xs: 12, md: 5 }}>
                <ShortNameField
                  control={control}
                  placeholder="e.g. hr"
                  check={shortNameCheck}
                  normalized={normalizedShortName}
                  onInput={(raw) => {
                    setValue('shortName', raw.toLowerCase(), { shouldValidate: true });
                    setShortNameCheck({ status: 'idle', value: '' });
                  }}
                  onCheck={handleVerifyShortName}
                  idleHint="Must be unused by any other role."
                  takenHint={`“${normalizedShortName}” is already used by another role.`}
                />
              </Grid>
            </Grid>
          </FormStep>

          <FormStep
            id="step-seats"
            step={2}
            total={3}
            title="Seats"
            subtitle="How many people can hold this role at the same time."
            status={steps[1].status}
          >
            <Controller
              name="userLimit"
              control={control}
              render={({ field, fieldState }) => (
                <SeatStepper value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
              )}
            />
          </FormStep>

          <FormStep
            id="step-access"
            step={3}
            total={3}
            title="Access"
            subtitle="What a person in this role can see and do after signing in."
            status={steps[2].status}
          >
            <Controller
              name="permissionRole"
              control={control}
              render={({ field, fieldState }) => (
                <AccessPicker value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
              )}
            />
          </FormStep>

          {/* Narrow screens: the rail is hidden, so Save sticks to the bottom instead. */}
          <Card
            sx={{
              position: 'sticky',
              bottom: { xs: 8, sm: 16 },
              zIndex: 2,
              px: { xs: 1.5, md: 3 },
              py: 1.25,
              display: { xs: 'flex', lg: 'none' },
              gap: 1.5,
              alignItems: 'center',
              boxShadow: 'var(--shadow)',
            }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0, display: { xs: 'none', sm: 'block' } }}>
              {note}
            </Typography>
            <Button color="inherit" onClick={cancel} sx={{ ml: { xs: 'auto', sm: 0 } }} disabled={createRole.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={createRole.isPending || !shortNameVerified}>
              {createRole.isPending ? 'Saving…' : 'Create role'}
            </Button>
          </Card>
        </Stack>

        <Box sx={{ display: { xs: 'none', lg: 'block' }, position: 'sticky', top: 76 }}>
          <SaveRail
            steps={steps}
            facts={facts}
            saving={createRole.isPending}
            saveLabel="Create role"
            saveDisabled={!shortNameVerified}
            onCancel={cancel}
            note={note}
          />
        </Box>
      </Box>
    </Box>
  );
}
