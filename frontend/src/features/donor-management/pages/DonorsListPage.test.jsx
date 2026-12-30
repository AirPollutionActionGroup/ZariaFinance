import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../../core/auth/AuthContext.jsx';
import { USER_STATUS, ROLES } from '../../../core/permissions/permissions.js';
import { DonorsListPage } from './DonorsListPage.jsx';
import { donorService } from '../services/donorService.js';

vi.mock('../services/donorService.js', () => ({
  donorService: { listDonors: vi.fn() },
}));
// The page also reads the funding register for its Agreements / Committed columns.
vi.mock('../../funding-agreements/services/fundingService.js', () => ({
  fundingService: {
    list: vi.fn().mockResolvedValue([
      { key: 'fp-1', profileId: 1, donorId: 1, href: '/funding/1', stage: 'approved', hasSchedule: true, committed: 250000 },
      { key: 'fp-2', profileId: 2, donorId: 1, href: '/funding/2', stage: 'pending', hasSchedule: true, committed: 50000 },
      // Terminated: shown in the breakdown but left out of the committed total (same rule as /funding).
      { key: 'fp-3', profileId: 3, donorId: 1, href: '/funding/3', stage: 'terminated', hasSchedule: true, committed: 10000 },
    ]),
  },
}));

// …and the inflow lines for what has been received (₹1,00,000 on profile 1; the terminated one is ignored).
vi.mock('../../inflow-budget/services/inflowBudgetService.js', () => ({
  inflowBudgetService: {
    listLines: vi.fn().mockResolvedValue([
      { id: 11, fundProfileId: 1, actualAmount: 100000 },
      { id: 13, fundProfileId: 3, actualAmount: 5000 },
    ]),
  },
}));

function renderPage(user) {
  window.sessionStorage.setItem('zariya.session.v1', JSON.stringify(user));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <DonorsListPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('DonorsListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  it('renders donors from the service with fund source chips', async () => {
    donorService.listDonors.mockResolvedValue([
      {
        id: 1,
        donorCode: 'DNR-001',
        donorName: 'Tata Foundation',
        donorTypeId: 3,
        donorTypeLabel: 'Foundation',
        fundSourceDomicile: 'DOMESTIC',
        fundSourceDomicileLabel: 'Domestic',
        isActive: true,
        email: 'grants@tata.org',
      },
    ]);
    renderPage({ name: 'T', role: ROLES.FINANCE_OFFICER, status: USER_STATUS.APPROVED });

    expect(await screen.findByText('Tata Foundation')).toBeInTheDocument();
    // The fund source chip in the table row ("Domestic" also labels a count in the summary strip).
    expect(within(screen.getByRole('table')).getByText('Domestic')).toBeInTheDocument();
    // Funding from the register: 3 agreements by stage; ₹3,00,000 committed (the terminated ₹10,000 kept aside).
    const row = within(screen.getByRole('table')).getByText('Tata Foundation').closest('tr');
    expect(await within(row).findByText('₹3,00,000')).toBeInTheDocument();
    expect(within(row).getByText('1 approved')).toBeInTheDocument();
    expect(within(row).getByText('1 pending')).toBeInTheDocument();
    expect(within(row).getByText('1 terminated')).toBeInTheDocument();
    expect(within(row).getByText('+ ₹10,000 terminated')).toBeInTheDocument();
    // Active donors carry no status chip — only Inactive ones are tagged.
    expect(within(row).queryByText('Active')).not.toBeInTheDocument();
    // Summary: received share of what is committed (terminated left out of both).
    expect(await screen.findByText(/^33% · /)).toBeInTheDocument();
    // Finance officer holds EDIT → the create action is visible.
    expect(screen.getByRole('button', { name: /new donor/i })).toBeInTheDocument();
  }, 20000); // a full MUI table render; slow when the whole suite runs in parallel

  it('filters the table from the summary legend', async () => {
    donorService.listDonors.mockResolvedValue([
      { id: 1, donorCode: 'DNR-001', donorName: 'Tata Foundation', donorTypeLabel: 'Foundation', fundSourceDomicile: 'DOMESTIC', fundSourceDomicileLabel: 'Domestic', isActive: true },
      { id: 2, donorCode: 'DNR-002', donorName: 'Global Aid', donorTypeLabel: 'Foundation', fundSourceDomicile: 'FOREIGN', fundSourceDomicileLabel: 'Foreign', fcraApplicable: true, isActive: true },
    ]);
    renderPage({ name: 'T', role: ROLES.FINANCE_OFFICER, status: USER_STATUS.APPROVED });

    expect(await screen.findByText('Global Aid')).toBeInTheDocument();
    const foreign = screen.getByRole('button', { name: /^foreign/i, pressed: false });
    fireEvent.click(foreign);
    expect(foreign).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Tata Foundation')).not.toBeInTheDocument();
    fireEvent.click(foreign); // a second click clears it
    expect(await screen.findByText('Tata Foundation')).toBeInTheDocument();
  }, 20000);

  it('hides the create action from view-only roles (CEO)', async () => {
    donorService.listDonors.mockResolvedValue([]);
    renderPage({ name: 'C', role: ROLES.CEO, status: USER_STATUS.APPROVED });

    expect(await screen.findByText(/no donors registered/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new donor/i })).not.toBeInTheDocument();
  });
});
