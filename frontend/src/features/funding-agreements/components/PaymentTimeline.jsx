/**
 * The agreement period as a track: where today falls, and each tranche as a
 * dot on its due date, coloured by where it stands (received, part received,
 * overdue, due soon, upcoming). Hover a dot for the detail; click it to open
 * the tranche's Inflow Budget line. Above the track, time gone vs money in —
 * the quickest read of whether the money is keeping up.
 */
import { useState } from 'react';
import { Box, Stack, Tooltip, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { Panel } from '../../../shared/components/index.js';
import { formatDate } from '../../../lib/format/date.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { instalmentsOf } from './FundingTermsSections.jsx';
import { trancheStatus } from '../lib/trancheStatus.js';

const DAY = 24 * 60 * 60 * 1000;
const toTime = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`).getTime();

/** StatusChip tone → colour of a dot. */
const TONE_COLOUR = {
  success: 'var(--ok)',
  warning: 'var(--warn)',
  error: 'var(--err)',
  info: 'var(--info)',
  neutral: 'var(--muted)',
};

const LEGEND = [
  ['Received', 'success'],
  ['Part received', 'warning'],
  ['Overdue', 'error'],
  ['Due within 30 days', 'info'],
  ['Upcoming', 'neutral'],
];

/** Keeps a label inside the track at the ends: anchor left near 0%, right near 100%. */
const anchor = (pct) => (pct < 8 ? 'translateX(-6px)' : pct > 92 ? 'translateX(calc(-100% + 6px))' : 'translateX(-50%)');

export function PaymentTimeline({ profile, grant, receivedByTranche, terminated = false }) {
  const navigate = useNavigate();
  // "Now" is read once, when the timeline mounts — render stays pure.
  const [now] = useState(() => Date.now());
  const rule = profile.disbursementRules?.[0];
  const instalments = rule ? instalmentsOf(rule) : [];
  const dated = instalments
    .map((t, i) => ({ ...t, n: i + 1 }))
    .filter((t) => t.expectedReleaseDate)
    .sort((a, b) => toTime(a.expectedReleaseDate) - toTime(b.expectedReleaseDate));
  // Nothing to draw without dates; one dot and no agreement period says nothing the tranche list doesn't.
  if (!dated.length || (dated.length < 2 && !(grant?.startDate && grant?.endDate))) return null;

  // The track runs over the agreement period, stretched to take in any tranche due outside it.
  const times = dated.map((t) => toTime(t.expectedReleaseDate));
  const start = Math.min(...times, ...(grant?.startDate ? [toTime(grant.startDate)] : []));
  const end = Math.max(...times, ...(grant?.endDate ? [toTime(grant.endDate)] : []));
  const span = Math.max(end - start, DAY);
  const pctOf = (time) => Math.min(100, Math.max(0, ((time - start) / span) * 100));
  const todayPct = now >= start && now <= end ? pctOf(now) : null;

  const expectedTotal = instalments.reduce((s, t) => s + (Number(t.amountCriteria) || 0), 0);
  const receivedTotal = instalments.reduce((s, t) => s + (receivedByTranche[String(t.id)]?.amount || 0), 0);
  const moneyPct = expectedTotal > 0 ? Math.round((receivedTotal / expectedTotal) * 100) : 0;
  const timePct = grant?.startDate && grant?.endDate ? Math.round(pctOf(Math.min(Math.max(now, start), end))) : null;
  const dayOf = grant?.startDate ? Math.floor((now - toTime(grant.startDate)) / DAY) + 1 : null;
  const days = grant?.startDate && grant?.endDate ? Math.round((toTime(grant.endDate) - toTime(grant.startDate)) / DAY) + 1 : null;

  // Labels of dots that sit close together go on alternate levels so they don't overlap.
  const markers = dated.reduce((list, t) => {
    const pct = pctOf(toTime(t.expectedReleaseDate));
    const prev = list[list.length - 1];
    const level = prev && pct - prev.pct < 14 ? 1 - prev.level : 0;
    const expected = Number(t.amountCriteria) || 0;
    const got = receivedByTranche[String(t.id)]?.amount || 0;
    const status = trancheStatus({ expected, received: got, expectedDate: t.expectedReleaseDate, hasAgreement: Boolean(grant), terminated });
    return [...list, { t, pct, level, expected, got, status }];
  }, []);
  const undated = instalments.length - dated.length;
  const behind = timePct != null && !terminated && moneyPct + 10 < timePct;

  return (
    <Panel
      title="Payment timeline"
      aside={
        timePct != null ? (
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {dayOf > days ? 'Period over' : dayOf < 1 ? `Starts in ${1 - dayOf} days` : `Day ${dayOf} of ${days}`}
          </Typography>
        ) : null
      }
    >
      {timePct != null ? (
        <Stack direction="row" spacing={3} sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 1 }}>
          <Meter label="Time gone" pct={timePct} colour="var(--muted)" />
          <Meter label="Money in" pct={moneyPct} colour="var(--ok)" />
          {behind ? (
            <Typography variant="caption" sx={{ alignSelf: 'center', color: 'var(--warn)', fontWeight: 600 }}>
              Money is behind the calendar
            </Typography>
          ) : null}
        </Stack>
      ) : null}

      {/* The track: elapsed part shaded, today as a line, a dot per tranche. */}
      <Box sx={{ position: 'relative', height: markers.some((m) => m.level) ? 112 : 94, mx: 1 }}>
        <Box sx={{ position: 'absolute', left: 0, right: 0, top: 54, height: 6, borderRadius: 3, bgcolor: 'var(--line2)' }} />
        {todayPct != null ? (
          <>
            <Box sx={{ position: 'absolute', left: 0, width: `${todayPct}%`, top: 54, height: 6, borderRadius: 3, bgcolor: 'var(--line)' }} />
            <Box sx={{ position: 'absolute', left: `${todayPct}%`, top: 40, height: 34, width: 2, ml: '-1px', bgcolor: 'text.primary', borderRadius: 1 }} />
            <Typography
              sx={{ position: 'absolute', left: `${todayPct}%`, top: 76, transform: anchor(todayPct), fontSize: 10.5, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', whiteSpace: 'nowrap' }}
            >
              Today
            </Typography>
          </>
        ) : null}

        {markers.map(({ t, pct, level, expected, got, status }) => {
          const colour = TONE_COLOUR[status.tone] || TONE_COLOUR.neutral;
          const tip = (
            <Box sx={{ p: 0.25 }}>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>
                Tranche {t.n}{t.trancheCode ? ` · ${t.trancheCode}` : ''}
              </Typography>
              <Typography sx={{ fontSize: 12 }}>{formatInrExact(expected)} due {formatDate(t.expectedReleaseDate)}</Typography>
              <Typography sx={{ fontSize: 12 }}>
                {status.label}
                {got > 0 && got < expected ? ` · ${formatInrExact(got)} received` : ''}
              </Typography>
              {t.id != null ? <Typography sx={{ fontSize: 11, opacity: 0.75, mt: 0.25 }}>Click to open its Inflow Budget line</Typography> : null}
            </Box>
          );
          const go = t.id != null ? () => navigate(`/inflow-budget/${t.id}`) : undefined;
          return (
            <Box key={t.id ?? t.n}>
              <Typography
                sx={{ position: 'absolute', left: `${pct}%`, top: level ? 0 : 18, transform: anchor(pct), fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
              >
                {formatInrExact(expected)}
              </Typography>
              <Tooltip title={tip} arrow placement="top">
                <Box
                  role={go ? 'button' : undefined}
                  tabIndex={go ? 0 : undefined}
                  aria-label={`Tranche ${t.n}: ${formatInrExact(expected)} due ${formatDate(t.expectedReleaseDate)}, ${status.label}`}
                  onClick={go}
                  onKeyDown={go ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go()) : undefined}
                  sx={{
                    position: 'absolute',
                    left: `${pct}%`,
                    top: 49,
                    width: 16,
                    height: 16,
                    ml: '-8px',
                    borderRadius: '50%',
                    bgcolor: status.key === 'partial' ? 'var(--card)' : colour,
                    border: `3px solid ${colour}`,
                    boxShadow: '0 0 0 3px var(--card)',
                    cursor: go ? 'pointer' : 'default',
                    transition: 'transform .15s',
                    '&:hover, &:focus-visible': { transform: 'scale(1.35)', outline: 'none' },
                  }}
                />
              </Tooltip>
              <Typography
                sx={{ position: 'absolute', left: `${pct}%`, top: level ? 94 : 76, transform: anchor(pct), fontSize: 11, color: 'text.secondary', whiteSpace: 'nowrap', display: todayPct != null && Math.abs(todayPct - pct) < 7 && !level ? 'none' : 'block' }}
              >
                {formatDate(t.expectedReleaseDate)}
              </Typography>
            </Box>
          );
        })}
      </Box>

      <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5, fontSize: 11.5, color: 'text.secondary' }}>
        <span>{grant?.startDate ? `Start ${formatDate(grant.startDate)}` : `First due ${formatDate(dated[0].expectedReleaseDate)}`}</span>
        <span>{grant?.endDate ? `End ${formatDate(grant.endDate)}` : `Last due ${formatDate(dated[dated.length - 1].expectedReleaseDate)}`}</span>
      </Stack>

      <Stack direction="row" spacing={2} sx={{ mt: 1.5, pt: 1.25, borderTop: '1px solid var(--line2)', flexWrap: 'wrap', rowGap: 0.75 }}>
        {LEGEND.map(([label, tone]) => (
          <Stack key={label} direction="row" spacing={0.6} alignItems="center">
            <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: tone === 'warning' ? 'transparent' : TONE_COLOUR[tone], border: `2px solid ${TONE_COLOUR[tone]}` }} />
            <Typography variant="caption" color="text.secondary">{label}</Typography>
          </Stack>
        ))}
        {undated ? (
          <Typography variant="caption" sx={{ color: 'var(--warn)' }}>
            {undated} {undated === 1 ? 'tranche has' : 'tranches have'} no date
          </Typography>
        ) : null}
      </Stack>
    </Panel>
  );
}

/** A labelled percentage with a thin bar, e.g. "Time gone 50%". */
function Meter({ label, pct, colour }) {
  return (
    <Box sx={{ minWidth: 150 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline">
        <Typography variant="caption" color="text.secondary">{label}</Typography>
        <Typography sx={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{pct}%</Typography>
      </Stack>
      <Box sx={{ height: 4, borderRadius: 2, bgcolor: 'var(--line2)', overflow: 'hidden', mt: 0.25 }}>
        <Box sx={{ height: '100%', width: `${Math.min(100, pct)}%`, bgcolor: colour, borderRadius: 2 }} />
      </Box>
    </Box>
  );
}
