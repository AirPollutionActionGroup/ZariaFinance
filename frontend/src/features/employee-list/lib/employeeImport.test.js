import { describe, expect, it } from 'vitest';
import { employeesCsv } from './employeeExport.js';
import { readImportFile, rowsToCsv, templateCsv } from './employeeImport.js';

describe('employee import file', () => {
  it('template reads back into rows', () => {
    const { rows, error } = readImportFile(templateCsv());
    expect(error).toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ rowNumber: 2, empId: 'EMP-101', bucket: 'Admin', state: 'Maharashtra', ifscCode: 'HDFC0000123' });
    expect(rows[1]).toMatchObject({ employmentType: 'Contract', city: null, panNumber: null });
    expect(readImportFile(rowsToCsv(rows)).rows).toEqual(rows);
  });

  it('needs the required columns', () => {
    expect(readImportFile('emp_id,name\nEMP-1,A\n').error).toMatch(
      /Missing columns: department, designation, bucket, employment_type, state, joining_date, annual_ctc/,
    );
  });

  it('reads an Employee Master export (states / cities columns)', () => {
    const csv = employeesCsv([
      {
        empId: 'EMP-9', name: 'Neha', departmentName: 'Finance', designationName: 'Accountant', bucket: 'Admin',
        employmentType: 'Permanent', joiningDate: '2026-04-01', annualCtc: 500000, pf: 'Yes', esi: 'No', gratuity: 'No',
        stateNames: ['Karnataka'], cityNames: ['Bengaluru'],
      },
    ]);
    const { rows, error } = readImportFile(csv);
    expect(error).toBeNull();
    expect(rows[0]).toMatchObject({ empId: 'EMP-9', department: 'Finance', state: 'Karnataka', city: 'Bengaluru', annualCtc: '500000' });
  });
});
