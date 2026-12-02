import { Box, Stack, Typography } from '@mui/material';

/**
 * Standard page heading with optional eyebrow, subtitle, and action area.
 * `compact` — a smaller title and tighter spacing, for pages whose content should start high (the dashboard).
 */
export function PageHeader({ eyebrow = null, title, subtitle = null, actions = null, compact = false }) {
  return (
    <Stack
      direction={{ xs: 'column', md: 'row' }}
      gap={compact ? 1.5 : 2}
      sx={{ mb: compact ? 2.5 : 4, alignItems: { md: compact ? 'center' : 'flex-end' }, justifyContent: 'space-between' }}
    >
      <Box>
        {eyebrow ? (
          <Typography variant="overline" color="secondary.main" sx={{ display: 'block' }}>
            {eyebrow}
          </Typography>
        ) : null}
        <Typography
          variant={compact ? 'h4' : 'h3'}
          component="h1"
          sx={compact ? { fontSize: { xs: 26, md: 30 }, lineHeight: 1.15 } : undefined}
        >
          {title}
        </Typography>
        {subtitle ? (
          <Typography color="text.secondary" variant={compact ? 'body2' : 'body1'} sx={{ mt: compact ? 0.5 : 1 }}>
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {actions ? <Box sx={{ flexShrink: 0 }}>{actions}</Box> : null}
    </Stack>
  );
}
