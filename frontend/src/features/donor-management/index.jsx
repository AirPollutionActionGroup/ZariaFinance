import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import { DonorsListPage } from './pages/DonorsListPage.jsx';
import { DonorImportPage } from './pages/DonorImportPage.jsx';
import { DonorCreatePage } from './pages/DonorCreatePage.jsx';
import { DonorDetailPage } from './pages/DonorDetailPage.jsx';
import { DonorEditPage } from './pages/DonorEditPage.jsx';
import { useFundingRecords } from '../funding-agreements/hooks/useFunding.js';
import { LoadingState } from '../../shared/components/index.js';
import { Navigate, useParams } from 'react-router-dom';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import { FundingListPage } from '../funding-agreements/pages/FundingListPage.jsx';
import { FundingDetailPage } from '../funding-agreements/pages/FundingDetailPage.jsx';
import { FundingFormPage } from '../funding-agreements/pages/FundingFormPage.jsx';
import { ReportsPage } from '../reports/pages/ReportsPage.jsx';
import { ProgrammesListPage } from './pages/ProgrammesListPage.jsx';
import { ProgrammeCreatePage } from './pages/ProgrammeCreatePage.jsx';
import { ProgrammeDetailPage } from './pages/ProgrammeDetailPage.jsx';
import { ProgrammeEditPage } from './pages/ProgrammeEditPage.jsx';
import { UserRequestsListPage } from '../user-requests/pages/UserRequestsListPage.jsx';
import { UserRequestDetailPage } from '../user-requests/pages/UserRequestDetailPage.jsx';
import { OrganisationRegisterListPage } from '../organisation-register/pages/OrganisationRegisterListPage.jsx';
import { OrganisationRegistrationCreatePage } from '../organisation-register/pages/OrganisationRegistrationCreatePage.jsx';
import { OrganisationRegisterDetailPage } from '../organisation-register/pages/OrganisationRegisterDetailPage.jsx';
import { RoleDirectoryListPage } from '../role-directory/pages/RoleDirectoryListPage.jsx';
import { RoleCreatePage } from '../role-directory/pages/RoleCreatePage.jsx';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined';
import PaymentOutlinedIcon from '@mui/icons-material/PaymentOutlined';
import ListAltOutlinedIcon from '@mui/icons-material/ListAltOutlined';
import CallReceivedOutlinedIcon from '@mui/icons-material/CallReceivedOutlined';
import CallMadeOutlinedIcon from '@mui/icons-material/CallMadeOutlined';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import CompareArrowsOutlinedIcon from '@mui/icons-material/CompareArrowsOutlined';
import { MODULE_ID } from './constants.js';
import { EmployeeListPage } from '../employee-list/pages/EmployeeListPage.jsx';
import { EmployeeCreatePage } from '../employee-list/pages/EmployeeCreatePage.jsx';
import { EmployeeImportPage } from '../employee-list/pages/EmployeeImportPage.jsx';
import { EmployeeDetailPage } from '../employee-list/pages/EmployeeDetailPage.jsx';
import { EmployeeEditPage } from '../employee-list/pages/EmployeeEditPage.jsx';
import { EmployeeAllocationPage } from '../employee-allocation/pages/EmployeeAllocationPage.jsx';
import { EmployeeAllocationCreatePage } from '../employee-allocation/pages/EmployeeAllocationCreatePage.jsx';
import AssignmentIndOutlinedIcon from '@mui/icons-material/AssignmentIndOutlined';
import { MasterPage } from '../masters/pages/MasterPage.jsx';
import { VendorListPage } from '../vendor-registration/pages/VendorListPage.jsx';
import { VendorCreatePage } from '../vendor-registration/pages/VendorCreatePage.jsx';
import { VendorDetailPage } from '../vendor-registration/pages/VendorDetailPage.jsx';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import { PaymentModesPage } from '../payment-mode/pages/PaymentModesPage.jsx';
import { PaymentMasterPage } from '../payment-master/pages/PaymentMasterPage.jsx';
import { VoucherListPage } from '../vouchers/pages/VoucherListPage.jsx';
import { VoucherFormPage } from '../vouchers/pages/VoucherFormPage.jsx';
import { TallyImportPage, TallyTypeImportPage } from '../tally-import/pages/TallyImportPage.jsx';
import SyncAltOutlinedIcon from '@mui/icons-material/SyncAltOutlined';
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import BusinessIcon from '@mui/icons-material/Business';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { VoucherDetailPage } from '../vouchers/pages/VoucherDetailPage.jsx';
import { FinancialYearsPage } from '../financial-year/pages/FinancialYearsPage.jsx';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { OutflowBudgetPage } from '../outflow-budget/pages/OutflowBudgetPage.jsx';
import { OutflowDetailPage } from '../outflow-budget/pages/OutflowDetailPage.jsx';
import TrendingDownOutlinedIcon from '@mui/icons-material/TrendingDownOutlined';
import { InflowBudgetPage } from '../inflow-budget/pages/InflowBudgetPage.jsx';
import { InflowDetailPage } from '../inflow-budget/pages/InflowDetailPage.jsx';
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined';
import { BudgetListPage } from '../budget/pages/BudgetListPage.jsx';
import { BudgetFormPage } from '../budget/pages/BudgetFormPage.jsx';
import { BudgetDetailPage } from '../budget/pages/BudgetDetailPage.jsx';
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined';

/**
 * Donor Management module definition — registered in app/modules.js.
 */
/** Old /grants/:id URLs → the funding record of the agreement's fund profile. */
function GrantToFunding({ edit = false }) {
  const { id } = useParams();
  const { records, isPending } = useFundingRecords();
  if (isPending) return <LoadingState label="Opening funding…" />;
  const profileId = records.find((r) => String(r.grantId) === String(id))?.profileId;
  if (!profileId) return <Navigate to="/funding" replace />;
  return <Navigate to={`/funding/${profileId}${edit ? '/edit' : ''}`} replace />;
}

/** Old /fund-profiles URLs → the same record under /funding (a funding record's id is its fund profile id). */
function ToFunding({ edit = false }) {
  const { id, donorId } = useParams();
  if (donorId) return <Navigate to={`/funding/new?donorId=${donorId}`} replace />;
  return <Navigate to={`/funding/${id}${edit ? '/edit' : ''}`} replace />;
}

export const donorManagementModule = {
  id: MODULE_ID,
  title: 'Donor Management',
  navSection: 'CORE LAYERS',
  navItems: [
    
    { label: 'Donors Registry', path: '/donors', icon: VolunteerActivismOutlinedIcon, section: 'DONOR & GRANTS' },
    { label: 'Funding Agreements', path: '/funding', icon: AccountBalanceWalletOutlinedIcon, section: 'DONOR & GRANTS' },
    { label: 'Programmes', path: '/programmes', icon: CategoryOutlinedIcon, section: 'DONOR & GRANTS' },

    { label: 'Employee List', path: '/employee-list', icon: BadgeOutlinedIcon, section: 'EMPLOYEES', moduleId: 'employee-list' },
    { label: 'Employee Allocation', path: '/employee-allocation', icon: AssignmentIndOutlinedIcon, section: 'EMPLOYEES', moduleId: 'employee-allocation' },
    { label: 'Master', path: '/masters', icon: StorageOutlinedIcon, section: 'MASTERS' },
    { label: 'Vendor Registration', path: '/vendor-registration', icon: StorefrontOutlinedIcon, section: 'MASTERS' },

    { label: 'Payment Mode', path: '/payment-modes', icon: PaymentOutlinedIcon, section: 'ACCOUNTS SETUP' },
    { label: 'Financial Year', path: '/financial-years', icon: CalendarMonthOutlinedIcon, section: 'ACCOUNTS SETUP' },
    { label: 'Payment Master', path: '/payment-master', icon: ListAltOutlinedIcon, section: 'ACCOUNTS SETUP' },
    { label: 'Receipt Voucher', path: '/receipt-vouchers', icon: CallReceivedOutlinedIcon, section: 'VOUCHERS' },
    { label: 'Payment Voucher', path: '/payment-vouchers', icon: CallMadeOutlinedIcon, section: 'VOUCHERS' },
    { label: 'Contra Voucher', path: '/contra-vouchers', icon: CompareArrowsOutlinedIcon, section: 'VOUCHERS' },
    { label: 'Journal Voucher', path: '/journal-vouchers', icon: SwapHorizOutlinedIcon, section: 'VOUCHERS' },
    { label: 'Tally Import', path: '/tally-import', icon: SyncAltOutlinedIcon, section: 'VOUCHERS' },
    { label: 'Budget', path: '/budgets', icon: RequestQuoteOutlinedIcon, section: 'BUDGETS' },
    { label: 'Inflow Budget', path: '/inflow-budget', icon: TrendingUpOutlinedIcon, section: 'BUDGETS' },
    { label: 'Outflow Budget', path: '/outflow-budget', icon: TrendingDownOutlinedIcon, section: 'BUDGETS' },
    { label: 'User Requests', path: '/user-requests', icon: PersonAddOutlinedIcon, section: 'USERS & ACCESS' },
    { label: 'organization Register', path: '/organisation-register', icon: BusinessIcon, section: 'USERS & ACCESS' },
    { label: 'Role Directory', path: '/role-directory', icon: GroupsOutlinedIcon, section: 'USERS & ACCESS' },
  ],
  routes: [
    { path: '/donors', element: <DonorsListPage /> },
    { path: '/donors/new', element: <DonorCreatePage /> },
    { path: '/donors/import', element: <DonorImportPage /> },
    { path: '/donors/:id', element: <DonorDetailPage /> },
    { path: '/donors/:id/edit', element: <DonorEditPage /> },
    // The old Fund Profile pages were removed; their URLs lead to the same record under /funding.
    { path: '/donors/:donorId/fund-profiles/new', element: <ToFunding /> },
    { path: '/fund-profiles', element: <Navigate to="/funding" replace /> },
    { path: '/fund-profiles/:id', element: <ToFunding /> },
    { path: '/fund-profiles/:id/edit', element: <ToFunding edit /> },
    // The old Grant Agreement pages were removed too; their URLs lead to the agreement's funding record.
    { path: '/grants', element: <Navigate to="/funding" replace /> },
    { path: '/grants/new', element: <Navigate to="/funding/new" replace /> },
    { path: '/grants/:id', element: <GrantToFunding /> },
    { path: '/grants/:id/edit', element: <GrantToFunding edit /> },
    { path: '/programmes', element: <ProgrammesListPage /> },
    { path: '/programmes/new', element: <ProgrammeCreatePage /> },
    { path: '/programmes/:id', element: <ProgrammeDetailPage /> },
    { path: '/programmes/:id/edit', element: <ProgrammeEditPage /> },
    { path: '/reports', element: <ReportsPage /> },
    { path: '/user-requests', element: <UserRequestsListPage /> },
    { path: '/user-requests/:id', element: <UserRequestDetailPage /> },
    { path: '/organisation-register', element: <OrganisationRegisterListPage /> },
    { path: '/organisation-register/new', element: <OrganisationRegistrationCreatePage /> },
    { path: '/organisation-register/:id', element: <OrganisationRegisterDetailPage /> },
    { path: '/role-directory', element: <RoleDirectoryListPage /> },
    { path: '/role-directory/new', element: <RoleCreatePage /> },
    { path: '/employee-list', element: <EmployeeListPage />, moduleId: 'employee-list' },
    { path: '/employee-list/new', element: <EmployeeCreatePage />, moduleId: 'employee-list' },
    { path: '/employee-list/import', element: <EmployeeImportPage />, moduleId: 'employee-list' },
    { path: '/employee-list/:id', element: <EmployeeDetailPage />, moduleId: 'employee-list' },
    { path: '/employee-list/:id/edit', element: <EmployeeEditPage />, moduleId: 'employee-list' },
    { path: '/employee-allocation', element: <EmployeeAllocationPage />, moduleId: 'employee-allocation' },
    { path: '/employee-allocation/new', element: <EmployeeAllocationCreatePage />, moduleId: 'employee-allocation' },
    { path: '/masters', element: <MasterPage /> },
    { path: '/masters/departments', element: <MasterPage /> },
    { path: '/masters/designations', element: <MasterPage /> },
    { path: '/vendor-registration', element: <VendorListPage /> },
    { path: '/vendor-registration/new', element: <VendorCreatePage /> },
    { path: '/vendor-registration/:id', element: <VendorDetailPage /> },
    { path: '/payment-modes', element: <PaymentModesPage /> },
    { path: '/payment-master', element: <PaymentMasterPage /> },
    { path: '/receipt-vouchers', element: <VoucherListPage type="receipt" /> },
    { path: '/receipt-vouchers/new', element: <VoucherFormPage type="receipt" /> },
    { path: '/receipt-vouchers/import', element: <Navigate to="/tally-import/receipt" replace /> },
    { path: '/receipt-vouchers/:id', element: <VoucherDetailPage type="receipt" /> },
    { path: '/receipt-vouchers/:id/edit', element: <VoucherFormPage type="receipt" /> },
    { path: '/payment-vouchers', element: <VoucherListPage type="payment" /> },
    { path: '/payment-vouchers/new', element: <VoucherFormPage type="payment" /> },
    { path: '/payment-vouchers/import', element: <Navigate to="/tally-import/payment" replace /> },
    { path: '/payment-vouchers/:id', element: <VoucherDetailPage type="payment" /> },
    { path: '/payment-vouchers/:id/edit', element: <VoucherFormPage type="payment" /> },
    { path: '/contra-vouchers', element: <VoucherListPage type="contra" /> },
    { path: '/contra-vouchers/new', element: <VoucherFormPage type="contra" /> },
    { path: '/contra-vouchers/import', element: <Navigate to="/tally-import/contra" replace /> },
    { path: '/contra-vouchers/:id', element: <VoucherDetailPage type="contra" /> },
    { path: '/contra-vouchers/:id/edit', element: <VoucherFormPage type="contra" /> },
    { path: '/journal-vouchers', element: <VoucherListPage type="journal" /> },
    { path: '/journal-vouchers/new', element: <VoucherFormPage type="journal" /> },
    { path: '/journal-vouchers/import', element: <Navigate to="/tally-import/journal" replace /> },
    { path: '/tally-import', element: <TallyImportPage /> },
    { path: '/tally-import/:type', element: <TallyTypeImportPage /> },
    { path: '/journal-vouchers/:id', element: <VoucherDetailPage type="journal" /> },
    { path: '/journal-vouchers/:id/edit', element: <VoucherFormPage type="journal" /> },
    { path: '/financial-years', element: <FinancialYearsPage /> },
    { path: '/budgets', element: <BudgetListPage /> },
    { path: '/budgets/new', element: <BudgetFormPage /> },
    { path: '/budgets/:id', element: <BudgetDetailPage /> },
    { path: '/budgets/:id/edit', element: <BudgetFormPage /> },
    { path: '/inflow-budget', element: <InflowBudgetPage /> },
    { path: '/inflow-budget/:id', element: <InflowDetailPage /> },
    { path: '/outflow-budget', element: <OutflowBudgetPage /> },
    { path: '/outflow-budget/:id', element: <OutflowDetailPage /> },
    { path: '/funding', element: <FundingListPage /> },
    { path: '/funding/new', element: <FundingFormPage mode="new" /> },
    { path: '/funding/:id', element: <FundingDetailPage /> },
    { path: '/funding/:id/edit', element: <FundingFormPage mode="edit" /> },
  ],
};
