/**
 * Overview tab of /funding/:id — the payment timeline, the record's key facts
 * (agreement, terms, approval), each tranche with what has come in against
 * it, and the latest changes from the change history.
 */
import { Box, Button, Link, Stack, Typography } from '@mui/material';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import FormatQuoteRoundedIcon from '@mui/icons-material/FormatQuoteRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HourglassEmptyRoundedIcon from '@mui/icons-material/HourglassEmptyRounded';
import { Link as RouterLink } from 'react-router-dom';
import { Panel, StatusChip } from '../../../shared/components/index.js';
import { formatDate, formatDateTime } from '../../../lib/format/date.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { instalmentsOf } from './FundingTermsSections.jsx';
import { PaymentTimeline } from './PaymentTimeline.jsx';
import { trancheStatus } from '../lib/trancheStatus.js';

const DAY = 24 * 60 * 60 * 1000;

function foreignMoney(rule) {
  if (!rule?.foreign || !rule.currency) return null;
  const fc = `${rule.currency} ${Number(rule.foreignAmount || 0).toLocaleString('en-IN')}`;
  const rate = rule.fxRate ? ` @ ₹${Number(rule.fxRate)}` : '';
  return `${fc}${rate}`;
}

/** "6 months", "45 days" — how long the agreement runs. */
function duration(startIso, endIso) {
  const days = Math.round((new Date(endIso) - new Date(startIso)) / DAY) + 1;
  if (days < 45) return `${days} days`;
  const months = Math.round(days / 30.44);
  return months < 24 ? `${months} months` : `${Math.floor(months / 12)} yr ${months % 12 ? `${months % 12} mo` : ''}`.trim();
}

/** A titled list of label — value rows; empty values are skipped unless they carry an `empty` text. */
function FactList({ title, facts }) {
  const shown = facts.filter((f) => f.value != null && f.value !== '' ? true : Boolean(f.empty));
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 }}>
        {title}
      </Typography>
      <Box component="dl" sx={{ m: 0 }}>
        {shown.map((f) => (
          <Box
            key={f.label}
            sx={{ display: 'flex', gap: 2, justifyContent: 'space-between', alignItems: 'baseline', py: 0.9, borderBottom: '1px dashed var(--line)' }}
          >
            <Typography component="dt" sx={{ fontSize: 13, color: 'text.secondary', flexShrink: 0 }}>{f.label}</Typography>
            <Typography
              component="dd"
              sx={{ m: 0, fontSize: 13.5, fontWeight: 600, textAlign: 'right', minWidth: 0, color: f.value ? f.colour || 'text.primary' : 'text.disabled' }}
            >
              {f.value || f.empty}
              {f.sub ? <Box component="span" sx={{ display: 'block', fontSize: 12, fontWeight: 400, color: 'text.secondary' }}>{f.sub}</Box> : null}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** Where approval stands, as one line: who approved and when — or that it is still waiting. */
function ApprovalLine({ grant }) {
  const approved = grant.isApproved === 1;
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ px: 1.5, py: 1.25, borderRadius: 2, bgcolor: approved ? 'var(--ok-bg)' : 'var(--card2)' }}>
      {approved ? (
        <CheckCircleRoundedIcon sx={{ fontSize: 20, color: 'var(--ok)', mt: '1px' }} />
      ) : (
        <HourglassEmptyRoundedIcon sx={{ fontSize: 20, color: 'var(--muted)', mt: '1px' }} />
      )}
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>
          {approved
            ? `Approved${grant.approvedByName || grant.approvedBy ? ` by ${grant.approvedByName || grant.approvedBy}` : ''}${grant.approvalDate ? ` on ${formatDateTime(grant.approvalDate)}` : ''}`
            : 'Waiting for approval'}
        </Typography>
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          {/* Approve and hold both write their remarks here, so it holds the latest status step's remark. */}
          {grant.approvalRemarks || (approved ? 'No remarks' : 'Money can be tracked now; approve it from the top of the page.')}
        </Typography>
      </Box>
    </Stack>
  );
}

/** Agreement and terms side by side, notes as a callout, then approval. */
function DetailsPanel({ profile, grant, donor, rule }) {
  const foreign = donor ? donor.fundSourceDomicile === 'FOREIGN' : Boolean(rule?.foreign);
  const fcra = donor?.fcraApplicable;
  const programme = profile.programmeName
    ? profile.parentProgrammeName && profile.parentProgrammeName !== profile.programmeName
      ? `${profile.parentProgrammeName} › ${profile.programmeName}`
      : profile.programmeName
    : null;

  return (
    <Panel title="Details">
      <Box sx={{ display: 'grid', gap: { xs: 2.5, md: 4 }, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        <FactList
          title="Agreement"
          facts={
            grant
              ? [
                  { label: 'Signed on', value: grant.agreementDate ? formatDate(grant.agreementDate) : null, empty: 'Not recorded' },
                  {
                    label: 'Period',
                    value: `${formatDate(grant.startDate)} – ${formatDate(grant.endDate)}`,
                    sub: grant.startDate && grant.endDate ? duration(grant.startDate, grant.endDate) : null,
                  },
                  { label: 'Book', value: foreign ? 'Foreign contribution' : 'Local contribution', sub: fcra ? 'FCRA applies' : null, colour: foreign ? 'var(--info)' : undefined },
                  { label: 'Foreign amount', value: foreignMoney(rule) },
                ]
              : [{ label: 'Agreement', value: null, empty: 'Not recorded yet' }]
          }
        />
        <FactList
          title="Terms"
          facts={[
            { label: 'Fund mode', value: profile.fundModeLabel },
            { label: 'Class', value: profile.fundClassLabel, empty: 'Not set' },
            { label: 'Programme', value: programme, empty: 'Any programme' },
            { label: 'Reporting', value: profile.reportingFrequencyLabel || profile.reportingFrequency, empty: 'Not set' },
            { label: 'Overhead cap', value: overheadCapOf(profile), empty: 'No cap' },
            {
              label: 'Onboarding',
              value: profile.onboardingComplete ? 'Complete' : 'Not complete',
              colour: profile.onboardingComplete ? 'var(--ok)' : 'var(--warn)',
            },
          ]}
        />
      </Box>

      {grant?.description ? (
        <Stack direction="row" spacing={1} sx={{ mt: 2.5, px: 1.5, py: 1.25, borderLeft: '3px solid var(--line)', bgcolor: 'var(--card2)', borderRadius: '0 8px 8px 0' }}>
          <FormatQuoteRoundedIcon sx={{ fontSize: 18, color: 'var(--muted)', mt: '2px' }} />
          <Box>
            <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary' }}>Notes</Typography>
            <Typography sx={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{grant.description}</Typography>
          </Box>
        </Stack>
      ) : null}

      {grant ? <Box sx={{ mt: 2.5 }}><ApprovalLine grant={grant} /></Box> : null}
    </Panel>
  );
}

/** Each tranche: when, how much, and how much has come in — opens its Inflow Budget line. */
function TranchesPanel({ rule, receivedByTranche, hasAgreement, terminated }) {
  const instalments = rule ? instalmentsOf(rule) : [];
  const expectedTotal = instalments.reduce((s, t) => s + (Number(t.amountCriteria) || 0), 0);
  const gotTotal = instalments.reduce((s, t) => s + (receivedByTranche[String(t.id)]?.amount || 0), 0);

  return (
    <Panel
      title="Tranches"
      aside={
        instalments.length ? (
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {instalments.filter((t) => (receivedByTranche[String(t.id)]?.amount || 0) >= Number(t.amountCriteria || 0) && Number(t.amountCriteria) > 0).length} of {instalments.length} received
          </Typography>
        ) : null
      }
      bodySx={{ py: 0.5 }}
      footer={
        instalments.length ? (
          <Stack direction="row" justifyContent="space-between" spacing={1}>
            <span>
              Received <Box component="strong" sx={{ color: 'text.primary' }}>{formatInrExact(gotTotal)}</Box> of {formatInrExact(expectedTotal)}
            </span>
            <Link component={RouterLink} to="/inflow-budget" underline="hover" sx={{ fontWeight: 600 }}>Inflow Budget</Link>
          </Stack>
        ) : null
      }
    >
      {!instalments.length ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 1.5 }}>No payment schedule yet.</Typography>
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {instalments.map((t, i) => {
            const expected = Number(t.amountCriteria) || 0;
            const got = receivedByTranche[String(t.id)];
            const gotAmount = got?.amount || 0;
            const share = expected > 0 ? Math.min(100, (gotAmount / expected) * 100) : 0;
            const status = trancheStatus({ expected, received: gotAmount, expectedDate: t.expectedReleaseDate, hasAgreement, terminated });
            const row = (
              <>
                <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: share >= 100 ? 'var(--ok)' : 'var(--card2)', color: share >= 100 ? 'var(--card)' : 'inherit', border: '1px solid var(--line)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                  {i + 1}
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Typography sx={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatInrExact(expected)}</Typography>
                    <StatusChip label={status.label} tone={status.tone} />
                  </Stack>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.4 }}>
                    {t.expectedReleaseDate ? `Due ${formatDate(t.expectedReleaseDate)}` : 'Date not set'}
                    {gotAmount > 0 && gotAmount < expected ? ` · ${formatInrExact(gotAmount)} in` : ''}
                    {gotAmount >= expected && got?.date ? ` · received ${formatDate(got.date)}` : ''}
                  </Typography>
                  {hasAgreement && expected > 0 ? (
                    <Box sx={{ mt: 0.6, height: 4, borderRadius: 2, bgcolor: 'var(--line2)', overflow: 'hidden' }}>
                      <Box sx={{ height: '100%', width: `${share}%`, bgcolor: 'var(--ok)', borderRadius: 2, transition: 'width .4s' }} />
                    </Box>
                  ) : null}
                </Box>
                {t.id != null ? <ChevronRightRoundedIcon className="row-go" sx={{ fontSize: 18, color: 'text.disabled', transition: 'transform .15s' }} /> : null}
              </>
            );
            const rowSx = { display: 'flex', alignItems: 'center', gap: 1.25, py: 1.25, borderTop: i ? '1px solid var(--line2)' : 'none', color: 'inherit', textDecoration: 'none' };
            return (
              <li key={t.id ?? i}>
                {t.id != null ? (
                  <Box
                    component={RouterLink}
                    to={`/inflow-budget/${t.id}`}
                    aria-label={`Tranche ${i + 1}${t.trancheCode ? ` ${t.trancheCode}` : ''}: ${formatInrExact(expected)}, ${status.label}`}
                    sx={{
                      ...rowSx,
                      mx: -1,
                      px: 1,
                      borderRadius: 1.5,
                      '&:hover': { bgcolor: 'var(--card2)', '& .row-go': { transform: 'translateX(3px)', color: 'text.primary' } },
                      '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
                    }}
                  >
                    {row}
                  </Box>
                ) : (
                  <Box sx={rowSx}>{row}</Box>
                )}
              </li>
            );
          })}
        </Box>
      )}
    </Panel>
  );
}

const DOT = { APPROVED: 'var(--ok)', ACTIVATED: 'var(--ok)', RESUMED: 'var(--ok)', ON_HOLD: 'var(--warn)', CLOSED: 'var(--err)', UPDATED: 'var(--ink)' };

/** The latest three entries of the change history, as a small timeline, with a way into the full list. */
function RecentChanges({ historyQuery, onShowHistory }) {
  const entries = (historyQuery.data || []).slice(0, 3);
  return (
    <Panel
      title="Recent changes"
      aside={
        historyQuery.data?.length ? (
          <Button size="small" onClick={onShowHistory} sx={{ minWidth: 0, px: 1 }}>
            View all {historyQuery.data.length}
          </Button>
        ) : null
      }
      bodySx={{ py: 1.5 }}
    >
      {historyQuery.isPending ? (
        <Typography variant="body2" color="text.secondary">Loading…</Typography>
      ) : !entries.length ? (
        <Typography variant="body2" color="text.secondary">No changes recorded yet.</Typography>
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {entries.map((e, i) => {
            // Same summary as the History tab: "2 changes · Utilisation rules".
            const sections = [...new Set(e.changes.map((c) => c.section || 'Other'))];
            const what =
              e.action === 'UPDATED'
                ? `${e.changes.length} ${e.changes.length === 1 ? 'change' : 'changes'} · ${sections.join(', ')}`
                : e.changes[0]?.to && e.changes[0].to !== e.actionLabel
                  ? e.changes[0].to
                  : null;
            const last = i === entries.length - 1;
            return (
              <Box component="li" key={e.id} sx={{ display: 'flex', gap: 1.5, position: 'relative', pb: last ? 0 : 1.75 }}>
                {/* The dot, with a line down to the next entry. */}
                <Box sx={{ position: 'relative', width: 10, flexShrink: 0 }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: '50%', mt: 0.6, bgcolor: DOT[e.action] || 'var(--info)', boxShadow: '0 0 0 3px var(--card)', position: 'relative', zIndex: 1 }} />
                  {!last ? <Box sx={{ position: 'absolute', left: 4, top: 14, bottom: -6, width: 2, bgcolor: 'var(--line2)' }} /> : null}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{e.actionLabel}</Typography>
                  {what ? (
                    <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }} noWrap title={what}>
                      {what}
                    </Typography>
                  ) : null}
                  <Typography sx={{ fontSize: 11.5, color: 'text.secondary', opacity: 0.85 }}>
                    {e.changedBy ? `${e.changedBy} · ` : ''}
                    {formatDateTime(e.changedAt)}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}
    </Panel>
  );
}

/** The Admin / Overhead utilisation rule's limit, e.g. "80%"; null when there is none. */
function overheadCapOf(profile) {
  const rule = (profile.utilisationRules || []).find((r) => r.ruleType === 'ADMIN_OVERHEAD_COST' && r.limitPercentage != null);
  return rule ? `${Number(rule.limitPercentage)}%` : null;
}

export function FundingOverview({ profile, grant, donor, receivedByTranche, historyQuery, onShowHistory, terminated = false }) {
  const rule = profile.disbursementRules?.[0];
  return (
    <Box sx={{ display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 360px' } }}>
      <Stack spacing={2} sx={{ minWidth: 0 }}>
        <PaymentTimeline profile={profile} grant={grant} receivedByTranche={receivedByTranche} terminated={terminated} />
        <DetailsPanel profile={profile} grant={grant} donor={donor} rule={rule} />
      </Stack>
      <Stack spacing={2} sx={{ minWidth: 0 }}>
        <TranchesPanel rule={rule} receivedByTranche={receivedByTranche} hasAgreement={Boolean(grant)} terminated={terminated} />
        <RecentChanges historyQuery={historyQuery} onShowHistory={onShowHistory} />
      </Stack>
    </Box>
  );
}
