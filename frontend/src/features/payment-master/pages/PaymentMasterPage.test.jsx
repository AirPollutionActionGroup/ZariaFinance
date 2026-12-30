import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { STORAGE_KEY } from '../lib/accountStore.js';
import { DEFAULTS_VERSION } from '../lib/defaultAccounts.js';
import { PaymentMasterPage } from './PaymentMasterPage.jsx';

// The pages talk to the server; these tests use the same API kept in localStorage.
vi.mock('../api/paymentMasterApi.js', () => import('../api/paymentMasterApi.local.js'));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <PaymentMasterPage />
    </QueryClientProvider>,
  );
}

// Starter accounts already offered (latest batch), so only these show.
// These are in the LC chart; the FC chart has only its FCRA bank account.
const stored = {
  seededVersion: DEFAULTS_VERSION,
  byBook: true,
  groups: [{ id: 'g-office', name: 'Office Expenses', parentId: 'g-indirect-expenses', nature: null, affectsGrossProfit: null, book: 'LC' }],
  ledgers: [
    { id: 'l-rent', name: 'Office Rent', groupId: 'g-office', openingBalance: 0, drCr: 'Dr', book: 'LC' },
    { id: 'l-hdfc', name: 'HDFC Bank', groupId: 'g-bank-accounts', openingBalance: 250000, drCr: 'Dr', book: 'LC' },
    { id: 'l-fcra', name: 'SBI FCRA', groupId: 'g-bank-accounts', openingBalance: 0, drCr: 'Dr', book: 'FC' },
  ],
};

describe('PaymentMasterPage', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows the built-ins plus the starter groups and ledgers on first visit', async () => {
    renderPage();
    expect(await screen.findByText('37 groups')).toBeInTheDocument();
    expect(screen.getByText('118 ledgers')).toBeInTheDocument();
    expect(screen.getByText('Travel Reimbursement')).toBeInTheDocument();
    expect(screen.getByText('Consultant Fees Payable')).toBeInTheDocument();
    expect(screen.getByText('Employee Payables')).toBeInTheDocument();
    expect(screen.getByText('Salary Payable')).toBeInTheDocument();
    expect(screen.getByText('Reimbursement Payable')).toBeInTheDocument();
    expect(screen.getByText('Profit & Loss A/c')).toBeInTheDocument();
    expect(screen.getByText('Sundry Creditors')).toBeInTheDocument();
  }, 20000);

  it('shows stored groups and ledgers with opening balances', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    renderPage();
    expect(await screen.findByText('29 groups')).toBeInTheDocument();
    expect(screen.getByText('4 ledgers')).toBeInTheDocument();
    expect(screen.getByText('₹2,50,000 Dr')).toBeInTheDocument();
    expect(screen.getByText('Office Expenses')).toBeInTheDocument();
  }, 20000);

  it('shows one book’s chart at a time; a group saved there belongs to that book', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    renderPage();
    expect(await screen.findByText('Office Expenses')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'FC · FCRA' }));
    expect(await screen.findByText('SBI FCRA')).toBeInTheDocument();
    expect(screen.queryByText('Office Expenses')).not.toBeInTheDocument();
    expect(screen.getByText('28 groups')).toBeInTheDocument();
    expect(screen.getByText('3 ledgers')).toBeInTheDocument();

    // The same name is free in the FC chart.
    fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: 'Office Expenses' } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Under/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Indirect Expenses/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).groups.filter((g) => g.name === 'Office Expenses').map((g) => g.book)).toEqual(['LC', 'FC']));
  }, 30000);

  it('asks for a name and nature before saving a group', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Save group' }));
    expect(await screen.findByText('Enter a group name.')).toBeInTheDocument();
    expect(screen.getByText('Choose the nature of the group.')).toBeInTheDocument();
  }, 20000);

  it('loads a user group for editing and deletes an unused ledger', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    renderPage();
    fireEvent.click(await screen.findByText('HDFC Bank'));
    expect(await screen.findByText('Edit ledger · HDFC Bank')).toBeInTheDocument();
    expect(screen.getByLabelText('IFSC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('HDFC Bank')).not.toBeInTheDocument());
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).ledgers.map((l) => l.id)).toEqual(['l-rent', 'l-fcra']);
  }, 20000);

  it('keeps a group that still has ledgers from being deleted', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    renderPage();
    fireEvent.click(await screen.findByText('Office Expenses'));
    expect(await screen.findByText('Edit group · Office Expenses')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByText(/Move or delete its ledgers first/)).toBeInTheDocument();
  }, 20000);

  it('groups the parent-group menu under nature headers', async () => {
    renderPage();
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: /Under \(parent group\)/ }));
    const list = within(await screen.findByRole('listbox'));
    for (const header of ['Assets', 'Liabilities', 'Income', 'Expenses']) expect(list.getByText(header)).toBeInTheDocument();
    expect(list.getByRole('option', { name: /Primary/, selected: true })).toBeInTheDocument();
    fireEvent.click(list.getByRole('option', { name: /Sundry Creditors/ }));
    expect(await screen.findByText(/from parent group, locked/)).toBeInTheDocument();
  }, 20000);
});
