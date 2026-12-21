import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebitNotes } from '../../debit-notes/hooks/useDebitNotes.js';
import { journalCodesOf } from '../../debit-notes/lib/journalMapping.js';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { journalEntryApi } from '../api/journalEntryApi.js';
import { fromStoredEntry } from '../mappers/journalMapper.js';

export function useJournalEntries() {
  return useQuery({
    queryKey: queryKeys.journalEntries.list(),
    queryFn: async () => (await journalEntryApi.list()).map(fromStoredEntry),
  });
}

export function useJournalEntry(code) {
  return useQuery({
    queryKey: queryKeys.journalEntries.detail(code),
    queryFn: async () => fromStoredEntry(await journalEntryApi.getByCode(code)),
    enabled: Boolean(code),
    retry: false,
  });
}

function useInvalidateJournal() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.journalEntries.all() });
}

/** mutate({ entry: toStoredEntry(form), actor }) → saved entry. */
export function useCreateJournalEntry() {
  const invalidate = useInvalidateJournal();
  return useMutation({
    mutationFn: async ({ entry, actor }) => fromStoredEntry(await journalEntryApi.create(entry, { actor })),
    onSuccess: invalidate,
  });
}

/** mutate({ code, entry: toStoredEntry(form), actor }) → the updated entry. */
export function useUpdateJournalEntry() {
  const invalidate = useInvalidateJournal();
  return useMutation({
    mutationFn: async ({ code, entry, actor }) => fromStoredEntry(await journalEntryApi.update(code, entry, { actor })),
    onSuccess: invalidate,
  });
}

/**
 * The debit note each journal entry is on: Map(JE code → debit note code). An entry
 * on a debit note can't be edited, because the issued note would no longer match it.
 */
export function useJournalNoteLinks() {
  const notesQuery = useDebitNotes();
  const links = useMemo(() => {
    const map = new Map();
    (notesQuery.data || []).forEach((n) => journalCodesOf(n.reference).forEach((code) => map.set(code, n.id)));
    return map;
  }, [notesQuery.data]);
  return { links, ready: notesQuery.isSuccess };
}

/** mutate({ code, reason, actor }) → the cancelled entry. */
export function useCancelJournalEntry() {
  const invalidate = useInvalidateJournal();
  return useMutation({
    mutationFn: async ({ code, ...rest }) => fromStoredEntry(await journalEntryApi.cancel(code, rest)),
    onSuccess: invalidate,
  });
}
