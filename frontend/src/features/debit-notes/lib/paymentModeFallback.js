/**
 * Payment mode is optional on debit notes, but the server needs one: the form sends a payment mode
 * named "Not specified", and the import fills a blank paid_via with it. The import checks paid_via
 * against active payment modes, so an active "Not specified" mode must exist in Masters → Payment Mode.
 */
export const NOT_SPECIFIED = 'Not specified';

const isActive = (m) => m?.status === 'ACTIVE' || m?.status === true || m?.status === 'Active';
const blank = (v) => !String(v ?? '').trim();

/** The active "Not specified" payment mode, or null when Masters doesn't have one. */
export function notSpecifiedMode(modes = []) {
  return (
    (modes || []).find(
      (m) =>
        isActive(m) &&
        String(m.name || '')
          .trim()
          .toLowerCase() === NOT_SPECIFIED.toLowerCase(),
    ) || null
  );
}

/** True when any import row leaves paid_via blank. */
export const hasBlankPaidVia = (rows = []) => rows.some((r) => blank(r.paidVia));

/** Import rows with a blank paid_via filled with `name`. */
export const fillBlankPaidVia = (rows = [], name = NOT_SPECIFIED) => rows.map((r) => (blank(r.paidVia) ? { ...r, paidVia: name } : r));

export const MISSING_MODE_MESSAGE = `paid_via is blank — to import rows without a payment mode, add an active payment mode named "${NOT_SPECIFIED}" in Masters → Payment Mode`;

/** The server's "paid_via is required" error, reworded to say how blank rows can be imported. */
export function explainMissingPaidVia(response) {
  if (!response?.rows) return response;
  return {
    ...response,
    rows: response.rows.map((r) =>
      r.errors?.length ? { ...r, errors: r.errors.map((m) => (/^paid_via is required/.test(m) ? MISSING_MODE_MESSAGE : m)) } : r,
    ),
  };
}
