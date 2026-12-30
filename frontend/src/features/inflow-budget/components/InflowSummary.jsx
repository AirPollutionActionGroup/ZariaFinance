import { Box, ButtonBase, Paper, Tooltip, Typography } from '@mui/material';
import { formatInr } from '../../../lib/format/currency.js';
import { QUARTERS } from '../../budget/constants.js';
import { RECEIPT_STATUS } from '../constants.js';
import { lateDonors, SPLIT_ORDER, statusSplit } from '../lib/inflowSummary.js';

const NUM = { fontVariantNumeric: 'tabular-nums' };
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export const SEGMENT_COLOR = {
  received: 'var(--ok)',
  overdue: 'var(--err)',
  pending: 'var(--warn)',
  partial: 'color-mix(in srgb, var(--warn) 50%, transparent)',
  due: 'color-mix(in srgb, var(--muted) 45%, transparent)',
};

const labelSx = { fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' };
const initials = (name) => name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const focusSx = { '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 } };

/**
 * The inflow page's summary: how much of the year's money has come in (a bar split by
 * status), each quarter's expected vs received, and the donors with the most late money.
 * Every part is a filter for the table below.
 */
export function InflowSummary({ rows, fyLabel, statusFilter, onStatus, quarterFilter, onQuarter, donorFilter, onDonor, currentQuarter }) {
  const expected = rows.reduce((s, r) => s + r.expected, 0);
  const received = rows.reduce((s, r) => s + r.received, 0);
  const split = statusSplit(rows);
  const segments = SPLIT_ORDER.filter((seg) => split[seg.key] > 0);
  const quarters = QUARTERS.map((q) => {
    const inQ = rows.filter((r) => r.quarter === q.key);
    return { ...q, count: inQ.length, expected: inQ.reduce((s, r) => s + r.expected, 0), received: inQ.reduce((s, r) => s + r.received, 0) };
  });
  const late = lateDonors(rows, 3);
  const lateTotal = late.reduce((s, d) => s + d.amount, 0);

  const owed = split.overdue + split.pending + split.partial + split.due;
  const lateMoney = split.overdue + split.pending;
  const quarterPeak = Math.max(1, ...quarters.map((q) => Math.max(q.expected, q.received)));

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 2.5,
        mb: 2.5,
        display: 'flex',
        flexWrap: 'wrap',
        '& > section': { px: 2.5, py: 2, minWidth: 0 },
        '& > section + section': { boxShadow: (t) => `inset 1px 0 0 ${t.palette.divider}` },
      }}
    >
      {/* Collected: received of expected; the bar splits the rest by status (its colours match the status tabs). */}
      <Box component="section" sx={{ flex: '1.35 1 400px', display: 'flex', flexDirection: 'column' }}>
        <Typography sx={labelSx}>Collected · {fyLabel}</Typography>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
          <Typography sx={{ ...NUM, fontSize: 28, fontWeight: 800, color: 'success.main', lineHeight: 1.1 }}>{formatInr(received)}</Typography>
          <Typography sx={{ ...NUM, fontSize: 13.5, color: 'text.secondary' }}>
            of {formatInr(expected)} · <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>{pct(received, expected)}%</Box>
          </Typography>
        </Box>
        <Box role="group" aria-label="Expected money by status" sx={{ display: 'flex', gap: '2px', height: 12, mt: 1.5, borderRadius: 1.5, overflow: 'hidden', bgcolor: 'var(--line2)' }}>
          {segments.map((seg) => (
            <Tooltip key={seg.key} title={`${seg.label}: ${formatInr(split[seg.key])} (${pct(split[seg.key], expected)}%) — click to show`} arrow>
              <ButtonBase
                aria-label={`${seg.label}: ${formatInr(split[seg.key])}`}
                aria-pressed={statusFilter === seg.status}
                onClick={() => onStatus(statusFilter === seg.status ? 'All' : seg.status)}
                sx={{
                  ...focusSx,
                  flex: `${split[seg.key]} 1 0`,
                  minWidth: 5,
                  bgcolor: SEGMENT_COLOR[seg.key],
                  opacity: statusFilter === 'All' || statusFilter === seg.status ? 1 : 0.3,
                  transition: 'opacity .15s, filter .15s',
                  '&:hover': { opacity: 1, filter: 'brightness(1.1)' },
                }}
              />
            </Tooltip>
          ))}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, mt: 1, flexWrap: 'wrap' }}>
          <Typography sx={{ ...NUM, fontSize: 12.5, color: 'text.secondary' }}>
            <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>{formatInr(owed)}</Box> still to come
          </Typography>
          {split.overdue > 0 ? (
            <ButtonBase
              title="Show overdue tranches"
              onClick={() => onStatus(statusFilter === RECEIPT_STATUS.OVERDUE ? 'All' : RECEIPT_STATUS.OVERDUE)}
              sx={{ ...focusSx, ...NUM, fontSize: 12.5, color: 'error.main', fontWeight: 600, borderRadius: 1, '&:hover': { textDecoration: 'underline' } }}
            >
              {formatInr(split.overdue)} overdue ({pct(split.overdue, expected)}%)
            </ButtonBase>
          ) : (
            <Typography sx={{ fontSize: 12.5, color: 'success.main', fontWeight: 600 }}>Nothing overdue</Typography>
          )}
        </Box>
      </Box>

      {/* By quarter: one row each; the track is what was expected, the fill what came. */}
      <Box component="section" sx={{ flex: '1 1 280px' }}>
        <Typography sx={labelSx}>By quarter</Typography>
        <Box sx={{ mt: 0.75, mx: -0.75 }}>
          {quarters.map((q) => {
            const on = quarterFilter === q.key;
            return (
              <Tooltip key={q.key} arrow placement="left" title={`${q.months}: ${formatInr(q.received)} of ${formatInr(q.expected)} · ${q.count} ${q.count === 1 ? 'tranche' : 'tranches'}`}>
                <ButtonBase
                  aria-pressed={on}
                  aria-label={`${q.label}: ${formatInr(q.received)} of ${formatInr(q.expected)}`}
                  onClick={() => onQuarter(on ? 'All' : q.key)}
                  sx={{
                    ...focusSx,
                    display: 'grid',
                    gridTemplateColumns: '34px 1fr 72px',
                    alignItems: 'center',
                    gap: 1,
                    width: '100%',
                    px: 0.75,
                    py: 0.45,
                    borderRadius: 1.5,
                    bgcolor: on ? 'action.selected' : 'transparent',
                    '&:hover': { bgcolor: 'action.hover' },
                  }}
                >
                  <Typography component="span" sx={{ fontSize: 12.5, fontWeight: 700, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    {q.label}
                    {currentQuarter === q.key ? <Box component="span" title="This quarter" sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: 'primary.main' }} /> : null}
                  </Typography>
                  <Box sx={{ borderRadius: 1, position: 'relative', borderBottom: q.expected ? 'none' : '1px dashed', borderColor: 'divider', mb: q.expected ? 0 : '4px', height: q.expected ? 8 : 4 }}>
                    {q.expected ? (
                      <Box sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(q.expected / quarterPeak) * 100}%`, borderRadius: 1, bgcolor: SEGMENT_COLOR.due, overflow: 'hidden' }}>
                        <Box sx={{ height: '100%', width: `${Math.min(100, pct(q.received, q.expected))}%`, bgcolor: 'var(--ok)' }} />
                      </Box>
                    ) : null}
                  </Box>
                  <Typography component="span" sx={{ ...NUM, fontSize: 12, fontWeight: q.expected ? 600 : 400, color: q.expected ? 'text.primary' : 'text.disabled', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {q.expected ? formatInr(q.expected) : 'nothing'}
                  </Typography>
                </ButtonBase>
              </Tooltip>
            );
          })}
        </Box>
      </Box>

      {/* Waiting on: donors with the most late money. */}
      <Box component="section" sx={{ flex: '1.1 1 300px' }}>
        <Typography sx={labelSx}>Waiting on</Typography>
        {late.length ? (
          <Box sx={{ mt: 0.5, mx: -0.75 }}>
            {late.map((d) => {
              const on = donorFilter === d.donor;
              return (
                <ButtonBase
                  key={d.donor}
                  aria-pressed={on}
                  title={`Show only ${d.donor}'s tranches`}
                  onClick={() => onDonor(on ? 'All' : d.donor)}
                  sx={{
                    ...focusSx,
                    display: 'flex',
                    alignItems: 'center',
                    width: '100%',
                    gap: 1.25,
                    px: 0.75,
                    py: 0.5,
                    borderRadius: 1.5,
                    textAlign: 'left',
                    bgcolor: on ? 'action.selected' : 'transparent',
                    '&:hover': { bgcolor: 'action.hover' },
                  }}
                >
                  <Box sx={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800, color: 'var(--err)', bgcolor: 'color-mix(in srgb, var(--err) 12%, transparent)' }}>
                    {initials(d.donor)}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.donor}</Typography>
                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary', lineHeight: 1.25 }}>
                      {d.count} {d.count === 1 ? 'tranche' : 'tranches'} late
                    </Typography>
                  </Box>
                  <Typography sx={{ ...NUM, fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', color: 'error.main' }}>{formatInr(d.amount)}</Typography>
                </ButtonBase>
              );
            })}
            {lateMoney > lateTotal ? (
              <Typography sx={{ fontSize: 11.5, color: 'text.secondary', px: 0.75, mt: 0.25 }}>
                + {formatInr(lateMoney - lateTotal)} from other donors
              </Typography>
            ) : null}
          </Box>
        ) : (
          <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 1 }}>Nothing late — everything due has come in.</Typography>
        )}
      </Box>
    </Paper>
  );
}
