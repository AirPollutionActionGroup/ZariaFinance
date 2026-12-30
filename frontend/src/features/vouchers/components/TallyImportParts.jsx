import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, LinearProgress, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import { SearchField } from '../../../shared/components/index.js';
import { masterForBook } from '../../payment-master/lib/accountStore.js';
import { ACCENT, accentButtonSx, plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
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
 * Ledgers still needing a choice come first, most used first; several can be put under one group at once.
 */
export function MissingLedgers({ names, usedBy, master, book, suggestions, modeOf, groupFor, ledgerFor, onMode, onGroup, onMatch, ledgerFilter, noun = 'journal' }) {
  const groups = useMemo(() => [...masterForBook(master, book).groups].sort((a, b) => a.name.localeCompare(b.name)), [master, book]);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('open');
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState(() => new Set());
  const [bulkGroup, setBulkGroup] = useState('');

  const isDone = (n) => (modeOf(n) === 'create' ? Boolean(groupFor(n)) : Boolean(ledgerFor(n)));
  const used = (n) => usedBy.get(ledgerKey(n)) || 0;
  const toCreate = names.filter((n) => modeOf(n) === 'create' && groupFor(n));
  const open = names.filter((n) => !isDone(n));
  const matched = names.filter((n) => modeOf(n) === 'existing' && ledgerFor(n));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const plan = Object.entries(toCreate.reduce((t, n) => ({ ...t, [groupFor(n)]: (t[groupFor(n)] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const views = [
    ['open', 'Needs a choice', open],
    ['create', 'Will be created', toCreate],
    ['existing', 'Posted to existing', matched],
    ['all', 'All', names],
  ];
  // With everything placed, "Needs a choice" is empty: show all instead.
  const current = view === 'open' && !open.length ? 'all' : view;
  const q = search.trim().toLowerCase();
  const filtered = views
    .find(([k]) => k === current)[2]
    .filter((n) => !q || n.toLowerCase().includes(q) || (groupName.get(groupFor(n)) || '').toLowerCase().includes(q))
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || used(b) - used(a) || a.localeCompare(b));
  const shown = filtered.slice(0, limit);
  const pickedShown = shown.filter((n) => picked.has(n));
  const allPicked = shown.length > 0 && pickedShown.length === shown.length;
  const togglePick = (n) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  const applyGroup = () => {
    [...picked].forEach((n) => {
      onMode(n, 'create');
      onGroup(n, bulkGroup);
    });
    setPicked(new Set());
  };
  const placed = names.length - open.length;

  if (!names.length) {
    return (
      <Alert icon={<CheckCircleOutlineIcon />} severity="success" sx={{ fontSize: 13 }}>
        Every ledger in this file’s {noun}s is in the {book} chart.
      </Alert>
    );
  }

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'flex-end' }, mb: 1.25 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
            {plural(names.length, 'Tally ledger')} {names.length === 1 ? 'is' : 'are'} not in the {book} chart
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            Put each under a group — it is created in the {book} chart when you import — or post it to a ledger you already have.
          </Typography>
        </Box>
        <Box sx={{ width: { xs: '100%', md: 260 } }} role="status" aria-label="Ledgers placed">
          <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: open.length ? 'text.primary' : 'success.main' }}>
              {open.length ? `${placed} of ${names.length} placed` : 'All placed'}
            </Typography>
            {open.length ? <Typography sx={{ fontSize: 12.5, color: 'warning.dark', fontWeight: 600 }}>{open.length} to go</Typography> : null}
          </Stack>
          <LinearProgress
            variant="determinate"
            value={(placed / names.length) * 100}
            color={open.length ? 'warning' : 'success'}
            sx={{ height: 6, borderRadius: 3, bgcolor: 'action.hover' }}
          />
        </Box>
      </Stack>

      {plan.length ? (
        <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.75, mb: 1.25, alignItems: 'center' }}>
          <AutoFixHighOutlinedIcon sx={{ fontSize: 16, color: ACCENT }} />
          <Typography sx={{ fontSize: 12.5, color: ACCENT, fontWeight: 600, mr: 0.5 }}>Created at import:</Typography>
          {plan.map(([gid, n]) => (
            <Chip key={gid} size="small" label={`${n} → ${groupName.get(gid) || 'group'}`} sx={{ bgcolor: alpha(ACCENT, 0.08), color: ACCENT, fontWeight: 600 }} />
          ))}
        </Stack>
      ) : null}

      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        {/* Views, search and the bulk action */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 1.5, py: 1, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}>
          {views
            .filter(([k, , list]) => k === 'all' || k === current || list.length)
            .map(([k, label, list]) => (
              <Chip
                key={k}
                size="small"
                label={`${label} · ${list.length}`}
                onClick={() => {
                  setView(k);
                  setLimit(PAGE);
                }}
                variant={current === k ? 'filled' : 'outlined'}
                color={k === 'open' && list.length ? 'warning' : 'default'}
                sx={{ fontWeight: current === k ? 600 : 400 }}
              />
            ))}
          <Box sx={{ flex: 1 }} />
          <Box sx={{ width: { xs: '100%', sm: 260 } }}>
            <SearchField value={search} onChange={setSearch} placeholder="Search ledger or group" delayMs={150} />
          </Box>
        </Box>
        {picked.size ? (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25, px: 1.5, py: 1, bgcolor: alpha(ACCENT, 0.06), borderBottom: 1, borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{plural(picked.size, 'ledger')} selected</Typography>
            <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Create under</Typography>
            <TextField select size="small" value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)} sx={{ minWidth: 220 }} slotProps={{ htmlInput: { 'aria-label': 'Group for the selected ledgers' } }}>
              {groups.map((g) => (
                <MenuItem key={g.id} value={g.id}>
                  {g.name}
                </MenuItem>
              ))}
            </TextField>
            <Button size="small" variant="contained" disabled={!bulkGroup} onClick={applyGroup} sx={accentButtonSx}>
              Apply
            </Button>
            <Button size="small" onClick={() => setPicked(new Set())} sx={plainButtonSx}>
              Clear
            </Button>
          </Box>
        ) : null}

        {shown.length ? (
          <Box sx={{ display: { xs: 'none', md: 'grid' }, gridTemplateColumns: ROW_COLUMNS, gap: 1.5, alignItems: 'center', px: 1.5, py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
            <Checkbox
              size="small"
              checked={allPicked}
              indeterminate={!allPicked && pickedShown.length > 0}
              onChange={(e) => setPicked((p) => new Set(e.target.checked ? [...p, ...shown] : [...p].filter((n) => !shown.includes(n))))}
              slotProps={{ input: { 'aria-label': 'Select every ledger shown' } }}
              sx={{ p: 0.5 }}
            />
            {['Tally ledger', 'What to do', 'Where it goes'].map((h) => (
              <Typography key={h} sx={HEAD_SX}>
                {h}
              </Typography>
            ))}
          </Box>
        ) : null}
        {shown.map((n, i) => {
          const m = modeOf(n);
          const sug = suggestions.get(n);
          const done = isDone(n);
          return (
            <Box
              key={n}
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '32px 1fr', md: ROW_COLUMNS },
                gap: 1.5,
                alignItems: 'center',
                px: 1.5,
                py: 0.75,
                borderTop: i ? 1 : 0,
                borderColor: 'divider',
                bgcolor: picked.has(n) ? alpha(ACCENT, 0.04) : undefined,
              }}
            >
              <Checkbox size="small" checked={picked.has(n)} onChange={() => togglePick(n)} slotProps={{ input: { 'aria-label': `Select ${n}` } }} sx={{ p: 0.5 }} />
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                  {done ? <CheckCircleOutlineIcon sx={{ fontSize: 15, color: 'success.main' }} aria-label="Placed" /> : <Box aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'warning.main', flexShrink: 0, mx: '4px' }} />}
                  <Typography noWrap title={n} sx={{ fontSize: 13.5, fontWeight: 500 }}>
                    {n}
                  </Typography>
                </Stack>
                <Typography noWrap sx={{ fontSize: 11.5, color: 'text.secondary', pl: '22px' }}>
                  {plural(used(n), noun)}
                  {m === 'create' && sug && groupFor(n) === sug.groupId ? ` · suggested: ${sug.why}` : ''}
                </Typography>
              </Box>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={m}
                onChange={(_, v) => v && onMode(n, v)}
                aria-label={`What to do with ${n}`}
                sx={{ gridColumn: { xs: '2', md: 'auto' }, '& .MuiToggleButton-root': { textTransform: 'none', fontSize: 12.5, py: 0.35, px: 1.25, whiteSpace: 'nowrap' } }}
              >
                <ToggleButton value="create">Create new</ToggleButton>
                <ToggleButton value="existing">Use existing</ToggleButton>
              </ToggleButtonGroup>
              <Box sx={{ gridColumn: { xs: '2', md: 'auto' }, minWidth: 0 }}>
                {m === 'create' ? (
                  <TextField
                    select
                    fullWidth
                    size="small"
                    value={groupFor(n)}
                    onChange={(e) => onGroup(n, e.target.value)}
                    slotProps={{ htmlInput: { 'aria-label': `Group for ${n}` }, select: { displayEmpty: true } }}
                    sx={{ '& .MuiSelect-select': { color: groupFor(n) ? 'text.primary' : 'text.secondary' } }}
                  >
                    <MenuItem value="" disabled>
                      Choose a group…
                    </MenuItem>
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
            </Box>
          );
        })}
        {!shown.length ? <Typography sx={{ p: 2, fontSize: 13, color: 'text.secondary', textAlign: 'center' }}>No ledger matches.</Typography> : null}
      </Box>
      {filtered.length > shown.length ? (
        <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            Showing {shown.length} of {filtered.length}
          </Typography>
          <Button size="small" onClick={() => setLimit((l) => l + PAGE)} sx={plainButtonSx}>
            Show {Math.min(PAGE, filtered.length - shown.length)} more
          </Button>
          <Button size="small" onClick={() => setLimit(Infinity)} sx={plainButtonSx}>
            Show all
          </Button>
        </Stack>
      ) : null}
    </Box>
  );
}

const PAGE = 10;
const ROW_COLUMNS = '32px minmax(0, 1.3fr) auto minmax(0, 1.4fr)';
const HEAD_SX = { fontSize: 11.5, fontWeight: 600, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 };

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
          <Chip size="small" variant="outlined" label={`${missing.length} of ${centres.length} without a donor`} />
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
                helperText={!got ? (donorsLoading ? 'Loading donors…' : donors.length ? `Optional — ${noun}s come in with no donor` : `No donors in the ${book} book`) : ' '}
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
