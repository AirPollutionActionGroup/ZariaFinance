import { useState } from 'react';
import { Box, Button, Chip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { fundingText } from '../lib/voucherStore.js';
import { FundingFields } from './FundingFields.jsx';

export const EMPTY_LINE_FUNDING = Object.freeze({ donorId: '', donorName: '', fundId: '', fundLabel: '' });

const hasDonor = (f) => f && f.donorId !== '' && f.donorId != null;

/** True when two line cost centres name the same donor and fund (both empty counts as the same). */
export const sameCostCentre = (a, b) => String(a?.donorId ?? '') === String(b?.donorId ?? '') && String(a?.fundId ?? '') === String(b?.fundId ?? '');

/** For "Use on every line": true when another directly paid line has a different cost centre. */
export const othersDiffer = (lines, line) => lines.some((x) => x !== line && !x.against && !sameCostCentre(x.funding, line.funding));

/**
 * Under a payment line paid directly: its cost centre (donor, then fund profile; both optional).
 * value: the line's funding or undefined; onChange(funding | undefined); book: only that book's donors.
 * idPrefix: ids of the donor / fund fields ('vf-lines-0-' → vf-lines-0-donorId), for focusing errors.
 * errors: { donorId?, fundId? } for this line. onApplyAll: when given, offers "Use on every line".
 */
export function LineCostCentre({ value, onChange, book, idPrefix, errors = {}, onApplyAll = null }) {
  const set = hasDonor(value);
  const hasError = Boolean(errors.donorId || errors.fundId);
  const [open, setOpen] = useState(false);
  const shown = open || hasError;

  if (!shown) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5, flexWrap: 'wrap' }}>
        {set ? (
          <Chip
            size="small"
            label={`Cost centre · ${fundingText(value)}`}
            onClick={() => setOpen(true)}
            onDelete={() => onChange(undefined)}
            icon={<EditOutlinedIcon sx={{ fontSize: '14px !important' }} />}
            sx={{ height: 22, fontSize: 11.5, fontWeight: 600, maxWidth: '100%' }}
            title="Change the cost centre"
          />
        ) : (
          <Button size="small" startIcon={<AddIcon sx={{ fontSize: 16 }} />} onClick={() => setOpen(true)} sx={{ textTransform: 'none', fontSize: 12, fontWeight: 600, py: 0, minHeight: 0, color: 'text.secondary' }}>
            Cost centre
          </Button>
        )}
        {set && onApplyAll ? (
          <Button size="small" onClick={onApplyAll} sx={{ textTransform: 'none', fontSize: 12, py: 0, minHeight: 0 }}>
            Use on every line
          </Button>
        ) : null}
      </Box>
    );
  }

  return (
    <Box sx={{ mt: 0.75, p: 1.25, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'action.hover' }}>
      <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.75 }}>Cost centre</Typography>
      <FundingFields
        value={value || EMPTY_LINE_FUNDING}
        onChange={(patch) => {
          const next = { ...EMPTY_LINE_FUNDING, ...value, ...patch };
          onChange(hasDonor(next) ? { donorId: next.donorId, donorName: next.donorName, fundId: next.fundId, fundLabel: next.fundLabel } : undefined);
        }}
        errors={errors}
        withDisbursement={false}
        book={book}
        idPrefix={idPrefix}
      />
      <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
        <Button size="small" variant="outlined" onClick={() => setOpen(false)} disabled={hasError} sx={{ textTransform: 'none', fontWeight: 600 }}>
          Done
        </Button>
        {set ? (
          <Button
            size="small"
            onClick={() => {
              onChange(undefined);
              setOpen(false);
            }}
            sx={{ textTransform: 'none', color: 'text.secondary' }}
          >
            Remove
          </Button>
        ) : null}
      </Box>
    </Box>
  );
}
