import { useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Link, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import BlockIcon from '@mui/icons-material/Block';
import LinkIcon from '@mui/icons-material/Link';
import { ConfirmDialog, ErrorState, LoadingState } from '../../../shared/components/index.js';
import { useAuth } from '../../../core/auth/index.js';
import { usePaymentMaster } from '../../payment-master/hooks/usePaymentMaster.js';
import { useCancelVoucher, useUpdateVoucher, useVoucher, useVouchers } from '../hooks/useVouchers.js';
import { ConnectJournalDialog } from '../components/ConnectJournalDialog.jsx';
import { formatINR, fundingText, journalEntries, payableItems, paymentsAgainst, postings, VOUCHER_STATUS, voucherTotal } from '../lib/voucherStore.js';
import { VOUCHER_TYPES } from '../lib/voucherTypes.js';
import { BOOKS } from '../../donor-management/lib/donorBook.js';
import { formatDate, ledgerName, SampleTag, VoucherHeader, VoucherStatus } from '../components/VoucherParts.jsx';

const numSx = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

function Info({ label, children }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: 11.5,
          fontWeight: 600,
          color: 'text.secondary',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        {label}
      </Typography>
      <Typography component="div" sx={{ fontSize: 14, mt: 0.25 }}>
        {children || '—'}
      </Typography>
    </Box>
  );
}

/** Under a payment line: the journal it pays, linked. */
function AgainstLink({ against, entryCount }) {
  const hue = VOUCHER_TYPES.journal.hue;
  return (
    <Typography sx={{ fontSize: 12, mt: 0.25 }}>
      <Box component="span" sx={{ color: 'text.secondary' }}>
        Against{' '}
      </Box>
      <Link component={RouterLink} to={`${VOUCHER_TYPES.journal.path}/${against.voucherId}`} underline="hover" sx={{ fontWeight: 600, color: hue }}>
        {against.number}
        {entryCount > 1 || against.entry > 0 ? ` · Entry ${against.entry + 1}` : ''}
      </Link>
      {against.funding ? (
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {' '}
          · {fundingText(against.funding)}
        </Box>
      ) : null}
    </Typography>
  );
}

/** Under a journal's payable line: how much of it is paid. */
function PaidNote({ item }) {
  const color = item.open <= 0 ? 'success.main' : item.paid > 0 ? 'warning.dark' : 'text.secondary';
  const text = item.open <= 0 ? 'Paid' : item.paid > 0 ? `${formatINR(item.paid)} paid · ${formatINR(item.open)} open` : 'Unpaid';
  return <Typography sx={{ fontSize: 12, fontWeight: 600, color, mt: 0.25, ...numSx }}>{text}</Typography>;
}

const stamp = (who, when) => (when ? `${who || 'Someone'} · ${new Date(when).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : null);

export function VoucherDetailPage({ type }) {
  const cfg = VOUCHER_TYPES[type];
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const voucherQuery = useVoucher(id);
  const masterQuery = usePaymentMaster();
  // Every voucher, to show what payments a journal has had.
  const allQuery = useVouchers();
  const cancel = useCancelVoucher();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const update = useUpdateVoucher();
  const [connect, setConnect] = useState(null); // { error } while the connect dialog is open

  if (voucherQuery.isPending || masterQuery.isPending || allQuery.isPending) return <LoadingState label="Loading voucher…" />;
  if (voucherQuery.isError || masterQuery.isError) return <ErrorState error={voucherQuery.error || masterQuery.error} onRetry={() => (voucherQuery.refetch(), masterQuery.refetch())} />;

  const v = voucherQuery.data;
  const master = masterQuery.data;
  if (v.type !== type) return <ErrorState error={new Error(`This is a ${VOUCHER_TYPES[v.type].label.toLowerCase()} voucher.`)} />;

  const cancelled = v.status === VOUCHER_STATUS.CANCELLED;
  const rows = postings(v);
  // A journal's lines come grouped by entry, each headed by its donor / fund.
  const groups = type === 'journal' ? journalEntries(v) : [{ funding: null, lines: rows }];
  const showGroupHeads = type === 'journal' && (groups.length > 1 || groups.some((g) => g.funding));
  const groupOf = (ledgerId) => {
    const l = master.ledgers.find((x) => x.id === ledgerId);
    return master.groups.find((g) => g.id === l?.groupId)?.name || '';
  };
  const total = voucherTotal(v);
  // A journal: what each payable line has been paid, and the payments that paid it.
  const all = allQuery.data || [];
  const payable = type === 'journal' ? new Map(payableItems(master, all).filter((item) => item.voucherId === v.id).map((item) => [item.lineId, item])) : new Map();
  const payments = type === 'journal' ? paymentsAgainst(all, v.id) : [];
  const payableTotal = [...payable.values()].reduce((t, item) => t + item.amount, 0);
  const paidTotal = [...payable.values()].reduce((t, item) => t + item.paid, 0);
  // How many entries the journal a payment line pays has ("Entry N" only means something with two or more).
  const entryCounts = (journalId) => {
    const j = all.find((x) => x.id === journalId);
    return j ? journalEntries(j).length : 1;
  };
  const lineLabel = (lineId) => {
    const item = payable.get(lineId);
    return item ? `${ledgerName(master, item.ledgerId)}${item.entryCount > 1 ? ` · Entry ${item.entry + 1}` : ''}` : '—';
  };
  // Tally Vch Type / Vch No: after the book on a journal, after the reference on a payment.
  const tally = (
    <>
      <Info label="Vch Type">{v.tallyVoucherType}</Info>
      <Info label="Vch No">{v.tallyVoucherNo}</Info>
    </>
  );

  const confirmCancel = async () => {
    try {
      await cancel.mutateAsync({
        id: v.id,
        reason,
        actor: user?.name || 'You',
      });
      setCancelOpen(false);
      setReason('');
    } catch (err) {
      setCancelError(err.errors?.reason || err.message);
    }
  };

  return (
    <Box sx={{ maxWidth: 1080 }}>
      <Link
        component={RouterLink}
        to={cfg.path}
        underline="hover"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          fontSize: 13,
          mb: 1,
          color: 'text.secondary',
          '@media print': { display: 'none' },
        }}
      >
        <ArrowBackIcon sx={{ fontSize: 16 }} /> {cfg.title}
      </Link>

      <VoucherHeader
        type={type}
        title={v.number}
        subtitle={`${cfg.label} voucher · ${formatDate(v.date)}`}
        actions={
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', '@media print': { display: 'none' } }}>
            {v.sample ? <SampleTag /> : null}
            <VoucherStatus status={v.status} />
            <Button size="small" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none', color: 'text.secondary' }}>
              Print
            </Button>
            {!cancelled ? (
              <>
                {type === 'payment' ? (
                  <Button size="small" startIcon={<LinkIcon />} onClick={() => setConnect({ error: '' })} sx={{ textTransform: 'none', color: VOUCHER_TYPES.journal.hue }}>
                    Connect to journals
                  </Button>
                ) : null}
                <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => navigate(`${cfg.path}/${v.id}/edit`)} sx={{ textTransform: 'none', borderRadius: 1.5 }}>
                  Edit
                </Button>
                <Button size="small" color="error" startIcon={<BlockIcon />} onClick={() => setCancelOpen(true)} sx={{ textTransform: 'none' }}>
                  Cancel voucher
                </Button>
              </>
            ) : null}
          </Stack>
        }
      />

      {cancelled ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          Cancelled{v.cancelReason ? `: ${v.cancelReason}` : ''}. It stays on record but no longer counts in balances.
        </Alert>
      ) : null}

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, mb: 2 }}>
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            // Every type shows five items (journal: date, book, vch type, vch no, amount): one row.
            gridTemplateColumns: {
              xs: '1fr 1fr',
              sm: 'repeat(3, minmax(0, 1fr))',
              // A payment also shows Vch Type / Vch No: seven items on two rows of four.
              md: cfg.tally && type !== 'journal' ? 'repeat(4, minmax(0, 1fr))' : 'repeat(5, minmax(0, 1fr))',
            },
          }}
        >
          <Info label="Date">{formatDate(v.date)}</Info>
          {v.book ? <Info label="Book">{BOOKS.find((b) => b.value === v.book)?.label || v.book}</Info> : null}
          {cfg.tally && type === 'journal' ? tally : null}
          {type !== 'journal' ? (
            <>
              <Info label={cfg.accountLabel}>{ledgerName(master, v.accountId)}</Info>
              <Info label="Mode">{v.mode}</Info>
              <Info label="Reference">{v.reference}</Info>
            </>
          ) : null}
          {cfg.tally && type !== 'journal' ? tally : null}
          <Info label="Amount">
            <Box component="span" sx={{ ...numSx, fontWeight: 700, color: cfg.hue }}>
              {formatINR(total)}
            </Box>
          </Info>
        </Box>
      </Paper>

      {v.funding && type !== 'journal' ? (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, mb: 2 }}>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr 1fr',
                md: 'repeat(3, minmax(0, 1fr))',
              },
            }}
          >
            <Info label="Donor">{v.funding.donorName}</Info>
            <Info label="Fund profile">{v.funding.fundLabel}</Info>
            {v.funding.disbursementType ? (
              <Info label={v.funding.disbursementType === 'Tranches' ? 'Tranche' : 'Disbursement'}>{v.funding.disbursementType === 'Tranches' ? v.funding.trancheLabel : 'Lump Sum'}</Info>
            ) : null}
          </Box>
        </Paper>
      ) : null}

      <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', mb: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow
              sx={{
                '& th': {
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'text.secondary',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  bgcolor: 'action.hover',
                },
              }}
            >
              <TableCell>Particulars</TableCell>
              <TableCell align="right" width={160}>
                Debit
              </TableCell>
              <TableCell align="right" width={160}>
                Credit
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {groups.map((g, gi) => [
              showGroupHeads ? (
                <TableRow key={`head-${gi}`} sx={{ '& td': { bgcolor: alpha(cfg.hue, 0.05), py: 0.75 } }}>
                  <TableCell>
                    <Typography component="span" sx={{ fontSize: 13, fontWeight: 700, color: cfg.hue }}>
                      Entry {gi + 1}
                    </Typography>
                    {g.funding ? (
                      <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', ml: 1 }}>
                        · {fundingText(g.funding)}
                      </Typography>
                    ) : null}
                  </TableCell>
                  {/* The entry's own Dr / Cr totals (equal, since each entry balances). */}
                  {['Dr', 'Cr'].map((side) => (
                    <TableCell key={side} align="right" sx={{ ...numSx, fontSize: 12.5, fontWeight: 600, color: cfg.hue }}>
                      {formatINR(g.lines.filter((l) => l.side === side).reduce((sum, l) => sum + l.amount, 0))}
                    </TableCell>
                  ))}
                </TableRow>
              ) : null,
              ...g.lines.map((p, i) => (
                <TableRow key={`${gi}-${i}`}>
                  <TableCell>
                    <Typography sx={{ fontSize: 14, fontWeight: 500 }}>
                      {p.side === 'Cr' ? (
                        <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>
                          To
                        </Box>
                      ) : null}
                      {ledgerName(master, p.ledgerId)}
                    </Typography>
                    <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{[groupOf(p.ledgerId), p.note].filter(Boolean).join(' · ')}</Typography>
                    {p.against ? <AgainstLink against={p.against} entryCount={entryCounts(p.against.voucherId)} /> : null}
                    {!p.against && p.funding ? (
                      <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>Cost centre · {fundingText(p.funding)}</Typography>
                    ) : null}
                    {type === 'journal' && payable.get(p.id) && !cancelled ? <PaidNote item={payable.get(p.id)} /> : null}
                  </TableCell>
                  <TableCell align="right" sx={numSx}>
                    {p.side === 'Dr' ? formatINR(p.amount) : ''}
                  </TableCell>
                  <TableCell align="right" sx={numSx}>
                    {p.side === 'Cr' ? formatINR(p.amount) : ''}
                  </TableCell>
                </TableRow>
              )),
            ])}
            <TableRow
              sx={{
                '& td': {
                  fontWeight: 700,
                  borderBottom: 0,
                  bgcolor: 'action.hover',
                },
              }}
            >
              <TableCell>Total</TableCell>
              <TableCell align="right" sx={numSx}>
                {formatINR(total)}
              </TableCell>
              <TableCell align="right" sx={numSx}>
                {formatINR(total)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Paper>

      {type === 'journal' && payable.size && !cancelled ? (
        <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', mb: 2 }}>
          <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', borderBottom: payments.length ? 1 : 0, borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 15, fontWeight: 600 }}>Payments</Typography>
            <Typography sx={{ fontSize: 13, color: 'text.secondary', ...numSx }}>
              {formatINR(paidTotal)} paid of {formatINR(payableTotal)} payable
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: payableTotal - paidTotal > 0 ? 'warning.dark' : 'success.main', ...numSx }}>
              {payableTotal - paidTotal > 0 ? `${formatINR(payableTotal - paidTotal)} open` : 'Fully paid'}
            </Typography>
          </Box>
          {payments.length ? (
            <Table size="small">
              <TableBody>
                {payments.map(({ payment, line }, i) => (
                  <TableRow key={`${payment.id}-${i}`}>
                    <TableCell width={170}>
                      <Link component={RouterLink} to={`${VOUCHER_TYPES.payment.path}/${payment.id}`} underline="hover" sx={{ fontSize: 13.5, fontWeight: 600, color: VOUCHER_TYPES.payment.hue, ...numSx }}>
                        {payment.number}
                      </Link>
                    </TableCell>
                    <TableCell width={120} sx={{ fontSize: 13.5, ...numSx }}>
                      {formatDate(payment.date)}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13.5 }}>
                      {lineLabel(line.against.lineId)}
                      <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', ml: 1 }}>
                        from {ledgerName(master, payment.accountId)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" width={160} sx={{ fontSize: 13.5, fontWeight: 600, ...numSx }}>
                      {formatINR(line.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography sx={{ px: 2, pb: 1.5, fontSize: 13, color: 'text.secondary' }}>
              No payment yet. On a payment voucher, use “Pay against a journal” to pay these.
            </Typography>
          )}
        </Paper>
      ) : null}

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5 }}>
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr' },
          }}
        >
          <Info label="Narration">{v.narration}</Info>
          <Info label="Recorded">{stamp(v.createdBy, v.createdAt)}</Info>
          <Info label={cancelled ? 'Cancelled' : 'Last edited'}>{cancelled ? stamp(v.cancelledBy, v.cancelledAt) : stamp(v.updatedBy, v.updatedAt)}</Info>
        </Box>
      </Paper>

      <ConfirmDialog
        open={cancelOpen}
        title={`Cancel ${v.number}?`}
        description="The voucher stays on record but stops counting in balances. This can’t be undone."
        confirmLabel="Cancel voucher"
        confirmColor="error"
        busy={cancel.isPending}
        onConfirm={confirmCancel}
        onClose={() => {
          setCancelOpen(false);
          setCancelError('');
        }}
      >
        <TextField
          autoFocus
          fullWidth
          size="small"
          label="Reason"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setCancelError('');
          }}
          error={Boolean(cancelError)}
          helperText={cancelError || ' '}
          sx={{ mt: 2 }}
        />
      </ConfirmDialog>

      {connect ? (
        <ConnectJournalDialog
          open
          payment={v}
          master={master}
          vouchers={all}
          saving={update.isPending}
          error={connect.error}
          onSave={async (form) => {
            try {
              await update.mutateAsync({ id: v.id, form, actor: user?.name || 'You' });
              setConnect(null);
            } catch (err) {
              setConnect({ error: Object.values(err.errors || {}).join(' ') || err.message });
            }
          }}
          onClose={() => setConnect(null)}
        />
      ) : null}
    </Box>
  );
}
