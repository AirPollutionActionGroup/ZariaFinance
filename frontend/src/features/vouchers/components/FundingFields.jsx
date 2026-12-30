import { useEffect, useMemo } from 'react';
import { Autocomplete, Box, Chip, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { deriveDisbursementType } from '../../donor-management/lib/disbursement.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { useDonorFunding, useFundingRecord } from '../../funding-agreements/hooks/useFunding.js';
import { Field } from '../../payment-master/components/MasterParts.jsx';
import { DISBURSEMENT, formatINR, round2 } from '../lib/voucherStore.js';

const labelSx = {
  display: 'block',
  mb: 0.5,
  fontSize: 12.5,
  fontWeight: 500,
  color: 'text.secondary',
};

/** "TR-1 (final) — ₹5,00,000.00" */
function trancheLabel(t, i) {
  const amount = t.amountCriteria != null ? ` — ${formatINR(t.amountCriteria)}` : '';
  return `${t.trancheCode || `Tranche ${i + 1}`}${t.isFinalTranche ? ' (final)' : ''}${amount}`;
}

/** "USD 12,000.00" */
function foreignText(currency, amount) {
  return `${currency} ${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * A fund's money on a receipt, on one line: committed (the fund's promise), received (posted
 * receipts on it) and outstanding (committed − received), with what this receipt does to it at
 * the right and a thin bar below (received, then this receipt). Going over is a warning only:
 * a donor may send more than promised.
 */
function FundOutstanding({ fund, received, thisReceipt, idPrefix }) {
  const committed = Number(fund.committed) || 0;
  const outstanding = Math.max(0, round2(committed - received.amount));
  const after = round2(outstanding - thisReceipt);
  const over = thisReceipt > 0 && after < -0.005;
  const clears = thisReceipt > 0 && Math.abs(after) <= 0.005;
  const receipts = `${received.count} ${received.count === 1 ? 'receipt' : 'receipts'}`;

  // Bar widths, out of the larger of committed and everything received with this receipt.
  const scale = Math.max(committed, received.amount + thisReceipt) || 1;
  const pct = (n) => `${Math.min(100, Math.max(0, (n / scale) * 100))}%`;

  const stat = (label, value, { strong = false, note = null } = {}) => (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75, whiteSpace: 'nowrap' }}>
      <Typography component="span" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography component="span" sx={{ fontSize: strong ? 15 : 13.5, fontWeight: strong ? 700 : 600, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
      {note ? (
        <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary' }}>
          {note}
        </Typography>
      ) : null}
    </Box>
  );
  const dot = (
    <Typography component="span" aria-hidden sx={{ color: 'text.disabled', fontSize: 12 }}>
      ·
    </Typography>
  );

  const effect = !thisReceipt
    ? null
    : over
      ? { tone: 'warning.dark', Icon: WarningAmberRoundedIcon, text: `This receipt is ${formatINR(-after)} more than is outstanding.` }
      : clears
        ? { tone: 'success.main', Icon: CheckCircleOutlineRoundedIcon, text: 'This receipt clears the fund.' }
        : { tone: 'text.secondary', Icon: null, text: `${formatINR(after)} outstanding after this receipt.` };

  return (
    <Box
      id={`${idPrefix}fund-outstanding`}
      role="status"
      aria-live="polite"
      aria-label="Fund outstanding"
      sx={{ gridColumn: '1 / -1', borderRadius: 1.5, bgcolor: 'action.hover', px: 1.5, py: 1 }}
    >
      {committed > 0 ? (
        <>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.25, rowGap: 0.5 }}>
            {stat('Committed', formatINR(committed), {
              note: fund.currency && fund.foreignAmount != null ? `(${foreignText(fund.currency, fund.foreignAmount)})` : null,
            })}
            {dot}
            {stat('Received', formatINR(received.amount), { note: `(${receipts})` })}
            {dot}
            {stat('Outstanding', formatINR(outstanding), { strong: true })}
            {effect ? (
              <Box sx={{ ml: { md: 'auto' }, display: 'inline-flex', alignItems: 'center', gap: 0.5, color: effect.tone }}>
                {effect.Icon ? <effect.Icon sx={{ fontSize: 17 }} aria-hidden /> : null}
                <Typography component="span" sx={{ fontSize: 12.5, fontWeight: effect.Icon ? 600 : 400, color: 'inherit' }}>
                  {effect.text}
                </Typography>
              </Box>
            ) : null}
          </Box>
          <Box aria-hidden sx={{ mt: 0.75, height: 6, borderRadius: 3, bgcolor: 'divider', display: 'flex', overflow: 'hidden' }}>
            <Box sx={{ width: pct(received.amount), bgcolor: 'success.main' }} />
            {thisReceipt > 0 ? (
              <Box
                sx={{
                  width: pct(thisReceipt),
                  bgcolor: (t) => alpha(over ? t.palette.warning.main : t.palette.success.main, over ? 0.85 : 0.4),
                  borderLeft: received.amount > 0 ? 2 : 0,
                  borderColor: 'background.paper',
                }}
              />
            ) : null}
          </Box>
        </>
      ) : (
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          No committed amount is set on this fund yet · received {formatINR(received.amount)} ({receipts})
        </Typography>
      )}
    </Box>
  );
}

/**
 * Donor → Fund profile → Tranche for a receipt. Lump-sum funds need no tranche;
 * the type comes from the fund profile's disbursement rule.
 * value: the voucher form; onChange(patch) merges fields into it.
 * withDisbursement false (journals): only Donor and Fund profile, no tranche / lump-sum check.
 * book ('LC' | 'FC', optional): only donors recorded in that book are offered.
 * idPrefix: prefix of the fields' ids ('vf-' → vf-donorId), so several can sit on one page.
 * outstanding (receipts only): { received: { amount, count }, thisReceipt } → once a fund is chosen,
 * its committed, received and outstanding amounts are shown.
 */
export function FundingFields({ value, onChange, errors = {}, withDisbursement = true, book = null, idPrefix = 'vf-', outstanding = null }) {
  const donorsQuery = useDonors();
  const donorOptions = useMemo(
    () =>
      (donorsQuery.data || [])
        .filter((d) => !book || donorBook(d) === book)
        .map((d) => ({ value: d.id, label: d.donorName || `Donor ${d.id}` }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [donorsQuery.data, book],
  );

  const fundsQuery = useDonorFunding(value.donorId || undefined);
  const fundOptions = useMemo(
    () =>
      (fundsQuery.data || [])
        .filter((r) => r.profileId != null)
        .map((r) => ({
          value: r.profileId,
          label: [r.profileCode, r.title || (r.classCode ? `Class ${r.classCode}` : 'Fund profile')].filter(Boolean).join(' · '),
        })),
    [fundsQuery.data],
  );

  // The chosen fund's list row (committed amount) for the outstanding panel.
  const fundRow = value.fundId ? (fundsQuery.data || []).find((r) => r.profileId != null && String(r.profileId) === String(value.fundId)) : null;

  // The fund's disbursement rule is only needed for the tranche / lump-sum check.
  const fundRecord = useFundingRecord(withDisbursement ? value.fundId || undefined : undefined);
  const rule = value.fundId ? fundRecord.profile?.disbursementRules?.[0] || null : null;
  const disbursementType = withDisbursement && value.fundId && fundRecord.profile ? deriveDisbursementType(rule) : '';
  const tranched = disbursementType === DISBURSEMENT.TRANCHES;
  const tranches = useMemo(() => (tranched ? rule?.trancheCriteria || [] : []), [tranched, rule]);
  const trancheOptions = tranches.map((t, i) => ({
    value: t.id ?? i,
    label: trancheLabel(t, i),
  }));
  const lumpSumAmount = !tranched && rule ? (rule.totalAmount ?? rule.trancheCriteria?.[0]?.amountCriteria) : null;

  // Keep the saved disbursement type in step with the fund profile once it loads.
  useEffect(() => {
    if (value.fundId && disbursementType && value.disbursementType !== disbursementType) {
      onChange({
        disbursementType,
        ...(disbursementType === DISBURSEMENT.TRANCHES ? {} : { trancheId: '', trancheLabel: '' }),
      });
    }
  }, [value.fundId, value.disbursementType, disbursementType, onChange]);

  const selectedDonor = donorOptions.find((o) => o.value === value.donorId) || (value.donorId ? { value: value.donorId, label: value.donorName || 'Donor' } : null);

  const fundHelper = !value.donorId
    ? undefined
    : fundsQuery.isPending
      ? 'Loading fund profiles…'
      : fundsQuery.isError
        ? 'Couldn’t load fund profiles'
        : !fundOptions.length
          ? 'This donor has no fund profiles'
          : undefined;

  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: {
          xs: '1fr',
          md: withDisbursement ? 'minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1.2fr)',
        },
        alignItems: 'start',
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography component="label" htmlFor={`${idPrefix}donorId`} sx={labelSx}>
          Donor
        </Typography>
        <Autocomplete
          id={`${idPrefix}donorId`}
          size="small"
          options={donorOptions}
          value={selectedDonor}
          loading={donorsQuery.isPending}
          onChange={(_, o) =>
            onChange({
              donorId: o?.value ?? '',
              donorName: o?.label || '',
              fundId: '',
              fundLabel: '',
              disbursementType: '',
              trancheId: '',
              trancheLabel: '',
            })
          }
          isOptionEqualToValue={(a, b) => a.value === b.value}
          noOptionsText={donorsQuery.isError ? 'Couldn’t load donors' : book ? `No ${book} donor matches` : 'No donor matches'}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={donorsQuery.isError ? 'Donors unavailable' : 'Search donor (optional)'}
              error={Boolean(errors.donorId)}
              helperText={errors.donorId || undefined}
              sx={{
                '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 14 },
              }}
            />
          )}
        />
      </Box>

      <Field
        id={`${idPrefix}fundId`}
        label="Fund profile"
        value={fundOptions.some((o) => o.value === value.fundId) ? value.fundId : ''}
        onChange={(e) => {
          const fund = fundOptions.find((o) => o.value === e.target.value);
          onChange({
            fundId: e.target.value,
            fundLabel: fund?.label || '',
            disbursementType: '',
            trancheId: '',
            trancheLabel: '',
          });
        }}
        options={fundOptions}
        placeholder={value.fundId && value.fundLabel ? value.fundLabel : value.donorId ? 'Choose fund profile (optional)' : 'Choose a donor first'}
        disabled={!value.donorId || !fundOptions.length}
        helper={fundHelper}
      />

      {!withDisbursement ? null : !value.fundId ? (
        <Box>
          <Typography sx={labelSx}>Tranche</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.disabled', pt: 1.1 }}>Shown once a fund profile is chosen</Typography>
        </Box>
      ) : fundRecord.query.isPending ? (
        <Box>
          <Typography sx={labelSx}>Tranche</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', pt: 1.1 }}>Checking the fund’s disbursement…</Typography>
        </Box>
      ) : tranched ? (
        <Field
          id={`${idPrefix}trancheId`}
          label="Tranche"
          required
          value={trancheOptions.some((o) => o.value === value.trancheId) ? value.trancheId : ''}
          onChange={(e) =>
            onChange({
              trancheId: e.target.value,
              trancheLabel: trancheOptions.find((o) => o.value === e.target.value)?.label || '',
            })
          }
          options={trancheOptions}
          placeholder={trancheOptions.length ? 'Choose tranche' : 'No tranches set on this fund'}
          error={errors.trancheId}
        />
      ) : (
        <Box>
          <Typography sx={labelSx}>Disbursement</Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              minHeight: 40,
            }}
          >
            <Chip
              label="Lump Sum"
              size="small"
              sx={{
                bgcolor: alpha('#1E7A50', 0.12),
                color: '#1E7A50',
                fontWeight: 600,
                borderRadius: 1,
              }}
            />
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              No tranche needed
              {lumpSumAmount ? ` · committed ${formatINR(lumpSumAmount)}` : ''}
            </Typography>
          </Box>
        </Box>
      )}

      {outstanding && fundRow ? (
        <FundOutstanding fund={fundRow} received={outstanding.received} thisReceipt={outstanding.thisReceipt} idPrefix={idPrefix} />
      ) : null}
    </Box>
  );
}
