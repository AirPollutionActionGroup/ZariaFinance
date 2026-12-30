import { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, LinearProgress, Paper, Snackbar, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import EastIcon from '@mui/icons-material/East';
import { masterForBook } from '../../payment-master/lib/accountStore.js';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { TallyImportDialog } from '../../payment-master/components/TallyImportDialog.jsx';
import { plainButtonSx } from '../../payment-master/components/MasterParts.jsx';
import { useVouchers } from '../../vouchers/hooks/useVouchers.js';
import { VOUCHER_TYPES } from '../../vouchers/lib/voucherTypes.js';
import { VOUCHER_STATUS } from '../../vouchers/lib/voucherStore.js';
import { TypeBadge } from '../../vouchers/components/VoucherParts.jsx';
import { DropZone } from '../../vouchers/components/TallyImportParts.jsx';
import { TallyVoucherImportPage } from '../../vouchers/pages/TallyJournalImportPage.jsx';
import { dayBookCounts, IMPORT_ORDER, readDayBookFile, rememberDayBook, rememberedDayBook } from '../../vouchers/lib/dayBookFile.js';
import { guessDayBookBook, missingLedgers } from '../../vouchers/lib/tallyJournalImport.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What each voucher import is for, in the order they should be run. */
const STEP_TEXT = {
  journal: 'Expenses and payables booked in Tally. Import these before payments.',
  payment: 'Money paid out, linked to the journals it pays — so journals go first.',
  receipt: 'Money received, with the donor and fund from the cost centre.',
  contra: 'Transfers between your own cash and bank accounts.',
};

const actionSx = { textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap', borderRadius: 1.5 };

/** The circle on the left of a step: its number, or a tick once the step is done. */
function StepMarker({ n, done, warn, last }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 28 }}>
      <Box
        aria-hidden
        sx={{
          width: 28,
          height: 28,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          fontSize: 13,
          fontWeight: 700,
          mt: 2,
          ...(done
            ? { bgcolor: 'success.main', color: 'success.contrastText' }
            : warn
              ? { bgcolor: 'warning.main', color: 'warning.contrastText' }
              : { border: 1.5, borderColor: 'text.disabled', color: 'text.secondary', bgcolor: 'background.paper' }),
        }}
      >
        {done ? <CheckRoundedIcon sx={{ fontSize: 17 }} /> : warn ? '!' : n}
      </Box>
      {last ? null : <Box aria-hidden sx={{ flex: 1, width: 2, mt: 0.75, mb: -2.25, bgcolor: done ? 'success.main' : 'divider', borderRadius: 1, opacity: done ? 0.5 : 1 }} />}
    </Box>
  );
}

/** One numbered step: the marker and line on the left, its card on the right. */
function Step({ n, done, warn, last, icon, title, hint, action, children }) {
  return (
    <Box sx={{ display: 'flex', gap: { xs: 1.25, sm: 2 } }}>
      <StepMarker n={n} done={done} warn={warn} last={last} />
      <Paper variant="outlined" sx={{ flex: 1, minWidth: 0, p: { xs: 1.75, sm: 2.25 }, borderRadius: 2.5, mb: last ? 0 : 2, borderColor: warn ? (t) => alpha(t.palette.warning.main, 0.6) : undefined }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
          <Box
            aria-hidden
            sx={{ width: 38, height: 38, borderRadius: 1.75, bgcolor: (t) => alpha(t.palette.text.primary, 0.06), display: { xs: 'none', sm: 'grid' }, placeItems: 'center', flexShrink: 0 }}
          >
            {icon}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography sx={{ fontSize: 15.5, fontWeight: 650 }}>{title}</Typography>
              {done ? <Chip size="small" label="Done" color="success" variant="outlined" sx={{ height: 20, fontSize: 11, fontWeight: 600 }} /> : null}
              {warn ? <Chip size="small" label="Check" color="warning" variant="outlined" sx={{ height: 20, fontSize: 11, fontWeight: 600 }} /> : null}
            </Stack>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>{hint}</Typography>
          </Box>
          {action}
        </Stack>
        {children ? <Box sx={{ mt: 2 }}>{children}</Box> : null}
      </Paper>
    </Box>
  );
}

/** A figure in the overview strip at the top. */
function Overview({ label, value, note }) {
  return (
    <Box sx={{ px: 2.25, py: 1.75, minWidth: 0 }}>
      <Typography sx={{ fontSize: 11, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' }}>{label}</Typography>
      <Typography noWrap sx={{ fontSize: 18, fontWeight: 650, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
      <Typography noWrap sx={{ fontSize: 12, color: 'text.secondary' }}>
        {note}
      </Typography>
    </Box>
  );
}

/** One voucher type in step 3: what it is, how much of the file is in, and the import button. */
function VoucherRow({ type, count, fromTally, isNext, disabled, onOpen, onImport }) {
  const cfg = VOUCHER_TYPES[type];
  const noun = cfg.label.toLowerCase();
  const fresh = count ? count.inFile - count.already : 0;
  const allIn = Boolean(count?.inFile) && !fresh;
  const share = count?.inFile ? (count.already / count.inFile) * 100 : 0;
  const none = Boolean(count) && !count.inFile;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: '40px minmax(0, 1fr) 250px auto' },
        gap: { xs: 1.25, md: 2 },
        alignItems: 'center',
        p: none ? 1.25 : 1.75,
        opacity: none ? 0.72 : 1,
        border: 1,
        borderColor: isNext ? alpha(cfg.hue, 0.55) : 'divider',
        borderRadius: 2,
        bgcolor: isNext ? alpha(cfg.hue, 0.04) : 'transparent',
        transition: 'border-color .15s, background-color .15s',
        '&:hover': { borderColor: alpha(cfg.hue, 0.55) },
      }}
    >
      <TypeBadge type={type} size={none ? 32 : 40} />
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography sx={{ fontSize: 14.5, fontWeight: 650 }}>{cfg.title}</Typography>
          {isNext ? <Chip size="small" label="Next" sx={{ height: 20, fontSize: 11, fontWeight: 700, bgcolor: alpha(cfg.hue, 0.14), color: cfg.hue }} /> : null}
        </Stack>
        {none ? null : <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>{STEP_TEXT[type]}</Typography>}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        {count ? (
          <>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              {allIn ? <CheckCircleRoundedIcon sx={{ fontSize: 16, color: 'success.main' }} /> : null}
              <Typography sx={{ fontSize: 13, fontWeight: 650, color: allIn ? 'success.main' : count.inFile ? 'text.primary' : 'text.secondary' }}>
                {!count.inFile ? `No ${noun}s in this file` : fresh ? `${plural(fresh, `new ${noun}`)} to import` : 'All imported'}
              </Typography>
            </Stack>
            {count.inFile ? (
              <>
                <LinearProgress
                  variant="determinate"
                  value={share}
                  aria-label={`${cfg.title} imported`}
                  sx={{ my: 0.75, height: 6, borderRadius: 3, bgcolor: (t) => alpha(t.palette.text.primary, 0.08), '& .MuiLinearProgress-bar': { borderRadius: 3, bgcolor: allIn ? 'success.main' : cfg.hue } }}
                />
                <Typography sx={{ fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                  {plural(count.inFile, noun)} in the file{count.already ? ` · ${count.already} already imported` : ''}
                </Typography>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{plural(fromTally, noun)} from Tally so far</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Choose the Day Book to see what’s new</Typography>
          </>
        )}
      </Box>
      <Stack direction="row" spacing={1} sx={{ justifyContent: { md: 'flex-end' } }}>
        <Button size="small" onClick={onOpen} sx={plainButtonSx}>
          Open list
        </Button>
        {none ? null : (
        <Button
          size="small"
          variant={isNext ? 'contained' : 'outlined'}
          color={isNext ? 'primary' : 'inherit'}
          endIcon={<EastIcon sx={{ fontSize: 16 }} />}
          disabled={disabled}
          onClick={onImport}
          sx={{ ...actionSx, ...(isNext ? {} : { borderColor: 'divider' }) }}
        >
          Import {noun}s
        </Button>
        )}
      </Stack>
    </Box>
  );
}

/**
 * Tally Import — /tally-import. Every import from Tally in one place, in order: the chart of
 * accounts (List of Ledgers) first, then the Day Book, then its journals, payments, receipts and
 * contras. The Day Book is chosen once here and used by each voucher import.
 */
export function TallyImportPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const masterQuery = usePaymentMaster();
  const vouchersQuery = useVouchers();
  const master = masterQuery.data;
  const vouchers = useMemo(() => vouchersQuery.data || [], [vouchersQuery.data]);

  // A message from an import that just finished, shown once.
  const [toast, setToast] = useState(() => location.state?.toast || null);
  const [file, setFile] = useState(() => rememberedDayBook());
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState(null);
  const [ledgersOpen, setLedgersOpen] = useState(false);

  const counts = useMemo(() => (file ? dayBookCounts(file.dayBook, vouchers) : null), [file, vouchers]);
  // Vouchers already in the app that came from Tally (they carry a Tally Vch No).
  const fromTally = (type) => vouchers.filter((v) => v.type === type && v.tallyVoucherNo && v.status !== VOUCHER_STATUS.CANCELLED).length;
  const ledgerCount = (book) => (master ? masterForBook(master, book).ledgers.length : 0);
  const lc = ledgerCount('LC');
  const fc = ledgerCount('FC');

  // The book the Day Book goes into (from its company name), and its ledgers that chart doesn't have yet.
  const fileBook = file ? guessDayBookBook(file.dayBook.company) : null;
  const notInChart = useMemo(() => (file && master ? missingLedgers(file.dayBook, master, fileBook, () => true) : []), [file, master, fileBook]);

  const fresh = (type) => (counts?.[type] ? counts[type].inFile - counts[type].already : 0);
  const totalFresh = IMPORT_ORDER.reduce((sum, type) => sum + fresh(type), 0);
  const totalInFile = counts ? IMPORT_ORDER.reduce((sum, type) => sum + counts[type].inFile, 0) : 0;
  const nextType = IMPORT_ORDER.find((type) => fresh(type) > 0) || null;
  const ledgersWarn = notInChart.length > 0;
  const ledgersDone = lc + fc > 0 && !ledgersWarn;
  const vouchersDone = Boolean(counts) && totalInFile > 0 && totalFresh === 0;

  const choose = async (picked) => {
    setReading(true);
    setReadError(null);
    try {
      const read = await readDayBookFile(picked);
      rememberDayBook(read);
      setFile(read);
    } catch (err) {
      setReadError(err.message || 'This file could not be read.');
    } finally {
      setReading(false);
    }
  };

  const ledgersImported = (result, into) => {
    const parts = [plural(result.groups, 'group'), plural(result.ledgers, 'ledger')];
    const cleared = result.cleared ? `Cleared ${into} (${plural(result.cleared.groups, 'group')}, ${plural(result.cleared.ledgers, 'ledger')}), then imported` : 'Imported';
    setToast({ severity: 'success', message: `${cleared} ${parts.join(' and ')} into ${into}.${result.skipped.length ? ` ${result.skipped.length} skipped.` : ''}` });
  };

  return (
    <Box sx={{ maxWidth: 1120 }}>
      <Box sx={{ mb: 2.5 }}>
        <Typography component="h1" sx={{ fontSize: 22, fontWeight: 650, lineHeight: 1.2 }}>
          Tally Import
        </Typography>
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>
          Bring your Tally data in, in this order: ledgers first, then the Day Book’s journals, payments, receipts and contras. Vouchers already imported are skipped, so a file can be imported again safely.
        </Typography>
      </Box>

      {/* Where things stand */}
      <Paper
        variant="outlined"
        sx={{
          mb: 3,
          borderRadius: 2.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          '& > * + *': { borderStyle: 'solid', borderColor: (t) => t.palette.divider, borderWidth: 0, borderTopWidth: { xs: 1, sm: 0 }, borderLeftWidth: { xs: 0, sm: 1 } },
        }}
      >
        <Overview label="Ledgers" value={master ? plural(lc + fc, 'ledger') : '—'} note={`LC ${lc} · FC ${fc}`} />
        <Overview label="Day Book" value={file ? plural(totalInFile, 'voucher') : 'Not chosen'} note={file ? file.name : 'Choose it in step 2'} />
        <Overview
          label="Still to import"
          value={!counts ? '—' : totalFresh ? plural(totalFresh, 'voucher') : 'Nothing'}
          note={!counts ? 'Shown once the Day Book is chosen' : totalFresh ? `Next: ${VOUCHER_TYPES[nextType].title.toLowerCase()}` : 'Everything in the file is in'}
        />
      </Paper>

      {/* 1. Ledgers */}
      <Step
        n={1}
        done={ledgersDone}
        warn={ledgersWarn}
        icon={<AccountTreeOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
        title="Ledgers (chart of accounts)"
        hint="Tally’s List of Ledgers exported to Excel, into the LC or FC chart of the Payment Master."
        action={
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
            <Button size="small" onClick={() => navigate('/payment-master')} sx={plainButtonSx}>
              Open Payment Master
            </Button>
            <Button
              size="small"
              variant={ledgersDone ? 'outlined' : 'contained'}
              color={ledgersDone ? 'inherit' : 'primary'}
              startIcon={<UploadFileOutlinedIcon sx={{ fontSize: 16 }} />}
              disabled={!master}
              onClick={() => setLedgersOpen(true)}
              sx={{ ...actionSx, ...(ledgersDone ? { borderColor: 'divider' } : {}) }}
            >
              Import ledgers
            </Button>
          </Stack>
        }
      >
        {master ? (
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {[
              ['LC', 'Local', lc],
              ['FC', 'FCRA', fc],
            ].map(([book, name, n]) => (
              <Box
                key={book}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  px: 1.25,
                  py: 0.75,
                  borderRadius: 1.5,
                  bgcolor: (t) => (book === fileBook && ledgersWarn ? alpha(t.palette.warning.main, 0.1) : alpha(t.palette.text.primary, 0.04)),
                }}
              >
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '.04em' }}>{book}</Typography>
                <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>{name}</Typography>
                <Typography sx={{ fontSize: 12.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{n ? plural(n, 'ledger') : 'empty'}</Typography>
                {book === fileBook ? <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>· the Day Book’s book</Typography> : null}
              </Box>
            ))}
          </Stack>
        ) : null}
        {ledgersWarn ? (
          <Alert severity="warning" sx={{ mt: 1.5, fontSize: 13 }}>
            <b>{plural(notInChart.length, 'ledger')}</b> in the Day Book {notInChart.length === 1 ? 'is' : 'are'} not in the {fileBook} chart (e.g. {notInChart.slice(0, 3).map((n) => `“${n}”`).join(', ')}
            {notInChart.length > 3 ? '…' : ''}). Import Tally’s {fileBook} List of Ledgers first — or place them one by one during each voucher import.
          </Alert>
        ) : null}
      </Step>

      {/* 2. The Day Book, chosen once */}
      <Step
        n={2}
        done={Boolean(file)}
        icon={<DescriptionOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
        title="Day Book"
        hint="In Tally: Display › Day Book, show Vch Type and Vch No., then export to Excel. Choose it once; each import below uses it."
      >
        {readError ? (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {readError}
          </Alert>
        ) : null}
        <DropZone file={file} reading={reading} onFile={choose} />
        {counts ? (
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center', mt: 1.5 }}>
            <Chip size="small" label={`Goes into ${fileBook} · ${fileBook === 'FC' ? 'FCRA' : 'Local'}`} sx={{ fontWeight: 600 }} />
            {IMPORT_ORDER.filter((t) => counts[t].inFile).map((t) => (
              <Chip key={t} size="small" variant="outlined" label={plural(counts[t].inFile, VOUCHER_TYPES[t].label.toLowerCase())} />
            ))}
          </Stack>
        ) : null}
      </Step>

      {/* 3. The vouchers in the Day Book */}
      <Step
        n={3}
        last
        done={vouchersDone}
        icon={<ReceiptLongOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
        title="Vouchers"
        hint="Import each type in turn. Vouchers already imported are recognised by their Tally Vch No. and skipped."
      >
        <Box sx={{ display: 'grid', gap: 1.25 }}>
          {IMPORT_ORDER.map((type) => (
            <VoucherRow
              key={type}
              type={type}
              count={counts?.[type]}
              fromTally={fromTally(type)}
              isNext={type === nextType}
              disabled={!master}
              onOpen={() => navigate(VOUCHER_TYPES[type].path)}
              onImport={() => navigate(`/tally-import/${type}`)}
            />
          ))}
        </Box>
      </Step>

      {master ? <TallyImportDialog key={fileBook || 'LC'} open={ledgersOpen} master={master} book={fileBook || 'LC'} onClose={() => setLedgersOpen(false)} onImported={ledgersImported} /> : null}

      <Snackbar open={Boolean(toast)} autoHideDuration={6000} onClose={() => setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? (
          <Alert severity={toast.severity} onClose={() => setToast(null)} sx={{ width: '100%' }}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}

/** /tally-import/:type — one voucher type's import (journal, payment, receipt or contra). */
export function TallyTypeImportPage() {
  const { type } = useParams();
  if (!IMPORT_ORDER.includes(type)) return <Navigate to="/tally-import" replace />;
  return <TallyVoucherImportPage key={type} type={type} />;
}
