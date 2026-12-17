import { Box, Button, Grid, IconButton, InputAdornment, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useEffect, useRef, useState } from 'react';
import { Controller, useController, useFieldArray, useFormState, useWatch } from 'react-hook-form';
import { RhfMultiSelect, RhfSelect, RhfTextField } from '../../../shared/components/index.js';
import { UTILISATION_RULE_TYPES } from '../constants.js';
import { useBudgetCategories } from '../../masters/hooks/useBudgetCategories.js';
import { useFinancialYears } from '../../financial-year/hooks/useFinancialYears.js';
import { formatInrExact } from '../../../lib/format/currency.js';

const percentSlotProps = {
  htmlInput: { min: 0, max: 100, step: '0.01' },
  input: { endAdornment: <InputAdornment position="end">%</InputAdornment> },
};

/** A limit outside 0–100 is shown as an error while typing, not only on save. */
const RANGE_MESSAGE = 'Must be between 0 and 100';
const outOfRange = (v) => v !== '' && v != null && Number.isFinite(Number(v)) && (Number(v) < 0 || Number(v) > 100);

/** Form key for one year's limit on a budget line. Prefixed so react-hook-form doesn't read the id as an array index. */
const yearLimitKey = (financialYearId) => `fy${financialYearId}`;

/** White input boxes on the tinted panel; the helper-text line stays transparent. */
const inputOnCard = { '& .MuiInputBase-root': { bgcolor: 'var(--card)' } };

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Card frame shared by every rule type: numbered header with the rule's name, a summary and remove. */
function RuleCard({ index, title, summary, onRemove, children }) {
  return (
    <Box sx={{ border: '1px solid var(--line)', borderRadius: 2, bgcolor: 'var(--card)', overflow: 'hidden' }}>
      <Stack
        direction="row"
        spacing={1.25}
        sx={{ alignItems: 'center', px: 2, py: 1, bgcolor: 'var(--card2)', borderBottom: '1px solid var(--line)' }}
      >
        <Box
          sx={{
            width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
            display: 'grid', placeItems: 'center',
            fontSize: 12, fontWeight: 700, bgcolor: 'var(--ink)', color: 'var(--card)',
          }}
        >
          {index + 1}
        </Box>
        <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1, minWidth: 0 }} noWrap>
          {title}
        </Typography>
        {summary ? (
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', whiteSpace: 'nowrap' }}>{summary}</Typography>
        ) : null}
        <Tooltip title="Remove rule">
          <IconButton size="small" aria-label={`Remove rule ${index + 1}`} onClick={onRemove} sx={{ mr: -0.75 }}>
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      <Box sx={{ px: 2, pt: 2, pb: 0.25 }}>{children}</Box>
    </Box>
  );
}

/**
 * Rule type. Changing it clears what was entered for the previous type (name, limit,
 * description, years and budget lines), so no old value is kept or saved.
 */
function RuleTypeSelect({ control, path }) {
  const { field, fieldState } = useController({ control, name: `${path}.ruleType` });
  const otherRuleType = useController({ control, name: `${path}.otherRuleType` }).field;
  const limitPercentage = useController({ control, name: `${path}.limitPercentage` }).field;
  const description = useController({ control, name: `${path}.description` }).field;
  const financialYearIds = useController({ control, name: `${path}.financialYearIds` }).field;
  const budgetLines = useController({ control, name: `${path}.budgetLines` }).field;
  return (
    <TextField
      select
      fullWidth
      required
      label="Rule type"
      value={field.value ?? ''}
      inputRef={field.ref}
      onBlur={field.onBlur}
      onChange={(e) => {
        if (e.target.value === field.value) return;
        otherRuleType.onChange('');
        limitPercentage.onChange('');
        description.onChange('');
        financialYearIds.onChange([]);
        budgetLines.onChange([]);
        field.onChange(e.target.value);
      }}
      error={Boolean(fieldState.error)}
      helperText={fieldState.error?.message || ' '}
    >
      {UTILISATION_RULE_TYPES.map((t) => (
        <MenuItem key={t.value} value={t.value}>
          {t.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** The single Limit % of an Admin / Overhead or Other rule. */
function LimitField({ control, path }) {
  return (
    <Controller
      name={`${path}.limitPercentage`}
      control={control}
      render={({ field: { ref, ...field }, fieldState }) => {
        const bad = outOfRange(field.value);
        return (
          <TextField
            {...field}
            inputRef={ref}
            value={field.value ?? ''}
            label="Limit"
            required
            type="number"
            placeholder="e.g. 10"
            slotProps={percentSlotProps}
            error={Boolean(fieldState.error) || bad}
            helperText={fieldState.error?.message || (bad ? RANGE_MESSAGE : ' ')}
            fullWidth
          />
        );
      }}
    />
  );
}

function DescriptionField({ control, path }) {
  return (
    <RhfTextField
      name={`${path}.description`}
      control={control}
      label="Description (optional)"
      placeholder="Anything the team should know about this limit"
    />
  );
}

/**
 * One year's limit on a budget line, as a % and as an amount. The % is what is stored;
 * the amount is that share of the total committed. Typing an amount sets the % from it.
 */
function YearLimit({ control, name, fy, base }) {
  // While the amount box is being typed in, show what was typed rather than the
  // amount re-derived from the rounded %.
  const [draftAmount, setDraftAmount] = useState(null);
  const errorSx = { '& .MuiFormHelperText-root': { mx: 0 } };
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const pct = field.value === '' || field.value == null ? null : Number(field.value);
        const bad = outOfRange(field.value);
        const derived = base && pct != null && Number.isFinite(pct) ? Math.round((base * pct) / 100) : '';
        return (
          <>
            <Typography
              sx={{ fontSize: 13, fontWeight: 600, pt: { xs: 0, sm: 0.9 }, mb: { xs: 0.5, sm: 0 }, whiteSpace: 'nowrap', gridColumn: { xs: '1 / -1', sm: 'auto' } }}
            >
              {fy.code}
            </Typography>
            <TextField
              value={field.value ?? ''}
              onChange={(e) => field.onChange(e.target.value)}
              onBlur={field.onBlur}
              inputRef={field.ref}
              size="small"
              type="number"
              placeholder="e.g. 10"
              error={Boolean(fieldState.error) || bad}
              helperText={fieldState.error?.message || (bad ? RANGE_MESSAGE : ' ')}
              slotProps={{
                ...percentSlotProps,
                htmlInput: { ...percentSlotProps.htmlInput, 'aria-label': `${fy.code} limit %` },
              }}
              sx={{ ...inputOnCard, ...errorSx }}
              fullWidth
            />
            <TextField
              value={draftAmount ?? derived}
              onChange={(e) => {
                const typed = e.target.value;
                setDraftAmount(typed);
                field.onChange(typed === '' || !base ? '' : String(Number(((Number(typed) / base) * 100).toFixed(2))));
              }}
              onBlur={() => setDraftAmount(null)}
              disabled={!base}
              size="small"
              type="number"
              placeholder={base ? 'e.g. 50000' : 'Set total first'}
              helperText=" "
              slotProps={{
                htmlInput: { min: 0, max: base || undefined, step: '1', 'aria-label': `${fy.code} amount` },
                input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
              }}
              sx={{ ...inputOnCard, ...errorSx }}
              fullWidth
            />
          </>
        );
      }}
    />
  );
}

/**
 * Live total of every line's limit in every picked year. They all share the one commitment,
 * so together they may not pass 100% (the form and the server refuse to save more).
 * Each year's part is listed underneath.
 */
function OverallTotal({ years, lines, base }) {
  const yearTotal = (fy) =>
    Number(lines.reduce((sum, l) => sum + (Number(l?.limits?.[yearLimitKey(fy.id)]) || 0), 0).toFixed(2));
  const parts = years.map((fy) => ({ fy, total: yearTotal(fy) }));
  const total = Number(parts.reduce((sum, p) => sum + p.total, 0).toFixed(2));
  const over = total > 100;
  const full = total === 100;
  const amount = (pct) => (base ? formatInrExact(Math.round((base * pct) / 100)) : null);
  const tone = over
    ? { bgcolor: 'var(--err-bg)', color: 'var(--err)', borderColor: 'var(--err)' }
    : { bgcolor: 'var(--card)', color: 'text.primary', borderColor: 'var(--line)' };
  return (
    <Box role="status" aria-label={`Total across all years ${total}%`} sx={{ border: '1px solid', borderRadius: 1.5, px: 1.25, py: 0.75, mb: 1.25, ...tone }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 1 }}>
        <Typography sx={{ fontSize: 12, fontWeight: 600 }}>Total across all years</Typography>
        <Typography sx={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
          {total}%
          {base ? (
            <Box component="span" sx={{ fontWeight: 400, color: over ? 'inherit' : 'text.secondary' }}>
              {' '}· {amount(total)} of {formatInrExact(base)}
            </Box>
          ) : null}
        </Typography>
      </Stack>
      <Box sx={{ mt: 0.5, height: 4, borderRadius: 2, bgcolor: 'var(--card2)', overflow: 'hidden' }}>
        <Box sx={{ height: '100%', width: `${Math.min(total, 100)}%`, bgcolor: over ? 'var(--err)' : full ? 'var(--ok)' : 'var(--warn)' }} />
      </Box>
      <Stack direction="row" sx={{ justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 2, rowGap: 0.25, mt: 0.5 }}>
        <Typography sx={{ fontSize: 11.5, color: over ? 'inherit' : 'text.secondary' }}>
          {over ? `${Number((total - 100).toFixed(2))}% over — all years together must not cross 100%` : full ? 'Fully allocated' : `${Number((100 - total).toFixed(2))}% left`}
        </Typography>
        {parts.length > 1 ? (
          <Typography sx={{ fontSize: 11.5, color: over ? 'inherit' : 'text.secondary' }}>
            {parts.map((p) => `${p.fy.code} ${p.total}%`).join(' · ')}
          </Typography>
        ) : null}
      </Stack>
    </Box>
  );
}

/**
 * "Budget Line" rule: one or more financial years, then one or more budget lines, each with
 * a limit per picked year shown as % and amount (e.g. Personnel — FY 2025-26 50% · ₹56,259).
 */
function BudgetLineFields({ control, path }) {
  const { data: financialYears = [] } = useFinancialYears();
  const yearOptions = financialYears.map((fy) => ({
    value: String(fy.id),
    label: fy.current ? `${fy.code} (current)` : fy.code,
  }));
  const lines = useFieldArray({ control, name: `${path}.budgetLines` });
  const { data: categories = [] } = useBudgetCategories('');
  const picked = useWatch({ control, name: `${path}.budgetLines` }) || [];
  const pickedYearIds = useWatch({ control, name: `${path}.financialYearIds` }) || [];
  const totalAmount = useWatch({ control, name: 'totalAmount' });
  const base = Number(totalAmount) > 0 ? Number(totalAmount) : 0;
  // Picked years in calendar order, whatever order they were chosen in.
  const years = financialYears.filter((fy) => pickedYearIds.includes(String(fy.id)));
  const { errors } = useFormState({ control, name: `${path}.budgetLines` });
  const linesError = `${path}.budgetLines`.split('.').reduce((e, key) => e?.[key], errors);
  const linesMessage = linesError?.message || linesError?.root?.message;

  // Start with one empty line to fill in.
  // (The ref stops React's dev double-run of effects from adding two.)
  const { fields, append } = lines;
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    if (fields.length === 0) append({ budgetCategoryId: '', limits: {} }, { shouldFocus: false });
  }, [fields.length, append]);

  // Lines come from Masters → Budget categories: the active ones, plus a saved line that has
  // since been deactivated. A line already used in another row of this rule is left out.
  const allLines = categories
    .filter((c) => c.status === 'ACTIVE' || picked.some((p) => p?.budgetCategoryId === String(c.id)))
    .map((c) => ({ value: String(c.id), label: c.name }));
  picked.forEach((p) => {
    if (p?.budgetCategoryId && p.budgetCategoryName && !allLines.some((o) => o.value === p.budgetCategoryId)) {
      allLines.push({ value: p.budgetCategoryId, label: p.budgetCategoryName });
    }
  });
  const optionsFor = (i) =>
    allLines.filter((o) => !picked.some((p, j) => j !== i && p?.budgetCategoryId === o.value));

  // Phones: the year name on its own line, its % and amount side by side below.
  const yearGrid = {
    display: 'grid',
    columnGap: 1.5,
    alignItems: 'start',
    gridTemplateColumns: { xs: 'minmax(0, 1fr) minmax(0, 1.3fr)', sm: '84px minmax(0, 1fr) minmax(0, 1.3fr)' },
  };
  const headSx = { fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary' };

  return (
    <>
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 12, sm: 5 }}>
          <RuleTypeSelect control={control} path={path} />
        </Grid>
        <Grid size={{ xs: 12, sm: 7 }}>
          <RhfMultiSelect
            name={`${path}.financialYearIds`}
            control={control}
            label="Financial years"
            required
            options={yearOptions}
            helperText="A limit per year — all years share the one commitment"
          />
        </Grid>
      </Grid>

      <Box sx={{ border: '1px solid var(--line)', borderRadius: 1.5, bgcolor: 'var(--card2)', p: 1.5, pb: 1, mb: 2 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', mb: 1.5 }}>
          <Typography sx={headSx}>Limits by budget line</Typography>
          <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
            {base ? <>All lines and years share <strong>{formatInrExact(base)}</strong> committed</> : 'Enter the total amount committed to see amounts'}
          </Typography>
        </Stack>

        {years.length === 0 ? (
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.5 }}>
            Pick the financial years above — a limit appears for each year.
          </Typography>
        ) : null}

        {lines.fields.map((f, i) => (
          <Box key={f.id} sx={{ bgcolor: 'var(--card)', border: '1px solid var(--line)', borderRadius: 1.5, p: 1.5, pb: 0.5, mb: 1.25 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Box sx={{ flex: 1, maxWidth: { sm: 340 } }}>
                <RhfSelect
                  name={`${path}.budgetLines.${i}.budgetCategoryId`}
                  control={control}
                  label={`Budget line ${i + 1}`}
                  required
                  size="small"
                  options={optionsFor(i)}
                />
              </Box>
              <Box sx={{ flex: { sm: 1 } }} />
              <Tooltip title="Remove budget line">
                <span>
                  <IconButton
                    size="small"
                    aria-label={`Remove budget line ${i + 1}`}
                    onClick={() => lines.remove(i)}
                    disabled={lines.fields.length === 1}
                    sx={{ mt: 0.5 }}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>

            {years.length ? (
              <Box sx={yearGrid}>
                <Typography sx={{ ...headSx, display: { xs: 'none', sm: 'block' } }}>Year</Typography>
                <Typography sx={headSx}>Limit %</Typography>
                <Typography sx={{ ...headSx, mb: 0.75 }}>Amount</Typography>
                {years.map((fy) => (
                  <YearLimit
                    key={fy.id}
                    control={control}
                    name={`${path}.budgetLines.${i}.limits.${yearLimitKey(fy.id)}`}
                    fy={fy}
                    base={base}
                  />
                ))}
              </Box>
            ) : null}
          </Box>
        ))}

        {years.length ? <OverallTotal years={years} lines={picked} base={base} /> : null}

        {linesMessage ? (
          <Typography color="error" sx={{ fontSize: 12, mb: 1 }}>{linesMessage}</Typography>
        ) : null}
        <Button
          size="small"
          startIcon={<AddIcon />}
          onClick={() => lines.append({ budgetCategoryId: '', limits: {} })}
          disabled={allLines.length > 0 && picked.length >= allLines.length}
        >
          Add budget line
        </Button>
      </Box>

      <DescriptionField control={control} path={path} />
    </>
  );
}

/** Fields for Admin / Overhead, Not applicable and Other (custom) rules. */
function SimpleRuleFields({ control, path, ruleType }) {
  const isOther = ruleType === 'OTHER_CUSTOM';
  const showLimit = Boolean(UTILISATION_RULE_TYPES.find((t) => t.value === ruleType)?.requiresLimit);
  return (
    <Grid container spacing={1.5}>
      <Grid size={{ xs: 12, sm: isOther ? 4 : showLimit ? 8 : 12 }}>
        <RuleTypeSelect control={control} path={path} />
      </Grid>
      {isOther ? (
        <Grid size={{ xs: 12, sm: 4 }}>
          <RhfTextField
            name={`${path}.otherRuleType`}
            control={control}
            label="Rule name"
            placeholder="e.g. Travel cap"
            required
          />
        </Grid>
      ) : null}
      {showLimit ? (
        <Grid size={{ xs: 12, sm: 4 }}>
          <LimitField control={control} path={path} />
        </Grid>
      ) : null}
      <Grid size={{ xs: 12 }}>
        <DescriptionField control={control} path={path} />
      </Grid>
    </Grid>
  );
}

/** One utilisation rule, shown as a card; its fields depend on the rule type. */
export function UtilisationRuleRow({ control, path, index, onRemove }) {
  const rule = useWatch({ control, name: path }) || {};
  const ruleType = rule.ruleType;
  const typeLabel = UTILISATION_RULE_TYPES.find((t) => t.value === ruleType)?.label || 'New rule';

  let title = typeLabel;
  let summary;
  if (ruleType === 'BUDGET_LINE') {
    const lineCount = (rule.budgetLines || []).filter((l) => l?.budgetCategoryId).length;
    const yearCount = (rule.financialYearIds || []).length;
    summary = `${plural(lineCount, 'line')} · ${plural(yearCount, 'year')}`;
  } else if (ruleType === 'NOT_APPLICABLE') {
    summary = 'No limit';
  } else {
    if (ruleType === 'OTHER_CUSTOM' && rule.otherRuleType?.trim()) title = rule.otherRuleType.trim();
    summary = rule.limitPercentage !== '' && rule.limitPercentage != null ? `up to ${rule.limitPercentage}%` : 'Limit not set';
  }

  return (
    <RuleCard index={index} title={title} summary={summary} onRemove={onRemove}>
      {ruleType === 'BUDGET_LINE' ? (
        <BudgetLineFields control={control} path={path} />
      ) : (
        <SimpleRuleFields control={control} path={path} ruleType={ruleType} />
      )}
    </RuleCard>
  );
}
