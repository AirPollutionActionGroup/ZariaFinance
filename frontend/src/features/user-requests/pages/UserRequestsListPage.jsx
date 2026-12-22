import { useMemo, useState } from 'react';
import { Box, Button, MenuItem, Select, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import EastIcon from '@mui/icons-material/East';
import {
  DataTable,
  FilterChips,
  IdentityCell,
  PageHeader,
  SearchField,
  StatStrip,
  StatusChip,
} from '../../../shared/components/index.js';
import { useUserRequests } from '../hooks/useUserRequests.js';
import { USER_REQUEST_STATUS_TONE } from '../constants.js';

const STATUSES = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function UserRequestsListPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [organisationFilter, setOrganisationFilter] = useState('All');
  const requestsQuery = useUserRequests();
  const requests = useMemo(() => requestsQuery.data || [], [requestsQuery.data]);

  const counts = useMemo(() => {
    const c = { All: requests.length };
    for (const s of STATUSES) c[s.value] = requests.filter((r) => r.approvalStatus === s.value).length;
    return c;
  }, [requests]);

  const organisationOptions = useMemo(() => {
    const names = new Set(requests.map((r) => r.organisation).filter((n) => n && n !== '—'));
    return ['All', ...Array.from(names).sort((a, b) => a.localeCompare(b))];
  }, [requests]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((r) => {
      const matchesSearch =
        !term || [r.name, r.email, r.role, r.organisation].some((v) => String(v || '').toLowerCase().includes(term));
      const matchesStatus = statusFilter === 'All' || r.approvalStatus === statusFilter;
      const matchesOrganisation = organisationFilter === 'All' || r.organisation === organisationFilter;
      return matchesSearch && matchesStatus && matchesOrganisation;
    });
  }, [requests, search, statusFilter, organisationFilter]);

  const filtering = Boolean(search.trim()) || statusFilter !== 'All' || organisationFilter !== 'All';

  const columns = [
    {
      key: 'name',
      header: 'APPLICANT',
      sortValue: (r) => r.name,
      render: (r) => <IdentityCell name={r.name} secondary={r.email} />,
    },
    {
      key: 'phone',
      header: 'PHONE',
      render: (r) => (
        <Box component="span" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          {r.phone || '—'}
        </Box>
      ),
    },
    {
      key: 'role',
      header: 'ROLE · ORGANISATION',
      sortValue: (r) => r.role,
      render: (r) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 13.5, fontWeight: 500 }}>{r.role}</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>{r.organisation}</Typography>
        </Box>
      ),
    },
    {
      key: 'createdAt',
      header: 'REQUESTED',
      sortValue: (r) => r.createdAt || '',
      render: (r) => (
        <Typography sx={{ fontSize: 13, color: 'text.secondary', whiteSpace: 'nowrap' }}>{r.createdAtLabel}</Typography>
      ),
    },
    {
      key: 'status',
      header: 'STATUS',
      width: 120,
      render: (r) => <StatusChip label={r.statusLabel} tone={USER_REQUEST_STATUS_TONE[r.approvalStatus] || 'neutral'} />,
    },
    {
      key: 'open',
      header: '',
      width: 110,
      align: 'right',
      render: (r) => (
        <Button
          size="small"
          variant={r.approvalStatus === 'PENDING' ? 'contained' : 'text'}
          endIcon={<EastIcon sx={{ fontSize: 15 }} />}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/user-requests/${r.id}`);
          }}
          sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          {r.approvalStatus === 'PENDING' ? 'Review' : 'View'}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="User Requests"
        subtitle="People who asked for an account. Review each request, then approve or reject it."
      />

      {requests.length ? (
        <StatStrip
          sx={{ mb: 2.5 }}
          stats={[
            { label: 'Requests', value: counts.All, note: 'All time' },
            { label: 'Pending', value: counts.PENDING, note: counts.PENDING ? 'Waiting for review' : 'Nothing waiting' },
            { label: 'Approved', value: counts.APPROVED, note: 'Can sign in' },
            { label: 'Rejected', value: counts.REJECTED, note: 'Not given access' },
          ]}
        />
      ) : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2, alignItems: { md: 'center' } }}>
        <FilterChips
          ariaLabel="Request status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[{ value: 'All', label: 'All', count: counts.All }, ...STATUSES.map((s) => ({ ...s, count: counts[s.value] }))]}
        />
        <Box sx={{ flex: 1 }} />
        <Box sx={{ width: { xs: '100%', md: 300 } }}>
          <SearchField value={search} onChange={setSearch} placeholder="Search name, email, role…" />
        </Box>
        <Select
          size="small"
          value={organisationFilter}
          onChange={(e) => setOrganisationFilter(e.target.value)}
          sx={{ minWidth: 190 }}
          inputProps={{ 'aria-label': 'Organisation' }}
        >
          {organisationOptions.map((name) => (
            <MenuItem key={name} value={name}>
              {name === 'All' ? 'All organisations' : name}
            </MenuItem>
          ))}
        </Select>
      </Stack>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        isLoading={requestsQuery.isPending}
        error={requestsQuery.isError ? requestsQuery.error : null}
        onRetry={requestsQuery.refetch}
        defaultSort={{ key: 'createdAt', direction: 'desc' }}
        emptyTitle={filtering ? 'No requests match' : 'No requests yet'}
        emptyDescription={
          filtering
            ? 'Try another status, organisation or search.'
            : 'When someone asks for an account on the sign-up page, their request appears here for review.'
        }
        emptyAction={
          filtering ? (
            <Button
              size="small"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
                setOrganisationFilter('All');
              }}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Clear filters
            </Button>
          ) : null
        }
        onRowClick={(row) => navigate(`/user-requests/${row.id}`)}
      />
      {rows.length && filtering ? (
        <Typography sx={{ mt: 1, fontSize: 12.5, color: 'text.secondary' }}>
          Showing {plural(rows.length, 'request')} of {requests.length}.
        </Typography>
      ) : null}
    </>
  );
}
