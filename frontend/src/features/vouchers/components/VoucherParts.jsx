import { Box, Chip, Stack, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { StatusChip } from '../../../shared/components/index.js';
import { parseAmount, VOUCHER_STATUS } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';

/** '2026-12-14' → '14 Dec 2026' */
export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
}

/** Today as yyyy-mm-dd in local time. */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ledgerName(master, id) {
  return master?.ledgers.find((l) => l.id === id)?.name || 'Deleted ledger';
}

/** The square letter badge for a voucher type (R / P / J) in its colour. */
export function TypeBadge({ type, size = 36 }) {
  const cfg = VOUCHER_TYPES[type];
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        borderRadius: 1.5,
        bgcolor: alpha(cfg.hue, 0.14),
        color: cfg.hue,
        display: 'grid',
        placeItems: 'center',
        fontWeight: 700,
        fontSize: size * 0.45,
        flexShrink: 0,
      }}
    >
      {cfg.label[0]}
    </Box>
  );
}

/** Small tag for dummy vouchers added with "Load sample data". */
export function SampleTag() {
  return (
    <Chip
      label="Sample"
      size="small"
      variant="outlined"
      sx={{
        height: 20,
        fontSize: 11,
        borderRadius: 1,
        color: 'text.secondary',
        borderStyle: 'dashed',
      }}
    />
  );
}

export function VoucherStatus({ status }) {
  return status === VOUCHER_STATUS.CANCELLED ? <StatusChip label="Cancelled" tone="error" /> : <StatusChip label="Posted" tone="success" />;
}

/** Slim page header: badge, title, subtitle, chips and actions on one row. */
export function VoucherHeader({ type, title, subtitle, chips = [], actions = null }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
      <TypeBadge type={type} />
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <Typography component="h1" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.2 }}>
          {title}
        </Typography>
        {subtitle ? <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{subtitle}</Typography> : null}
      </Box>
      {chips.map((c) => (
        <Chip
          key={c}
          label={c}
          sx={{
            borderRadius: 1.5,
            height: 26,
            fontSize: 12.5,
            fontWeight: 500,
          }}
        />
      ))}
      {/* When the header wraps, the buttons stay on the right. */}
      {actions ? <Box sx={{ ml: 'auto !important' }}>{actions}</Box> : null}
    </Stack>
  );
}

const amountInputSx = {
  '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 14 },
  '& input': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
};

/** A right-aligned amount box for the lines table. */
export function AmountInput({ id, value, onChange, error, placeholder = '0.00' }) {
  // 50000 → 50,000 and 1250.5 → 1,250.50 on leaving the box; anything unreadable is left for the error.
  const tidy = () => {
    const n = parseAmount(value);
    if (!String(value ?? '').trim() || Number.isNaN(n)) return;
    const shown = n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    if (shown !== value) onChange({ target: { value: shown } });
  };
  return (
    <TextField
      id={id}
      size="small"
      fullWidth
      value={value}
      onChange={onChange}
      onBlur={tidy}
      placeholder={placeholder}
      error={Boolean(error)}
      helperText={error || undefined}
      slotProps={{
        htmlInput: {
          inputMode: 'decimal',
          'aria-label': placeholder === '0.00' ? 'Amount' : placeholder,
        },
        formHelperText: { sx: { mx: 0, fontSize: 11.5 } },
      }}
      sx={amountInputSx}
    />
  );
}
