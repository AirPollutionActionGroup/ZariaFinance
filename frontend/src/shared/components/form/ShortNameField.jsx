import { Box, Button, CircularProgress, InputAdornment } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { RhfTextField } from './RhfTextField.jsx';

/**
 * A short-name / code field with a "Check" button that asks the backend
 * whether the value is free. The page owns the check state; this only shows it.
 *
 * check:      { status: 'idle' | 'checking' | 'available' | 'taken' | 'error', value }
 * normalized: the value as the backend will store it — a check only counts
 *             while it was made for exactly this value.
 * onInput:    called with the raw typed text (the page cleans it and resets the check).
 */
export function ShortNameField({
  control,
  name = 'shortName',
  label = 'Short name',
  placeholder,
  check,
  normalized,
  onInput,
  onCheck,
  idleHint,
  takenHint,
}) {
  const status = check.value === normalized && normalized ? check.status : 'idle';
  const tone = { available: 'success.main', taken: 'error.main', error: 'error.main' }[status];
  const text =
    {
      checking: 'Checking…',
      available: `“${normalized}” is free.`,
      taken: takenHint,
      error: 'Could not check right now. Try again.',
    }[status] || idleHint;

  return (
    <RhfTextField
      name={name}
      control={control}
      label={label}
      placeholder={placeholder}
      required
      onChange={(e) => onInput(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onCheck();
        }
      }}
      helperText={
        <Box component="span" sx={{ color: tone, fontWeight: tone ? 600 : undefined }}>
          {text}
        </Box>
      }
      sx={
        status === 'available'
          ? { '& .MuiOutlinedInput-notchedOutline': { borderColor: 'success.main' } }
          : status === 'taken'
            ? { '& .MuiOutlinedInput-notchedOutline': { borderColor: 'error.main' } }
            : undefined
      }
      slotProps={{
        input: {
          endAdornment: (
            <InputAdornment position="end">
              {status === 'available' ? (
                <Box
                  component="span"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'success.main', fontSize: 13, fontWeight: 700 }}
                >
                  <CheckCircleRoundedIcon sx={{ fontSize: 18 }} /> Free
                </Box>
              ) : (
                <Button
                  size="small"
                  variant="outlined"
                  aria-label="Check short name"
                  onClick={onCheck}
                  disabled={!normalized || status === 'checking'}
                  sx={{ minWidth: 72, fontWeight: 700, borderRadius: 1.5, py: 0.25 }}
                >
                  {status === 'checking' ? <CircularProgress size={14} /> : 'Check'}
                </Button>
              )}
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
