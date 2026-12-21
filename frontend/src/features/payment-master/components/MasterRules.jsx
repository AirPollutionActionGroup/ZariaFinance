import { Box, Collapse, Typography } from '@mui/material';

const RULES = [
  'Nature is chosen only for a Primary group; every sub-group and ledger inherits it.',
  'Primary income and expense groups must answer “Does it affect gross profit?”',
  'Names are unique across all groups and ledgers.',
  'Extra fields appear by group: bank details or party details (GSTIN, PAN, bill-by-bill).',
  'Cash and Profit & Loss A/c are built in; built-ins and used accounts can’t be deleted.',
];

/** The rules this screen follows, folded away until the header's "Rules" button opens them. */
export function MasterRules({ open }) {
  return (
    <Collapse in={open} unmountOnExit>
      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2.5, bgcolor: 'action.hover', px: 2, py: 1.25, mb: 2 }}>
        <Box component="ol" sx={{ m: 0, pl: 2.5, columns: { md: 2 }, columnGap: 4 }}>
          {RULES.map((rule) => (
            <Typography key={rule} component="li" sx={{ fontSize: 12.5, color: 'text.secondary', py: 0.25, breakInside: 'avoid' }}>
              {rule}
            </Typography>
          ))}
        </Box>
        <Typography sx={{ fontSize: 11.5, color: 'text.disabled', mt: 0.75 }}>
          Saved in this browser only for now — not shared with other users until the server side is built.
        </Typography>
      </Box>
    </Collapse>
  );
}
