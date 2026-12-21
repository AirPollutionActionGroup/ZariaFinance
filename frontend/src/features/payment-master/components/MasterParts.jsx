import { Box, Button, Chip, ListSubheader, MenuItem, Paper, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/Check';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import { NATURE_LABEL } from '../lib/accountStore.js';

/** Accent hue per nature; tints are made with alpha() so they work in light and dark mode. */
export const NATURE_HUE = Object.freeze({
  ASSETS: '#2F6DB5',
  LIABILITIES: '#B4561E',
  INCOME: '#1E7A50',
  EXPENSES: '#7A4BA8',
});

export const ACCENT = '#17785A';

export const accentButtonSx = {
  bgcolor: ACCENT,
  color: '#FFFFFF',
  fontWeight: 600,
  textTransform: 'none',
  px: 2,
  borderRadius: 1.5,
  boxShadow: 'none',
  '&:hover': { bgcolor: '#12634A', boxShadow: 'none' },
};

export const plainButtonSx = { textTransform: 'none', fontWeight: 500, px: 1.75, borderRadius: 1.5, color: 'text.primary', borderColor: 'divider' };

export const YES_NO = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
];

/** Two fields side by side (one column on phones). */
export const pairSx = { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 };

/** A compact outlined card. `action` sits at the right of the title. */
export function MasterCard({ title, subtitle = null, action = null, children, sx = {} }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, ...sx }}>
      {title ? (
        <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h2" sx={{ fontSize: 15.5, fontWeight: 600, lineHeight: 1.3 }}>
              {title}
            </Typography>
            {subtitle ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                {subtitle}
              </Typography>
            ) : null}
          </Box>
          {action}
        </Box>
      ) : null}
      {children}
    </Paper>
  );
}

/**
 * Options for an "Under (group)" picker: a coloured header per nature, then that nature's groups as a tree.
 * entries: groupOptions(...). leading: options to put first (e.g. Primary).
 */
export function groupTreeOptions(entries, leading = []) {
  const out = [...leading];
  let last = null;
  entries.forEach((g) => {
    if (g.nature !== last) {
      out.push({ header: g.nature, value: `header-${g.nature}` });
      last = g.nature;
    }
    out.push({ value: g.id, label: g.name, depth: g.depth, icon: 'folder' });
  });
  return out;
}

const OPTION_ICON = { folder: FolderOutlinedIcon, top: VerticalAlignTopIcon };

function menuItemSx(o) {
  const depth = o.depth || 0;
  return {
    mx: 0.5,
    my: 0.125,
    pl: 1.25 + depth * 2.25,
    pr: 1,
    minHeight: 32,
    borderRadius: 1,
    gap: 1,
    fontSize: 13.5,
    fontWeight: o.icon && depth === 0 ? 600 : 400,
    color: 'text.primary',
    // Hover / keyboard focus: a neutral grey. Selected: a green tint and a tick.
    '&:hover, &.Mui-focusVisible': { bgcolor: 'action.hover' },
    '&.Mui-selected': { bgcolor: alpha(ACCENT, 0.1), color: ACCENT, fontWeight: 600 },
    '&.Mui-selected:hover, &.Mui-selected.Mui-focusVisible': { bgcolor: alpha(ACCENT, 0.16) },
  };
}

function OptionRow({ o, selected }) {
  const Icon = OPTION_ICON[o.icon];
  return (
    <>
      {Icon ? (
        <Icon
          sx={{ fontSize: o.depth ? 15 : 17, flexShrink: 0, color: selected ? ACCENT : o.depth ? 'text.disabled' : 'text.secondary' }}
        />
      ) : null}
      <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {o.label}
      </Box>
      {o.hint ? (
        <Box component="span" sx={{ fontSize: 11.5, color: 'text.disabled', fontWeight: 400 }}>
          {o.hint}
        </Box>
      ) : null}
      <CheckIcon sx={{ fontSize: 16, color: ACCENT, visibility: selected ? 'visible' : 'hidden', flexShrink: 0 }} />
    </>
  );
}

function NatureHeader({ nature }) {
  const hue = NATURE_HUE[nature];
  return (
    <ListSubheader
      sx={{
        lineHeight: 1,
        py: 0.9,
        px: 1.75,
        mt: 0.5,
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        color: hue,
        bgcolor: 'background.paper',
        borderTop: 1,
        borderColor: 'divider',
      }}
    >
      <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: hue }} />
      {NATURE_LABEL[nature]}
    </ListSubheader>
  );
}

// Arrow keys skip the header, as they do for a bare ListSubheader.
NatureHeader.muiSkipListHighlight = true;

/**
 * A small field with its label above the box (not floating).
 * options makes it a select: [{ value, label, depth?, icon?: 'folder' | 'top', hint? }] or { header: nature } rows.
 * For a select, placeholder shows in grey while nothing is chosen.
 */
export function Field({ label, required = false, error, helper, options = null, placeholder, inputRef, ...props }) {
  const id = props.id || `pm-${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const renderValue = (value) => {
    const chosen = options?.find((o) => !o.header && o.value === value);
    if (!chosen) return <Box component="span" sx={{ color: 'text.disabled' }}>{placeholder || 'Choose'}</Box>;
    const Icon = OPTION_ICON[chosen.icon];
    return (
      <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
        {Icon ? <Icon sx={{ fontSize: 16, color: 'text.secondary' }} /> : null}
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {chosen.label}
        </Box>
      </Box>
    );
  };
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography component="label" id={`${id}-label`} htmlFor={id} sx={{ display: 'block', mb: 0.5, fontSize: 12.5, fontWeight: 500, color: 'text.secondary' }}>
        {label}
        {required ? <Box component="span" sx={{ color: 'error.main' }}> *</Box> : null}
      </Typography>
      <TextField
        id={id}
        fullWidth
        size="small"
        select={Boolean(options)}
        placeholder={options ? undefined : placeholder}
        error={Boolean(error)}
        helperText={error || helper || undefined}
        inputRef={inputRef}
        slotProps={{
          ...(options
            ? {
                select: {
                  displayEmpty: true,
                  renderValue,
                  labelId: `${id}-label`,
                  MenuProps: {
                    slotProps: {
                      paper: { sx: { maxHeight: 360, mt: 0.5, borderRadius: 2, border: 1, borderColor: 'divider', boxShadow: '0 8px 24px rgba(0,0,0,0.10)' } },
                      list: { sx: { py: 0.5 } },
                    },
                  },
                },
              }
            : {}),
          formHelperText: { sx: { mx: 0, mt: 0.5, fontSize: 12 } },
        }}
        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 14 } }}
        {...props}
      >
        {options
          ? options.map((o) =>
              o.header ? (
                <NatureHeader key={o.value} nature={o.header} />
              ) : (
                <MenuItem key={o.value} value={o.value} disabled={o.disabled} sx={menuItemSx(o)}>
                  <OptionRow o={o} selected={o.value === props.value} />
                </MenuItem>
              ),
            )
          : null}
      </TextField>
    </Box>
  );
}

export function NatureChip({ nature }) {
  if (!nature) return null;
  const hue = NATURE_HUE[nature];
  return <Chip size="small" label={NATURE_LABEL[nature]} sx={{ bgcolor: alpha(hue, 0.14), color: hue, fontWeight: 600, borderRadius: 1, height: 22, fontSize: 12 }} />;
}

/** "Nature [Expenses] from group, locked": the inherited nature, shown read-only. */
export function InheritedNature({ nature, source }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.75 }}>
      <Typography variant="caption" color="text.secondary">
        Nature
      </Typography>
      {nature ? <NatureChip nature={nature} /> : null}
      <Typography variant="caption" color="text.secondary">
        {nature ? `from ${source}, locked` : `— choose a ${source} to see it`}
      </Typography>
    </Box>
  );
}

/** A thin labelled divider between form sections. */
export function SubHeading({ children }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.5 }}>
      <Typography sx={{ fontWeight: 600, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase', color: 'text.secondary', whiteSpace: 'nowrap' }}>
        {children}
      </Typography>
      <Box sx={{ flex: 1, borderTop: 1, borderColor: 'divider' }} />
    </Box>
  );
}

/** Save / Clear / Cancel / Delete row shared by both forms. */
export function FormActions({ editing, saving, saveLabel, onClear, onCancel, onDelete, deleteBlocker }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', pt: 0.5 }}>
      <Button size="small" type="submit" variant="contained" disabled={saving} sx={accentButtonSx}>
        {editing ? 'Save changes' : saveLabel}
      </Button>
      <Button size="small" variant="outlined" onClick={onClear} sx={plainButtonSx}>
        Clear
      </Button>
      {editing ? (
        <>
          <Button size="small" variant="text" onClick={onCancel} sx={{ ...plainButtonSx, color: 'text.secondary' }}>
            Cancel edit
          </Button>
          <Box sx={{ flex: 1 }} />
          <Button size="small" color="error" variant="text" disabled={Boolean(deleteBlocker)} onClick={onDelete} sx={{ textTransform: 'none' }}>
            Delete
          </Button>
        </>
      ) : null}
      {editing && deleteBlocker ? (
        <Typography variant="caption" color="text.secondary" sx={{ width: '100%' }}>
          Can’t delete: {deleteBlocker}
        </Typography>
      ) : null}
    </Box>
  );
}
