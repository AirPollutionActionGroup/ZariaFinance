import { useCallback, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, IconButton, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import LinkIcon from '@mui/icons-material/Link';
import { isCashOrBankLedger } from '../../payment-master/lib/accountStore.js';
import { accentButtonSx, Field, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { formatBalance, formatINR, fundingText, fundReceived, isCashAccount, journalEntries, ledgerBalances, nextNumber, parseAmount, payableItems, round2, validateVoucher, voucherBook } from '../lib/voucherStore.js';
import { PAYMENT_MODES, referenceLabel, tallyTypeOf, VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { FundingFields } from './FundingFields.jsx';
import { LedgerPicker } from './LedgerPicker.jsx';
import { AmountInput, todayIso } from './VoucherParts.jsx';
import { blankEntry, EMPTY_ENTRY_FUNDING, entriesFromVoucher, JournalEntries } from './JournalEntries.jsx';
import { BOOKS } from '../../donor-management/lib/donorBook.js';
import { againstLabel, PayAgainstDialog } from './PayAgainstDialog.jsx';
import { LineCostCentre, othersDiffer } from './LineCostCentre.jsx';

const blankLine = () => ({ ledgerId: '', amount: '', note: '' });

const EMPTY_FUNDING = {
  donorId: '',
  donorName: '',
  fundId: '',
  fundLabel: '',
  disbursementType: '',
  trancheId: '',
  trancheLabel: '',
};

function emptyForm(type) {
  return {
    ...EMPTY_FUNDING,
    book: 'LC',
    tallyVoucherType: tallyTypeOf(type),
    tallyVoucherNo: '',
    date: todayIso(),
    accountId: '',
    mode: '',
    reference: '',
    narration: '',
    // A journal keeps its lines inside entries.
    lines: type === 'journal' ? [] : [blankLine()],
    ...(type === 'journal' ? { entries: [blankEntry()] } : {}),
  };
}

function fromVoucher(v) {
  const f = v.funding;
  return {
    ...EMPTY_FUNDING,
    ...(f
      ? {
          donorId: f.donorId,
          donorName: f.donorName || '',
          fundId: f.fundId ?? '',
          fundLabel: f.fundLabel || '',
          disbursementType: f.disbursementType || '',
          trancheId: f.trancheId ?? '',
          trancheLabel: f.trancheLabel || '',
        }
      : {}),
    book: v.book || 'LC',
    tallyVoucherType: tallyTypeOf(v.type, v.tallyVoucherType),
    tallyVoucherNo: v.tallyVoucherNo || '',
    date: v.date,
    accountId: v.accountId || '',
    mode: v.mode || '',
    reference: v.reference || '',
    narration: v.narration || '',
    lines:
      v.type === 'journal'
        ? []
        : v.lines.map((l) => ({
            ledgerId: l.ledgerId,
            amount: String(l.amount),
            note: l.note || '',
            ...(l.against ? { against: l.against } : l.funding ? { funding: { donorId: l.funding.donorId, donorName: l.funding.donorName || '', fundId: l.funding.fundId ?? '', fundLabel: l.funding.fundLabel || '' } } : {}),
          })),
    ...(v.type === 'journal' ? { entries: entriesFromVoucher(journalEntries(v)) } : {}),
  };
}

const MODE_OPTIONS = PAYMENT_MODES.map((m) => ({ value: m, label: m }));

/**
 * Create or edit a voucher of one type.
 * editing: the stored voucher, or null for a new one. onSubmit(form, { andNew }) saves it;
 * with andNew the form clears for the next voucher, keeping the date, account, mode and book.
 */
export function VoucherForm({ type, master, vouchers, editing = null, saving = false, onSubmit, onCancel }) {
  const cfg = VOUCHER_TYPES[type];
  const isJournal = type === 'journal';
  const [form, setForm] = useState(() => (editing ? fromVoucher(editing) : emptyForm(type)));
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [payOpen, setPayOpen] = useState(false);
  const canPayAgainst = type === 'payment';

  const balances = useMemo(() => ledgerBalances(master, vouchers, { exceptId: editing?.id }), [master, vouchers, editing?.id]);
  // Each book has its own chart: a payment / journal uses its book's ledgers; a receipt / contra the book of its account.
  const ledgerBook = cfg.book ? form.book : voucherBook(type, form, master);
  const inBook = useCallback((l) => !ledgerBook || !l.book || l.book === ledgerBook, [ledgerBook]);
  const isAccount = useCallback((l) => isCashOrBankLedger(master.groups, l) && (!cfg.book || inBook(l)), [master.groups, cfg.book, inBook]);
  const isNotAccount = useCallback((l) => !isCashOrBankLedger(master.groups, l) && inBook(l), [master.groups, inBook]);
  // Contra lines are other cash / bank accounts, never the one money leaves.
  const isOtherAccount = useCallback((l) => isCashOrBankLedger(master.groups, l) && l.id !== form.accountId && inBook(l), [master.groups, form.accountId, inBook]);

  const context = useMemo(() => ({ vouchers, exceptId: editing?.id }), [vouchers, editing?.id]);
  const errors = submitted ? { ...validateVoucher(type, form, master, context), ...serverErrors } : serverErrors;
  // Journal payables still open in this book (with what this payment already pays counted back in).
  const openItems = useMemo(
    () => (canPayAgainst ? payableItems(master, vouchers, { book: form.book, exceptId: editing?.id, openOnly: true }) : []),
    [canPayAgainst, master, vouchers, form.book, editing?.id],
  );
  const openByKey = useMemo(() => new Map(openItems.map((item) => [item.key, item])), [openItems]);
  const addedKeys = new Set(form.lines.filter((l) => l.against).map((l) => `${l.against.voucherId}:${l.against.lineId}`));
  const number = editing ? editing.number : nextNumber(vouchers, type, form.date || todayIso(), ledgerBook);
  const cashAccount = form.accountId && isCashAccount(master, form.accountId);

  const total = form.lines.reduce((t, l) => {
    const a = parseAmount(l.amount);
    return t + (Number.isNaN(a) ? 0 : a);
  }, 0);

  const patch = (changes) => {
    setServerErrors({});
    setForm((f) => ({
      ...f,
      ...(typeof changes === 'function' ? changes(f) : changes),
    }));
  };
  const setField = (field) => (e) => patch({ [field]: e.target.value });
  // Stable, because FundingFields syncs the fund's disbursement type in an effect.
  const patchFunding = useCallback((changes) => {
    setServerErrors({});
    setForm((f) => ({ ...f, ...changes }));
  }, []);
  const setAccount = (accountId) =>
    patch((f) => {
      // A cash account only moves money as Cash; a bank account gets a bank mode.
      const cash = accountId && isCashAccount(master, accountId);
      const mode = cash ? 'Cash' : f.mode === 'Cash' || !f.mode ? 'NEFT' : f.mode;
      return {
        accountId,
        mode: accountId ? mode : f.mode,
        reference: cash ? '' : f.reference,
      };
    });
  const setLine = (i, changes) =>
    patch((f) => ({
      lines: f.lines.map((l, j) => (j === i ? { ...l, ...changes } : l)),
    }));
  const addLine = () => patch((f) => ({ lines: [...f.lines, blankLine()] }));
  // A payment line paid directly can carry its own cost centre; "Use on every line" copies it to the other direct lines.
  const applyCostCentreToAll = (funding) => patch((f) => ({ lines: f.lines.map((l) => (l.against ? l : { ...l, funding })) }));
  const removeLine = (i) =>
    patch((f) => ({
      lines: f.lines.length > 1 ? f.lines.filter((_, j) => j !== i) : [blankLine()],
    }));
  const setEntries = (update) => patch((f) => ({ entries: update(f.entries) }));
  // Each journal payable ticked becomes a line on its ledger, for what is still open; unticked ones go.
  const applyAgainst = ({ add: items, remove }) =>
    patch((f) => {
      const gone = new Set(remove);
      const kept = f.lines.filter((l) => (l.against ? !gone.has(`${l.against.voucherId}:${l.against.lineId}`) : l.ledgerId || l.amount || l.note));
      const added = items.map((item) => ({
        ledgerId: item.ledgerId,
        amount: item.open.toLocaleString('en-IN', { minimumFractionDigits: item.open % 1 ? 2 : 0, maximumFractionDigits: 2 }),
        note: '',
        against: { voucherId: item.voucherId, lineId: item.lineId, number: item.number, entry: item.entry, funding: item.funding },
      }));
      const lines = [...kept, ...added];
      return { lines: lines.length ? lines : [blankLine()] };
    });

  const submit = async (andNew) => {
    setSubmitted(true);
    const found = validateVoucher(type, form, master, context);
    if (Object.keys(found).length) {
      const first = Object.keys(found).find((k) => !/(^|\.)lines$/.test(k) && k !== 'form');
      const el = first ? document.getElementById(`vf-${first.replace(/\./g, '-')}`) : null;
      // A search box (ledger / donor) opens its list on focus, which would cover the errors: just bring it into view.
      if (el?.getAttribute('aria-autocomplete')) el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      else el?.focus();
      return;
    }
    try {
      await onSubmit(form, { andNew });
      if (andNew) {
        setForm({
          ...emptyForm(type),
          date: form.date,
          accountId: form.accountId,
          mode: form.mode,
          book: form.book,
          tallyVoucherType: form.tallyVoucherType,
        });
        // (emptyForm gives a journal one fresh entry.)
        setSubmitted(false);
      }
    } catch (err) {
      setServerErrors(err.errors || { form: err.message });
    }
  };

  const gridCols = '28px minmax(0, 2.2fr) minmax(0, 1.6fr) 150px 36px';

  // Tally Vch Type / Vch No: after the book on a journal, after the mode and reference on a payment.
  const tallyFields = cfg.tally ? (
    <>
      <Field
        id="vf-tallyVoucherType"
        label="Vch Type"
        required
        value={form.tallyVoucherType}
        onChange={setField('tallyVoucherType')}
        options={cfg.tallyTypes.map((t) => ({ value: t, label: t }))}
        error={errors.tallyVoucherType}
      />
      <Field id="vf-tallyVoucherNo" label="Vch No" placeholder="Tally no. (optional)" value={form.tallyVoucherNo} onChange={setField('tallyVoucherNo')} error={errors.tallyVoucherNo} />
    </>
  ) : null;

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <Stack spacing={2}>
        {errors.form ? <Alert severity="error">{errors.form}</Alert> : null}

        {/* Voucher details */}
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: isJournal
                ? {
                    xs: '1fr',
                    sm: '1fr 1fr',
                    md: 'repeat(3, minmax(0, 1fr))',
                    lg: 'minmax(0, 1fr) minmax(0, 0.9fr) minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr)',
                  }
                : cfg.tally
                  ? // Receipt / payment: number, date, (book,) account, mode / reference, Vch Type, Vch No on two rows.
                    {
                      xs: '1fr',
                      sm: '1fr 1fr',
                      md: 'repeat(4, minmax(0, 1fr))',
                    }
                  : {
                      xs: '1fr',
                      sm: '1fr 1fr',
                      md: 'repeat(3, minmax(0, 1fr))',
                      lg: '170px 160px minmax(0, 1.6fr) 150px minmax(0, 1fr)',
                    },
            }}
          >
            <Box>
              <Typography
                sx={{
                  fontSize: 12.5,
                  fontWeight: 500,
                  color: 'text.secondary',
                  mb: 0.5,
                }}
              >
                Voucher no.
              </Typography>
              <Box
                sx={{
                  height: 40,
                  display: 'flex',
                  alignItems: 'center',
                  px: 1.5,
                  borderRadius: 1.5,
                  bgcolor: alpha(cfg.hue, 0.08),
                  color: cfg.hue,
                  fontWeight: 600,
                  fontSize: 14,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {number}
              </Box>
            </Box>
            <Field id="vf-date" label="Date" required type="date" value={form.date} onChange={setField('date')} error={errors.date} />
            {cfg.book ? (
              <Field
                id="vf-book"
                label="Book"
                required
                value={form.book}
                // Donors belong to one book, so a different book clears every donor and fund,
                // and every line paying a journal of the old book.
                onChange={(e) =>
                  patch((f) => ({
                    book: e.target.value,
                    ...EMPTY_FUNDING,
                    // Line cost centres are donors of the old book too.
                    lines: (() => {
                      const direct = f.lines.filter((l) => !l.against).map((l) => ({ ...l, funding: undefined }));
                      return direct.length ? direct : [blankLine()];
                    })(),
                    ...(f.entries
                      ? {
                          entries: f.entries.map((x) => ({
                            ...x,
                            ...EMPTY_ENTRY_FUNDING,
                          })),
                        }
                      : {}),
                  }))
                }
                options={BOOKS}
                error={errors.book}
              />
            ) : null}
            {isJournal ? tallyFields : null}
            {!isJournal ? (
              <>
                <Box>
                  <LedgerPicker
                    id="vf-accountId"
                    label={cfg.accountLabel}
                    master={master}
                    value={form.accountId}
                    onChange={setAccount}
                    filter={isAccount}
                    balances={balances}
                    placeholder="Cash or bank account"
                    error={errors.accountId}
                    autoFocus={!editing}
                  />
                  {form.accountId && !errors.accountId ? (
                    <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}>Balance: {formatBalance(balances.get(form.accountId) || 0)}</Typography>
                  ) : null}
                </Box>
                <Field id="vf-mode" label="Mode" required value={form.mode} onChange={setField('mode')} options={MODE_OPTIONS} placeholder="Choose mode" error={errors.mode} disabled={cashAccount} />
                {cashAccount ? (
                  cfg.tally ? null : (
                    <Box />
                  )
                ) : (
                  <Field
                    id="vf-reference"
                    label={referenceLabel(form.mode)}
                    required={form.mode === 'Cheque' || form.mode === 'Demand Draft'}
                    value={form.reference}
                    onChange={setField('reference')}
                    error={errors.reference}
                  />
                )}
                {tallyFields}
              </>
            ) : null}
          </Box>
        </Paper>

        {isJournal ? (
          /* Entries: each with its own donor / fund and balanced ledgers */
          <JournalEntries
            entries={form.entries}
            onChange={setEntries}
            hue={cfg.hue}
            master={master}
            balances={balances}
            ledgerFilter={isNotAccount}
            book={cfg.book ? form.book : null}
            errors={errors}
          />
        ) : (
          /* Lines */
          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden' }}>
            <Box
              sx={{
                px: 2,
                py: 1.25,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: 1,
                borderColor: 'divider',
              }}
            >
              <Typography sx={{ fontSize: 15, fontWeight: 600 }}>{cfg.linesLabel}</Typography>
              <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                {type === 'contra'
                  ? 'Cash or bank accounts receiving the money; the account above gives the total.'
                  : `Each line is ${cfg.lineSide === 'Cr' ? 'credited' : 'debited'}; the account above takes the total.`}
              </Typography>
            </Box>

            {cfg.funding ? (
              <Box
                sx={{
                  px: 2,
                  pt: 1.5,
                  pb: 1.5,
                  borderBottom: 1,
                  borderColor: 'divider',
                }}
              >
                <FundingFields
                  value={form}
                  onChange={patchFunding}
                  errors={errors}
                  withDisbursement={cfg.disbursement}
                  book={cfg.book ? form.book : null}
                  outstanding={type === 'receipt' && form.fundId ? { received: fundReceived(vouchers, form.fundId, editing?.id), thisReceipt: round2(total) } : null}
                />
              </Box>
            ) : null}

            <Box sx={{ px: 2, pt: 1 }}>
              <Box
                sx={{
                  display: { xs: 'none', md: 'grid' },
                  gridTemplateColumns: gridCols,
                  gap: 1.25,
                  px: 0.5,
                  pb: 0.75,
                }}
              >
                {['#', 'Ledger', 'Note', 'Amount', ''].map((h, i) => (
                  <Typography
                    key={`${h}-${i}`}
                    sx={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'text.secondary',
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      textAlign: h === 'Amount' ? 'right' : 'left',
                    }}
                  >
                    {h}
                  </Typography>
                ))}
              </Box>

              {form.lines.map((line, i) => (
                <Box
                  key={i}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: gridCols },
                    gap: 1.25,
                    alignItems: 'start',
                    py: 0.75,
                    px: 0.5,
                    borderTop: i ? 1 : 0,
                    borderColor: 'divider',
                  }}
                >
                  <Typography
                    sx={{
                      display: { xs: 'none', md: 'block' },
                      fontSize: 13,
                      color: 'text.disabled',
                      pt: 1.1,
                    }}
                  >
                    {i + 1}
                  </Typography>
                  <Box sx={{ minWidth: 0 }}>
                    <LedgerPicker
                      id={`vf-lines-${i}-ledgerId`}
                      master={master}
                      value={line.ledgerId}
                      onChange={(ledgerId) => setLine(i, { ledgerId })}
                      filter={type === 'contra' ? isOtherAccount : isNotAccount}
                      balances={balances}
                      error={errors[`lines.${i}.ledgerId`]}
                      // A line paying a journal keeps that journal's ledger.
                      disabled={Boolean(line.against)}
                    />
                    {line.against ? <AgainstTag against={line.against} item={openByKey.get(`${line.against.voucherId}:${line.against.lineId}`)} /> : null}
                    {type === 'payment' && !line.against ? (
                      <LineCostCentre
                        value={line.funding}
                        onChange={(funding) => setLine(i, { funding })}
                        book={form.book}
                        idPrefix={`vf-lines-${i}-`}
                        errors={{ donorId: errors[`lines.${i}.donorId`], fundId: errors[`lines.${i}.fundId`] }}
                        onApplyAll={othersDiffer(form.lines, line) ? () => applyCostCentreToAll(line.funding) : null}
                      />
                    ) : null}
                  </Box>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder="Note (optional)"
                    value={line.note}
                    onChange={(e) => setLine(i, { note: e.target.value })}
                    slotProps={{
                      htmlInput: { 'aria-label': `Line ${i + 1} note` },
                    }}
                    sx={{
                      '& .MuiOutlinedInput-root': {
                        borderRadius: 1.5,
                        fontSize: 14,
                      },
                    }}
                  />
                  <AmountInput id={`vf-lines-${i}-amount`} value={line.amount} onChange={(e) => setLine(i, { amount: e.target.value })} error={errors[`lines.${i}.amount`]} />
                  <Tooltip title="Remove line">
                    <IconButton size="small" onClick={() => removeLine(i)} aria-label={`Remove line ${i + 1}`} sx={{ mt: 0.25 }}>
                      <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              ))}
            </Box>

            <Box
              sx={{
                px: 2,
                py: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                flexWrap: 'wrap',
                borderTop: 1,
                borderColor: 'divider',
                bgcolor: 'action.hover',
              }}
            >
              <Button size="small" startIcon={<AddIcon />} onClick={addLine} sx={{ textTransform: 'none', fontWeight: 600 }}>
                Add line
              </Button>
              {canPayAgainst ? (
                <Button size="small" startIcon={<LinkIcon />} onClick={() => setPayOpen(true)} sx={{ textTransform: 'none', fontWeight: 600 }}>
                  Pay against a journal
                  {openItems.length - addedKeys.size > 0 ? (
                    <Box component="span" sx={{ ml: 0.75, px: 0.75, borderRadius: 5, fontSize: 11.5, bgcolor: alpha(VOUCHER_TYPES.journal.hue, 0.12), color: VOUCHER_TYPES.journal.hue }}>
                      {openItems.length - addedKeys.size} open
                    </Box>
                  ) : null}
                </Button>
              ) : null}
              <Box sx={{ flex: 1 }} />
              <Typography sx={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
                Total <b>{formatINR(total)}</b>
              </Typography>
            </Box>
            {errors.lines ? (
              <Alert severity="error" sx={{ borderRadius: 0, py: 0 }}>
                {errors.lines}
              </Alert>
            ) : null}
          </Paper>
        )}

        {canPayAgainst ? (
          <PayAgainstDialog key={payOpen ? 'open' : 'closed'} open={payOpen} items={openItems} added={addedKeys} master={master} book={form.book} onApply={applyAgainst} onClose={() => setPayOpen(false)} />
        ) : null}

        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
          <Field id="vf-narration" label="Narration" multiline minRows={2} placeholder="What is this voucher for?" value={form.narration} onChange={setField('narration')} />
        </Paper>

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <Button type="submit" variant="contained" disabled={saving} sx={accentButtonSx}>
            {editing ? 'Save changes' : `Save ${cfg.label.toLowerCase()}`}
          </Button>
          {!editing ? (
            <Button variant="outlined" disabled={saving} onClick={() => submit(true)} sx={plainButtonSx}>
              Save & new
            </Button>
          ) : null}
          <Button variant="text" onClick={onCancel} sx={{ ...plainButtonSx, color: 'text.secondary' }}>
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

/** Under a payment line: which journal it pays, its donor and what is still open there. */
function AgainstTag({ against, item }) {
  const hue = VOUCHER_TYPES.journal.hue;
  const label = item ? againstLabel(item) : against.entry > 0 ? `${against.number} · Entry ${against.entry + 1}` : against.number;
  const funding = fundingText(against.funding);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5, flexWrap: 'wrap' }}>
      <Chip size="small" icon={<LinkIcon sx={{ fontSize: '14px !important' }} />} label={`Against ${label}`} sx={{ height: 20, fontSize: 11.5, fontWeight: 600, bgcolor: alpha(hue, 0.1), color: hue, '& .MuiChip-icon': { color: hue } }} />
      <Typography title={funding} sx={{ fontSize: 11.5, color: 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {[funding, item ? `open ${formatINR(item.open)}` : null].filter(Boolean).join(' · ')}
      </Typography>
    </Box>
  );
}
