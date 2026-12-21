import { Box, Typography } from '@mui/material';
import { formatInrExact } from '../../../lib/format/currency.js';
import { Figure } from '../../credit-notes/components/NoteLayout.jsx';

/**
 * Available balance on the chosen fund profile, and what's left once this amount is charged to it.
 * `waiting`: posted journal entries on the fund that no debit note has picked up yet — they will be
 * charged to it too, so they come off the balance (journal form only).
 * `noun`: what's being charged ('debit' / 'note' on debit notes, 'entry' on journal entries).
 */
export function FundBalanceStrip({ balance, thisNote, loading, failed, waiting = null, afterLabel = 'After this debit', noun = 'note', shortMessage = null }) {
  const available = balance.available - (waiting?.total || 0);
  const after = available - thisNote;
  const short = !loading && after < 0;
  // `shortMessage` (journal form): going short is a warning, explained by the caller, not an error.
  const warnOnly = Boolean(shortMessage);
  const shortBg = warnOnly ? 'var(--warn-bg)' : 'var(--err-bg)';
  const shortColor = warnOnly ? 'warning.main' : 'error.main';
  const received = balance.total ? Math.min(100, (balance.received / balance.total) * 100) : 0;
  const money = (v) => (loading ? '…' : v < 0 ? `−${formatInrExact(-v)}` : formatInrExact(v));
  // Seven figures (journal form) sit four to a row; the debit note's six fit one row on wide screens.
  const columns = waiting
    ? { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }
    : { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(6, minmax(0, 1fr))' };
  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
        borderRadius: 2,
        bgcolor: short ? shortBg : 'var(--card2)',
        border: '1px solid',
        borderColor: short ? shortColor : 'divider',
      }}
    >
      {failed ? (
        <Typography variant="caption" color="text.secondary">
          Couldn&apos;t load receipts for this fund, so the available balance can&apos;t be shown.
        </Typography>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: columns,
              gap: 2,
            }}
          >
            <Figure label="Grant total" value={loading ? '…' : balance.total != null ? formatInrExact(balance.total) : '—'} />
            <Figure label="Received" value={money(balance.received)} color="success.main" />
            <Figure label="Debited" value={balance.debited ? `− ${money(balance.debited)}` : money(0)} color={balance.debited ? 'error.main' : undefined} />
            <Figure label="Received via credit notes" value={money(balance.credited)} color={balance.credited ? 'success.main' : undefined} />
            {waiting ? (
              <Figure
                label={`Entries waiting${waiting.count ? ` (${waiting.count})` : ''}`}
                value={waiting.total ? `− ${money(waiting.total)}` : money(0)}
                color={waiting.total ? 'warning.main' : undefined}
              />
            ) : null}
            <Figure label="Balance available" strong value={money(available)} color={available < 0 ? 'error.main' : 'text.primary'} />
            <Figure label={afterLabel} strong value={money(after)} color={short ? shortColor : 'text.primary'} />
          </Box>
          {balance.total ? (
            <Box sx={{ mt: 1.25, height: 6, borderRadius: 3, bgcolor: 'var(--line2)', overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: `${received}%`, bgcolor: 'success.main', borderRadius: 3 }} />
            </Box>
          ) : null}
          {short && warnOnly ? <Box sx={{ mt: 1.25 }}>{shortMessage}</Box> : null}
          {short && warnOnly ? null : (
            <Typography variant="caption" color={short && !warnOnly ? 'error.main' : 'text.secondary'} sx={{ display: 'block', mt: 0.75 }}>
              {short && !warnOnly
                ? `This ${noun} is ${formatInrExact(-after)} more than the fund has available.`
                : !balance.hasReceipts
                  ? balance.hasTranches
                    ? 'Nothing received on this fund yet.'
                    : 'This fund profile has no tranche plan and no receipts yet.'
                  : balance.total
                    ? `${Math.round(received)}% of the grant received so far.`
                    : 'No grant agreement yet — balance is based on receipts only.'}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}
