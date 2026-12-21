/**
 * What a contra does, from whether its accounts are cash or bank: a cash deposit (cash → bank),
 * a cash withdrawal (bank → cash), a transfer between banks, or between cash accounts.
 */
import { isCashAccount } from './voucherStore.js';

export const CONTRA_KINDS = Object.freeze({
  DEPOSIT: { label: 'Deposit', help: 'Cash deposited into a bank' },
  WITHDRAWAL: { label: 'Withdrawal', help: 'Cash withdrawn from a bank' },
  BANK: { label: 'Bank transfer', help: 'Between two bank accounts' },
  CASH: { label: 'Cash transfer', help: 'Between two cash accounts' },
});

/** The contra's kind (a key of CONTRA_KINDS), by its "from" account and its first "to" line. */
export function contraKind(master, v) {
  const fromCash = Boolean(v.accountId) && isCashAccount(master, v.accountId);
  const to = v.lines?.[0]?.ledgerId;
  const toCash = Boolean(to) && isCashAccount(master, to);
  if (fromCash && !toCash) return 'DEPOSIT';
  if (!fromCash && toCash) return 'WITHDRAWAL';
  return fromCash ? 'CASH' : 'BANK';
}
