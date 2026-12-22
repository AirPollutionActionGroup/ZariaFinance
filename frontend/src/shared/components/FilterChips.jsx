import { Box, ButtonBase, Stack } from '@mui/material';
import { alpha } from '@mui/material/styles';

/**
 * A row of filter pills with counts, e.g. All 12 · Pending 3 · Approved 8.
 * options: [{ value, label, count? }]. The chosen pill is filled with ink.
 */
export function FilterChips({ options, value, onChange, ariaLabel = 'Filter' }) {
  return (
    <Stack direction="row" role="radiogroup" aria-label={ariaLabel} sx={{ gap: 0.75, flexWrap: 'wrap' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <ButtonBase
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            sx={{
              height: 34,
              px: 1.5,
              gap: 0.75,
              borderRadius: 999,
              border: '1px solid',
              borderColor: on ? 'text.primary' : 'divider',
              bgcolor: on ? 'text.primary' : 'background.paper',
              color: on ? 'background.paper' : 'text.primary',
              fontSize: 13,
              fontWeight: 600,
              transition: 'background-color .15s, border-color .15s',
              '&:hover': { borderColor: 'text.primary' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            {o.label}
            {o.count != null ? (
              <Box
                component="span"
                sx={{
                  minWidth: 20,
                  px: 0.75,
                  borderRadius: 999,
                  fontSize: 11.5,
                  lineHeight: '18px',
                  fontVariantNumeric: 'tabular-nums',
                  bgcolor: (t) => (on ? alpha(t.palette.background.paper, 0.2) : alpha(t.palette.text.primary, 0.07)),
                }}
              >
                {o.count}
              </Box>
            ) : null}
          </ButtonBase>
        );
      })}
    </Stack>
  );
}
