import { useMemo } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import { NATURE_ORDER, natureOfLedger } from '../../payment-master/lib/accountStore.js';
import { NATURE_HUE } from '../../payment-master/components/MasterParts.jsx';
import { formatBalance } from '../lib/voucherStore.js';

/** Ledgers that pass `filter`, as picker options sorted by nature, group and name. */
function useLedgerOptions(master, filter) {
  return useMemo(() => {
    const groupName = new Map(master.groups.map((g) => [g.id, g.name]));
    const shown = master.ledgers.filter((l) => !filter || filter(l));
    // When ledgers of both books are offered, the group heading says which book.
    const mixed = new Set(shown.map((l) => l.book).filter(Boolean)).size > 1;
    return shown
      .map((l) => {
        const nature = natureOfLedger(master.groups, l);
        const group = groupName.get(l.groupId) || 'Top level';
        return {
          id: l.id,
          name: l.name,
          group: mixed && l.book ? `${group} · ${l.book}` : group,
          nature,
        };
      })
      .sort((a, b) => NATURE_ORDER.indexOf(a.nature) - NATURE_ORDER.indexOf(b.nature) || a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  }, [master, filter]);
}

/**
 * Searchable ledger picker. value / onChange use the ledger id.
 * balances (optional): Map(ledgerId → signed balance) shown beside each option.
 */
export function LedgerPicker({ id, master, value, onChange, filter, error, placeholder = 'Search ledger…', balances = null, autoFocus = false, label = null, disabled = false }) {
  const options = useLedgerOptions(master, filter);
  const selected = options.find((o) => o.id === value) || null;
  const input = (
    <Autocomplete
      id={id}
      size="small"
      options={options}
      value={selected}
      onChange={(_, o) => onChange(o?.id || '')}
      disabled={disabled}
      groupBy={(o) => `${o.nature}|${o.group}`}
      getOptionLabel={(o) => o.name}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      autoHighlight
      openOnFocus
      noOptionsText="No ledger matches"
      slotProps={{
        paper: {
          sx: {
            borderRadius: 2,
            border: 1,
            borderColor: 'divider',
            boxShadow: '0 8px 24px rgba(0,0,0,0.10)',
            mt: 0.5,
          },
        },
        listbox: { sx: { maxHeight: 340, py: 0 } },
      }}
      renderGroup={(params) => {
        const [nature, group] = params.group.split('|');
        return (
          <li key={params.key}>
            <Box
              sx={{
                position: 'sticky',
                top: 0,
                zIndex: 1,
                bgcolor: 'background.paper',
                px: 1.5,
                py: 0.6,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                color: NATURE_HUE[nature] || 'text.secondary',
                borderTop: 1,
                borderColor: 'divider',
              }}
            >
              <Box
                component="span"
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: NATURE_HUE[nature] || 'text.disabled',
                }}
              />
              {group}
            </Box>
            <Box component="ul" sx={{ p: 0 }}>
              {params.children}
            </Box>
          </li>
        );
      }}
      renderOption={(props, o) => {
        const { key, ...rest } = props;
        const bal = balances?.get(o.id);
        return (
          <Box
            component="li"
            key={key}
            {...rest}
            sx={{
              display: 'flex',
              gap: 1,
              alignItems: 'center',
              fontSize: 13.5,
              minHeight: 32,
              pl: '20px !important',
            }}
          >
            <ArticleOutlinedIcon sx={{ fontSize: 15, color: 'text.disabled' }} />
            <Box
              component="span"
              sx={{
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {o.name}
            </Box>
            {bal ? (
              <Typography
                component="span"
                sx={{
                  fontSize: 11.5,
                  color: 'text.secondary',
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatBalance(bal)}
              </Typography>
            ) : null}
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={placeholder}
          error={Boolean(error)}
          helperText={error || undefined}
          autoFocus={autoFocus}
          slotProps={{
            formHelperText: { sx: { mx: 0, mt: 0.5, fontSize: 12 } },
          }}
          sx={{
            '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 14 },
            // Locked (e.g. a line paying a journal): still readable, just not changeable.
            '& .MuiOutlinedInput-root.Mui-disabled': { bgcolor: 'action.hover' },
            '& .MuiInputBase-input.Mui-disabled': { WebkitTextFillColor: 'inherit', color: 'text.primary' },
            '& .Mui-disabled .MuiAutocomplete-popupIndicator': { display: 'none' },
          }}
        />
      )}
    />
  );
  if (!label) return input;
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        component="label"
        htmlFor={id}
        sx={{
          display: 'block',
          mb: 0.5,
          fontSize: 12.5,
          fontWeight: 500,
          color: 'text.secondary',
        }}
      >
        {label}
        <Box component="span" sx={{ color: 'error.main' }}>
          {' '}
          *
        </Box>
      </Typography>
      {input}
    </Box>
  );
}
