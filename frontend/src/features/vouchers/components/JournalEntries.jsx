import { Alert, Box, Button, IconButton, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import { formatINR, parseAmount } from '../lib/voucherStore.js';
import { FundingFields } from './FundingFields.jsx';
import { LedgerPicker } from './LedgerPicker.jsx';
import { AmountInput } from './VoucherParts.jsx';

let nextKey = 0;
const newKey = () => `e${(nextKey += 1)}`;

export const blankJournalLine = () => ({
  ledgerId: '',
  debit: '',
  credit: '',
  note: '',
});
export const EMPTY_ENTRY_FUNDING = Object.freeze({
  donorId: '',
  donorName: '',
  fundId: '',
  fundLabel: '',
});

/** A new entry: no donor, two blank lines (one debit, one credit). */
export const blankEntry = () => ({
  key: newKey(),
  ...EMPTY_ENTRY_FUNDING,
  lines: [blankJournalLine(), blankJournalLine()],
});

/** A stored journal's entries → form entries. */
export function entriesFromVoucher(entries) {
  return entries.map((e) => ({
    key: newKey(),
    donorId: e.funding?.donorId ?? '',
    donorName: e.funding?.donorName || '',
    fundId: e.funding?.fundId ?? '',
    fundLabel: e.funding?.fundLabel || '',
    lines: e.lines.map((l) => ({
      // Kept so payments made against this line stay linked after an edit.
      lineId: l.id,
      ledgerId: l.ledgerId,
      debit: l.side === 'Dr' ? String(l.amount) : '',
      credit: l.side === 'Cr' ? String(l.amount) : '',
      note: l.note || '',
    })),
  }));
}

/** Dr / Cr totals of some journal lines (bad numbers count as zero). */
export function entryTotals(lines) {
  return lines.reduce(
    (t, l) => {
      const d = parseAmount(l.debit);
      const c = parseAmount(l.credit);
      return {
        dr: t.dr + (Number.isNaN(d) ? 0 : d),
        cr: t.cr + (Number.isNaN(c) ? 0 : c),
      };
    },
    { dr: 0, cr: 0 },
  );
}

const GRID = '28px minmax(0, 2.2fr) minmax(0, 1.4fr) 130px 130px 36px';
const headSx = {
  fontSize: 11.5,
  fontWeight: 600,
  color: 'text.secondary',
  textTransform: 'uppercase',
  letterSpacing: 0.5,
};

function BalanceTag({ dr, cr }) {
  const diff = Math.round((dr - cr) * 100) / 100;
  // Nothing entered yet: not a mistake, so no warning colour.
  if (dr === 0 && cr === 0) return <Typography sx={{ fontSize: 12.5, color: 'text.disabled' }}>No amounts yet</Typography>;
  if (dr > 0 && diff === 0) {
    return (
      <Typography
        sx={{
          fontSize: 12.5,
          color: 'success.main',
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
        }}
      >
        <CheckCircleOutlineIcon sx={{ fontSize: 15 }} /> Balanced
      </Typography>
    );
  }
  return (
    <Typography
      sx={{
        fontSize: 12.5,
        color: 'warning.main',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      Difference {formatINR(Math.abs(diff))}
    </Typography>
  );
}

/** One entry: its donor / fund and its own balanced ledger lines. */
function EntryCard({ index, entry, count, hue, master, balances, ledgerFilter, book, errors, onChange, onCopy, onRemove }) {
  const e = index;
  const err = (k) => errors[`entries.${e}.${k}`];
  const totals = entryTotals(entry.lines);
  const setLine = (i, changes) =>
    onChange({
      lines: entry.lines.map((l, j) => (j === i ? { ...l, ...changes } : l)),
    });
  const addLine = () => onChange({ lines: [...entry.lines, blankJournalLine()] });
  const removeLine = (i) =>
    onChange({
      lines: entry.lines.length > 1 ? entry.lines.filter((_, j) => j !== i) : [blankJournalLine()],
    });

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 2.5,
        overflow: 'hidden',
        borderLeft: 3,
        borderLeftColor: alpha(hue, 0.6),
      }}
      aria-label={`Entry ${e + 1}`}
      component="section"
    >
      <Box
        sx={{
          px: 2,
          py: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: alpha(hue, 0.04),
        }}
      >
        <Typography sx={{ fontSize: 14.5, fontWeight: 700, color: hue }}>Entry {e + 1}</Typography>
        <BalanceTag dr={totals.dr} cr={totals.cr} />
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Copy entry (same ledgers, no amounts)">
          <IconButton size="small" onClick={onCopy} aria-label={`Copy entry ${e + 1}`}>
            <ContentCopyOutlinedIcon sx={{ fontSize: 17 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title={count > 1 ? 'Remove entry' : 'A journal needs at least one entry'}>
          <span>
            <IconButton size="small" onClick={onRemove} disabled={count <= 1} aria-label={`Remove entry ${e + 1}`}>
              <DeleteOutlineIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      <Box sx={{ px: 2, pt: 1.5, pb: 1.25 }}>
        <FundingFields value={entry} onChange={onChange} errors={{ donorId: err('donorId') }} withDisbursement={false} book={book} idPrefix={`vf-entries-${e}-`} />
      </Box>

      <Box sx={{ px: 2 }}>
        <Box
          sx={{
            display: { xs: 'none', md: 'grid' },
            gridTemplateColumns: GRID,
            gap: 1.25,
            px: 0.5,
            pb: 0.75,
          }}
        >
          {['#', 'Ledger', 'Note', 'Debit', 'Credit', ''].map((h, i) => (
            <Typography
              key={`${h}-${i}`}
              sx={{
                ...headSx,
                textAlign: h === 'Debit' || h === 'Credit' ? 'right' : 'left',
              }}
            >
              {h}
            </Typography>
          ))}
        </Box>
        {entry.lines.map((line, i) => (
          <Box
            key={i}
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: GRID },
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
            <LedgerPicker
              id={`vf-entries-${e}-lines-${i}-ledgerId`}
              master={master}
              value={line.ledgerId}
              onChange={(ledgerId) => setLine(i, { ledgerId })}
              filter={ledgerFilter}
              balances={balances}
              error={err(`lines.${i}.ledgerId`)}
            />
            <TextField
              size="small"
              fullWidth
              placeholder="Note (optional)"
              value={line.note}
              onChange={(ev) => setLine(i, { note: ev.target.value })}
              slotProps={{
                htmlInput: {
                  'aria-label': `Entry ${e + 1} line ${i + 1} note`,
                },
              }}
              sx={{
                '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 14 },
              }}
            />
            <AmountInput id={`vf-entries-${e}-lines-${i}-amount`} placeholder="Debit" value={line.debit} onChange={(ev) => setLine(i, { debit: ev.target.value })} error={err(`lines.${i}.amount`)} />
            <AmountInput id={`vf-entries-${e}-lines-${i}-credit`} placeholder="Credit" value={line.credit} onChange={(ev) => setLine(i, { credit: ev.target.value })} />
            <Tooltip title="Remove line">
              <IconButton size="small" onClick={() => removeLine(i)} aria-label={`Remove entry ${e + 1} line ${i + 1}`} sx={{ mt: 0.25 }}>
                <DeleteOutlineIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Box>
        ))}
      </Box>

      <Box
        sx={{
          px: 2,
          py: 0.75,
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
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
          Dr <b>{formatINR(totals.dr)}</b>
        </Typography>
        <Typography sx={{ fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
          Cr <b>{formatINR(totals.cr)}</b>
        </Typography>
      </Box>
      {err('lines') ? (
        <Alert severity="error" sx={{ borderRadius: 0, py: 0 }}>
          {err('lines')}
        </Alert>
      ) : null}
    </Paper>
  );
}

/**
 * A journal's entries: each with its own donor / fund and ledger lines that must balance.
 * entries: form entries; onChange(nextEntries) replaces them.
 */
export function JournalEntries({ entries, onChange, hue, master, balances, ledgerFilter, book, errors }) {
  const update = (e, changes) => onChange((list) => list.map((x, j) => (j === e ? { ...x, ...changes } : x)));
  const copy = (e) =>
    onChange((list) => {
      const src = list[e];
      const copied = {
        key: newKey(),
        ...EMPTY_ENTRY_FUNDING,
        lines: src.lines.map((l) => ({
          ...blankJournalLine(),
          ledgerId: l.ledgerId,
          note: l.note,
        })),
      };
      return [...list.slice(0, e + 1), copied, ...list.slice(e + 1)];
    });
  const remove = (e) => onChange((list) => (list.length > 1 ? list.filter((_, j) => j !== e) : list));
  const all = entryTotals(entries.flatMap((x) => x.lines));

  return (
    <Stack spacing={1.5}>
      {entries.map((entry, e) => (
        <EntryCard
          key={entry.key}
          index={e}
          entry={entry}
          count={entries.length}
          hue={hue}
          master={master}
          balances={balances}
          ledgerFilter={ledgerFilter}
          book={book}
          errors={errors}
          onChange={(changes) => update(e, changes)}
          onCopy={() => copy(e)}
          onRemove={() => remove(e)}
        />
      ))}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Button
          variant="outlined"
          size="small"
          startIcon={<AddIcon />}
          onClick={() => onChange((list) => [...list, blankEntry()])}
          sx={{
            textTransform: 'none',
            fontWeight: 600,
            borderRadius: 2,
            borderStyle: 'dashed',
          }}
        >
          Add entry
        </Button>
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'} · Voucher total
        </Typography>
        <Typography sx={{ fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
          Dr <b>{formatINR(all.dr)}</b>
        </Typography>
        <Typography sx={{ fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
          Cr <b>{formatINR(all.cr)}</b>
        </Typography>
        <BalanceTag dr={all.dr} cr={all.cr} />
      </Box>
    </Stack>
  );
}
