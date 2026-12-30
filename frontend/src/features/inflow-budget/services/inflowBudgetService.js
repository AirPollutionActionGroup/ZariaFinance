import { inflowBudgetApi } from '../api/inflowBudgetApi.js';

/**
 * Inflow Budget domain service. All business behaviour lives here; hooks and
 * components call the service, never the repository directly.
 *
 * InflowBudgetLineResponse → view model: only `id` needs mapping (numeric on
 * the wire, string everywhere the page uses it — route params, search, keys).
 * Received money on a line comes from posted receipt vouchers on its fund,
 * filled into the fund's tranches in expected-date order by the backend.
 */
function fromResponse(dto) {
  return { ...dto, id: String(dto.id) };
}

export const inflowBudgetService = {
  async listLines() {
    const dtos = await inflowBudgetApi.list();
    return dtos.map(fromResponse);
  },

  async getLine(id) {
    return fromResponse(await inflowBudgetApi.getById(id));
  },
};
