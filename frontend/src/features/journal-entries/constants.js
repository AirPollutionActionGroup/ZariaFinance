import { JOURNAL_STATUS } from './lib/journalStore.js';

export const JOURNAL_STATUS_LABEL = Object.freeze({
  [JOURNAL_STATUS.POSTED]: 'Posted',
  [JOURNAL_STATUS.CANCELLED]: 'Cancelled',
});

export const JOURNAL_STATUS_TONE = Object.freeze({
  [JOURNAL_STATUS.POSTED]: 'success',
  [JOURNAL_STATUS.CANCELLED]: 'warning',
});
