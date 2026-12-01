/**
 * Employee CSV import — its columns and template. Reading, the error report
 * and the edited file come from the shared CSV import helpers. Headers match
 * the Employee Master export, so an exported file can be edited and imported.
 */
import * as csvImport from '../../../lib/import/csvImport.js';

/** Template columns, in order, with the request field each one fills. */
export const IMPORT_COLUMNS = [
  { header: 'emp_id', field: 'empId', required: true, hint: 'Unique, e.g. EMP-014 — an ID already used is blocked' },
  { header: 'name', field: 'name', required: true, hint: 'Full name' },
  { header: 'department', field: 'department', required: true, hint: 'Department name, as in Masters' },
  { header: 'designation', field: 'designation', required: true, hint: 'A designation of that department' },
  { header: 'bucket', field: 'bucket', required: true, hint: 'Admin or Project', options: ['Admin', 'Project'] },
  { header: 'employment_type', field: 'employmentType', required: true, hint: 'Permanent or Contract', options: ['Permanent', 'Contract'] },
  { header: 'state', field: 'state', required: true, aliases: ['states'], hint: 'State name, e.g. Maharashtra' },
  { header: 'city', field: 'city', aliases: ['cities'], hint: 'City in that state, e.g. Mumbai' },
  { header: 'joining_date', field: 'joiningDate', required: true, hint: 'YYYY-MM-DD or DD-MM-YYYY' },
  { header: 'exit_date', field: 'exitDate', hint: 'YYYY-MM-DD or DD-MM-YYYY' },
  { header: 'annual_ctc', field: 'annualCtc', required: true, hint: 'In ₹, e.g. 600000' },
  { header: 'pf', field: 'pf', hint: 'Yes or No — blank is No', options: ['Yes', 'No'] },
  { header: 'esi', field: 'esi', hint: 'Yes or No — blank is No', options: ['Yes', 'No'] },
  { header: 'gratuity', field: 'gratuity', hint: 'Yes or No — blank is No', options: ['Yes', 'No'] },
  {
    header: 'status',
    field: 'status',
    hint: 'Blank is Active',
    options: ['Active', 'On Notice', 'Inactive – Resigned', 'Inactive – Terminated', 'Inactive – Contract Ended'],
  },
  { header: 'pan_number', field: 'panNumber', hint: 'e.g. ABCDE1234F' },
  { header: 'account_holder_name', field: 'accountHolderName', hint: 'Salary account' },
  { header: 'bank_name', field: 'bankName', hint: '' },
  { header: 'account_type', field: 'accountType', hint: 'Savings, Current or Salary', options: ['Savings', 'Current', 'Salary'] },
  { header: 'account_number', field: 'accountNumber', hint: '9 to 18 digits' },
  { header: 'ifsc_code', field: 'ifscCode', hint: 'e.g. HDFC0000123' },
  { header: 'branch_name', field: 'branchName', hint: '' },
  { header: 'remark', field: 'remark', hint: '' },
];

/** The template: one permanent admin employee with bank details, one project contract employee. */
export function templateCsv() {
  return csvImport.templateCsv(IMPORT_COLUMNS, [
    {
      empId: 'EMP-101', name: 'Asha Rao', department: 'Finance', designation: 'Accountant', bucket: 'Admin',
      employmentType: 'Permanent', state: 'Maharashtra', city: 'Mumbai', joiningDate: '2026-04-01', annualCtc: '600000',
      pf: 'Yes', esi: 'No', gratuity: 'Yes', panNumber: 'ABCDE1234F', accountHolderName: 'Asha Rao', bankName: 'HDFC Bank',
      accountType: 'Salary', accountNumber: '50100123456789', ifscCode: 'HDFC0000123', branchName: 'Fort',
    },
    {
      empId: 'EMP-102', name: 'Ravi Kumar', department: 'Programmes', designation: 'Field Officer', bucket: 'Project',
      employmentType: 'Contract', state: 'Karnataka', joiningDate: '15-06-2026', annualCtc: '360000',
      remark: 'Contract till March 2027',
    },
  ]);
}

export const readImportFile = (text) => csvImport.readImportFile(text, IMPORT_COLUMNS);
export const errorReportCsv = (results, sourceRows) => csvImport.errorReportCsv(IMPORT_COLUMNS, results, sourceRows);
export const rowsToCsv = (rows) => csvImport.rowsToCsv(IMPORT_COLUMNS, rows);
