import { useState } from 'react';
import { Box, Button, Card, Grid, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { DataTable, ErrorState, LoadingState, PageHeader, StatusChip } from '../../../shared/components/index.js';
import { formatInr } from '../../../lib/format/currency.js';
import { formatDate } from '../../../lib/format/date.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { useFundingRecords } from '../../funding-agreements/hooks/useFunding.js';
import { useInflowBudgetLines } from '../../inflow-budget/hooks/useInflowBudget.js';
import { grantsByStage, grantsFromFunding, grantsWithDonorStatusClash, receiptsDue, recentGrants } from '../services/dashboardService.js';
import { useDashboardSummary } from '../hooks/useDashboardSummary.js';
import { FundingChainCard } from '../components/FundingChainCard.jsx';
import { ReceiptsDueCard } from '../components/ReceiptsDueCard.jsx';
import { RecordsDialog } from '../components/RecordsDialog.jsx';
import { GovernanceAlert } from '../components/GovernanceAlert.jsx';
import { KpiStrip } from '../components/KpiStrip.jsx';
import HandshakeOutlinedIcon from '@mui/icons-material/HandshakeOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';

/** An agreement's chip colour by its funding stage — approved green, waiting amber, closed / cancelled grey. */
function stageTone(row) {
  if (row.status === 'CANCELLED') return 'error';
  if (row.isActive === false) return 'neutral';
  if (row.stage === 'approved') return 'success';
  if (row.stage === 'pending') return 'warning';
  return 'info';
}

const statusOf = (row) => (row.status === 'CANCELLED' ? 'Terminated' : row.statusLabel || '—');

const statusColumn = {
  key: 'statusLabel',
  header: 'Status',
  render: (row) => <StatusChip label={statusOf(row)} tone={stageTone(row)} />,
};

/** What the quick-look dialogs share: search, status chips, a committed total, rows that open the agreement. */
const grantDialogProps = {
  searchText: (row) => [row.profileCode, row.agreementName, row.donorName].filter(Boolean).join(' '),
  groupOf: statusOf,
  amountOf: (row) => row.totalGrantAmount,
  formatAmount: (v) => `${formatInr(Math.round(v))} committed`,
};

/** Two letters for a donor's avatar: first letters of the first two words. */
const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

const recentColumns = [
  {
    key: 'agreementName',
    header: 'Agreement',
    render: (row) => (
      <Box sx={{ minWidth: 0, py: 0.25 }}>
        <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 600, maxWidth: 360 }}>
          {row.agreementName || 'Untitled agreement'}
        </Typography>
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary', fontFamily: 'monospace' }}>{row.profileCode}</Typography>
      </Box>
    ),
  },
  {
    key: 'donorName',
    header: 'Donor',
    render: (row) => (
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            fontSize: 11,
            fontWeight: 700,
            bgcolor: 'var(--card2)',
            border: '1px solid var(--line)',
            color: 'text.secondary',
          }}
        >
          {initials(row.donorName)}
        </Box>
        <Typography noWrap sx={{ fontSize: 13 }}>
          {row.donorName || '—'}
        </Typography>
      </Stack>
    ),
  },
  {
    key: 'startDate',
    header: 'Starts',
    render: (row) => <Box sx={{ fontSize: 13, color: 'text.secondary', whiteSpace: 'nowrap' }}>{row.startDate ? formatDate(row.startDate) : '—'}</Box>,
  },
  {
    key: 'committed',
    header: 'Committed',
    align: 'right',
    render: (row) => (
      <Box sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, whiteSpace: 'nowrap' }}>
        {formatInr(Math.round(Number(row.totalGrantAmount) || 0))}
      </Box>
    ),
  },
  statusColumn,
  {
    key: 'open',
    header: '',
    align: 'right',
    render: () => <ChevronRightRoundedIcon sx={{ fontSize: 18, color: 'text.secondary', display: 'block', ml: 'auto' }} />,
  },
];

/**
 * Landing dashboard: where the money stands (server summary — committed,
 * received from credit notes, open, written off), what donors still owe (the
 * Inflow Budget lines due or late), and the latest agreements.
 */
export function DashboardPage() {
  const summaryQuery = useDashboardSummary();
  const donorsQuery = useDonors('');
  const fundingQuery = useFundingRecords();
  const linesQuery = useInflowBudgetLines();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null); // 'grants' | 'clash' | 'cancelled' | null

  const failed = [summaryQuery, donorsQuery, linesQuery].find((q) => q.isError);
  if (summaryQuery.isPending || donorsQuery.isPending || fundingQuery.isPending || linesQuery.isPending) {
    return <LoadingState label="Loading dashboard…" />;
  }
  if (failed) return <ErrorState error={failed.error} onRetry={failed.refetch} />;
  if (fundingQuery.error) return <ErrorState error={fundingQuery.error} onRetry={fundingQuery.refetch} />;

  const summary = summaryQuery.data;
  const donors = donorsQuery.data;
  const grants = grantsFromFunding(fundingQuery.records);
  const clashGrants = grantsWithDonorStatusClash(donors, grants);
  const cancelledGrants = grants.filter((g) => g.status === 'CANCELLED');
  // Running = what the server counts in committed: not cancelled or closed, and its donor active.
  const inactiveDonorIds = new Set(donors.filter((d) => d.isActive === false).map((d) => d.id));
  const runningGrants = grants.filter((g) => g.status !== 'CANCELLED' && g.isActive !== false && !inactiveDonorIds.has(g.donorId));
  const stages = grantsByStage(runningGrants);
  const stageColor = { approved: 'var(--ok)', pending: 'var(--warn)' };
  const agreementBars = [
    ...stages.map((s) => ({ label: s.label, count: s.count, color: stageColor[s.stage] || 'var(--info)' })),
    { label: 'Terminated', count: cancelledGrants.length, color: 'var(--err)' },
    { label: 'Blocked (inactive donor)', count: grants.filter((g) => inactiveDonorIds.has(g.donorId)).length, color: 'var(--muted)' },
  ].filter((a) => a.count > 0);
  // A terminated agreement's tranches are written off, not owed.
  const terminatedProfiles = new Set(
    fundingQuery.records.filter((r) => r.agreementStatus === 'CANCELLED' && r.profileCode).map((r) => r.profileCode),
  );
  const owedLines = (linesQuery.data || []).filter((l) => !terminatedProfiles.has(l.profileCode));
  const due = receiptsDue(owedLines, new Date(), 30);

  const received = Number(summary.received) || 0;
  const open = Number(summary.open) || 0;
  const writeOff = Number(summary.writeOff) || 0;
  const collected = received + open > 0 ? Math.round((100 * received) / (received + open)) : 0;

  const kpis = [
    {
      key: 'committed',
      label: 'Funding committed',
      value: formatInr(summary.committed),
      hint: `${runningGrants.length} running agreement${runningGrants.length === 1 ? '' : 's'}`,
      icon: HandshakeOutlinedIcon,
      color: 'var(--info)',
      bg: 'var(--info-bg)',
      onClick: () => setDialog('grants'),
    },
    {
      key: 'received',
      label: 'Funds received',
      value: formatInr(received),
      hint: `${collected}% collected`,
      icon: SavingsOutlinedIcon,
      color: 'var(--ok)',
      bg: 'var(--ok-bg)',
      valueColor: 'success.main',
      onClick: () => navigate('/receipt-vouchers'),
    },
    {
      key: 'outstanding',
      label: 'Outstanding',
      value: formatInr(open),
      hint: due.overdue.count ? (
        <Box component="span" sx={{ color: 'error.main', fontWeight: 600 }}>
          {formatInr(due.overdue.amount)} overdue
        </Box>
      ) : (
        'nothing overdue'
      ),
      icon: ScheduleOutlinedIcon,
      color: 'var(--warn)',
      bg: 'var(--warn-bg)',
      onClick: () => navigate('/inflow-budget'),
    },
    {
      key: 'writeoff',
      label: 'Written off',
      value: formatInr(writeOff),
      hint: summary.cancelledGrantCount
        ? `${summary.cancelledGrantCount} terminated agreement${summary.cancelledGrantCount === 1 ? '' : 's'}`
        : 'no terminated agreements',
      icon: BlockOutlinedIcon,
      color: 'var(--err)',
      bg: 'var(--err-bg)',
      onClick: cancelledGrants.length ? () => setDialog('cancelled') : null,
    },
  ];

  return (
    <>
      <PageHeader
        compact
        title="Dashboard"
        actions={
          <Typography variant="caption" color="text.secondary" sx={{ px: 1.25, py: 0.5, borderRadius: 5, border: '1px solid var(--line)', whiteSpace: 'nowrap' }}>
            As of {formatDate(new Date())}
          </Typography>
        }
      />

      <Stack spacing={2}>
        <GovernanceAlert
          grants={clashGrants}
          onOpenGrant={(g) => navigate(g.profileId ? `/funding/${g.profileId}` : '/funding')}
          onViewAll={() => setDialog('clash')}
        />

        <KpiStrip kpis={kpis} />

        <Grid container spacing={2}>
          <Grid id="tour-funding-chain" size={{ xs: 12, lg: 7 }}>
            <FundingChainCard totals={summary} agreements={agreementBars} />
          </Grid>
          <Grid size={{ xs: 12, lg: 5 }}>
            <ReceiptsDueCard lines={owedLines} />
          </Grid>
        </Grid>

        <Card id="tour-recent-grants" sx={{ overflow: 'hidden' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ px: 2.5, pt: 2.25, pb: 1.5, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Typography variant="h6" sx={{ fontSize: 17 }}>
                  Recent agreements
                </Typography>
                <Box
                  component="span"
                  sx={{ fontSize: 11.5, fontWeight: 700, px: 1, py: 0.2, borderRadius: 5, bgcolor: 'var(--card2)', border: '1px solid var(--line)', color: 'text.secondary' }}
                >
                  {grants.length}
                </Box>
              </Stack>
              <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>
                Latest by start date — open one for its terms, tranches and history.
              </Typography>
            </Box>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => navigate('/funding')}
              sx={{ alignSelf: { xs: 'flex-start', sm: 'center' }, borderColor: 'var(--line)', fontWeight: 600 }}
            >
              View all
            </Button>
          </Stack>
          <DataTable
            flat
            dense
            columns={recentColumns}
            rows={recentGrants(grants, 6)}
            getRowKey={(row) => row.id}
            emptyTitle="No grant agreements yet"
            emptyDescription="Once grants are recorded they will appear here."
            onRowClick={(row) => navigate(row.profileId ? `/funding/${row.profileId}` : '/funding')}
          />
        </Card>
      </Stack>

      {[
        {
          key: 'clash',
          title: 'Active grants on an inactive donor',
          subtitle: 'Terminate the agreement or reactivate the donor.',
          rows: clashGrants,
        },
        { key: 'cancelled', title: 'Terminated agreements', subtitle: 'What these never brought in is written off.', rows: cancelledGrants },
        { key: 'grants', title: 'Grant agreements', subtitle: 'Every agreement on record — open one for its terms and tranches.', rows: grants },
      ].map((d) => (
        <RecordsDialog
          key={d.key}
          open={dialog === d.key}
          onClose={() => setDialog(null)}
          title={d.title}
          subtitle={d.subtitle}
          columns={recentColumns}
          rows={d.rows}
          {...grantDialogProps}
          onRowClick={(row) => navigate(row.profileId ? `/funding/${row.profileId}` : '/funding')}
          primaryAction={{ label: 'Open Funding Agreements', onClick: () => navigate('/funding') }}
        />
      ))}
    </>
  );
}
