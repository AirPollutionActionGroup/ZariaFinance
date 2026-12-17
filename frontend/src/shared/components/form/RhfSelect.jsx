import { Controller } from 'react-hook-form';
import { MenuItem, TextField } from '@mui/material';

/**
 * React Hook Form ↔ MUI Select binding.
 * options: [{ value, label }]
 */
export function RhfSelect({ name, control, label, options, required = false, helperText, ...rest }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field: { ref, ...field }, fieldState }) => (
        <TextField
          {...field}
          {...rest}
          inputRef={ref}
          value={field.value ?? ''}
          select
          label={label}
          required={required}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message || helperText || ' '}
          fullWidth
        >
          {options.map((option) => (
            <MenuItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      )}
    />
  );
}
