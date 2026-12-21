import { useEffect, useMemo } from 'react';
import { Autocomplete, Box, Chip, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { deriveDisbursementType } from '../../donor-management/lib/disbursement.js';
import { donorBook } from '../../donor-management/lib/donorBook.js';
import { useDonorFunding, useFundingRecord } from '../../funding-agreements/hooks/useFunding.js';
import { Field } from '../../payment-master/components/MasterParts.jsx';
import { DISBURSEMENT, formatINR } from '../lib/voucherStore.js';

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

/**
 * Donor → Fund profile → Tranche for a receipt. Lump-sum funds need no tranche;
 * the type comes from the fund profile's disbursement rule.
 * value: the voucher form; onChange(patch) merges fields into it.
 * withDisbursement false (journals): only Donor and Fund profile, no tranche / lump-sum check.
 * book ('LC' | 'FC', optional): only donors recorded in that book are offered.
 * idPrefix: prefix of the fields' ids ('vf-' → vf-donorId), so several can sit on one page.
 */
export function FundingFields({ value, onChange, errors = {}, withDisbursement = true, book = null, idPrefix = 'vf-' }) {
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
    </Box>
  );
}
