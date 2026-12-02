import { Box, Card, Stack, Tooltip, Typography } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { formatInr } from '../../../lib/format/currency.js';

/** Share of `part` in `total`, one decimal under 10%, so a small share doesn't read as 0%. */
function share(part, total) {
  if (!total) return 0;
  const p = (100 * part) / total;
  return p > 0 && p < 10 ? Math.round(p * 10) / 10 : Math.round(p);
}

const OVERLINE = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'text.secondary' };
const SCOPE_NOTE = 'Grants of active donors only — a grant on an inactive donor is blocked and left out.';

/**
 * Where the funding of active donors' grants stands (server-computed, per grant):
 * received (credit notes), open (still to come on running grants) and write-off
 * (what a cancelled grant will now never bring in). The three make up the total;
 * the collection rate is received out of that total.
 */
export function FundingChainCard({ totals, agreements = [] }) {
  const committed = Number(totals.committed) || 0;
  const received = Number(totals.received) || 0;
  const open = totals.open != null ? Number(totals.open) : Math.max(0, committed - received);
  const writeOff = Number(totals.writeOff) || 0;
  const cancelledCount = Number(totals.cancelledGrantCount) || 0;
  const total = received + open + writeOff;
  const rate = share(received, total);

  const segments = [
    { key: 'received', label: 'Received', note: 'cash in bank', value: received, color: 'var(--ok)' },
    { key: 'open', label: 'Outstanding', note: 'contracted, still to come', value: open, color: 'var(--warn)', soft: true },
    {
      key: 'writeOff',
      label: 'Written off',
      note: cancelledCount ? `${cancelledCount} terminated grant${cancelledCount === 1 ? '' : 's'}` : 'nothing written off',
      value: writeOff,
      color: 'var(--err)',
    },
  ];

  const stages = agreements.filter((a) => a.count > 0);
  const agreementTotal = stages.reduce((n, a) => n + a.count, 0);
  const maxStage = Math.max(1, ...stages.map((a) => a.count));

  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2.5 }}>
      {/* Header: title + scope note on hover, collection rate as a pill. */}
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Typography variant="h6" sx={{ fontSize: 17 }}>
              The funding chain
            </Typography>
            <Tooltip title={SCOPE_NOTE} arrow>
              <InfoOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary', cursor: 'help' }} aria-label={SCOPE_NOTE} />
            </Tooltip>
          </Stack>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>
            A commitment is a promise — it becomes income once received.
          </Typography>
        </Box>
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
          <Typography sx={{ fontSize: 16, fontWeight: 700, color: 'success.main', fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>
            {rate}%
          </Typography>
          <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>collected</Typography>
        </Box>
      </Stack>

      {/* One bar: each part as wide as its share; a non-zero part keeps a visible sliver. */}
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mt: 2.25, mb: 0.75 }}>
        <Typography sx={OVERLINE}>Total committed</Typography>
        <Typography sx={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatInr(total)}</Typography>
      </Stack>
      <Box
        role="img"
        aria-label={segments.map((s) => `${s.label} ${formatInr(s.value)}`).join(', ')}
        sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', bgcolor: 'var(--line2)', gap: '2px' }}
      >
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <Tooltip key={s.key} title={`${s.label}: ${formatInr(s.value)} (${share(s.value, total)}%)`} arrow>
              <Box sx={{ flexGrow: s.value, flexBasis: 0, minWidth: 6, bgcolor: s.color, opacity: s.soft ? 0.6 : 1 }} />
            </Tooltip>
          ))}
      </Box>

      {/* The three parts, side by side, split by thin rules. */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
          mt: 2,
          border: '1px solid var(--line)',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        {segments.map((s, i) => (
          <Box
            key={s.key}
            sx={{
              px: 1.75,
              py: 1.25,
              borderTop: { xs: i ? '1px solid var(--line)' : 'none', sm: 'none' },
              borderLeft: { xs: 'none', sm: i ? '1px solid var(--line)' : 'none' },
              position: 'relative',
              '&::before': { content: '""', position: 'absolute', left: 0, right: 0, top: 0, height: 3, bgcolor: s.color, opacity: s.soft ? 0.6 : 1 },
            }}
          >
            <Typography sx={OVERLINE}>{s.label}</Typography>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', mt: 0.25 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {formatInr(s.value)}
              </Typography>
              <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'text.secondary' }}>{share(s.value, total)}%</Typography>
            </Stack>
            <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }} noWrap>
              {s.note}
            </Typography>
          </Box>
        ))}
      </Box>

      {/* Agreements by stage: one row each — dot, label, bar against the largest stage, count and share. */}
      {stages.length ? (
        <Box sx={{ mt: 2.5 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mb: 1 }}>
            <Typography sx={OVERLINE}>Agreements by stage</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
              <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                {agreementTotal}
              </Box>{' '}
              in all
            </Typography>
          </Stack>
          <Stack spacing={0.25}>
            {stages.map((a) => (
              <Box
                key={a.label}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr 32px 40px', sm: 'minmax(150px, 190px) 1fr 32px 40px' },
                  alignItems: 'center',
                  columnGap: 1.5,
                  py: 0.6,
                  px: 1,
                  mx: -1,
                  borderRadius: 1.5,
                  '&:hover': { bgcolor: 'var(--card2)' },
                }}
              >
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <Box sx={{ width: 8, height: 8, borderRadius: '2px', bgcolor: a.color, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 13 }} noWrap>
                    {a.label}
                  </Typography>
                </Stack>
                <Box sx={{ display: { xs: 'none', sm: 'block' }, height: 6, borderRadius: 3, bgcolor: 'var(--line2)', overflow: 'hidden' }}>
                  <Box sx={{ width: `${(100 * a.count) / maxStage}%`, minWidth: 6, height: '100%', borderRadius: 3, bgcolor: a.color }} />
                </Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{a.count}</Typography>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {share(a.count, agreementTotal)}%
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>
      ) : null}
    </Card>
  );
}
