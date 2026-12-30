import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../../core/auth/AuthContext.jsx';
import { ROLES, USER_STATUS } from '../../../core/permissions/permissions.js';
import { financialYearCode, STORAGE_KEY } from '../lib/voucherStore.js';
import { todayIso } from '../components/VoucherParts.jsx';
import { VoucherDetailPage } from './VoucherDetailPage.jsx';
import { VoucherFormPage } from './VoucherFormPage.jsx';
import { VoucherListPage } from './VoucherListPage.jsx';

// The pages talk to the server; these tests use the same API kept in localStorage.
vi.mock('../api/voucherApi.js', () => import('../api/voucherApi.local.js'));
vi.mock('../../payment-master/api/paymentMasterApi.js', () => import('../../payment-master/api/paymentMasterApi.local.js'));

function renderAt(path) {
  window.sessionStorage.setItem('zariya.session.v1', JSON.stringify({ name: 'Asha', role: Object.values(ROLES)[0], status: USER_STATUS.APPROVED }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const routes = ['receipt', 'payment', 'journal', 'contra'].flatMap((t) => [
    <Route key={`${t}-list`} path={`/${t}-vouchers`} element={<VoucherListPage type={t} />} />,
    <Route key={`${t}-new`} path={`/${t}-vouchers/new`} element={<VoucherFormPage type={t} />} />,
    <Route key={`${t}-detail`} path={`/${t}-vouchers/:id`} element={<VoucherDetailPage type={t} />} />,
    <Route key={`${t}-edit`} path={`/${t}-vouchers/:id/edit`} element={<VoucherFormPage type={t} />} />,
  ]);
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>{routes}</Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

/** Type into a ledger picker and choose the option with this exact name. */
async function pickLedger(input, name) {
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));
}

const fy = financialYearCode(todayIso());

describe('voucher pages', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('records a cash payment and shows it as a double entry', async () => {
    renderAt('/payment-vouchers/new');
    expect(await screen.findByText(`PVLC${fy}-0001`)).toBeInTheDocument();
    expect(document.getElementById('vf-tallyVoucherType')).toHaveTextContent('Payment');
    expect(document.getElementById('vf-tallyVoucherNo')).toHaveValue('');

    await pickLedger(screen.getByRole('combobox', { name: /Paid from/ }), 'Cash');
    expect(await screen.findByText(/Balance: ₹0.00 Dr/)).toBeInTheDocument();
    await pickLedger(document.getElementById('vf-lines-0-ledgerId'), 'Office Rent');
    fireEvent.change(screen.getByRole('textbox', { name: 'Amount' }), { target: { value: '12,500' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Narration/ }), { target: { value: 'December rent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));

    expect(await screen.findByRole('heading', { name: `PVLC${fy}-0001` })).toBeInTheDocument();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Office Rent')).toBeInTheDocument();
    expect(table.getByText('Cash')).toBeInTheDocument();
    expect(table.getAllByText('₹12,500.00')).toHaveLength(4); // Dr, Cr and both totals
    expect(screen.getByText('December rent')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY))[0]).toMatchObject({ type: 'payment', mode: 'Cash', createdBy: 'Asha' });
  }, 30000);

  it('won’t save an unbalanced entry; entries can be added, copied and removed', async () => {
    renderAt('/journal-vouchers/new');
    expect(await screen.findByText(`JVLC${fy}-0001`)).toBeInTheDocument();
    expect(document.getElementById('vf-tallyVoucherType')).toHaveTextContent('Journal');
    expect(document.getElementById('vf-tallyVoucherNo')).toHaveValue('');
    expect(screen.getByText('Entry 1')).toBeInTheDocument();

    await pickLedger(document.getElementById('vf-entries-0-lines-0-ledgerId'), 'Salaries & Wages');
    await pickLedger(document.getElementById('vf-entries-0-lines-1-ledgerId'), 'Salary Payable');
    const byId = (id) => document.getElementById(id);
    fireEvent.change(byId('vf-entries-0-lines-0-amount'), { target: { value: '50000' } });
    fireEvent.change(byId('vf-entries-0-lines-1-credit'), { target: { value: '45000' } });
    expect(screen.getAllByText(/Difference ₹5,000.00/)).toHaveLength(2); // the entry and the voucher total
    fireEvent.click(screen.getByText('Save journal'));
    expect(await screen.findByText(/must be equal/)).toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    fireEvent.change(byId('vf-entries-0-lines-1-credit'), { target: { value: '50000' } });
    expect(await screen.findAllByText('Balanced')).toHaveLength(2);

    // Copy keeps the ledgers but not the amounts; the copy can be removed again.
    fireEvent.click(screen.getByLabelText('Copy entry 1'));
    expect(screen.getByText('Entry 2')).toBeInTheDocument();
    expect(byId('vf-entries-1-lines-0-ledgerId')).toHaveValue('Salaries & Wages');
    expect(byId('vf-entries-1-lines-0-amount')).toHaveValue('');
    fireEvent.click(screen.getByLabelText('Remove entry 2'));
    expect(screen.queryByText('Entry 2')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Remove entry 1')).toBeDisabled();

    fireEvent.click(screen.getByText('Add entry'));
    expect(screen.getByText('Entry 2')).toBeInTheDocument();
  }, 30000);

  it('pays a journal’s payable from a payment in the same book, and the journal shows it paid', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: 'v-j',
          type: 'journal',
          number: 'JV/2026-27/0001',
          date: '2026-12-01',
          book: 'FC',
          narration: 'Consultant bill',
          funding: null,
          entries: [{ funding: { donorId: 7, donorName: 'Asha Trust', fundId: null, fundLabel: '' } }],
          lines: [
            // An FC journal uses the FC chart's ledgers.
            { id: 'jl-1', ledgerId: 'd-l-consultant-fees-fc', side: 'Dr', amount: 1000, note: '', entry: 0 },
            { id: 'jl-2', ledgerId: 'd-l-consultant-fees-payable-fc', side: 'Cr', amount: 1000, note: '', entry: 0 },
          ],
          status: 'POSTED',
        },
      ]),
    );
    renderAt('/payment-vouchers/new');
    expect(await screen.findByText(`PVLC${fy}-0001`)).toBeInTheDocument();
    // In the LC book there is nothing to pay.
    fireEvent.click(screen.getByRole('button', { name: /Pay against a journal/ }));
    expect(await screen.findByText(/No journal in the LC book/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText(/No journal in the LC book/)).not.toBeInTheDocument());

    fireEvent.mouseDown(document.getElementById('vf-book'));
    fireEvent.click(await screen.findByRole('option', { name: /^FC/ }));
    fireEvent.click(screen.getByRole('button', { name: /Pay against a journal/ }));
    fireEvent.click(await screen.findByLabelText('Pay JV/2026-27/0001 Consultant Fees Payable'));
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));
    expect(await screen.findByText('Against JV/2026-27/0001')).toBeInTheDocument();
    expect(document.getElementById('vf-lines-0-amount')).toHaveValue('1,000');
    // Unticking takes the line off again; ticking puts it back.
    fireEvent.click(screen.getByRole('button', { name: /Pay against a journal/ }));
    fireEvent.click(await screen.findByLabelText('Pay JV/2026-27/0001 Consultant Fees Payable'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove line' }));
    await waitFor(() => expect(screen.queryByText('Against JV/2026-27/0001')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Pay against a journal/ }));
    fireEvent.click(await screen.findByLabelText('Select all'));
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));
    expect(await screen.findByText('Against JV/2026-27/0001')).toBeInTheDocument();

    await pickLedger(document.getElementById('vf-accountId'), 'Cash');
    fireEvent.change(document.getElementById('vf-lines-0-amount'), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));

    expect(await screen.findByRole('heading', { name: `PVFC${fy}-0001` })).toBeInTheDocument();
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY)).find((v) => v.type === 'payment');
    expect(saved).toMatchObject({ book: 'FC', lines: [{ amount: 400, against: { voucherId: 'v-j', lineId: 'jl-2', number: 'JV/2026-27/0001' } }] });

    fireEvent.click(screen.getByRole('link', { name: 'JV/2026-27/0001' }));
    expect(await screen.findByText('₹400.00 paid of ₹1,000.00 payable')).toBeInTheDocument();
    expect(screen.getByText('₹600.00 open')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: `PVFC${fy}-0001` })).toBeInTheDocument();
  }, 40000);

  it('shows a journal’s entries grouped, each with its donor / fund', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: 'v-j',
          type: 'journal',
          number: 'JV/2026-27/0001',
          date: '2026-12-01',
          book: 'FC',
          tallyVoucherType: 'Journal',
          tallyVoucherNo: '118',
          narration: 'Split salary',
          funding: null,
          entries: [{ funding: { donorId: 7, donorName: 'Asha Trust', fundId: 31, fundLabel: 'FP-031 · Education' } }, { funding: { donorId: 8, donorName: 'Mehta Foundation', fundId: null, fundLabel: '' } }],
          lines: [
            { ledgerId: 'd-l-salaries-wages', side: 'Dr', amount: 300, note: '', entry: 0 },
            { ledgerId: 'd-l-salary-payable', side: 'Cr', amount: 300, note: '', entry: 0 },
            { ledgerId: 'd-l-salaries-wages', side: 'Dr', amount: 200, note: '', entry: 1 },
            { ledgerId: 'd-l-salary-payable', side: 'Cr', amount: 200, note: '', entry: 1 },
          ],
          status: 'POSTED',
        },
      ]),
    );
    renderAt('/journal-vouchers');
    expect(await screen.findByText('Asha Trust, Mehta Foundation · 2 entries')).toBeInTheDocument();
    fireEvent.click(screen.getByText('JV/2026-27/0001'));
    expect(await screen.findByText('Entry 1')).toBeInTheDocument();
    expect(screen.getByText('Entry 2')).toBeInTheDocument();
    expect(screen.getByText('· Asha Trust · FP-031 · Education')).toBeInTheDocument();
    expect(screen.getByText('· Mehta Foundation')).toBeInTheDocument();
    expect(screen.getAllByText('₹500.00').length).toBeGreaterThan(0);
  }, 30000);

  it('lists only its own type, searches, and cancels with a reason', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { id: 'v-1', type: 'receipt', number: 'RV/2026-27/0001', date: '2026-12-01', accountId: 'l-cash', mode: 'Cash', reference: '', narration: 'Walk-in donation', lines: [{ ledgerId: 'd-l-donations', side: 'Cr', amount: 2000, note: '' }], status: 'POSTED' },
        { id: 'v-2', type: 'payment', number: 'PV/2026-27/0001', date: '2026-12-02', accountId: 'l-cash', mode: 'Cash', reference: '', narration: '', lines: [{ ledgerId: 'd-l-office-rent', side: 'Dr', amount: 900, note: '' }], status: 'POSTED' },
      ]),
    );
    renderAt('/receipt-vouchers');
    expect(await screen.findByText('RV/2026-27/0001')).toBeInTheDocument();
    expect(screen.queryByText('PV/2026-27/0001')).not.toBeInTheDocument();
    expect(screen.getByText('Walk-in donation')).toBeInTheDocument();

    fireEvent.click(screen.getByText('RV/2026-27/0001'));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel voucher' }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Reason' }), { target: { value: 'Entered twice' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel voucher' }));
    expect(await screen.findByText(/Cancelled: Entered twice/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument());
  }, 30000);

  it('filters receipts by donor from the summary tiles and a row, and clears the filters', async () => {
    const r = (id, number, date, donor, status = 'POSTED') => ({
      id,
      type: 'receipt',
      number,
      date,
      book: 'LC',
      accountId: 'l-cash',
      mode: 'Cash',
      reference: '',
      narration: '',
      lines: [{ ledgerId: 'd-l-donations', side: 'Cr', amount: 1000, note: '' }],
      funding: donor ? { donorId: donor[0], donorName: donor[1], fundLabel: 'FP-1' } : null,
      status,
    });
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        r('v-1', 'RV/2026-27/0001', '2026-11-01', [7, 'Asha Trust']),
        r('v-2', 'RV/2026-27/0002', '2026-11-02', [8, 'Mehta Foundation']),
        r('v-3', 'RV/2026-27/0003', '2026-11-03', null),
        r('v-4', 'RV/2026-27/0004', '2026-11-04', [7, 'Asha Trust'], 'CANCELLED'),
      ]),
    );
    renderAt('/receipt-vouchers');
    expect(await screen.findByText('RV/2026-27/0001')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Cancelled\s*1/ })).toBeInTheDocument();

    // A tile filters to receipts without a donor; clicking it again clears that.
    fireEvent.click(screen.getByRole('button', { name: 'Show receipts not linked to a donor' }));
    expect(screen.getByText('RV/2026-27/0003')).toBeInTheDocument();
    expect(screen.queryByText('RV/2026-27/0001')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 4 vouchers · posted total')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show receipts not linked to a donor' }));
    expect(screen.getByText('RV/2026-27/0001')).toBeInTheDocument();

    // The donor in a row filters to its receipts; Posted narrows further; Clear all resets.
    fireEvent.click(within(screen.getByRole('table')).getAllByTitle("Show only Asha Trust's receipts")[0]);
    expect(screen.getByText('Donor: Asha Trust')).toBeInTheDocument();
    expect(screen.queryByText('RV/2026-27/0002')).not.toBeInTheDocument();
    expect(screen.getByText('RV/2026-27/0004')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Posted/ }));
    expect(screen.queryByText('RV/2026-27/0004')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText('RV/2026-27/0002')).toBeInTheDocument();
    expect(screen.getByText('RV/2026-27/0004')).toBeInTheDocument();

    // A month bar of the summary chart shows that month; clicking it again shows all dates.
    fireEvent.click(screen.getByRole('button', { name: /^Oct 2026:/ }));
    expect(screen.getByRole('button', { name: 'Date: Custom range, 01 Oct 2026 – 31 Oct 2026' })).toBeInTheDocument();
    expect(screen.queryByText('RV/2026-27/0001')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Oct 2026:/ }));
    expect(screen.getByText('RV/2026-27/0001')).toBeInTheDocument();
  }, 30000);

  it('filters contras by kind and by an account, from the filter bar, the summary and a row', async () => {
    const c = (id, number, date, from, to) => ({ id, type: 'contra', number, date, accountId: from, mode: 'Cash', reference: '', narration: '', lines: [{ ledgerId: to, side: 'Dr', amount: 1000, note: '' }], status: 'POSTED' });
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        c('c-1', 'CV/2026-27/0001', '2026-11-01', 'l-cash', 'd-l-local-bank-account'),
        c('c-2', 'CV/2026-27/0002', '2026-11-02', 'd-l-local-bank-account', 'd-l-petty-cash'),
        c('c-3', 'CV/2026-27/0003', '2026-11-03', 'd-l-fcra-designated-account', 'd-l-fcra-utilisation-account'),
      ]),
    );
    renderAt('/contra-vouchers');
    expect(await screen.findByText('CV/2026-27/0003')).toBeInTheDocument();

    // The Kind control in the filter bar.
    fireEvent.click(screen.getByRole('radio', { name: /^Deposit/ }));
    expect(screen.getByText('CV/2026-27/0001')).toBeInTheDocument();
    expect(screen.queryByText('CV/2026-27/0002')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /^All kinds/ }));

    // An account in a row shows every transfer it is on, from either side.
    fireEvent.click(within(screen.getByRole('table')).getAllByTitle("Show only Local Bank Account's transfers")[0]);
    expect(screen.getByText('Account: Local Bank Account')).toBeInTheDocument();
    expect(screen.getByText('CV/2026-27/0001')).toBeInTheDocument();
    expect(screen.getByText('CV/2026-27/0002')).toBeInTheDocument();
    expect(screen.queryByText('CV/2026-27/0003')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    // A kind pill in the summary.
    fireEvent.click(screen.getByRole('button', { name: 'Show bank → bank' }));
    expect(screen.getByText('CV/2026-27/0003')).toBeInTheDocument();
    expect(screen.queryByText('CV/2026-27/0001')).not.toBeInTheDocument();
  }, 30000);
});
