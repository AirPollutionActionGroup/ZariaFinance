import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  ListItemText,
  MenuItem,
  OutlinedInput,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ApartmentIcon from '@mui/icons-material/Apartment';
import BadgeIcon from '@mui/icons-material/Badge';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import CategoryIcon from '@mui/icons-material/Category';
import TuneIcon from '@mui/icons-material/Tune';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import ContactPageIcon from '@mui/icons-material/ContactPage';
import PublicIcon from '@mui/icons-material/Public';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import ShareLocationIcon from '@mui/icons-material/ShareLocation';
import LocationCityIcon from '@mui/icons-material/LocationCity';
import { useSearchParams } from 'react-router-dom';
import { BudgetCategoryTab } from '../components/BudgetCategoryTab.jsx';
import { GeographyTab } from '../../geography/components/GeographyTab.jsx';
import { useGeographyMasters } from '../../geography/hooks/useGeographyMasters.js';
import { DocumentTypeTab } from '../components/DocumentTypeTab.jsx';
import { OverBudgetReasonTab } from '../components/OverBudgetReasonTab.jsx';
import { ReleaseCriterionTypeTab } from '../components/ReleaseCriterionTypeTab.jsx';
import { FundSuggestionWeightsTab } from '../components/FundSuggestionWeightsTab.jsx';
import {
  MasterToolbar,
  NameCell,
  actionsColumn,
  applyStatusFilter,
  statusColumn,
  toggleDialogText,
} from '../components/MasterListParts.jsx';
import { ConfirmDialog, DataTable, StatusChip } from '../../../shared/components/index.js';
import { MasterHeading, MasterNav } from '../components/MasterNav.jsx';
import { useDocumentTypes } from '../hooks/useDocumentTypes.js';
import { useOverBudgetReasons } from '../hooks/useOverBudgetReasons.js';
import { useReleaseCriterionTypes } from '../hooks/useReleaseCriterionTypes.js';
import { useBudgetCategories } from '../hooks/useBudgetCategories.js';
import { useCreateDepartment, useDepartmentLifecycle, useDepartments, useUpdateDepartment } from '../hooks/useDepartments.js';
import { useCreateDesignation, useDesignationLifecycle, useDesignations, useUpdateDesignation } from '../hooks/useDesignations.js';
import { useCreateDonorType, useDonorTypeLifecycle, useDonorTypes, useUpdateDonorType } from '../hooks/useDonorTypes.js';

/**
 * The masters, in tab order. `id` is also the ?tab= value, so links such as
 * /masters?tab=fund-suggestion (from the debit note's fund suggestions) open
 * that master directly.
 */
const MASTERS = [
  {
    id: 'department',
    group: 'People',
    label: 'Departments',
    icon: ApartmentIcon,
    addLabel: 'New department',
    hint: 'Teams for designations',
    description: 'The teams that designations belong to.',
  },
  {
    id: 'designation',
    group: 'People',
    label: 'Designations',
    icon: BadgeIcon,
    addLabel: 'New designation',
    hint: 'Job titles and sign-offs',
    description: 'Job titles, used for employees, sign-offs and reminders.',
  },
  {
    id: 'donor-type',
    group: 'Donors',
    label: 'Donor types',
    icon: VolunteerActivismIcon,
    addLabel: 'New donor type',
    hint: 'Donor kinds and books',
    description: 'Kinds of donor, and which fund sources and books (LC / FC) each can give through.',
  },
  {
    id: 'document-type',
    group: 'Donors',
    label: 'Document types',
    icon: ContactPageIcon,
    addLabel: 'New document type',
    hint: 'Donor ID and tax papers',
    description: 'ID and tax documents collected from donors.',
  },
  {
    id: 'release-criterion',
    group: 'Donors',
    label: 'Release criteria',
    icon: FactCheckOutlinedIcon,
    addLabel: 'New criterion',
    hint: 'When a tranche is released',
    description: 'What must happen before a tranche is released — offered on the funding form, in this order.',
  },
  {
    id: 'budget-category',
    group: 'Finance',
    label: 'Budget categories',
    icon: CategoryIcon,
    addLabel: 'New budget category',
    hint: 'Cost heads for budgets',
    description: 'Cost heads used on budget lines and in spending limits.',
  },
  {
    id: 'over-budget-reason',
    group: 'Finance',
    label: 'Over-budget reasons',
    icon: TrendingUpRoundedIcon,
    addLabel: 'New reason',
    hint: 'Why a line went over budget',
    description: 'Reasons a debit note can give when it takes a budget line over budget.',
  },
  {
    id: 'countries',
    group: 'Geography',
    label: 'Countries',
    icon: PublicIcon,
    hint: 'Donor and address countries',
    description: 'Countries for donor addresses and foreign donors’ home country.',
  },
  {
    id: 'states',
    group: 'Geography',
    label: 'States',
    icon: MapOutlinedIcon,
    hint: 'States of each country',
    description: 'States of each country, for addresses, employees, programmes and budgets.',
  },
  {
    id: 'districts',
    group: 'Geography',
    label: 'Districts',
    icon: ShareLocationIcon,
    hint: 'Districts of each state',
    description: 'Districts of each state — every city is saved under one.',
  },
  {
    id: 'cities',
    group: 'Geography',
    label: 'Cities',
    icon: LocationCityIcon,
    hint: 'Cities of each district',
    description: 'Cities, picked by state on donor, employee and programme forms and in imports.',
  },
  {
    id: 'fund-suggestion',
    group: 'Finance',
    label: 'Fund suggestion',
    icon: TuneIcon,
    hint: 'How funds are ranked',
    description: 'How a debit note scores the eligible funds to suggest the best one.',
  },
];

/** { active, total } for a list of rows with a status. */
const countOf = (rows) => (rows ? { total: rows.length, active: rows.filter((r) => r.status === 'ACTIVE').length } : null);

const DOMICILE_LABEL = { DOMESTIC: 'Domestic', FOREIGN: 'Foreign' };

export function MasterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab = MASTERS.some((m) => m.id === tabParam) ? tabParam : 'department';
  const active = MASTERS.find((m) => m.id === activeTab);
  const selectTab = (id) => setSearchParams(id === 'department' ? {} : { tab: id }, { replace: true });

  // Departments State
  const [deptSearch, setDeptSearch] = useState('');
  const [deptStatusFilter, setDeptStatusFilter] = useState('All');
  const [deptToToggle, setDeptToToggle] = useState(null);
  const [newDeptOpen, setNewDeptOpen] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptStatus, setNewDeptStatus] = useState('Active');
  const [editingDept, setEditingDept] = useState(null); // the row being edited; null when adding

  // Designations State
  const [desigSearch, setDesigSearch] = useState('');
  const [desigStatusFilter, setDesigStatusFilter] = useState('All');
  const [desigToToggle, setDesigToToggle] = useState(null);
  const [newDesigOpen, setNewDesigOpen] = useState(false);
  const [newDesigName, setNewDesigName] = useState('');
  const [newDesigDepartmentId, setNewDesigDepartmentId] = useState('');
  const [newDesigStatus, setNewDesigStatus] = useState('Active');
  const [editingDesig, setEditingDesig] = useState(null);

  // Donor Types State
  const [donorTypeSearch, setDonorTypeSearch] = useState('');
  const [donorTypeStatusFilter, setDonorTypeStatusFilter] = useState('All');
  const [donorTypeToToggle, setDonorTypeToToggle] = useState(null);
  const [newDonorTypeOpen, setNewDonorTypeOpen] = useState(false);
  const [newDonorTypeName, setNewDonorTypeName] = useState('');
  const [newDonorTypeStatus, setNewDonorTypeStatus] = useState('Active');
  const [newDonorTypeFundSourceDomiciles, setNewDonorTypeFundSourceDomiciles] = useState([]);
  const [newDonorTypeContributionTypes, setNewDonorTypeContributionTypes] = useState([]);
  const [editingDonorType, setEditingDonorType] = useState(null);

  // Budget Category / Document Type — the tab components own their lists; this page only opens their Add dialogs.
  const [newBudgetCategoryOpen, setNewBudgetCategoryOpen] = useState(false);
  const [newDocumentTypeOpen, setNewDocumentTypeOpen] = useState(false);
  const [newReasonOpen, setNewReasonOpen] = useState(false);
  const [newCriterionTypeOpen, setNewCriterionTypeOpen] = useState(false);
  const [newGeographyOpen, setNewGeographyOpen] = useState(false);

  const departmentsQuery = useDepartments(deptSearch);
  const createDepartment = useCreateDepartment();
  const departmentLifecycle = useDepartmentLifecycle();
  const updateDepartment = useUpdateDepartment();

  const designationsQuery = useDesignations(desigSearch);
  const createDesignation = useCreateDesignation();
  const designationLifecycle = useDesignationLifecycle();
  const updateDesignation = useUpdateDesignation();

  const donorTypesQuery = useDonorTypes(donorTypeSearch);
  const createDonorType = useCreateDonorType();
  const donorTypeLifecycle = useDonorTypeLifecycle();
  const updateDonorType = useUpdateDonorType();

  // Full, unsearched lists: the department dropdown on the Add Designation
  // dialog and the designation count per department. An empty search shares
  // the tabs' cache entries.
  const allDepartmentsQuery = useDepartments('');
  const allDesignationsQuery = useDesignations('');
  // Unsearched lists for the side list's counts (they share the tabs' cache).
  const allDonorTypesQuery = useDonorTypes('');
  const allDocumentTypesQuery = useDocumentTypes('');
  const allBudgetCategoriesQuery = useBudgetCategories('');
  const allReasonsQuery = useOverBudgetReasons('');
  const allCriterionTypesQuery = useReleaseCriterionTypes('');
  const allCountriesQuery = useGeographyMasters('countries');
  const allStatesQuery = useGeographyMasters('states');
  const allDistrictsQuery = useGeographyMasters('districts');
  const allCitiesQuery = useGeographyMasters('cities');
  const counts = {
    department: countOf(allDepartmentsQuery.data),
    designation: countOf(allDesignationsQuery.data),
    'donor-type': countOf(allDonorTypesQuery.data),
    'document-type': countOf(allDocumentTypesQuery.data),
    'budget-category': countOf(allBudgetCategoriesQuery.data),
    'over-budget-reason': countOf(allReasonsQuery.data),
    'release-criterion': countOf(allCriterionTypesQuery.data),
    countries: countOf(allCountriesQuery.data),
    states: countOf(allStatesQuery.data),
    districts: countOf(allDistrictsQuery.data),
    cities: countOf(allCitiesQuery.data),
  };

  // Defaults the Add Designation dialog's department to the first one loaded,
  // until the user picks a different one — computed, not stored, to avoid a
  // setState-in-effect render cascade.
  const selectedDesigDepartmentId = newDesigDepartmentId || allDepartmentsQuery.data?.[0]?.id || '';

  const departments = departmentsQuery.data || [];
  const designations = designationsQuery.data || [];
  const donorTypes = donorTypesQuery.data || [];
  const filteredDepartments = useMemo(
    () => applyStatusFilter(departmentsQuery.data || [], deptStatusFilter),
    [departmentsQuery.data, deptStatusFilter],
  );
  const filteredDesignations = useMemo(
    () => applyStatusFilter(designationsQuery.data || [], desigStatusFilter),
    [designationsQuery.data, desigStatusFilter],
  );
  const filteredDonorTypes = useMemo(
    () => applyStatusFilter(donorTypesQuery.data || [], donorTypeStatusFilter),
    [donorTypesQuery.data, donorTypeStatusFilter],
  );

  // How many designations each department has — shown on the department rows.
  const designationCountByDept = useMemo(() => {
    const counts = {};
    (allDesignationsQuery.data || []).forEach((d) => {
      counts[d.departmentName] = (counts[d.departmentName] || 0) + 1;
    });
    return counts;
  }, [allDesignationsQuery.data]);

  const toggle = (lifecycle, row, clear) => async () => {
    if (!row) return;
    await lifecycle.mutateAsync({ id: row.id, action: row.status === 'ACTIVE' ? 'deactivate' : 'activate' });
    clear(null);
  };

  // One dialog each for adding and editing: editingX is the row being edited, null when adding.
  const closeDeptDialog = () => {
    setNewDeptOpen(false);
    setEditingDept(null);
    setNewDeptName('');
    setNewDeptStatus('Active');
    createDepartment.reset();
    updateDepartment.reset();
  };
  const openEditDept = (row) => {
    setEditingDept(row);
    setNewDeptName(row.name);
    setNewDeptOpen(true);
  };
  const deptMutation = editingDept ? updateDepartment : createDepartment;

  const handleAddDepartment = async (e) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    try {
      if (editingDept) await updateDepartment.mutateAsync({ id: editingDept.id, name: newDeptName });
      else await createDepartment.mutateAsync({ name: newDeptName, status: newDeptStatus });
      closeDeptDialog();
    } catch {
      // Shown in the dialog.
    }
  };

  const closeDesigDialog = () => {
    setNewDesigOpen(false);
    setEditingDesig(null);
    setNewDesigName('');
    setNewDesigDepartmentId('');
    setNewDesigStatus('Active');
    createDesignation.reset();
    updateDesignation.reset();
  };
  const openEditDesig = (row) => {
    setEditingDesig(row);
    setNewDesigName(row.name);
    setNewDesigDepartmentId(row.departmentId ?? '');
    setNewDesigOpen(true);
  };
  const desigMutation = editingDesig ? updateDesignation : createDesignation;

  const handleAddDesignation = async (e) => {
    e.preventDefault();
    if (!newDesigName.trim() || !selectedDesigDepartmentId) return;
    try {
      if (editingDesig) {
        await updateDesignation.mutateAsync({ id: editingDesig.id, name: newDesigName, departmentId: selectedDesigDepartmentId });
      } else {
        await createDesignation.mutateAsync({ name: newDesigName, departmentId: selectedDesigDepartmentId, status: newDesigStatus });
      }
      closeDesigDialog();
    } catch {
      // Shown in the dialog.
    }
  };

  const closeDonorTypeDialog = () => {
    setNewDonorTypeOpen(false);
    setEditingDonorType(null);
    setNewDonorTypeName('');
    setNewDonorTypeStatus('Active');
    setNewDonorTypeFundSourceDomiciles([]);
    setNewDonorTypeContributionTypes([]);
    createDonorType.reset();
    updateDonorType.reset();
  };
  const openEditDonorType = (row) => {
    setEditingDonorType(row);
    setNewDonorTypeName(row.name);
    setNewDonorTypeFundSourceDomiciles(row.allowedFundSourceDomiciles || []);
    setNewDonorTypeContributionTypes(row.allowedContributionTypes || []);
    setNewDonorTypeOpen(true);
  };
  const donorTypeMutation = editingDonorType ? updateDonorType : createDonorType;

  const handleAddDonorType = async (e) => {
    e.preventDefault();
    if (!newDonorTypeName.trim()) return;
    const values = {
      name: newDonorTypeName,
      allowedFundSourceDomiciles: newDonorTypeFundSourceDomiciles,
      allowedContributionTypes: newDonorTypeContributionTypes,
    };
    try {
      if (editingDonorType) await updateDonorType.mutateAsync({ id: editingDonorType.id, ...values });
      else await createDonorType.mutateAsync({ ...values, status: newDonorTypeStatus });
      closeDonorTypeDialog();
    } catch {
      // Shown in the dialog.
    }
  };

  const departmentColumns = [
    {
      key: 'name',
      header: 'Department',
      sortValue: (r) => r.name,
      render: (r) => <NameCell name={r.name} mono />,
    },
    {
      key: 'designations',
      header: 'Designations',
      sortValue: (r) => designationCountByDept[r.name] || 0,
      render: (r) => {
        const n = designationCountByDept[r.name] || 0;
        return (
          <Typography variant="body2" color={n ? 'text.primary' : 'text.secondary'}>
            {n || '—'}
          </Typography>
        );
      },
    },
    statusColumn,
    actionsColumn({ onEdit: openEditDept, onToggle: setDeptToToggle }),
  ];

  const designationColumns = [
    {
      key: 'name',
      header: 'Designation',
      sortValue: (r) => r.name,
      render: (r) => <NameCell name={r.name} />,
    },
    {
      key: 'departmentName',
      header: 'Department',
      sortValue: (r) => r.departmentName,
      render: (r) => (
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12.5, color: 'text.secondary' }}>
          {r.departmentName || '—'}
        </Typography>
      ),
    },
    statusColumn,
    actionsColumn({ onEdit: openEditDesig, onToggle: setDesigToToggle }),
  ];

  const anyChip = (
    <Typography variant="caption" color="text.secondary">
      Any
    </Typography>
  );
  const donorTypeColumns = [
    {
      key: 'name',
      header: 'Donor type',
      sortValue: (r) => r.name,
      render: (r) => <NameCell name={r.name} />,
    },
    {
      key: 'allowedFundSourceDomiciles',
      header: 'Fund source',
      render: (r) =>
        r.allowedFundSourceDomiciles.length ? (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            {r.allowedFundSourceDomiciles.map((v) => (
              <StatusChip key={v} label={DOMICILE_LABEL[v] || v} tone={v === 'FOREIGN' ? 'graphite' : 'neutral'} />
            ))}
          </Stack>
        ) : (
          anyChip
        ),
    },
    {
      key: 'allowedContributionTypes',
      header: 'Contribution',
      render: (r) =>
        r.allowedContributionTypes.length ? (
          <Stack direction="row" spacing={0.5}>
            {r.allowedContributionTypes.map((v) => (
              <StatusChip key={v} label={v} tone="outlined" />
            ))}
          </Stack>
        ) : (
          anyChip
        ),
    },
    statusColumn,
    actionsColumn({ onEdit: openEditDonorType, onToggle: setDonorTypeToToggle }),
  ];

  const addAction = {
    department: () => setNewDeptOpen(true),
    designation: () => setNewDesigOpen(true),
    'donor-type': () => setNewDonorTypeOpen(true),
  }[activeTab];
  const addButton = addAction ? (
    <Button variant="contained" startIcon={<AddIcon />} onClick={addAction}>
      {active.addLabel}
    </Button>
  ) : null;

  const deptDialog = toggleDialogText(deptToToggle, 'department');
  const desigDialog = toggleDialogText(desigToToggle, 'designation');
  const donorTypeDialog = toggleDialogText(donorTypeToToggle, 'donor type');

  return (
    <Box>
      <Box sx={{ mb: 2.5 }}>
        <Typography component="h1" sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.015em' }}>
          Masters
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Lists and settings used across the finance, donor and HR modules.
        </Typography>
      </Box>

      {/* One settings panel: the menu on the left, the open master on the right. */}
      <Card
        sx={{
          display: 'grid',
          overflow: 'hidden',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '240px minmax(0, 1fr)' },
          minHeight: { md: 520 },
        }}
      >
        <MasterNav
          groups={['People', 'Donors', 'Finance', 'Geography'].map((label) => ({
            label,
            items: MASTERS.filter((m) => m.group === label).map((m) => ({ ...m, count: counts[m.id] })),
          }))}
          activeId={activeTab}
          onSelect={selectTab}
        />

        <Box component="section" aria-label={active.label} sx={{ minWidth: 0 }}>
          <MasterHeading master={active} count={counts[activeTab]} />

      {activeTab === 'department' && (
        <>
          <MasterToolbar
            search={deptSearch}
            onSearch={setDeptSearch}
            placeholder="Search departments…"
            status={deptStatusFilter}
            onStatus={setDeptStatusFilter}
            rows={departments}
            action={addButton}
          />
          <DataTable
            dense
            flat
            columns={departmentColumns}
            rows={filteredDepartments}
            getRowKey={(r) => r.id}
            defaultSort={{ key: 'name', direction: 'asc' }}
            isLoading={departmentsQuery.isPending}
            error={departmentsQuery.isError ? departmentsQuery.error : null}
            onRetry={departmentsQuery.refetch}
            emptyTitle="No departments found"
          />
        </>
      )}

      {activeTab === 'designation' && (
        <>
          <MasterToolbar
            search={desigSearch}
            onSearch={setDesigSearch}
            placeholder="Search designations…"
            status={desigStatusFilter}
            onStatus={setDesigStatusFilter}
            rows={designations}
            action={addButton}
          />
          <DataTable
            dense
            flat
            columns={designationColumns}
            rows={filteredDesignations}
            getRowKey={(r) => r.id}
            defaultSort={{ key: 'departmentName', direction: 'asc' }}
            isLoading={designationsQuery.isPending}
            error={designationsQuery.isError ? designationsQuery.error : null}
            onRetry={designationsQuery.refetch}
            emptyTitle="No designations found"
          />
        </>
      )}

      {activeTab === 'donor-type' && (
        <>
          <MasterToolbar
            search={donorTypeSearch}
            onSearch={setDonorTypeSearch}
            placeholder="Search donor types…"
            status={donorTypeStatusFilter}
            onStatus={setDonorTypeStatusFilter}
            rows={donorTypes}
            action={addButton}
          />
          <DataTable
            dense
            flat
            columns={donorTypeColumns}
            rows={filteredDonorTypes}
            getRowKey={(r) => r.id}
            defaultSort={{ key: 'name', direction: 'asc' }}
            isLoading={donorTypesQuery.isPending}
            error={donorTypesQuery.isError ? donorTypesQuery.error : null}
            onRetry={donorTypesQuery.refetch}
            emptyTitle="No donor types found"
          />
        </>
      )}

      {activeTab === 'document-type' && (
        <DocumentTypeTab
          createOpen={newDocumentTypeOpen}
          onCreate={() => setNewDocumentTypeOpen(true)}
          onCreateClose={() => setNewDocumentTypeOpen(false)}
        />
      )}

      {activeTab === 'budget-category' && (
        <BudgetCategoryTab
          createOpen={newBudgetCategoryOpen}
          onCreate={() => setNewBudgetCategoryOpen(true)}
          onCreateClose={() => setNewBudgetCategoryOpen(false)}
        />
      )}

      {activeTab === 'over-budget-reason' && (
        <OverBudgetReasonTab
          createOpen={newReasonOpen}
          onCreate={() => setNewReasonOpen(true)}
          onCreateClose={() => setNewReasonOpen(false)}
        />
      )}

      {activeTab === 'release-criterion' && (
        <ReleaseCriterionTypeTab
          createOpen={newCriterionTypeOpen}
          onCreate={() => setNewCriterionTypeOpen(true)}
          onCreateClose={() => setNewCriterionTypeOpen(false)}
        />
      )}

      {activeTab === 'fund-suggestion' && <FundSuggestionWeightsTab />}

      {['countries', 'states', 'districts', 'cities'].includes(activeTab) && (
        <GeographyTab
          key={activeTab}
          level={activeTab}
          createOpen={newGeographyOpen}
          onCreate={() => setNewGeographyOpen(true)}
          onCreateClose={() => setNewGeographyOpen(false)}
        />
      )}
        </Box>
      </Card>

      {/* DIALOG: ADD DEPARTMENT */}
      <Dialog open={newDeptOpen} onClose={closeDeptDialog} maxWidth="xs" fullWidth>
        <form onSubmit={handleAddDepartment}>
          <DialogTitle sx={{ fontWeight: 700 }}>{editingDept ? 'Edit department' : 'New department'}</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {deptMutation.error ? <Alert severity="error">{deptMutation.error.message}</Alert> : null}
              <TextField
                label="Department name"
                placeholder="e.g. DEPT-FINANCE"
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                required
                fullWidth
                size="small"
                autoFocus
              />
              {editingDept ? null : (
                <TextField
                  select
                  label="Status"
                  value={newDeptStatus}
                  onChange={(e) => setNewDeptStatus(e.target.value)}
                  required
                  fullWidth
                  size="small"
                >
                  <MenuItem value="Active">Active</MenuItem>
                  <MenuItem value="Inactive">Inactive</MenuItem>
                </TextField>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, pt: 1 }}>
            <Button onClick={closeDeptDialog}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!newDeptName.trim() || deptMutation.isPending}>
              {editingDept ? 'Save changes' : 'Save department'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* DIALOG: ADD DESIGNATION */}
      <Dialog open={newDesigOpen} onClose={closeDesigDialog} maxWidth="xs" fullWidth>
        <form onSubmit={handleAddDesignation}>
          <DialogTitle sx={{ fontWeight: 700 }}>{editingDesig ? 'Edit designation' : 'New designation'}</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {desigMutation.error ? <Alert severity="error">{desigMutation.error.message}</Alert> : null}
              <TextField
                label="Designation name"
                placeholder="e.g. Senior Financial Analyst"
                value={newDesigName}
                onChange={(e) => setNewDesigName(e.target.value)}
                required
                fullWidth
                size="small"
                autoFocus
              />
              <TextField
                select
                label="Department"
                value={selectedDesigDepartmentId}
                onChange={(e) => setNewDesigDepartmentId(e.target.value)}
                required
                fullWidth
                size="small"
              >
                {(allDepartmentsQuery.data || []).map((dept) => (
                  <MenuItem key={dept.id} value={dept.id}>
                    {dept.name}
                  </MenuItem>
                ))}
              </TextField>
              {editingDesig ? null : (
                <TextField
                  select
                  label="Status"
                  value={newDesigStatus}
                  onChange={(e) => setNewDesigStatus(e.target.value)}
                  required
                  fullWidth
                  size="small"
                >
                  <MenuItem value="Active">Active</MenuItem>
                  <MenuItem value="Inactive">Inactive</MenuItem>
                </TextField>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, pt: 1 }}>
            <Button onClick={closeDesigDialog}>Cancel</Button>
            <Button
              type="submit"
              variant="contained"
              disabled={!newDesigName.trim() || !selectedDesigDepartmentId || desigMutation.isPending}
            >
              {editingDesig ? 'Save changes' : 'Save designation'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* DIALOG: ADD DONOR TYPE */}
      <Dialog open={newDonorTypeOpen} onClose={closeDonorTypeDialog} maxWidth="xs" fullWidth>
        <form onSubmit={handleAddDonorType}>
          <DialogTitle sx={{ fontWeight: 700 }}>{editingDonorType ? 'Edit donor type' : 'New donor type'}</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {donorTypeMutation.error ? <Alert severity="error">{donorTypeMutation.error.message}</Alert> : null}
              {editingDonorType ? (
                <Alert severity="info" variant="outlined">
                  Donors already saved with this type are not changed.
                </Alert>
              ) : null}
              <TextField
                label="Donor type name"
                placeholder="e.g. Trust"
                value={newDonorTypeName}
                onChange={(e) => setNewDonorTypeName(e.target.value)}
                required
                fullWidth
                size="small"
                autoFocus
              />
              <FormControl fullWidth size="small">
                <InputLabel id="donor-type-fsd-label">Fund source domicile</InputLabel>
                <Select
                  labelId="donor-type-fsd-label"
                  multiple
                  value={newDonorTypeFundSourceDomiciles}
                  onChange={(e) => setNewDonorTypeFundSourceDomiciles(e.target.value)}
                  input={<OutlinedInput label="Fund source domicile" />}
                  renderValue={(selected) =>
                    selected.length ? selected.map((v) => DOMICILE_LABEL[v] || v).join(', ') : 'Any'
                  }
                >
                  {Object.entries(DOMICILE_LABEL).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      <Checkbox checked={newDonorTypeFundSourceDomiciles.includes(value)} />
                      <ListItemText primary={label} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small">
                <InputLabel id="donor-type-contribution-label">Contribution type</InputLabel>
                <Select
                  labelId="donor-type-contribution-label"
                  multiple
                  value={newDonorTypeContributionTypes}
                  onChange={(e) => setNewDonorTypeContributionTypes(e.target.value)}
                  input={<OutlinedInput label="Contribution type" />}
                  renderValue={(selected) => (selected.length ? selected.join(', ') : 'Any')}
                >
                  {[
                    { value: 'LC', label: 'LC — Local contribution' },
                    { value: 'FC', label: 'FC — Foreign contribution' },
                  ].map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>
                      <Checkbox checked={newDonorTypeContributionTypes.includes(opt.value)} />
                      <ListItemText primary={opt.label} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {editingDonorType ? null : (
                <TextField
                  select
                  label="Status"
                  value={newDonorTypeStatus}
                  onChange={(e) => setNewDonorTypeStatus(e.target.value)}
                  required
                  fullWidth
                  size="small"
                >
                  <MenuItem value="Active">Active</MenuItem>
                  <MenuItem value="Inactive">Inactive</MenuItem>
                </TextField>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, pt: 1 }}>
            <Button onClick={closeDonorTypeDialog}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!newDonorTypeName.trim() || donorTypeMutation.isPending}>
              {editingDonorType ? 'Save changes' : 'Save donor type'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deptToToggle)}
        title={deptDialog.title}
        description={deptDialog.description}
        confirmLabel={deptDialog.confirmLabel}
        confirmColor={deptToToggle?.status === 'ACTIVE' ? 'warning' : 'primary'}
        busy={departmentLifecycle.isPending}
        onConfirm={toggle(departmentLifecycle, deptToToggle, setDeptToToggle)}
        onClose={() => setDeptToToggle(null)}
      />
      <ConfirmDialog
        open={Boolean(desigToToggle)}
        title={desigDialog.title}
        description={desigDialog.description}
        confirmLabel={desigDialog.confirmLabel}
        confirmColor={desigToToggle?.status === 'ACTIVE' ? 'warning' : 'primary'}
        busy={designationLifecycle.isPending}
        onConfirm={toggle(designationLifecycle, desigToToggle, setDesigToToggle)}
        onClose={() => setDesigToToggle(null)}
      />
      <ConfirmDialog
        open={Boolean(donorTypeToToggle)}
        title={donorTypeDialog.title}
        description={donorTypeDialog.description}
        confirmLabel={donorTypeDialog.confirmLabel}
        confirmColor={donorTypeToToggle?.status === 'ACTIVE' ? 'warning' : 'primary'}
        busy={donorTypeLifecycle.isPending}
        onConfirm={toggle(donorTypeLifecycle, donorTypeToToggle, setDonorTypeToToggle)}
        onClose={() => setDonorTypeToToggle(null)}
      />
    </Box>
  );
}
