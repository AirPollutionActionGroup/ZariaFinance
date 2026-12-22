import { Avatar, Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';

const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

/** A list cell: initials avatar, a bold name and a quieter second line. */
export function IdentityCell({ name, secondary, square = false }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
      <Avatar
        variant={square ? 'rounded' : 'circular'}
        sx={{
          width: 34,
          height: 34,
          fontSize: 13,
          fontWeight: 700,
          bgcolor: (t) => alpha(t.palette.text.primary, 0.08),
          color: 'text.primary',
          flexShrink: 0,
        }}
      >
        {initials(name)}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>
          {name || '—'}
        </Typography>
        {secondary ? (
          <Typography noWrap component="div" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {secondary}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}
