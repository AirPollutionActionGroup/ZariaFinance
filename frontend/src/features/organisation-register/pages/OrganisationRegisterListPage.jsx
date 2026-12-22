import { useMemo, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import AddIcon from '@mui/icons-material/Add';
import {
  DataTable,
  FilterChips,
  IdentityCell,
  PageHeader,
  SearchField,
  StatStrip,
  StatusChip,
} from '../../../shared/components/index.js';
import { useOrganisations } from '../hooks/useOrganisations.js';
import { ORGANISATION_STATUS_TONE } from '../constants.js';

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'INACTIVE', label: 'Inactive' },
];

const place = (row) => [row.cityName, row.stateName].filter(Boolean).join(', ') || '—';

export function OrganisationRegisterListPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const organisationsQuery = useOrganisations(search);
  const organisations = useMemo(() => organisationsQuery.data || [], [organisationsQuery.data]);

  const counts = useMemo(() => {
    const c = { All: organisations.length };
    for (const s of STATUSES) c[s.value] = organisations.filter((o) => o.status === s.value).length;
    return c;
  }, [organisations]);

  const rows = useMemo(
    () => (statusFilter === 'All' ? organisations : organisations.filter((o) => o.status === statusFilter)),
    [organisations, statusFilter],
  );

  const filtering = Boolean(search.trim()) || statusFilter !== 'All';
  const states = new Set(organisations.map((o) => o.stateName).filter(Boolean)).size;
  const register = () => navigate('/organisation-register/new');

  const columns = [
    {
      key: 'name',
      header: 'ORGANISATION',
      sortValue: (r) => r.name,
      render: (r) => (
        <IdentityCell
          square
          name={r.name}
          secondary={
            r.shortName ? (
              <Box component="span" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 }}>
                {r.shortName}
              </Box>
            ) : null
          }
        />
      ),
    },
    {
      key: 'place',
      header: 'LOCATION',
      sortValue: (r) => place(r),
      render: (r) => <Typography sx={{ fontSize: 13.5 }}>{place(r)}</Typography>,
    },
    {
      key: 'contact',
      header: 'CONTACT',
      render: (r) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 13.5 }}>{r.email || '—'}</Typography>
          {r.phone ? (
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{r.phone}</Typography>
          ) : null}
        </Box>
      ),
    },
    {
      key: 'status',
      header: 'STATUS',
      width: 120,
      render: (r) => <StatusChip label={r.statusLabel} tone={ORGANISATION_STATUS_TONE[r.status] || 'neutral'} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Organisation Register"
        subtitle="Partner organisations and entities. People choose one of these when they ask for an account."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={register}>
            New registration
          </Button>
        }
      />

      {organisations.length ? (
        <StatStrip
          sx={{ mb: 2.5 }}
          stats={[
            { label: 'Organisations', value: counts.All, note: `Across ${states} ${states === 1 ? 'state' : 'states'}` },
            { label: 'Active', value: counts.ACTIVE, note: 'Shown on the sign-up page' },
            { label: 'Pending', value: counts.PENDING, note: 'Not yet active' },
            { label: 'Inactive', value: counts.INACTIVE, note: 'Hidden from sign-up' },
          ]}
        />
      ) : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2, alignItems: { md: 'center' } }}>
        <FilterChips
          ariaLabel="Organisation status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[{ value: 'All', label: 'All', count: counts.All }, ...STATUSES.map((s) => ({ ...s, count: counts[s.value] }))]}
        />
        <Box sx={{ flex: 1 }} />
        <Box sx={{ width: { xs: '100%', md: 320 } }}>
          <SearchField value={search} onChange={setSearch} placeholder="Search by name or short name…" />
        </Box>
      </Stack>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        isLoading={organisationsQuery.isPending}
        error={organisationsQuery.isError ? organisationsQuery.error : null}
        onRetry={organisationsQuery.refetch}
        onRowClick={(row) => navigate(`/organisation-register/${row.id}`)}
        defaultSort={{ key: 'name', direction: 'asc' }}
        emptyTitle={filtering ? 'No organisations match' : 'No organisations yet'}
        emptyDescription={
          filtering
            ? 'Try another status or search.'
            : 'Register your first partner organisation. Once it is active, people can pick it when they ask for an account.'
        }
        emptyAction={
          filtering ? (
            <Button
              size="small"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
              }}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Clear filters
            </Button>
          ) : (
            <Button variant="contained" startIcon={<AddIcon />} onClick={register}>
              Register an organisation
            </Button>
          )
        }
      />
    </>
  );
}
