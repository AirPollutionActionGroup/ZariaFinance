import { Box, Button, FormControlLabel, Grid, MenuItem, Stack, Switch, TextField, Typography, useTheme } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Controller, useController, useWatch } from 'react-hook-form';
import { RhfSelect, RhfTextField } from '../../../shared/components/index.js';
import { useAllReleaseCriterionTypes } from '../../masters/hooks/useReleaseCriterionTypes.js';
import { REPEAT_REMINDERS, TRIGGER_BASES, criterionFormOf, emptyCriterion } from '../mappers/disbursementMapper.js';

/** What a criterion row holds for its type; cleared when the type changes. */
const CLEARED_FIELDS = [
  'releaseDate',
  'milestoneName',
  'verificationRoleId',
  'targetDate',
  'utilisationPercent',
  'triggerBasis',
  'description',
  'met',
  'hasReminder',
];

/**
 * The criterion type dropdown. Types come from Masters → Release criteria: the active
 * ones in their order, plus this row's own type if it was deactivated since. Picking
 * one also stores its name, form and reminder flag on the row (for the chip and checks),
 * and clears what was typed for the previous type, so no stale milestone, date or %
 * is kept or saved.
 */
function CriterionTypeSelect({ control, path }) {
  const { data: types = [] } = useAllReleaseCriterionTypes();
  const { field, fieldState } = useController({ control, name: `${path}.criterionType` });
  const label = useController({ control, name: `${path}.criterionLabel` }).field;
  const form = useController({ control, name: `${path}.criterionForm` }).field;
  const needsReminder = useController({ control, name: `${path}.criterionNeedsReminder` }).field;
  // Every typed field, each reset on its own (setting the whole row object at once
  // leaves this select showing its old value).
  const blank = emptyCriterion();
  const resets = [
    ...CLEARED_FIELDS.map((k) => [`${path}.${k}`, blank[k]]),
    ...Object.entries(blank.reminder).map(([k, v]) => [`${path}.reminder.${k}`, v]),
  ];
  // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed list, same order every render
  const clearers = resets.map(([name, v]) => [useController({ control, name }).field, v]);

  const options = types.filter((t) => t.status === 'ACTIVE' || t.code === field.value);
  if (field.value && !options.some((t) => t.code === field.value)) {
    options.push({ code: field.value, name: label.value || field.value });
  }
  const nameOf = (code) => options.find((t) => t.code === code)?.name || label.value || code;

  return (
    <TextField
      select
      fullWidth
      size="small"
      value={field.value ?? ''}
      inputRef={field.ref}
      onBlur={field.onBlur}
      onChange={(e) => {
        if (e.target.value === field.value) return;
        const type = types.find((t) => t.code === e.target.value);
        clearers.forEach(([f, v]) => f.onChange(v));
        field.onChange(e.target.value);
        label.onChange(type?.name || '');
        form.onChange(type?.form || '');
        needsReminder.onChange(Boolean(type?.needsReminder));
      }}
      error={Boolean(fieldState.error)}
      helperText={fieldState.error?.message || ' '}
      slotProps={{
        select: {
          displayEmpty: true,
          SelectDisplayProps: { 'aria-label': 'Release criterion type' },
          renderValue: (selected) =>
            selected ? (
              nameOf(selected)
            ) : (
              <Typography component="span" sx={{ color: 'text.secondary', fontWeight: 400, fontSize: 14 }}>
                Select criterion type…
              </Typography>
            ),
        },
      }}
    >
      {options.map((t) => (
        <MenuItem key={t.code} value={t.code}>
          {t.name}
          {t.status === 'INACTIVE' ? ' (inactive)' : ''}
        </MenuItem>
      ))}
    </TextField>
  );
}

/**
 * Single Criterion Box component matching the exact prototype HTML/UI spec.
 *
 * verificationRoleOptions / responsibleRoleOptions are the "who": designations
 * (org-level roles first), fetched by the parent form via useRoleDesignations()
 * and managed from Master Configuration → Designation.
 */
export function CriterionFields({
  control,
  path,
  index,
  onRemove,
  canRemove = true,
  verificationRoleOptions = [],
  responsibleRoleOptions = [],
}) {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === 'dark';
  const criterionType = useWatch({ control, name: `${path}.criterionType` });
  const hasReminder = useWatch({ control, name: `${path}.hasReminder` });
  const storedForm = useWatch({ control, name: `${path}.criterionForm` });
  const humanActioned = Boolean(useWatch({ control, name: `${path}.criterionNeedsReminder` }));
  // Which extra fields to show: the type's form (Masters → Release criteria).
  const criterionForm = criterionType ? criterionFormOf({ criterionType, criterionForm: storedForm }) : '';
  const numStr = String(index + 1).padStart(2, '0');

  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        p: 2,
        bgcolor: isDarkMode ? 'action.hover' : '#fdfdfb',
        mb: 1.5,
      }}
    >
      {/* Criterion Header Row */}
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, mb: criterionType ? 1.5 : 0 }}>
        <Typography
          variant="caption"
          sx={{
            fontFamily: 'monospace',
            fontWeight: 700,
            fontSize: 13,
            color: 'text.secondary',
            minWidth: 20,
          }}
        >
          {numStr}
        </Typography>
        {/* The select keeps a blank helper line for errors; hide it unless there is one,
            so an untyped criterion is a single tidy row. */}
        <Box sx={{ flexGrow: 1, maxWidth: 340, '& .MuiFormHelperText-root:not(.Mui-error)': { display: 'none' } }}>
          <CriterionTypeSelect control={control} path={path} />
        </Box>

        {canRemove ? (
          <Button
            type="button"
            onClick={onRemove}
            sx={{
              ml: 'auto',
              color: '#B4441B',
              fontWeight: 600,
              fontSize: 13,
              textTransform: 'none',
              minWidth: 'auto',
              p: 0,
              '&:hover': { bgcolor: 'transparent', textDecoration: 'underline' },
            }}
          >
            Remove
          </Button>
        ) : null}
      </Stack>

      {/* Dynamic Fields Grid */}
      <Grid container spacing={1.5} sx={{ alignItems: 'flex-start' }}>
        {criterionForm === 'DATE' ? (
          <Grid size={{ xs: 12, sm: 6 }}>
            <RhfTextField
              name={`${path}.releaseDate`}
              control={control}
              label="Release date"
              required
              type="date"
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Grid>
        ) : null}

        {criterionForm === 'MILESTONE' ? (
          <>
            <Grid size={{ xs: 12, sm: 6 }}>
              <RhfTextField
                name={`${path}.milestoneName`}
                control={control}
                label="Milestone name"
                placeholder="e.g. Teacher training completed"
                required
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <RhfSelect
                name={`${path}.verificationRoleId`}
                control={control}
                label="Verification sign-off role"
                required
                options={verificationRoleOptions}
                helperText={verificationRoleOptions.length ? undefined : 'No roles yet: add a designation in Masters → Designation'}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <RhfTextField
                name={`${path}.targetDate`}
                control={control}
                label="Target date (Optional)"
                type="date"
                slotProps={{ inputLabel: { shrink: true } }}
                helperText="Optional — some milestones are event-driven"
              />
            </Grid>
          </>
        ) : null}

        {criterionForm === 'THRESHOLD' ? (
          <>
            <Grid size={{ xs: 6, sm: 4 }}>
              <RhfTextField
                name={`${path}.utilisationPercent`}
                control={control}
                label="Utilisation %"
                required
                type="number"
                placeholder="80"
                slotProps={{ htmlInput: { min: 1, max: 100, step: '0.01' } }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <RhfSelect
                name={`${path}.triggerBasis`}
                control={control}
                label="Trigger basis"
                required
                options={TRIGGER_BASES}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <RhfTextField name={`${path}.description`} control={control} label="Description (Optional)" />
            </Grid>
          </>
        ) : null}

        {criterionForm === 'DESCRIPTION' ? (
          <Grid size={{ xs: 12 }}>
            <RhfTextField
              name={`${path}.description`}
              control={control}
              label="Description"
              placeholder="Describe the release condition…"
              required
            />
          </Grid>
        ) : null}

        {humanActioned ? (
          <Grid size={{ xs: 12 }}>
            <Controller
              name={`${path}.hasReminder`}
              control={control}
              render={({ field }) => (
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean(field.value)}
                      onChange={(e) => field.onChange(e.target.checked)}
                    />
                  }
                  label="Remind someone about this"
                />
              )}
            />
          </Grid>
        ) : null}

        {humanActioned && hasReminder ? (
          <Grid size={{ xs: 12 }}>
            <Box
              sx={{
                mt: 1.5,
                p: 2,
                borderRadius: 2,
                border: '1px dashed',
                borderColor: isDarkMode ? 'divider' : '#cfcfc7',
                bgcolor: isDarkMode ? 'background.paper' : '#fbfbf7',
              }}
            >
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                  Reminder & escalation
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11.5 }}>
                  runs against the release date
                </Typography>
              </Stack>

              <Grid container spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <RhfSelect
                    name={`${path}.reminder.responsibleRoleId`}
                    control={control}
                    label="Responsible role"
                    required
                    options={responsibleRoleOptions}
                    helperText={responsibleRoleOptions.length ? undefined : 'No roles yet: add a designation in Masters → Designation'}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <RhfTextField
                    name={`${path}.reminder.reminderLeadDays`}
                    control={control}
                    label="Reminder lead time"
                    required
                    type="number"
                    placeholder="7"
                    helperText="Days before the release date."
                    slotProps={{ htmlInput: { min: 0, max: 365 } }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <RhfSelect
                    name={`${path}.reminder.repeatReminder`}
                    control={control}
                    label="Repeat reminder"
                    options={REPEAT_REMINDERS}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="caption" sx={{ fontWeight: 600, display: 'block', mb: 0.5 }}>
                    Escalate to deputy
                  </Typography>
                  <Controller
                    name={`${path}.reminder.escalateToDeputy`}
                    control={control}
                    render={({ field }) => (
                      <FormControlLabel
                        control={
                          <Switch
                            checked={field.value !== false}
                            onChange={(e) => field.onChange(e.target.checked)}
                          />
                        }
                        label={
                          <Typography variant="caption" sx={{ fontWeight: 600 }}>
                            {field.value !== false ? 'On — deputy is notified only' : 'Off'}
                          </Typography>
                        }
                      />
                    )}
                  />
                </Grid>
              </Grid>

              <Box
                sx={{
                  mt: 1.5,
                  p: 1.2,
                  px: 1.5,
                  borderRadius: 1.5,
                  bgcolor: '#FBF6C4',
                  border: '1px solid #ece2a3',
                  fontSize: 12,
                  color: '#5f5713',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                Set a lead time to preview when reminders begin.
              </Box>
            </Box>
          </Grid>
        ) : null}
      </Grid>
    </Box>
  );
}
