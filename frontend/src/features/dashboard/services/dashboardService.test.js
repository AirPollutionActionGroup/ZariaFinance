import { describe, expect, it } from 'vitest';
import { computeDashboardMetrics, fundingClassRows, grantsByStage, grantsFromFunding, receiptsDue, recentGrants } from './dashboardService.js';

describe('computeDashboardMetrics', () => {
  it('aggregates donors and grants without inventing numbers, excluding Draft donors', () => {
    const donors = [
      { id: 1, isActive: true },
      { id: 2, isActive: false },
      { id: 3 },
      { id: 4, status: 'DRAFT', isActive: false }, // Draft donor — excluded from every metric
    ];
    // Grant lifecycle is a plain isActive boolean now (no multi-step status).
    const grants = [
      { id: 1, donorId: 1, totalGrantAmount: 12000000, isActive: true },
      { id: 2, donorId: 1, totalGrantAmount: 8000000, isActive: true },
      { id: 3, donorId: 3, totalGrantAmount: 5000000, isActive: false },
    ];
    const metrics = computeDashboardMetrics(donors, grants);
    expect(metrics.donorCount).toBe(3); // id4 draft excluded
    expect(metrics.activeDonorCount).toBe(2); // ids 1 & 3; id2 deactivated
    expect(metrics.draftDonorCount).toBe(0);
    expect(metrics.grantCount).toBe(3);
    expect(metrics.openGrantCount).toBe(2);
    expect(metrics.activeGrantCount).toBe(2);
    expect(metrics.closedGrantCount).toBe(1);
    expect(metrics.blockedGrantCount).toBe(0);
    expect(metrics.draftBlockingAmount).toBe(0);
    expect(metrics.totalCommitted).toBe(25000000);
    expect(metrics.openCommitted).toBe(20000000);
  });
});

describe('fundingClassRows', () => {
  it('returns empty when the summary carries no breakdown', () => {
    expect(fundingClassRows(undefined)).toEqual([]);
    expect(fundingClassRows({})).toEqual([]);
    expect(fundingClassRows({ fundingByClass: [] })).toEqual([]);
  });

  it('normalises to FC → DC → CSR order, coercing amounts and filling absent buckets', () => {
    const summary = {
      fundingByClass: [
        { bucket: 'CSR', label: 'Corporate Social Responsibility', grantCount: 2, committed: '5000000', received: '3000000' },
        { bucket: 'FC', label: 'Foreign Contribution', grantCount: 1, committed: 16700000, received: 100000 },
        // DC bucket missing → filled with zeroes
      ],
    };
    const rows = fundingClassRows(summary);
    expect(rows.map((row) => row.bucket)).toEqual(['FC', 'DC', 'CSR']);

    const fc = rows.find((row) => row.bucket === 'FC');
    expect(fc.committed).toBe(16700000);
    expect(fc.grantCount).toBe(1);

    const csr = rows.find((row) => row.bucket === 'CSR');
    expect(csr.committed).toBe(5000000); // coerced from string
    expect(csr.received).toBe(3000000);

    const dc = rows.find((row) => row.bucket === 'DC');
    expect(dc).toMatchObject({ grantCount: 0, committed: 0, received: 0 });
    expect(dc.label).toBe('Domestic Contribution');
  });
});

describe('recentGrants', () => {
  it('sorts by start date descending and limits', () => {
    const grants = [
      { id: 1, startDate: '2025-01-01' },
      { id: 2, startDate: '2026-03-01' },
      { id: 3, startDate: '2025-06-01' },
    ];
    expect(recentGrants(grants, 2).map((grant) => grant.id)).toEqual([2, 3]);
  });
});

describe('grantsFromFunding', () => {
  it('turns funding records with an agreement into grant rows', () => {
    const rows = grantsFromFunding([
      { profileId: 1, hasAgreement: true, profileCode: 'FP-2026-001', title: 'Clean air', donorId: 5, donorName: 'Horizon', committed: 1000, startDate: '2026-11-20', active: true, stageLabel: 'Approved' },
      { profileId: 2, hasAgreement: true, profileCode: 'FP-2026-002', title: 'Closed one', donorId: 5, donorName: 'Horizon', committed: 500, active: false, stageLabel: 'Approved' },
      { profileId: 3, hasAgreement: false, profileCode: 'FP-3', stageLabel: 'Terms only' }, // terms only — no agreement, no row
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(expect.objectContaining({ id: 1, profileId: 1, title: 'Clean air', totalGrantAmount: 1000, isActive: true, statusLabel: 'Approved' }));
    expect(rows[1]).toEqual(expect.objectContaining({ id: 2, isActive: false, statusLabel: 'Terminated' }));
  });
});

describe('receiptsDue', () => {
  const now = new Date(2026, 11, 1); // 1 Dec 2026, local
  const lines = [
    { id: '1', trancheCode: 'T-LATE', donor: 'A', expectedDate: '2026-09-27', expectedAmount: 10000, actualAmount: null },
    { id: '2', trancheCode: 'T-PART', donor: 'B', expectedDate: '2026-11-20', expectedAmount: 10000, actualAmount: 6000 },
    { id: '3', trancheCode: 'T-PAID', donor: 'C', expectedDate: '2026-10-08', expectedAmount: 50000, actualAmount: 50000 },
    { id: '4', trancheCode: 'T-OVER', donor: 'D', expectedDate: '2026-11-21', expectedAmount: 65635.5, actualAmount: 70000 },
    { id: '5', trancheCode: 'T-SOON', donor: 'E', expectedDate: '2026-12-27', expectedAmount: 40000, actualAmount: null },
    { id: '6', trancheCode: 'T-LATER', donor: 'F', expectedDate: '2027-01-15', expectedAmount: 5000, actualAmount: null },
    { id: '7', trancheCode: 'T-TODAY', donor: 'G', expectedDate: '2026-12-01', expectedAmount: 100, actualAmount: null },
  ];

  it('lists what is still owed — late first, then due within the window', () => {
    const { rows, overdue, dueSoon } = receiptsDue(lines, now, 30);
    expect(rows.map((r) => r.trancheCode)).toEqual(['T-LATE', 'T-PART', 'T-TODAY', 'T-SOON']);
    expect(rows[0]).toMatchObject({ outstanding: 10000, daysLate: 65 });
    expect(rows[1]).toMatchObject({ outstanding: 4000, daysLate: 11 });
    expect(rows[2]).toMatchObject({ daysLate: 0, inDays: 0 });
    expect(overdue).toEqual({ count: 2, amount: 14000 });
    expect(dueSoon).toEqual({ count: 2, amount: 40100 });
  });

  it('copes with no lines', () => {
    expect(receiptsDue(undefined, now)).toEqual({ rows: [], overdue: { count: 0, amount: 0 }, dueSoon: { count: 0, amount: 0 } });
  });
});

describe('grantsByStage', () => {
  it('counts agreements per stage, largest first', () => {
    const grants = [
      { statusLabel: 'Approved', stage: 'approved' },
      { statusLabel: 'Pending approval', stage: 'pending' },
      { statusLabel: 'Pending approval', stage: 'pending' },
      {},
    ];
    expect(grantsByStage(grants)).toEqual([
      { label: 'Pending approval', stage: 'pending', count: 2 },
      { label: 'Approved', stage: 'approved', count: 1 },
      { label: 'Unknown', stage: null, count: 1 },
    ]);
  });
});
