import { Box, Card, Tooltip, Typography } from '@mui/material';

/**
 * A row of headline numbers in one card, split by thin dividers — e.g. the
 * counts above a list page. stats: [{ label, value, note?, color?, onClick?, hint? }].
 * A stat with onClick is a button (hover, focus, Enter/Space) — e.g. to open
 * the tab that explains the number; `hint` is its tooltip.
 * `footer` renders under the numbers (e.g. a progress bar).
 */
export function StatStrip({ stats, footer = null, sx }) {
  return (
    <Card sx={sx}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: `repeat(${stats.length}, 1fr)` },
          '& > *': { px: 2.5, py: 1.5 },
          '& > *:not(:last-child)': { borderRight: { md: '1px solid' }, borderColor: { md: 'divider' } },
        }}
      >
        {stats.map((s) => {
          const body = (
            <>
              <Typography
                sx={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'text.secondary',
                }}
              >
                {s.label}
                {s.onClick ? (
                  <Box component="span" className="stat-go" sx={{ ml: 0.5, opacity: 0, transition: 'opacity .15s' }} aria-hidden>
                    →
                  </Box>
                ) : null}
              </Typography>
              <Typography sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.35, color: s.color || 'text.primary' }}>
                {s.value}
              </Typography>
              {s.note ? (
                <Typography variant="caption" color="text.secondary">
                  {s.note}
                </Typography>
              ) : null}
            </>
          );
          if (!s.onClick) return <Box key={s.label}>{body}</Box>;
          return (
            <Tooltip key={s.label} title={s.hint || ''} disableHoverListener={!s.hint} describeChild>
              <Box
                role="button"
                tabIndex={0}
                onClick={s.onClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    s.onClick();
                  }
                }}
                sx={{
                  cursor: 'pointer',
                  transition: 'background-color .15s',
                  '&:hover, &:focus-visible': { bgcolor: 'var(--card2)', '& .stat-go': { opacity: 1 } },
                  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
                }}
              >
                {body}
              </Box>
            </Tooltip>
          );
        })}
      </Box>
      {footer}
    </Card>
  );
}
