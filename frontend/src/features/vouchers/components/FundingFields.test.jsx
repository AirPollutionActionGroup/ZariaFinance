import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FundingFields } from './FundingFields.jsx';

vi.mock('../../donor-management/services/donorService.js', () => ({
  donorService: {
    listDonors: vi.fn().mockResolvedValue([
      { id: 1, donorName: 'Asha Trust' },
      { id: 2, donorName: 'Mehta Foundation' },
    ]),
  },
}));

vi.mock('../../funding-agreements/services/fundingService.js', () => ({
  fundingService: {
    list: vi.fn().mockResolvedValue([
      { profileId: 31, profileCode: 'FP-031', title: 'Education', committed: 1000000 },
      { profileId: 32, profileCode: 'FP-032', title: 'Health camp', committed: 0 },
    ]),
    get: vi.fn((id) =>
      Promise.resolve(
        id === 31
          ? {
              profile: {
                disbursementRules: [
                  {
                    disbursementType: 'TRANCHES',
                    trancheCriteria: [
                      { id: 501, trancheCode: 'TR-1', amountCriteria: 100000 },
                      {
                        id: 502,
                        trancheCode: 'TR-2',
                        amountCriteria: 150000,
                        isFinalTranche: true,
                      },
                    ],
                  },
                ],
              },
              grant: null,
              stage: 'active',
            }
          : {
              profile: {
                disbursementRules: [{ disbursementType: 'LUMP_SUM', totalAmount: 250000 }],
              },
              grant: null,
              stage: 'active',
            },
      ),
    ),
  },
}));

function Harness({ onForm, withDisbursement = true, outstanding = null }) {
  const [form, setForm] = useState({
    donorId: '',
    donorName: '',
    fundId: '',
    fundLabel: '',
    disbursementType: '',
    trancheId: '',
    trancheLabel: '',
  });
  onForm(form);
  return <FundingFields value={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} withDisbursement={withDisbursement} outstanding={outstanding} />;
}

function renderFields(props = {}) {
  let latest;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Harness onForm={(f) => (latest = f)} {...props} />
    </QueryClientProvider>,
  );
  return () => latest;
}

async function choose(comboboxName, optionName) {
  // Wait until the select is enabled (its options load from the server).
  await waitFor(() => expect(screen.getByRole('combobox', { name: comboboxName })).not.toHaveAttribute('aria-disabled', 'true'));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: comboboxName }));
  fireEvent.click(
    within(await screen.findByRole('listbox')).getByRole('option', {
      name: optionName,
    }),
  );
}

describe('FundingFields', () => {
  it('on a journal shows only Donor and Fund profile', async () => {
    const form = renderFields({ withDisbursement: false });
    expect(screen.queryByText('Tranche')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), {
      target: { value: 'Asha' },
    });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-031 · Education/);
    expect(form()).toMatchObject({ fundId: 31, disbursementType: '' });
    expect(screen.queryByRole('combobox', { name: /Tranche/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Lump Sum')).not.toBeInTheDocument();
    expect(screen.queryByText(/Disbursement/)).not.toBeInTheDocument();
  }, 20000);

  it('a tranched fund asks for the tranche', async () => {
    const form = renderFields();
    expect(screen.getByText('Shown once a fund profile is chosen')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), {
      target: { value: 'Asha' },
    });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-031 · Education/);

    expect(await screen.findByRole('combobox', { name: /Tranche/ })).toBeInTheDocument();
    expect(form()).toMatchObject({
      donorId: 1,
      donorName: 'Asha Trust',
      fundId: 31,
      disbursementType: 'Tranches',
    });
    await choose(/Tranche/, /TR-2 \(final\)/);
    expect(form()).toMatchObject({
      trancheId: 502,
      trancheLabel: 'TR-2 (final) — ₹1,50,000.00',
    });
  }, 20000);

  it('a lump-sum fund shows Lump Sum and needs no tranche', async () => {
    const form = renderFields();
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), {
      target: { value: 'Asha' },
    });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-032 · Health camp/);

    expect(await screen.findByText('Lump Sum')).toBeInTheDocument();
    expect(screen.getByText(/No tranche needed · committed ₹2,50,000.00/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Tranche/ })).not.toBeInTheDocument();
    expect(form()).toMatchObject({
      fundId: 32,
      disbursementType: 'Lump Sum',
      trancheId: '',
    });
  }, 20000);

  it('on a receipt, once a fund is chosen, shows committed, received and outstanding', async () => {
    renderFields({ withDisbursement: false, outstanding: { received: { amount: 400000, count: 2 }, thisReceipt: 250000 } });
    expect(screen.queryByRole('status', { name: 'Fund outstanding' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), { target: { value: 'Asha' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-031 · Education/);

    const panel = within(await screen.findByRole('status', { name: 'Fund outstanding' }));
    expect(panel.getByText('Committed').nextSibling).toHaveTextContent('₹10,00,000.00');
    expect(panel.getByText('Received').nextSibling).toHaveTextContent('₹4,00,000.00');
    expect(panel.getByText('(2 receipts)')).toBeInTheDocument();
    expect(panel.getByText('Outstanding').nextSibling).toHaveTextContent('₹6,00,000.00');
    expect(panel.getByText('₹3,50,000.00 outstanding after this receipt.')).toBeInTheDocument();
  }, 20000);

  it('warns (does not block) when a receipt is more than is outstanding', async () => {
    renderFields({ withDisbursement: false, outstanding: { received: { amount: 900000, count: 1 }, thisReceipt: 150000 } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), { target: { value: 'Asha' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-031 · Education/);
    expect(await screen.findByText('This receipt is ₹50,000.00 more than is outstanding.')).toBeInTheDocument();
  }, 20000);

  it('says when a receipt clears the fund', async () => {
    renderFields({ withDisbursement: false, outstanding: { received: { amount: 400000, count: 1 }, thisReceipt: 600000 } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), { target: { value: 'Asha' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-031 · Education/);
    expect(await screen.findByText('This receipt clears the fund.')).toBeInTheDocument();
  }, 20000);

  it('says so when a fund has no committed amount', async () => {
    renderFields({ withDisbursement: false, outstanding: { received: { amount: 0, count: 0 }, thisReceipt: 0 } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Donor' }), { target: { value: 'Asha' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Asha Trust' }));
    await choose(/Fund profile/, /FP-032 · Health camp/);
    expect(await screen.findByText(/No committed amount is set on this fund yet/)).toBeInTheDocument();
  }, 20000);
});
