import { Autocomplete, Box, TextField, Typography } from '@mui/material';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/**
 * A text field that suggests values from a master list but still takes typed
 * text — for import rows, where the saved value is the name / code the file
 * holds and the server matches it. Options: { value, label? } (label is the
 * grey second line).
 */
export function SuggestField({ label, value, onChange, options = [], helperText, loading, required, error, maxOptions = 80 }) {
  const selected = options.find((o) => same(o.value, value)) || null;
  return (
    <Autocomplete
      freeSolo
      options={options}
      loading={loading}
      value={selected}
      inputValue={value ?? ''}
      onInputChange={(_, v, reason) => {
        // 'reset' re-sends the chosen option's text — the same value, so skip it.
        if (reason !== 'reset' || !same(v, value)) onChange(v);
      }}
      onChange={(_, v) => onChange(typeof v === 'string' ? v : v?.value ?? '')}
      getOptionLabel={(o) => (typeof o === 'string' ? o : o.value)}
      isOptionEqualToValue={(o, v) => same(o.value, v.value)}
      filterOptions={(opts, { inputValue }) => {
        const q = inputValue.trim().toLowerCase();
        // The current value shows the whole list on open; typing narrows it.
        const hit = q && !opts.some((o) => same(o.value, q))
          ? opts.filter((o) => o.value.toLowerCase().includes(q) || (o.label || '').toLowerCase().includes(q))
          : opts;
        return hit.slice(0, maxOptions);
      }}
      renderOption={(props, o) => {
        const { key, ...rest } = props;
        return (
          <li key={key} {...rest}>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {o.value}
              </Typography>
              {o.label ? (
                <Typography variant="caption" color="text.secondary">
                  {o.label}
                </Typography>
              ) : null}
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          size="small"
          label={label}
          required={required}
          error={error}
          helperText={helperText || ' '}
          slotProps={{ inputLabel: { shrink: true }, formHelperText: { sx: { mx: 0.5 } } }}
        />
      )}
    />
  );
}
