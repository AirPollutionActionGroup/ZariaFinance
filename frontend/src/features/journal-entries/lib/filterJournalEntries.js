export const EMPTY_FILTERS = Object.freeze({
  query: '',
  book: 'All',
  status: 'All',
  from: '',
  to: '',
});

/**
 * Applies the Journal Entries list filters. Dates are "YYYY-MM-DD" strings, so
 * they compare correctly as text; `from` / `to` are inclusive. `fy` is an
 * optional financial year { startDate, endDate }, kept outside EMPTY_FILTERS
 * because the page defaults it to the current year.
 */
export function filterJournalEntries(entries, filters) {
  const q = (filters.query || '').trim().toLowerCase();
  const fy = filters.fy;
  return entries.filter((e) => {
    if (fy && (e.date < fy.startDate || e.date > fy.endDate)) return false;
    if (filters.book && filters.book !== 'All' && e.book !== filters.book) return false;
    if (filters.status && filters.status !== 'All' && e.status !== filters.status) return false;
    if (filters.from && e.date < filters.from) return false;
    if (filters.to && e.date > filters.to) return false;
    if (!q) return true;
    return [
      e.id,
      e.outflowLineId,
      e.lineDescription,
      e.payee?.name,
      e.group?.name,
      e.donor?.name,
      e.fundProfile?.name,
      e.tallyVoucherNo,
      e.tallyVoucherType,
      e.remarks,
    ].some((text) => (text || '').toLowerCase().includes(q));
  });
}

export function hasActiveFilters(filters) {
  return Object.entries(EMPTY_FILTERS).some(([key, empty]) => filters[key] !== empty);
}
