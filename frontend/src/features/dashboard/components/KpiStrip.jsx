import { Box, ButtonBase, Card, Typography } from '@mui/material';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';

/**
 * The headline figures as one card split into equal cells (4 → 2 → 1 across).
 * Each cell: a tinted icon, label, value, a one-line hint; clickable when it has `onClick`.
 * kpi: { key, label, value, hint, icon: Component, color: css colour, bg: css colour, valueColor?, onClick? }
 */
export function KpiStrip({ kpis }) {
  return (
    <Card id="tour-kpis" sx={{ p: 0, overflow: 'hidden' }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: `repeat(${kpis.length}, minmax(0, 1fr))` },
          // thin rules between cells, whatever the column count
          gap: '1px',
          bgcolor: 'var(--line)',
        }}
      >
        {kpis.map((k) => {
          const Icon = k.icon;
          const clickable = Boolean(k.onClick);
          return (
            <ButtonBase
              key={k.key}
              disabled={!clickable}
              onClick={k.onClick || undefined}
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'flex-start',
                gap: 1.5,
                p: 2.25,
                textAlign: 'left',
                bgcolor: 'background.paper',
                position: 'relative',
                transition: 'background-color .15s',
                '&:hover': { bgcolor: 'var(--card2)' },
                '&:hover .kpi-go': { opacity: 1, transform: 'translateX(0)' },
                '&.Mui-disabled': { opacity: 1 },
              }}
            >
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 2,
                  flexShrink: 0,
                  display: 'grid',
                  placeItems: 'center',
                  color: k.color,
                  bgcolor: k.bg,
                }}
              >
                <Icon sx={{ fontSize: 20 }} />
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography sx={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'text.secondary' }}>
                  {k.label}
                </Typography>
                <Typography
                  sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, mt: 0.25, fontVariantNumeric: 'tabular-nums', color: k.valueColor || 'text.primary' }}
                >
                  {k.value}
                </Typography>
                <Typography noWrap sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>
                  {k.hint}
                </Typography>
              </Box>
              {clickable ? (
                <ChevronRightRoundedIcon
                  className="kpi-go"
                  sx={{ fontSize: 18, color: 'text.secondary', opacity: 0, transform: 'translateX(-4px)', transition: 'all .15s', position: 'absolute', top: 18, right: 12 }}
                />
              ) : null}
            </ButtonBase>
          );
        })}
      </Box>
    </Card>
  );
}
