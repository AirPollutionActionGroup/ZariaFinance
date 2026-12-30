import { useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Snackbar, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import DeleteSweepOutlinedIcon from '@mui/icons-material/DeleteSweepOutlined';
import { ConfirmDialog, ErrorState, LoadingState } from '../../../shared/components/index.js';
import { ACCOUNT_BOOKS, buildChart, isBook, masterForBook } from '../lib/accountStore.js';
import { useClearBook, useDeleteAccount, usePaymentMaster } from '../hooks/usePaymentMaster.js';
import { ChartOfAccounts } from '../components/ChartOfAccounts.jsx';
import { GroupForm } from '../components/GroupForm.jsx';
import { LedgerForm } from '../components/LedgerForm.jsx';
import { MasterRules } from '../components/MasterRules.jsx';
import { TallyImportDialog } from '../components/TallyImportDialog.jsx';
import { ACCENT, plainButtonSx } from '../components/MasterParts.jsx';

const countLabel = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const chipSx = { borderRadius: 1.5, height: 26, fontSize: 12.5, fontWeight: 500 };

/** The book last shown in this browser (LC unless FC was chosen). */
const BOOK_KEY = 'zariya_payment_master_book';
function readBook() {
  try {
    const b = window.localStorage.getItem(BOOK_KEY);
    return isBook(b) ? b : 'LC';
  } catch {
    return 'LC';
  }
}

/** LC / FC switch: each book has its own chart of accounts. */
function BookSwitch({ book, onChange }) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={book}
      onChange={(_, b) => b && onChange(b)}
      aria-label="Book"
      sx={{
        '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 600, fontSize: 13, px: 1.75, py: 0.5 },
        '& .Mui-selected': { bgcolor: `${ACCENT} !important`, color: '#fff !important' },
      }}
    >
      {ACCOUNT_BOOKS.map((b) => (
        <ToggleButton key={b.value} value={b.value}>
          {b.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

function MasterHeader({ book, onBook, groups, ledgers, rulesOpen, onToggleRules, onImport, onClear, canClear }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
      <Box aria-hidden sx={{ width: 36, height: 36, borderRadius: 1.5, bgcolor: ACCENT, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 17 }}>
        Z
      </Box>
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <Typography component="h1" sx={{ fontSize: 20, fontWeight: 600, lineHeight: 1.2 }}>
          Payment master
        </Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Chart of accounts — groups and ledgers, one chart per book</Typography>
      </Box>
      <BookSwitch book={book} onChange={onBook} />
      <Chip label={countLabel(groups, 'group')} sx={chipSx} />
      <Chip label={countLabel(ledgers, 'ledger')} sx={chipSx} />
      <Button
        size="small"
        startIcon={<InfoOutlinedIcon sx={{ fontSize: 16 }} />}
        onClick={onToggleRules}
        aria-expanded={rulesOpen}
        sx={{ textTransform: 'none', color: 'text.secondary', fontWeight: 500 }}
      >
        {rulesOpen ? 'Hide rules' : 'Rules'}
      </Button>
      <Button size="small" variant="outlined" startIcon={<UploadFileOutlinedIcon sx={{ fontSize: 16 }} />} onClick={onImport} sx={plainButtonSx}>
        Import from Tally
      </Button>
      <Button
        size="small"
        variant="outlined"
        color="error"
        startIcon={<DeleteSweepOutlinedIcon sx={{ fontSize: 16 }} />}
        onClick={onClear}
        disabled={!canClear}
        sx={{ textTransform: 'none', fontWeight: 500, borderRadius: 1.5 }}
      >
        Clear {book} chart
      </Button>
    </Stack>
  );
}

/** Group / Ledger tabs in one card; editing a row switches to its tab and shows a banner. */
function EntryPanel({ tab, onTab, editingRow, children }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', position: { lg: 'sticky' }, top: { lg: 16 } }}>
      <Tabs
        value={tab}
        onChange={(_, v) => onTab(v)}
        variant="fullWidth"
        sx={{
          minHeight: 42,
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': { minHeight: 42, textTransform: 'none', fontWeight: 600, fontSize: 13.5 },
          '& .Mui-selected': { color: `${ACCENT} !important` },
          '& .MuiTabs-indicator': { bgcolor: ACCENT },
        }}
      >
        <Tab value="group" icon={<FolderOutlinedIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={editingRow?.kind === 'group' ? 'Edit group' : 'Create group'} />
        <Tab value="ledger" icon={<ArticleOutlinedIcon sx={{ fontSize: 17 }} />} iconPosition="start" label={editingRow?.kind === 'ledger' ? 'Edit ledger' : 'Create ledger'} />
      </Tabs>
      {editingRow ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.75, bgcolor: alpha(ACCENT, 0.08), borderBottom: 1, borderColor: 'divider' }}>
          <EditOutlinedIcon sx={{ fontSize: 15, color: ACCENT }} />
          <Typography sx={{ fontSize: 13, fontWeight: 500, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Edit {editingRow.kind} · {editingRow.name}
          </Typography>
        </Box>
      ) : null}
      <Box sx={{ p: 2 }}>{children}</Box>
    </Paper>
  );
}

/**
 * Payment Master: create and edit account groups and ledgers, and see the
 * whole chart of accounts by nature. Frontend only for now (localStorage).
 */
export function PaymentMasterPage() {
  const query = usePaymentMaster();
  const remove = useDeleteAccount();
  const clear = useClearBook();
  const [clearOpen, setClearOpen] = useState(false);
  const [tab, setTab] = useState('group');
  const [editing, setEditing] = useState(null); // { kind: 'group' | 'ledger', id }
  const [confirm, setConfirm] = useState(null); // { kind, id, name }
  const [toast, setToast] = useState(null); // { severity, message }
  const [rulesOpen, setRulesOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [book, setBook] = useState(readBook);

  const master = query.data;
  // Everything on the page works on the chart of the book shown.
  const bookMaster = useMemo(() => (master ? masterForBook(master, book) : null), [master, book]);
  const chart = useMemo(() => (bookMaster ? buildChart(bookMaster) : []), [bookMaster]);

  if (query.isPending) return <LoadingState label="Loading chart of accounts…" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const editingGroup = editing?.kind === 'group' ? bookMaster.groups.find((g) => g.id === editing.id) || null : null;
  const editingLedger = editing?.kind === 'ledger' ? bookMaster.ledgers.find((l) => l.id === editing.id) || null : null;
  const editingRow = editingGroup ? { kind: 'group', name: editingGroup.name } : editingLedger ? { kind: 'ledger', name: editingLedger.name } : null;

  const done = (message) => {
    setEditing(null);
    if (message) setToast({ severity: 'success', message });
  };

  const changeBook = (next) => {
    setBook(next);
    setEditing(null);
    try {
      window.localStorage.setItem(BOOK_KEY, next);
    } catch {
      /* the choice just isn't remembered */
    }
  };

  const imported = (result, into) => {
    if (into !== book) changeBook(into);
    const parts = [`${result.groups} group${result.groups === 1 ? '' : 's'}`, `${result.ledgers} ledger${result.ledgers === 1 ? '' : 's'}`];
    const cleared = result.cleared ? `Cleared ${into} (${result.cleared.groups} groups, ${result.cleared.ledgers} ledgers), then imported` : 'Imported';
    setToast({ severity: 'success', message: `${cleared} ${parts.join(' and ')} into ${into}.${result.skipped.length ? ` ${result.skipped.length} skipped.` : ''}` });
  };

  const confirmClear = async () => {
    try {
      const r = await clear.mutateAsync(book);
      setEditing(null);
      const kept = r.keptLedgers ? ` ${r.keptLedgers} ledger${r.keptLedgers === 1 ? '' : 's'} used in vouchers kept.` : '';
      setToast({ severity: 'success', message: `Removed ${r.groups} group${r.groups === 1 ? '' : 's'} and ${r.ledgers} ledger${r.ledgers === 1 ? '' : 's'} from ${book}.${kept}` });
    } catch (err) {
      setToast({ severity: 'error', message: err.message });
    } finally {
      setClearOpen(false);
    }
  };

  const select = (row) => {
    setEditing({ kind: row.kind, id: row.id });
    setTab(row.kind);
  };

  const changeTab = (next) => {
    setTab(next);
    if (editing && editing.kind !== next) setEditing(null);
  };

  const confirmDelete = async () => {
    try {
      await remove.mutateAsync({ kind: confirm.kind, id: confirm.id });
      setToast({ severity: 'success', message: `${confirm.kind === 'group' ? 'Group' : 'Ledger'} “${confirm.name}” deleted.` });
      setEditing(null);
    } catch (err) {
      setToast({ severity: 'error', message: err.message });
    } finally {
      setConfirm(null);
    }
  };

  return (
    <Box sx={{ maxWidth: 1360 }}>
      <MasterHeader
        book={book}
        onBook={changeBook}
        groups={bookMaster.groups.length}
        ledgers={bookMaster.ledgers.length}
        rulesOpen={rulesOpen}
        onToggleRules={() => setRulesOpen((o) => !o)}
        onImport={() => setImportOpen(true)}
        onClear={() => setClearOpen(true)}
        canClear={bookMaster.groups.some((g) => !g.builtIn) || bookMaster.ledgers.some((l) => !l.builtIn)}
      />
      <MasterRules open={rulesOpen} />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(360px, 430px) minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
        <EntryPanel tab={tab} onTab={changeTab} editingRow={editingRow}>
          {tab === 'group' ? (
            <GroupForm key={`group-${book}-${editingGroup?.id || 'new'}`} master={bookMaster} book={book} editing={editingGroup} onDone={done} onDelete={setConfirm} />
          ) : (
            <LedgerForm key={`ledger-${book}-${editingLedger?.id || 'new'}`} master={bookMaster} book={book} editing={editingLedger} onDone={done} onDelete={setConfirm} />
          )}
        </EntryPanel>
        <ChartOfAccounts chart={chart} selectedId={editing ? `${editing.kind}-${editing.id}` : null} onSelect={select} />
      </Box>

      <TallyImportDialog open={importOpen} master={master} book={book} onClose={() => setImportOpen(false)} onImported={imported} />

      <ConfirmDialog
        open={clearOpen}
        title={`Clear the ${book} chart?`}
        description={`Every group and ledger you created or imported in ${book} will be removed — ${bookMaster.groups.filter((g) => !g.builtIn).length} groups and ${bookMaster.ledgers.filter((l) => !l.builtIn).length} ledgers. Tally’s built-in groups, Cash and Profit & Loss A/c stay. Ledgers used in vouchers are kept. The other book is not touched. This can’t be undone.`}
        confirmLabel={`Clear ${book}`}
        confirmColor="error"
        busy={clear.isPending}
        onConfirm={confirmClear}
        onClose={() => setClearOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        title={`Delete ${confirm?.kind || ''}?`}
        description={confirm ? `“${confirm.name}” will be removed from the chart of accounts. This can’t be undone.` : ''}
        confirmLabel="Delete"
        confirmColor="error"
        busy={remove.isPending}
        onConfirm={confirmDelete}
        onClose={() => setConfirm(null)}
      />

      <Snackbar open={Boolean(toast)} autoHideDuration={4000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? (
          <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)} sx={{ width: '100%' }}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
