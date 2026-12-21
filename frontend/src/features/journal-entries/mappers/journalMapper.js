/** { value, label|name } option → the { id, name } snapshot stored on the entry. */
export const snapshot = (options, value) => {
  const opt = (options || []).find((o) => o.value === value);
  return opt ? { id: opt.value, name: opt.name ?? opt.label } : null;
};

/**
 * Create-form state → the entry to store. Masters are kept as { id, name }
 * snapshots so the entry still reads correctly if one is renamed later.
 * `options`: { payeeOptions, groupOptions, donorOptions, fundOptions, reasonOptions, overBudget };
 * `attachment`: { name, type, size, dataUrl } or null.
 */
export function toStoredEntry(form, options = {}, attachment = null) {
  return {
    date: form.date,
    book: form.book,
    outflowLineId: form.line?.id ?? null,
    lineDescription: form.line?.line ?? null,
    amount: Number(form.amount),
    // Kept only when the entry takes its line over budget; the debit note sends it to the server.
    overBudgetReason: options.overBudget ? snapshot(options.reasonOptions, form.reasonId) : null,
    donor: snapshot(options.donorOptions, form.donorId),
    fundProfile: snapshot(options.fundOptions, form.fundId),
    payeeCategory: form.payeeCategory,
    payee: snapshot(options.payeeOptions, form.payeeId),
    group: snapshot(options.groupOptions, form.groupId),
    tallyVoucherNo: (form.tallyVoucherNo || '').trim(),
    tallyVoucherType: (form.tallyVoucherType || '').trim(),
    remarks: (form.remarks || '').trim(),
    attachment,
  };
}

/** A stored entry → the form state, to edit it. `lines`: the outflow rows, to find its line. */
export function toJournalForm(entry, lines = []) {
  return {
    date: entry.date,
    book: entry.book,
    line: lines.find((l) => l.id === entry.outflowLineId) || null,
    amount: String(entry.amount ?? ''),
    reasonId: entry.overBudgetReason?.id != null ? String(entry.overBudgetReason.id) : '',
    donorId: entry.donor?.id ?? '',
    fundId: entry.fundProfile?.id ?? '',
    payeeCategory: entry.payeeCategory || 'VENDOR',
    payeeId: entry.payee?.id ?? '',
    groupId: entry.group?.id ?? '',
    tallyVoucherNo: entry.tallyVoucherNo || '',
    tallyVoucherType: entry.tallyVoucherType || '',
    remarks: entry.remarks || '',
    file: null,
    // The bill / receipt already saved: kept unless it is removed or replaced.
    existingAttachment: entry.attachment || null,
  };
}

/** Stored entry → view model. */
export function fromStoredEntry(entry) {
  return { ...entry, amount: Number(entry.amount) || 0 };
}

/** Browser File → { name, type, size, dataUrl } so it can be stored with the entry. */
export function readAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result) });
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}
