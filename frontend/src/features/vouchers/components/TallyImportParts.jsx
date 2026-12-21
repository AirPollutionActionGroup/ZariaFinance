import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import { SearchField } from '../../../shared/components/index.js';
import { masterForBook } from '../../payment-master/lib/accountStore.js';
import { ACCENT, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { ledgerKey } from '../lib/tallyJournalImport.js';
import { formatINR } from '../lib/voucherStore.js';
import { LedgerPicker } from './LedgerPicker.jsx';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ACCEPT = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';

/** A big drop area for the Tally file; also opens the file picker. onFile(File). */
export function DropZone({ file, reading, onFile }) {
  const [over, setOver] = useState(false);
  const drop = (e) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };
  return (
    <Box
      component="label"
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        px: 2.5,
        py: file ? 1.5 : 3,
        border: 2,
        borderStyle: 'dashed',
        borderColor: over ? ACCENT : 'divider',
        borderRadius: 2.5,
        bgcolor: over ? alpha(ACCENT, 0.06) : 'transparent',
        cursor: reading ? 'progress' : 'pointer',
        transition: 'all .15s',
        '&:hover': { borderColor: ACCENT },
      }}
    >
      <CloudUploadOutlinedIcon sx={{ fontSize: file ? 28 : 38, color: ACCENT }} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        {reading ? (
          <Typography sx={{ fontSize: 14, fontWeight: 600 }}>Reading the file…</Typography>
        ) : file ? (
          <>
            <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>
              {file.name}
            </Typography>
            <Typography noWrap sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              {[file.dayBook.company, file.dayBook.period, plural(file.dayBook.vouchers.length, 'voucher')].filter(Boolean).join(' · ')}
            </Typography>
          </>
        ) : (
          <>
            <Typography sx={{ fontSize: 14.5, fontWeight: 600 }}>Drop the Tally Excel file here, or click to choose</Typography>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>.xlsx or .csv — Day Book or Journal Register</Typography>
          </>
        )}
      </Box>
      {file && !reading ? (
        <Typography component="span" sx={{ fontSize: 13, fontWeight: 600, color: ACCENT, whiteSpace: 'nowrap' }}>
          Choose another file
        </Typography>
      ) : null}
      <input
        hidden
        type="file"
        accept={ACCEPT}
        disabled={reading}
        aria-label="Tally Day Book file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </Box>
  );
}

/** Four counts across the top; clicking one filters the list. cards: [{ key, label, value, sub, tone }] */
export function SummaryCards({ cards, active, onPick }) {
  const tones = { ok: 'success.main', bad: 'error.main', plain: 'text.primary', muted: 'text.secondary' };
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: `repeat(${cards.length}, 1fr)` }, gap: 1.5 }}>
      {cards.map((c) => (
        <Paper
          key={c.key}
          variant="outlined"
          role="button"
          tabIndex={0}
          aria-pressed={active === c.key}
          onClick={() => onPick(c.key)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(c.key))}
          sx={{
            p: 1.75,
            borderRadius: 2.5,
            cursor: 'pointer',
            borderColor: active === c.key ? ACCENT : 'divider',
            boxShadow: active === c.key ? `0 0 0 1px ${ACCENT}` : 'none',
            '&:hover': { borderColor: ACCENT },
          }}
        >
          <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>{c.label}</Typography>
          <Typography sx={{ fontSize: 26, fontWeight: 700, lineHeight: 1.3, color: tones[c.tone || 'plain'], fontVariantNumeric: 'tabular-nums' }}>{c.value}</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{c.sub}</Typography>
        </Paper>
      ))}
    </Box>
  );
}

/**
 * Tally ledgers that are not in the book's chart: each is created when the journals are imported
 * (under a suggested group), or posted to a ledger that exists. The choices live on the page:
 * modeOf(name) → 'create' | 'existing'; groupFor(name) → groupId; ledgerFor(name) → ledger id;
 * onMode / onGroup / onMatch change them. usedBy: Map(ledgerKey → journals).
 */
export function MissingLedgers({ names, usedBy, master, book, suggestions, modeOf, groupFor, ledgerFor, onMode, onGroup, onMatch, ledgerFilter, noun = 'journal' }) {
  const groups = useMemo(() => [...masterForBook(master, book).groups].sort((a, b) => a.name.localeCompare(b.name)), [master, book]);
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);

  const toCreate = names.filter((n) => modeOf(n) === 'create' && groupFor(n));
  const open = names.filter((n) => (modeOf(n) === 'create' ? !groupFor(n) : !ledgerFor(n)));
  const matched = names.filter((n) => modeOf(n) === 'existing' && ledgerFor(n));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const plan = Object.entries(toCreate.reduce((t, n) => ({ ...t, [groupFor(n)]: (t[groupFor(n)] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const q = search.trim().toLowerCase();
  const filtered = names.filter((n) => !q || n.toLowerCase().includes(q) || (groupName.get(groupFor(n)) || '').toLowerCase().includes(q));
  const shown = all || q ? filtered : filtered.slice(0, 8);

  if (!names.length) {
    return (
      <Alert icon={<CheckCircleOutlineIcon />} severity="success" sx={{ fontSize: 13 }}>
        Every ledger in this file’s {noun}s is in the {book} chart.
      </Alert>
    );
  }

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' }, mb: 1.25 }}>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
            {plural(names.length, 'Tally ledger')} {names.length === 1 ? 'is' : 'are'} not in the {book} chart
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            New ledgers are made in the {book} chart, under the group shown (suggested from the name), only when you import — and only those the imported {noun}s use. Or post one to a ledger you already have.{' '}
            {matched.length ? `${matched.length} posted to existing ledgers. ` : ''}
            {open.length ? (
              <Box component="span" sx={{ color: 'warning.dark', fontWeight: 600 }}>
                {open.length} still need a choice.
              </Box>
            ) : null}
          </Typography>
        </Box>
        {toCreate.length ? (
          <Chip
            icon={<AutoFixHighOutlinedIcon />}
            label={`${plural(toCreate.length, 'ledger')} will be created when you import`}
            sx={{ bgcolor: alpha(ACCENT, 0.1), color: ACCENT, fontWeight: 600, '& .MuiChip-icon': { color: ACCENT } }}
          />
        ) : null}
      </Stack>

      {plan.length ? (
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, mb: 1.5 }}>
          {plan.map(([gid, n]) => (
            <Chip key={gid} size="small" label={`${n} → ${groupName.get(gid) || 'group'}`} sx={{ bgcolor: alpha(ACCENT, 0.08), color: ACCENT, fontWeight: 600 }} />
          ))}
        </Stack>
      ) : null}

      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ width: { xs: '100%', sm: 300 } }}>
            <SearchField value={search} onChange={setSearch} placeholder="Search ledger or group" delayMs={150} />
          </Box>
          <Box sx={{ flex: 1 }} />
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            Showing {shown.length} of {filtered.length}
          </Typography>
        </Box>
        {shown.map((n, i) => {
          const m = modeOf(n);
          const sug = suggestions.get(n);
          const done = m === 'create' ? Boolean(groupFor(n)) : Boolean(ledgerFor(n));
          return (
            <Box
              key={n}
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.3fr) 210px minmax(0, 1.5fr)' },
                gap: 1.5,
                alignItems: 'center',
                px: 1.5,
                py: 1,
                borderTop: i ? 1 : 0,
                borderColor: 'divider',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap title={n} sx={{ fontSize: 13.5, fontWeight: 500 }}>
                  {n}
                </Typography>
                <Typography sx={{ fontSize: 11.5, color: done ? 'text.secondary' : 'warning.dark' }}>
                  Used in {plural(usedBy.get(ledgerKey(n)) || 0, noun)}
                  {!done ? ' · choose where it goes' : ''}
                </Typography>
              </Box>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={m}
                onChange={(_, v) => v && onMode(n, v)}
                aria-label={`What to do with ${n}`}
                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontSize: 12.5, py: 0.4, px: 1.25 } }}
              >
                <ToggleButton value="create">Create at import</ToggleButton>
                <ToggleButton value="existing">Use existing</ToggleButton>
              </ToggleButtonGroup>
              {m === 'create' ? (
                <TextField
                  select
                  size="small"
                  label="Create under group"
                  value={groupFor(n)}
                  onChange={(e) => onGroup(n, e.target.value)}
                  helperText={sug && groupFor(n) === sug.groupId ? `Suggested: ${sug.why}` : ' '}
                  slotProps={{ formHelperText: { sx: { mx: 0, mt: 0.25, fontSize: 11 } } }}
                >
                  {groups.map((g) => (
                    <MenuItem key={g.id} value={g.id}>
                      {g.name}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <LedgerPicker id={`tally-ledger-${i}`} master={master} value={ledgerFor(n)} onChange={(id) => onMatch(n, id)} filter={ledgerFilter} placeholder="Pick the ledger to post to" />
              )}
            </Box>
          );
        })}
        {!shown.length ? <Typography sx={{ p: 2, fontSize: 13, color: 'text.secondary', textAlign: 'center' }}>No ledger matches.</Typography> : null}
      </Box>
      {!q && filtered.length > 8 ? (
        <Button size="small" onClick={() => setAll((s) => !s)} sx={{ ...plainButtonSx, mt: 1 }}>
          {all ? 'Show fewer' : `Show all ${filtered.length}`}
        </Button>
      ) : null}
    </Box>
  );
}

/**
 * The donor and fund profile for each Tally cost centre, and whether journals booked to several
 * cost centres are split into one entry per cost centre.
 * centres: [{ name, only, shared }] (journals booked only to it / shared with others);
 * choiceOf(name) → { donorId, fundId }; fundingFor(name) → what the journals get;
 * fundsOf(donorId) → { loading, failed, options }; onPick(name, { donorId, fundId }).
 */
export function CostCentres({ book, centres, donors, donorsLoading, choiceOf, fundingFor, fundsOf, onPick, split, onSplit, noun = 'journal' }) {
  const anyShared = centres.some((c) => c.shared);
  const missing = centres.filter((c) => !fundingFor(c.name));
  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ alignItems: { md: 'center' }, mb: 0.5 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600, flex: 1 }}>Cost centre → donor and fund profile</Typography>
        {missing.length ? (
          <Chip size="small" color="warning" variant="outlined" label={`${missing.length} without a donor`} />
        ) : (
          <Chip size="small" color="success" variant="outlined" icon={<CheckCircleOutlineIcon />} label="Every cost centre has a donor" />
        )}
      </Stack>
      <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mb: 1.25 }}>
        Tally’s cost centres (category “Donor”) tell whose money a {noun} is. Pick the {book} donor and, if you know it, the fund profile for each. Remembered in this browser.
      </Typography>

      {anyShared && onSplit ? (
        <Box sx={{ border: 1, borderColor: split ? alpha(ACCENT, 0.5) : 'divider', bgcolor: split ? alpha(ACCENT, 0.04) : 'transparent', borderRadius: 2, px: 1.5, py: 0.5, mb: 1.5 }}>
          <FormControlLabel
            control={<Checkbox checked={split} onChange={(e) => onSplit(e.target.checked)} />}
            label={<Typography sx={{ fontSize: 13.5, fontWeight: 500 }}>Split journals booked to several cost centres into one entry per cost centre</Typography>}
          />
          <Typography sx={{ fontSize: 12, color: 'text.secondary', pl: 4, pb: 0.5 }}>
            {split
              ? 'Each entry gets its cost centre’s donor and fund. A line with an allocation is shared by it; other lines (payables, TDS) by each centre’s share, so every entry balances.'
              : 'Off: such journals come in as one entry with no donor; you can split them by hand with Edit.'}
          </Typography>
        </Box>
      ) : null}

      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <Box
          sx={{
            display: { xs: 'none', md: 'grid' },
            gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.2fr) minmax(0, 1.6fr)',
            gap: 1.5,
            px: 1.5,
            py: 0.75,
            bgcolor: 'action.hover',
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          {['Cost centre', 'Donor', 'Fund profile'].map((h) => (
            <Typography key={h} sx={{ fontSize: 11.5, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {h}
            </Typography>
          ))}
        </Box>
        {centres.map((c, i) => {
          const choice = choiceOf(c.name);
          const got = fundingFor(c.name);
          const funds = got ? fundsOf(got.donorId) : null;
          const used = [c.only ? plural(c.only, noun) : '', c.shared ? `${c.shared} shared` : ''].filter(Boolean).join(' · ');
          return (
            <Box
              key={c.name}
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 0.9fr) minmax(0, 1.2fr) minmax(0, 1.6fr)' },
                gap: 1.5,
                alignItems: 'center',
                px: 1.5,
                py: 1,
                borderTop: i ? 1 : 0,
                borderColor: 'divider',
              }}
            >
              <Box>
                <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>{c.name}</Typography>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>{used}</Typography>
              </Box>
              <TextField
                select
                size="small"
                label={`${c.name} donor`}
                value={got ? got.donorId : ''}
                onChange={(e) => onPick(c.name, { donorId: e.target.value, fundId: '' })}
                error={!got}
                helperText={!got ? (donorsLoading ? 'Loading donors…' : donors.length ? 'No donor chosen' : `No donors in the ${book} book`) : ' '}
                slotProps={{ formHelperText: { sx: { mx: 0, mt: 0.25, fontSize: 11 } } }}
              >
                <MenuItem value="">
                  <em>No donor</em>
                </MenuItem>
                {donors.map((d) => (
                  <MenuItem key={d.id} value={d.id}>
                    {d.donorName}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label={`${c.name} fund profile`}
                value={got && funds?.options.some((o) => String(o.value) === String(got.fundId)) ? got.fundId : ''}
                onChange={(e) => onPick(c.name, { donorId: choice.donorId, fundId: e.target.value })}
                disabled={!got || funds.loading || !funds.options.length}
                helperText={!got ? 'Choose the donor first' : funds.loading ? 'Loading fund profiles…' : funds.failed ? 'Couldn’t load fund profiles' : !funds.options.length ? 'This donor has no fund profiles' : got.fundId ? ' ' : 'Optional'}
                slotProps={{ formHelperText: { sx: { mx: 0, mt: 0.25, fontSize: 11 } } }}
              >
                <MenuItem value="">
                  <em>No fund profile</em>
                </MenuItem>
                {(funds?.options || []).map((o) => (
                  <MenuItem key={o.value} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** "₹12,34,567.00 in 75 journals" */
export const amountIn = (amount, n) => `${formatINR(amount)} in ${plural(n, 'journal')}`;
