import { Box, Button, ButtonBase, Card, Stack, Typography } from '@mui/material';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { useNavigate } from 'react-router-dom';
import { formatInr } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { receiptsDue } from '../services/dashboardService.js';

const MAX_ROWS = 5;
const OVERLINE = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' };

/** Whole rupees for the headline figures — paise only add noise there. */
const wholeInr = (v) => formatInr(Math.round(Number(v) || 0));

/**
 * Tranches still to be received: the overdue ones (expected date passed) and
 * those due in the next 30 days, from the Inflow Budget lines. A row opens its
 * inflow line.
 */
export function ReceiptsDueCard({ lines }) {
  const navigate = useNavigate();
  const { overdue, dueSoon, rows } = receiptsDue(lines, new Date(), 30);
  const shown = rows.slice(0, MAX_ROWS);
  const more = rows.length - shown.length;

  const summary = [
    { key: 'overdue', label: 'Overdue', value: overdue.amount, count: overdue.count, color: 'var(--err)' },
    { key: 'soon', label: 'Next 30 days', value: dueSoon.amount, count: dueSoon.count, color: 'var(--warn)' },
  ];

  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2.5 }}>
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" sx={{ fontSize: 17 }}>
            Receipts due
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>Tranches donors still owe — late first.</Typography>
        </Box>
        {rows.length ? (
          <Box
            sx={{
              flexShrink: 0,
              px: 1.25,
              py: 0.5,
              borderRadius: 5,
              border: '1px solid var(--line)',
              bgcolor: 'var(--card2)',
              display: 'flex',
              alignItems: 'baseline',
              gap: 0.5,
            }}
          >
            <Typography sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>{rows.length}</Typography>
            <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>open</Typography>
          </Box>
        ) : null}
      </Stack>

      {/* Overdue | next 30 days, split by a thin rule, each with its colour on top. */}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', mt: 2, border: '1px solid var(--line)', borderRadius: 2, overflow: 'hidden' }}>
        {summary.map((s, i) => (
          <Box
            key={s.key}
            sx={{
              px: 1.75,
              py: 1.25,
              position: 'relative',
              borderLeft: i ? '1px solid var(--line)' : 'none',
              '&::before': { content: '""', position: 'absolute', left: 0, right: 0, top: 0, height: 3, bgcolor: s.color },
            }}
          >
            <Typography sx={{ ...OVERLINE, color: s.color }}>{s.label}</Typography>
            <Typography sx={{ fontSize: 18, fontWeight: 700, mt: 0.25, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              {wholeInr(s.value)}
            </Typography>
            <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
              {s.count} {s.count === 1 ? 'tranche' : 'tranches'}
            </Typography>
          </Box>
        ))}
      </Box>

      <Stack sx={{ mt: 1.5, flexGrow: 1 }} spacing={0.25}>
        {shown.length ? (
          shown.map((r) => {
            const late = r.daysLate > 0;
            return (
              <ButtonBase
                key={r.id}
                onClick={() => navigate(`/inflow-budget/${r.id}`)}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '3px 1fr auto',
                  alignItems: 'center',
                  columnGap: 1.25,
                  py: 0.9,
                  pr: 1,
                  borderRadius: 1.5,
                  textAlign: 'left',
                  '&:hover': { bgcolor: 'var(--card2)' },
                }}
              >
                <Box sx={{ alignSelf: 'stretch', borderRadius: 2, bgcolor: late ? 'var(--err)' : 'var(--warn)' }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>
                    {r.donor}
                  </Typography>
                  <Typography noWrap sx={{ fontSize: 11.5, color: 'text.secondary', fontFamily: 'monospace' }}>
                    {r.trancheCode}
                  </Typography>
                </Box>
                <Stack sx={{ alignItems: 'flex-end' }} spacing={0.4}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatInr(r.outstanding)}</Typography>
                  <Box
                    component="span"
                    sx={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      px: 0.75,
                      py: 0.1,
                      borderRadius: 5,
                      whiteSpace: 'nowrap',
                      color: late ? 'var(--err)' : 'var(--warn)',
                      bgcolor: late ? 'var(--err-bg)' : 'var(--warn-bg)',
                    }}
                  >
                    {late ? `${r.daysLate} ${r.daysLate === 1 ? 'day' : 'days'} late` : `due ${formatDate(r.expectedDate)}`}
                  </Box>
                </Stack>
              </ButtonBase>
            );
          })
        ) : (
          <Typography sx={{ fontSize: 13, color: 'text.secondary', py: 2, textAlign: 'center' }}>
            Nothing overdue or due in the next 30 days.
          </Typography>
        )}
      </Stack>

      <Box sx={{ borderTop: '1px solid var(--line)', mt: 1.25, pt: 1 }}>
        <Button
          fullWidth
          size="small"
          color="inherit"
          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
          onClick={() => navigate('/inflow-budget')}
          sx={{ justifyContent: 'space-between', fontWeight: 600, px: 1 }}
        >
          {more > 0 ? `View all ${rows.length} in Inflow Budget` : 'Open Inflow Budget'}
        </Button>
      </Box>
    </Card>
  );
}
