import { describe, expect, it } from 'vitest';
import { readImportFile, rowsToCsv, templateCsv } from './donorImport.js';

describe('donor import file', () => {
  it('template reads back into rows', () => {
    const { rows, error } = readImportFile(templateCsv());
    expect(error).toBeNull();
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ rowNumber: 2, donorCode: null, donorType: 'Corporate CSR', idType: 'PAN Card', contactName: 'Asha Rao', city: 'Mumbai' });
    expect(rows[1]).toMatchObject({ fundSourceDomicile: 'Foreign', foreignCountry: 'United Kingdom', idType: null });
    expect(rows[2]).toMatchObject({ donorType: 'Individual', fundSourceDomicile: 'Foreign', idType: 'Passport ID', idNumber: 'X1234567' });
    expect(rows[2]).not.toHaveProperty('passportId');
    expect(readImportFile(rowsToCsv(rows)).rows).toEqual(rows);
  });

  it('reads an older file’s passport_id column as id_type Passport ID', () => {
    const csv = [
      'donor_name,donor_type,fund_source_domicile,email,contact_name,contact_email,address,passport_id,id_type,id_number',
      'Old Person,Individual,Foreign,old@x.org,Old Person,old@x.org,1 St,y7654321,,',
      'New Person,Individual,Foreign,new@x.org,New Person,new@x.org,1 St,,Passport ID,Z1234567',
    ].join('\n');
    const { rows, error } = readImportFile(csv);
    expect(error).toBeNull();
    expect(rows[0]).toMatchObject({ idType: 'Passport ID', idNumber: 'y7654321' });
    expect(rows[1]).toMatchObject({ idType: 'Passport ID', idNumber: 'Z1234567' });
    expect(rows[0]).not.toHaveProperty('passportId');
  });

  it('needs the required columns', () => {
    expect(readImportFile('donor_name,email\nA,a@x.org\n').error).toMatch(
      /Missing columns: donor_type, fund_source_domicile, contact_name, contact_email, address/,
    );
  });
});
