import { useMemo, useState } from 'react';
import { Box, Button, ButtonBase, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useNavigate } from 'react-router-dom';
import AddIcon from '@mui/icons-material/Add';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import {
  ConfirmDialog,
  DataTable,
  FilterChips,
  IdentityCell,
  PageHeader,
  SearchField,
  StatStrip,
  StatusChip,
} from '../../../shared/components/index.js';
import { ManageRoleUsersDialog } from '../components/ManageRoleUsersDialog.jsx';
import { useRoles, useRoleLifecycle } from '../hooks/useRoles.js';
import { PERMISSION_ROLE_LABEL, ROLE_STATUS_TONE } from '../constants.js';

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

/** Assigned users against the limit, with a thin bar; opens the manage-users dialog. */
function UsersCell({ role, onManage }) {
  const limit = Number(role.userLimit);
  const hasLimit = role.userLimit !== '' && role.userLimit != null && !Number.isNaN(limit) && limit > 0;
  const assigned = role.assignedUserCount ?? 0;
  const share = hasLimit ? Math.min(100, (assigned / limit) * 100) : 0;
  return (
    <ButtonBase
      onClick={(e) => {
        e.stopPropagation();
        onManage(role);
      }}
      aria-label={`Manage users of ${role.roleName}`}
      sx={{ display: 'block', textAlign: 'left', borderRadius: 1.5, px: 1, py: 0.5, mx: -1, width: 150, '&:hover': { bgcolor: (t) => alpha(t.palette.text.primary, 0.05) } }}
    >
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <GroupOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
        <Typography sx={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{role.userLimitLabel}</Typography>
        {role.isAtUserLimit ? <Chip size="small" label="Full" color="error" variant="outlined" sx={{ height: 18, fontSize: 10.5, fontWeight: 700 }} /> : null}
      </Stack>
      {hasLimit ? (
        <LinearProgress
          variant="determinate"
          value={share}
          aria-hidden
          sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: (t) => alpha(t.palette.text.primary, 0.08), '& .MuiLinearProgress-bar': { borderRadius: 2, bgcolor: role.isAtUserLimit ? 'error.main' : 'text.primary' } }}
        />
      ) : (
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.25 }}>No limit</Typography>
      )}
    </ButtonBase>
  );
}

export function RoleDirectoryListPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [roleToToggle, setRoleToToggle] = useState(null);
  const [roleToManage, setRoleToManage] = useState(null);
  const rolesQuery = useRoles(search);
  const roleLifecycle = useRoleLifecycle();
  const roles = useMemo(() => rolesQuery.data || [], [rolesQuery.data]);

  const counts = useMemo(() => {
    const c = { All: roles.length };
    for (const s of STATUSES) c[s.value] = roles.filter((r) => r.status === s.value).length;
    return c;
  }, [roles]);
  const assignedTotal = roles.reduce((sum, r) => sum + (r.assignedUserCount ?? 0), 0);
  const fullRoles = roles.filter((r) => r.isAtUserLimit).length;

  const rows = useMemo(
    () => (statusFilter === 'All' ? roles : roles.filter((r) => r.status === statusFilter)),
    [roles, statusFilter],
  );

  const filtering = Boolean(search.trim()) || statusFilter !== 'All';
  const create = () => navigate('/role-directory/new');

  const handleConfirmStatusChange = async () => {
    if (!roleToToggle) return;
    const action = roleToToggle.status === 'ACTIVE' ? 'deactivate' : 'activate';
    await roleLifecycle.mutateAsync({ id: roleToToggle.id, action });
    setRoleToToggle(null);
  };

  const columns = [
    {
      key: 'roleName',
      header: 'ROLE',
      sortValue: (r) => r.roleName,
      render: (r) => (
        <IdentityCell
          square
          name={r.roleName}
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
      key: 'permissionRole',
      header: 'ACCESS',
      sortValue: (r) => PERMISSION_ROLE_LABEL[r.permissionRole] || r.permissionRole || '',
      render: (r) => (
        <Chip
          size="small"
          label={PERMISSION_ROLE_LABEL[r.permissionRole] || r.permissionRole || '—'}
          sx={{ fontWeight: 600, fontSize: 12, bgcolor: (t) => alpha(t.palette.text.primary, 0.06) }}
        />
      ),
    },
    {
      key: 'userLimit',
      header: 'USERS',
      width: 180,
      sortValue: (r) => r.assignedUserCount ?? 0,
      render: (r) => <UsersCell role={r} onManage={setRoleToManage} />,
    },
    {
      key: 'status',
      header: 'STATUS',
      width: 120,
      render: (r) => <StatusChip label={r.statusLabel} tone={ROLE_STATUS_TONE[r.status] || 'neutral'} />,
    },
    {
      key: 'action',
      header: '',
      width: 130,
      align: 'right',
      render: (r) => (
        <Button
          size="small"
          color={r.status === 'ACTIVE' ? 'inherit' : 'success'}
          variant="outlined"
          onClick={(e) => {
            e.stopPropagation();
            setRoleToToggle(r);
          }}
          sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap', borderColor: 'divider' }}
        >
          {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        </Button>
      ),
    },
  ];

  const toActive = roleToToggle?.status !== 'ACTIVE';
  const dialogDescription = roleToToggle
    ? toActive
      ? `Activate “${roleToToggle.roleName}”? It will show again on the sign-up page.`
      : `Deactivate “${roleToToggle.roleName}”? It will no longer show on the sign-up page. Users already assigned to it stay assigned.`
    : '';

  return (
    <>
      <PageHeader
        title="Role Directory"
        subtitle="Roles people can hold in your organisation, and the access each one gives."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={create}>
            New role
          </Button>
        }
      />

      {roles.length ? (
        <StatStrip
          sx={{ mb: 2.5 }}
          stats={[
            { label: 'Roles', value: counts.All, note: `${counts.ACTIVE} active` },
            { label: 'Active', value: counts.ACTIVE, note: 'Shown on the sign-up page' },
            { label: 'Inactive', value: counts.INACTIVE, note: 'Hidden from sign-up' },
            { label: 'Users assigned', value: assignedTotal, note: fullRoles ? `${fullRoles} ${fullRoles === 1 ? 'role is' : 'roles are'} full` : 'No role is full' },
          ]}
        />
      ) : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2, alignItems: { md: 'center' } }}>
        <FilterChips
          ariaLabel="Role status"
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
        getRowKey={(r) => r.id}
        isLoading={rolesQuery.isPending}
        error={rolesQuery.isError ? rolesQuery.error : null}
        onRetry={rolesQuery.refetch}
        defaultSort={{ key: 'roleName', direction: 'asc' }}
        emptyTitle={filtering ? 'No roles match' : 'No roles yet'}
        emptyDescription={
          filtering
            ? 'Try another status or search.'
            : 'Create a role for each job in your organisation, such as CEO or HR Manager, and choose the access it gives.'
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
            <Button variant="contained" startIcon={<AddIcon />} onClick={create}>
              Create a role
            </Button>
          )
        }
      />

      <ConfirmDialog
        open={Boolean(roleToToggle)}
        title={toActive ? 'Activate role' : 'Deactivate role'}
        description={dialogDescription}
        confirmLabel={toActive ? 'Activate' : 'Deactivate'}
        confirmColor={toActive ? 'primary' : 'warning'}
        onConfirm={handleConfirmStatusChange}
        onClose={() => setRoleToToggle(null)}
      />

      <ManageRoleUsersDialog open={Boolean(roleToManage)} role={roleToManage} onClose={() => setRoleToManage(null)} />
    </>
  );
}
