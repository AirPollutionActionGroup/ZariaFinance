/**
 * Starter groups and ledgers for a non-profit's payments, added to a browser's
 * chart of accounts by seedDefaults (accountStore.js). Unlike the built-ins they
 * are ordinary accounts: they can be edited, moved or deleted, and a deleted one
 * is not added back.
 *
 * parentId / groupId name a built-in group (g-…) or a group in this file (d-g-…).
 * To add entries (or DEFAULT_MOVES): give them since = DEFAULTS_VERSION + 1, then
 * bump DEFAULTS_VERSION. A browser only receives batches newer than the one it has.
 */

export const DEFAULTS_VERSION = 7;

export const DEFAULT_GROUPS = Object.freeze([
  // ── Batch 1 ──
  // Liabilities
  { since: 1, id: 'd-g-employee-payables', name: 'Employee Payables', parentId: 'g-current-liabilities' },
  { since: 1, id: 'd-g-other-payables', name: 'Other Payables', parentId: 'g-current-liabilities' },
  { since: 1, id: 'd-g-statutory-payables', name: 'Statutory Payables', parentId: 'g-duties-taxes' },
  // Assets
  { since: 1, id: 'd-g-staff-advances', name: 'Staff Advances', parentId: 'g-loans-advances' },
  // Income
  { since: 1, id: 'd-g-grants-donations', name: 'Grants & Donations', parentId: 'g-direct-incomes' },
  // Expenses
  { since: 1, id: 'd-g-programme-expenses', name: 'Programme Expenses', parentId: 'g-direct-expenses' },
  { since: 1, id: 'd-g-staff-costs', name: 'Staff Costs', parentId: 'g-indirect-expenses' },
  { since: 1, id: 'd-g-admin-expenses', name: 'Administrative Expenses', parentId: 'g-indirect-expenses' },

  // ── Batch 2 ──
  // Under Sundry Creditors, so these ledgers get the party fields (GSTIN, PAN, bill-by-bill).
  { since: 2, id: 'd-g-vendor-payables', name: 'Vendor & Consultant Payables', parentId: 'g-sundry-creditors' },
]);

const under = (since, groupId, names) => names.map((name) => ({ since, groupId, name }));

export const DEFAULT_LEDGERS = Object.freeze([
  // ── Batch 1 ──
  ...under(1, 'd-g-employee-payables', ['Salary Payable', 'Reimbursement Payable', 'Bonus Payable', 'Stipend Payable']),
  ...under(1, 'd-g-other-payables', ['Expenses Payable', 'Audit Fees Payable', 'Rent Payable']),
  ...under(1, 'd-g-statutory-payables', ['TDS Payable', 'PF Payable', 'ESI Payable', 'Professional Tax Payable']),
  ...under(1, 'd-g-staff-advances', ['Salary Advance', 'Travel Advance', 'Imprest Advance']),
  ...under(1, 'd-g-grants-donations', ['Grant Income', 'Donations']),
  ...under(1, 'g-indirect-incomes', ['Bank Interest']),
  ...under(1, 'd-g-programme-expenses', ['Training & Workshops', 'Programme Travel', 'Programme Materials']),
  ...under(1, 'd-g-staff-costs', ['Salaries & Wages', 'Employer PF Contribution', 'Staff Welfare']),
  ...under(1, 'd-g-admin-expenses', ['Office Rent', 'Printing & Stationery', 'Telephone & Internet', 'Audit Fees', 'Bank Charges']),

  // ── Batch 2 ──
  // Reimbursements are the staff cost; what is still owed to staff sits in "Reimbursement Payable".
  ...under(2, 'd-g-staff-costs', ['Travel Reimbursement', 'Medical Reimbursement', 'Conveyance Reimbursement']),
  // Amounts set aside for future staff dues are provisions, not current payables.
  ...under(2, 'g-provisions', ['Gratuity Payable', 'Leave Encashment Payable']),
  ...under(2, 'd-g-vendor-payables', ['Consultant Fees Payable', 'Professional Fees Payable', 'Contractor Payable', 'Vendor Payable', 'Retention Money Payable']),
  ...under(2, 'd-g-other-payables', ['Honorarium Payable', 'Electricity Payable']),
  ...under(2, 'd-g-statutory-payables', ['GST Payable', 'Labour Welfare Fund Payable']),
  ...under(2, 'd-g-staff-advances', ['Programme Advance']),
  ...under(2, 'd-g-programme-expenses', ['Consultant Fees', 'Honorarium', 'Beneficiary Support']),
  ...under(2, 'd-g-admin-expenses', ['Electricity Charges', 'Repairs & Maintenance', 'Insurance', 'Legal & Professional Fees', 'Postage & Courier']),

  // ── Batch 4 ──
  ...under(4, 'd-g-programme-expenses', [
    'Programme Staff Salaries',
    'Resource Person Fees',
    'Venue Hire',
    'Boarding & Lodging',
    'Meetings & Events',
    'Community Mobilisation',
    'Awareness Campaigns',
    'IEC Material Printing',
    'Capacity Building',
    'Survey & Research',
    'Monitoring & Evaluation',
    'Documentation & Reporting',
    'Sub-grants to Partners',
    'Equipment Hire',
  ]),
  // Bank accounts (these get the bank fields: holder, account number, IFSC, branch).
  ...under(4, 'g-bank-accounts', ['FCRA Designated Account', 'FCRA Utilisation Account', 'Local Bank Account']),
  ...under(4, 'g-deposits', ['Fixed Deposits']),
  ...under(4, 'g-cash-in-hand', ['Petty Cash']),

  // ── Batch 5 ──
  ...under(5, 'd-g-admin-expenses', [
    'Water Charges',
    'Housekeeping & Security',
    'Office Consumables',
    'Computer & IT Expenses',
    'Software Subscriptions',
    'Website & Hosting',
    'Vehicle Running & Maintenance',
    'Local Conveyance',
    'Admin Travel',
    'Rates & Taxes',
    'Registration & Renewal Fees',
    'Membership & Subscriptions',
    'Board & Governance Meetings',
    'Recruitment Expenses',
    'Advertisement & Publicity',
    'Books & Periodicals',
    'Refreshments & Hospitality',
    'Miscellaneous Expenses',
  ]),

  // ── Batch 6 ──
  ...under(6, 'd-g-staff-costs', [
    'Employer ESI Contribution',
    'Employer LWF Contribution',
    'Gratuity Expense',
    'Leave Encashment',
    'Bonus & Ex-gratia',
    'Performance Incentives',
    'Overtime',
    'Group Medical Insurance',
    'Group Accident Insurance',
    'Staff Training & Development',
    'Intern Stipend',
    'Contract Staff Wages',
    'Communication Allowance',
    'Relocation Expenses',
    'Staff Health Check-ups',
    'Team Building & Staff Events',
  ]),

  // ── Batch 7 ──
  ...under(7, 'd-g-grants-donations', [
    'Foreign Contribution Grants (FCRA)',
    'Domestic Institutional Grants',
    'Government Grants',
    'CSR Contributions',
    'Corporate Donations',
    'Individual Donations',
    'Online & Crowdfunding Donations',
    'Anonymous Donations',
    'In-kind Donations',
    'Fundraising Event Income',
    'Sponsorships',
  ]),
  // Corpus donations are given to be kept as a fund, so they go to the balance sheet, not income.
  ...under(7, 'g-capital-account', ['Corpus Fund']),
]);

/**
 * Starter ledgers that batch 2 put in the wrong group, moved in batch 3. A move
 * only happens while the ledger is still where the old batch put it, so a ledger
 * the user has moved (or deleted) is left alone.
 */
export const DEFAULT_MOVES = Object.freeze([
  { since: 3, ledgerId: 'd-l-travel-reimbursement', from: 'd-g-employee-payables', to: 'd-g-staff-costs' },
  { since: 3, ledgerId: 'd-l-medical-reimbursement', from: 'd-g-employee-payables', to: 'd-g-staff-costs' },
  { since: 3, ledgerId: 'd-l-conveyance-reimbursement', from: 'd-g-employee-payables', to: 'd-g-staff-costs' },
  { since: 3, ledgerId: 'd-l-gratuity-payable', from: 'd-g-employee-payables', to: 'g-provisions' },
  { since: 3, ledgerId: 'd-l-leave-encashment-payable', from: 'd-g-employee-payables', to: 'g-provisions' },
  { since: 3, ledgerId: 'd-l-retention-money-payable', from: 'd-g-other-payables', to: 'd-g-vendor-payables' },
]);
