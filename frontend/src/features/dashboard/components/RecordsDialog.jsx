import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogContent,
  IconButton,
  InputAdornment,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';

const pill = { fontSize: 11.5, fontWeight: 700, px: 1, py: 0.2, borderRadius: 5, bgcolor: 'var(--card2)', border: '1px solid var(--line)', color: 'text.secondary' };

/**
 * Quick-look pop-up used by the dashboard tiles: a searchable list of records with
 * optional group chips (e.g. by status), clickable rows and a footer total.
 *
 * - `searchText(row)`  text a row is matched on (search box hidden without it)
 * - `groupOf(row)`     label for the filter chips (hidden when there's one group or none)
 * - `amountOf(row)`    number summed into the footer; `formatAmount` formats it
 * - `onRowClick(row)`  opens a row (the dialog closes first)
 * - `primaryAction`    { label, onClick } — link to the full register
 */
export function RecordsDialog({
  open,
  onClose,
  title,
  subtitle = null,
  columns,
  rows,
  primaryAction,
  searchText = null,
  groupOf = null,
  amountOf = null,
  formatAmount = (v) => String(v),
  onRowClick = null,
}) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(null);

  const groups = useMemo(() => {
    if (!groupOf) return [];
    const counts = new Map();
    rows.forEach((r) => {
      const g = groupOf(r);
      counts.set(g, (counts.get(g) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows, groupOf]);

  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => (!group || groupOf(r) === group) && (!q || !searchText || searchText(r).toLowerCase().includes(q)));
  const total = amountOf ? shown.reduce((n, r) => n + (Number(amountOf(r)) || 0), 0) : null;

  const close = () => {
    setQuery('');
    setGroup(null);
    onClose();
  };
  const chip = (label, count, active, onClick) => (
    <ButtonBase
      key={label}
      onClick={onClick}
      sx={{
        fontSize: 12.5,
        fontWeight: 600,
        px: 1.25,
        py: 0.5,
        gap: 0.75,
        borderRadius: 5,
        border: '1px solid',
        borderColor: active ? 'text.primary' : 'var(--line)',
        bgcolor: active ? 'text.primary' : 'transparent',
        color: active ? 'background.paper' : 'text.secondary',
      }}
    >
      {label}
      <Box component="span" sx={{ opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>
        {count}
      </Box>
    </ButtonBase>
  );

  return (
    <Dialog open={open} onClose={close} maxWidth="lg" fullWidth PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
      {/* Header */}
      <Box sx={{ px: 3, pt: 2.5, pb: 2, borderBottom: '1px solid var(--line)' }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h6" sx={{ fontSize: 18 }}>
                {title}
              </Typography>
              <Box component="span" sx={pill}>
                {rows.length}
              </Box>
            </Stack>
            {subtitle ? <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>{subtitle}</Typography> : null}
          </Box>
          <IconButton size="small" onClick={close} aria-label="Close" sx={{ mt: -0.5, mr: -1 }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>

        {searchText || groups.length > 1 ? (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 1.75, alignItems: { sm: 'center' } }}>
            {searchText ? (
              <TextField
                size="small"
                placeholder="Search…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                sx={{ width: { xs: '100%', sm: 240 }, flexShrink: 0 }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon sx={{ fontSize: 18 }} />
                      </InputAdornment>
                    ),
                  },
                }}
              />
            ) : null}
            {groups.length > 1 ? (
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {chip('All', rows.length, !group, () => setGroup(null))}
                {groups.map(([g, n]) => chip(g, n, group === g, () => setGroup(group === g ? null : g)))}
              </Stack>
            ) : null}
          </Stack>
        ) : null}
      </Box>

      {/* Rows */}
      <DialogContent sx={{ p: 0, maxHeight: '60vh' }}>
        {shown.length ? (
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {columns.map((col) => (
                  <TableCell key={col.key} align={col.align} sx={{ bgcolor: 'var(--card2)', py: 1 }}>
                    {col.header}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((row, i) => (
                <TableRow
                  key={row.id ?? i}
                  hover={Boolean(onRowClick)}
                  onClick={
                    onRowClick
                      ? () => {
                          close();
                          onRowClick(row);
                        }
                      : undefined
                  }
                  sx={{ cursor: onRowClick ? 'pointer' : 'default', '& td': { py: 1 } }}
                >
                  {columns.map((col) => (
                    <TableCell key={col.key} align={col.align}>
                      {col.render ? col.render(row) : row[col.key]}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Typography sx={{ color: 'text.secondary', py: 5, textAlign: 'center', fontSize: 13.5 }}>
            {rows.length ? 'No records match.' : 'None.'}
          </Typography>
        )}
      </DialogContent>

      {/* Footer */}
      <Stack
        direction="row"
        spacing={2}
        sx={{ px: 3, py: 1.5, alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--line)', bgcolor: 'var(--card2)' }}
      >
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          {shown.length === rows.length ? `${rows.length} records` : `${shown.length} of ${rows.length} shown`}
          {total != null ? (
            <>
              {' · '}
              <Box component="span" sx={{ fontWeight: 700, color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>
                {formatAmount(total)}
              </Box>
            </>
          ) : null}
        </Typography>
        {primaryAction ? (
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => {
              close();
              primaryAction.onClick();
            }}
            sx={{ borderColor: 'var(--line)', fontWeight: 600, bgcolor: 'background.paper' }}
          >
            {primaryAction.label}
          </Button>
        ) : null}
      </Stack>
    </Dialog>
  );
}
