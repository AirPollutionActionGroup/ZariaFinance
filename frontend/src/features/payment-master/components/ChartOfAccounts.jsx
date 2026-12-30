import { useMemo, useState } from 'react';
import { Box, ButtonBase, InputAdornment, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { formatBalance, NATURE_LABEL } from '../lib/accountStore.js';
import { ACCENT, MasterCard, NATURE_HUE } from './MasterParts.jsx';

function RowEnd({ row }) {
  if (row.kind === 'ledger' && Number(row.openingBalance) !== 0) {
    return (
      <Typography sx={{ fontSize: 12.5, color: 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {formatBalance(row.openingBalance, row.drCr)}
      </Typography>
    );
  }
  if (row.builtIn) return <LockOutlinedIcon aria-label="Built-in, locked" sx={{ fontSize: 14, color: 'text.disabled' }} />;
  return null;
}

function ChartRow({ row, selected, onSelect }) {
  const editable = !row.builtIn;
  const isGroup = row.kind === 'group';
  const Icon = isGroup ? FolderOutlinedIcon : ArticleOutlinedIcon;
  return (
    <ButtonBase
      component="div"
      disabled={!editable}
      onClick={editable ? () => onSelect(row) : undefined}
      title={editable ? `Edit ${row.name}` : undefined}
      sx={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 28,
        pr: 1,
        pl: 0.75 + row.depth * 2,
        borderRadius: 1,
        justifyContent: 'flex-start',
        textAlign: 'left',
        cursor: editable ? 'pointer' : 'default',
        bgcolor: selected ? alpha(ACCENT, 0.12) : 'transparent',
        '&:hover': editable ? { bgcolor: alpha(ACCENT, 0.07) } : undefined,
        '&.Mui-disabled': { pointerEvents: 'auto' },
      }}
    >
      <Icon sx={{ fontSize: 16, color: isGroup ? 'text.secondary' : ACCENT, flexShrink: 0 }} />
      <Typography
        sx={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: row.depth === 0 ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {row.name}
      </Typography>
      <RowEnd row={row} />
    </ButtonBase>
  );
}

function NatureBox({ section, rows, selectedId, onSelect }) {
  const hue = NATURE_HUE[section.nature];
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden', minWidth: 0 }}>
      <Box sx={{ px: 1.5, py: 0.75, bgcolor: alpha(hue, 0.12), borderLeft: 3, borderLeftColor: hue, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography sx={{ fontWeight: 700, color: hue, fontSize: 13.5 }}>{NATURE_LABEL[section.nature]}</Typography>
        <Typography sx={{ color: hue, fontSize: 12 }}>
          {section.count} {section.count === 1 ? 'item' : 'items'}
        </Typography>
      </Box>
      <Box
        tabIndex={0}
        role="region"
        aria-label={`${NATURE_LABEL[section.nature]} accounts`}
        sx={{
          p: 0.5,
          maxHeight: 252,
          overflowY: 'auto',
          scrollbarWidth: 'thin',
          '&:focus-visible': { outline: 2, outlineColor: alpha(hue, 0.5), outlineOffset: -2 },
        }}
      >
        {rows.length ? (
          // Groups and ledgers are numbered apart, so a row is known by its kind and id.
          rows.map((row) => <ChartRow key={`${row.kind}-${row.id}`} row={row} selected={`${row.kind}-${row.id}` === selectedId} onSelect={onSelect} />)
        ) : (
          <Typography variant="caption" color="text.disabled" sx={{ display: 'block', px: 1, py: 0.75 }}>
            No match
          </Typography>
        )}
      </Box>
    </Box>
  );
}

/** Rows whose name matches, plus the groups above them so the tree still reads. */
function filterRows(rows, query) {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const keep = new Set();
  const stack = [];
  rows.forEach((row) => {
    stack.length = row.depth;
    stack.push(row);
    if (row.name.toLowerCase().includes(q)) stack.forEach((r) => keep.add(r.id));
  });
  return rows.filter((r) => keep.has(r.id));
}

/** chart: buildChart(master); selectedId: 'group-12' / 'ledger-12'. Clicking a user-created row calls onSelect(row) to edit it. */
export function ChartOfAccounts({ chart, selectedId, onSelect }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => chart.map((section) => ({ section, rows: filterRows(section.rows, query) })), [chart, query]);

  return (
    <MasterCard
      title="Chart of accounts"
      subtitle="Built-ins are locked. Click anything you created to edit it."
      action={
        <TextField
          size="small"
          placeholder="Search groups & ledgers"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18 }} />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Search groups and ledgers' },
          }}
          sx={{ width: { xs: 170, sm: 240 }, flexShrink: 0, '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13.5, height: 34 } }}
        />
      }
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5, alignItems: 'start' }}>
        {filtered.map(({ section, rows }) => (
          <NatureBox key={section.nature} section={section} rows={rows} selectedId={selectedId} onSelect={onSelect} />
        ))}
      </Box>
    </MasterCard>
  );
}
