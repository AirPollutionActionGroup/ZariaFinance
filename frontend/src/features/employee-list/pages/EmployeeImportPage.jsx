import { Typography } from '@mui/material';
import { CsvImportPage } from '../../../shared/components/import/CsvImportPage.jsx';
import { formatInr } from '../../../lib/format/currency.js';
import { useImportEmployees } from '../hooks/useEmployees.js';
import { useEmployeeImportOptions } from '../hooks/useEmployeeImportOptions.js';
import { IMPORT_COLUMNS, errorReportCsv, readImportFile, rowsToCsv, templateCsv } from '../lib/employeeImport.js';

const SPEC = {
  noun: 'employee',
  nounPlural: 'employees',
  unit: 'employee',
  units: 'employees',
  listPath: '/employee-list',
  backLabel: 'Employee Master',
  fileSlug: 'employees',
  title: 'Import employees',
  subtitle: 'Add many employees at once from a CSV file. Every row is checked first — nothing is saved until you import.',
  templateDescription:
    'One row per employee. Department, designation, state and city are matched by name. PAN and bank details are optional; PAN and Aadhaar documents are added on the employee page.',
  columns: IMPORT_COLUMNS,
  templateCsv,
  readImportFile,
  errorReportCsv,
  rowsToCsv,
  hideAmount: true,
  // Department, designation, state and city are picked from the masters in the row editor.
  useEditorOptions: useEmployeeImportOptions,
  editorClears: { department: ['designation'], state: ['city'] },
  editorLayout: [
    { field: 'empId', md: 3 },
    { field: 'name', md: 5, xs: 12 },
    { field: 'status', md: 4 },
    { field: 'department', md: 3 },
    { field: 'designation', md: 3 },
    { field: 'bucket', md: 3 },
    { field: 'employmentType', md: 3 },
    { field: 'state', md: 3 },
    { field: 'city', md: 3 },
    { field: 'joiningDate', md: 3 },
    { field: 'exitDate', md: 3 },
    { field: 'annualCtc', md: 3 },
    { field: 'pf', md: 3, xs: 4 },
    { field: 'esi', md: 3, xs: 4 },
    { field: 'gratuity', md: 3, xs: 4 },
    { field: 'panNumber', md: 3 },
    { field: 'accountHolderName', md: 3 },
    { field: 'bankName', md: 3 },
    { field: 'accountType', md: 3 },
    { field: 'accountNumber', md: 4 },
    { field: 'ifscCode', md: 4 },
    { field: 'branchName', md: 4 },
    { field: 'remark', md: 12, xs: 12 },
  ],
  firstColumn: {
    header: 'Employee',
    render: (r) => (
      <>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {r.name || '—'}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace' }}>
          {r.empId}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {r.bucketType}
        </Typography>
      </>
    ),
  },
  partyHeader: 'Role · place · CTC',
  renderParty: (r) => (
    <>
      <Typography variant="body2">{[r.designation, r.department].filter(Boolean).join(', ') || '—'}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {[r.location, r.annualCtc != null ? `${formatInr(r.annualCtc)} / yr` : null].filter(Boolean).join(' · ')}
      </Typography>
    </>
  ),
  createdLink: (r) => (r.employeeId ? { label: r.empId, path: `/employee-list/${r.employeeId}` } : null),
};

/** Import employees from a CSV file — /employee-list/import. */
export function EmployeeImportPage() {
  const importEmployees = useImportEmployees();
  return <CsvImportPage spec={SPEC} importNotes={importEmployees} />;
}
