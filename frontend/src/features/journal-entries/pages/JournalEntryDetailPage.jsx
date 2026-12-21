import { useState } from 'react';
import { Alert, Box, Button, Card, GlobalStyles, Grid, Link, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AddIcon from '@mui/icons-material/Add';
import BlockIcon from '@mui/icons-material/Block';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../core/auth/index.js';
import { ConfirmDialog, ErrorState, LoadingState, PageHeader, StatusChip } from '../../../shared/components/index.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { formatDate, formatDateTime } from '../../../lib/format/date.js';
import { BOOK, BOOK_TONE } from '../../../shared/constants/book.js';
import { BUDGET_TYPE, BUDGET_TYPE_TONE } from '../../budget/constants.js';
import { useOutflowRow } from '../../outflow-budget/hooks/useOutflow.js';
import { PAYEE_CATEGORIES } from '../../debit-notes/constants.js';
import { useDebitNotes } from '../../debit-notes/hooks/useDebitNotes.js';
import { debitTotalsByLine } from '../../debit-notes/lib/debitTotals.js';
import { mappedJournalCodes } from '../../debit-notes/lib/journalMapping.js';
import { Fact, MONEY_SX, Panel } from '../../credit-notes/components/NoteLayout.jsx';
import { JOURNAL_STATUS_LABEL, JOURNAL_STATUS_TONE } from '../constants.js';
import { useCancelJournalEntry, useJournalEntries, useJournalEntry, useJournalNoteLinks } from '../hooks/useJournalEntries.js';
import { JOURNAL_STATUS } from '../lib/journalStore.js';

const payeeCategoryLabel = (code) => PAYEE_CATEGORIES.find((c) => c.value === code)?.label || '';
const tallyLabel = (e) => [e.tallyVoucherType, e.tallyVoucherNo].filter(Boolean).join(' ');
const fileSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`);
const money = (v) => (v < 0 ? `−${formatInrExact(-v)}` : formatInrExact(v));
const CAPS_SX = { textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 10.5, fontWeight: 600, color: 'text.secondary' };
const MUTED = (text) => (
  <Typography variant="body2" color="text.disabled">
    {text}
  </Typography>
);

/** On print, hide the app chrome and show only the formatted journal voucher. */
const PRINT_STYLES = {
  '.je-print': { display: 'none' },
  '@media print': {
    'body *': { visibility: 'hidden' },
    '.je-print, .je-print *': { visibility: 'visible' },
    '.je-print': {
      display: 'block',
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100%',
      padding: '24px',
      background: '#fff',
      color: '#000',
    },
  },
};

/** Headline card: the amount, status, book and line, with the key facts underneath. */
function EntryHero({ entry, line, noteCode }) {
  const cancelled = entry.status === JOURNAL_STATUS.CANCELLED;
  const lineText = line?.line || entry.lineDescription;
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', borderColor: cancelled ? 'warning.main' : 'divider' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2.5}
        justifyContent="space-between"
        sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: cancelled ? 'var(--warn-bg)' : 'var(--card2)', borderBottom: '1px solid', borderColor: 'divider' }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={CAPS_SX}>{cancelled ? 'Amount · cancelled' : 'Journal amount'}</Typography>
          <Typography
            sx={{
              ...MONEY_SX,
              fontSize: { xs: 32, sm: 40 },
              fontWeight: 800,
              lineHeight: 1.1,
              mt: 0.5,
              color: cancelled ? 'text.disabled' : 'text.primary',
              textDecoration: cancelled ? 'line-through' : 'none',
            }}
          >
            {formatInrExact(entry.amount)}
          </Typography>
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 1.25, flexWrap: 'wrap' }}>
            <StatusChip label={JOURNAL_STATUS_LABEL[entry.status] || entry.status} tone={JOURNAL_STATUS_TONE[entry.status]} />
            {entry.book ? <StatusChip label={BOOK[entry.book] ? `${entry.book} · ${BOOK[entry.book]}` : entry.book} tone={BOOK_TONE[entry.book]} /> : null}
            {entry.overBudgetReason ? <StatusChip label="Over budget" tone="warning" /> : null}
            {noteCode ? <StatusChip label={`On ${noteCode}`} tone="info" /> : null}
          </Stack>
        </Box>
        <Box sx={{ minWidth: 0, maxWidth: { sm: 360 }, textAlign: { sm: 'right' } }}>
          <Typography sx={CAPS_SX}>Recorded against</Typography>
          <Typography sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 14, mt: 0.5, overflowWrap: 'anywhere' }}>
            {entry.outflowLineId || '—'}
          </Typography>
          {lineText ? (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {lineText}
            </Typography>
          ) : null}
          {entry.outflowLineId ? (
            <Button
              size="small"
              component={RouterLink}
              to={`/outflow-budget/${entry.outflowLineId}`}
              endIcon={<OpenInNewIcon sx={{ fontSize: 15 }} />}
              sx={{ mt: 0.5, mr: { sm: -1 } }}
            >
              Open line
            </Button>
          ) : null}
        </Box>
      </Stack>
      <Box
        sx={{
          p: { xs: 2.5, sm: 3 },
          py: { xs: 2, sm: 2.25 },
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 2.5,
        }}
      >
        <Fact label="Entry date">{formatDate(entry.date)}</Fact>
        <Fact label="Payee">{entry.payee?.name || '—'}</Fact>
        <Fact label="Fund">{entry.fundProfile?.name || 'Not charged to a fund'}</Fact>
        <Fact label="Tally voucher">{entry.tallyVoucherNo ? tallyLabel(entry) : 'Not in Tally yet'}</Fact>
      </Box>
    </Card>
  );
}

/**
 * How the outflow line stands, worked out the same way as the form: budget, less what's paid,
 * on debit notes, and posted journal entries no debit note has picked up yet.
 */
function budgetEffect({ entry, line, debitNotes, journals, noteCode }) {
  if (!line || !debitNotes) return null;
  const budget = Number(line.expectedAmount) || 0;
  const paid = Number(line.actualAmount) || 0;
  const onNotes = debitTotalsByLine(debitNotes)[line.id] || 0;
  // Entries already on a debit note are counted in `onNotes`, so only waiting ones are added here.
  const mapped = mappedJournalCodes(debitNotes);
  const others = (journals || []).filter((e) => e.status === JOURNAL_STATUS.POSTED && e.outflowLineId === line.id && !mapped.has(e.id) && e.id !== entry.id);
  const othersTotal = others.reduce((sum, e) => sum + e.amount, 0);
  const counted = entry.status === JOURNAL_STATUS.POSTED && !noteCode;
  const thisEntry = counted ? entry.amount : 0;
  const before = budget - paid - onNotes - othersTotal;
  const after = before - thisEntry;
  return { budget, paid, onNotes, others: othersTotal, otherCount: others.length, thisEntry, counted, before, after };
}

const SEGMENTS = [
  { key: 'paid', label: 'Paid', color: 'text.secondary' },
  { key: 'onNotes', label: 'On debit notes', color: 'info.main' },
  { key: 'others', label: 'Other entries waiting', color: 'warning.light' },
  { key: 'thisEntry', label: 'This entry', color: 'primary.main' },
];

/** The line's budget as a stacked bar, with this entry highlighted, and what's left after it. */
function BudgetEffectPanel({ entry, line, effect, noteCode, loading }) {
  const cancelled = entry.status === JOURNAL_STATUS.CANCELLED;
  const over = effect ? effect.after < 0 : false;
  const used = effect ? effect.paid + effect.onNotes + effect.others + effect.thisEntry : 0;
  const scale = effect ? Math.max(effect.budget, used) || 1 : 1;
  return (
    <Panel
      icon={AccountBalanceWalletOutlinedIcon}
      title="Effect on the budget line"
      tone={over ? 'error' : 'success'}
      action={line && BUDGET_TYPE[line.budgetType] ? <StatusChip label={BUDGET_TYPE[line.budgetType]} tone={BUDGET_TYPE_TONE[line.budgetType]} /> : null}
    >
      {line ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {[line.budgetName, line.scope].filter(Boolean).join(' · ')} · Q{line.quarter}
        </Typography>
      ) : null}
      {!effect ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
          {loading ? 'Working out the line’s budget…' : 'This outflow line could not be loaded; it may have been removed.'}
        </Typography>
      ) : (
        <>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1, ...MONEY_SX }}>
            <Typography variant="body2" color="text.secondary">
              Taken{' '}
              <Box component="span" sx={{ fontWeight: 700, color: over ? 'error.main' : 'text.primary' }}>
                {formatInrExact(used)}
              </Box>
              {effect.budget > 0 ? ` · ${Math.round((used / effect.budget) * 100)}%` : ''}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Budget{' '}
              <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                {formatInrExact(effect.budget)}
              </Box>
            </Typography>
          </Stack>
          {/* Stacked bar: each part of the budget that's taken, scaled to the budget (or to the total when over). */}
          <Box sx={{ position: 'relative', mb: 2 }}>
            <Stack direction="row" sx={{ height: 12, borderRadius: 6, overflow: 'hidden', bgcolor: 'var(--line2)' }}>
              {SEGMENTS.map((s) =>
                effect[s.key] > 0 ? (
                  <Tooltip key={s.key} title={`${s.label}: ${formatInrExact(effect[s.key])}`}>
                    <Box
                      sx={{
                        width: `${(effect[s.key] / scale) * 100}%`,
                        bgcolor: s.key === 'thisEntry' && over ? 'error.main' : s.color,
                        opacity: s.key === 'paid' ? 0.55 : 1,
                        borderRight: '2px solid',
                        borderColor: 'background.paper',
                      }}
                    />
                  </Tooltip>
                ) : null,
              )}
            </Stack>
            {used > effect.budget && effect.budget > 0 ? (
              <Box
                title="Budget"
                sx={{
                  position: 'absolute',
                  top: -4,
                  bottom: -4,
                  left: `${(effect.budget / scale) * 100}%`,
                  width: 2,
                  bgcolor: 'text.primary',
                  borderRadius: 1,
                }}
              />
            ) : null}
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 1.5, ...MONEY_SX }}>
            {SEGMENTS.map((s) => (
              <Box key={s.key} sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Box
                    sx={{
                      width: 9,
                      height: 9,
                      flexShrink: 0,
                      borderRadius: '2px',
                      bgcolor: s.key === 'thisEntry' && over ? 'error.main' : s.color,
                      opacity: s.key === 'paid' ? 0.55 : 1,
                    }}
                  />
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {s.label}
                    {s.key === 'others' && effect.otherCount ? ` (${effect.otherCount})` : ''}
                  </Typography>
                </Stack>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: s.key === 'thisEntry' ? 800 : 600, pl: 2, color: s.key === 'thisEntry' && over ? 'error.main' : 'text.primary' }}
                >
                  {s.key === 'thisEntry' && !effect.counted ? (noteCode ? 'In debit note' : 'Not counted') : formatInrExact(effect[s.key])}
                </Typography>
              </Box>
            ))}
          </Box>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{
              mt: 2,
              px: 2,
              py: 1.5,
              borderRadius: 2,
              border: '1px solid',
              borderColor: over ? 'error.main' : 'divider',
              bgcolor: over ? 'var(--err-bg)' : 'var(--ok-bg)',
              ...MONEY_SX,
            }}
          >
            <Box>
              <Typography sx={CAPS_SX}>{effect.counted ? 'Left on the line after this entry' : 'Left on the line'}</Typography>
              {effect.counted ? (
                <Typography variant="caption" color="text.secondary">
                  {money(effect.before)} before this entry
                </Typography>
              ) : null}
            </Box>
            <Typography sx={{ fontSize: 22, fontWeight: 800, color: over ? 'error.main' : 'success.main' }}>{money(effect.after)}</Typography>
          </Stack>
          {cancelled ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Cancelled, so this entry isn&apos;t counted against the line.
            </Typography>
          ) : null}
        </>
      )}
      {entry.overBudgetReason ? (
        <Stack
          direction="row"
          spacing={1.25}
          alignItems="flex-start"
          sx={{ mt: 2, px: 2, py: 1.5, borderRadius: 2, bgcolor: 'var(--warn-bg)', border: '1px solid', borderColor: 'warning.main' }}
        >
          <WarningAmberIcon sx={{ fontSize: 20, color: 'warning.main', mt: 0.1 }} />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 700, color: 'warning.main' }}>
              Over budget · {entry.overBudgetReason.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              The debit note raised from this entry carries this reason.
            </Typography>
          </Box>
        </Stack>
      ) : null}
    </Panel>
  );
}

/** A numbered block inside the details card, matching the form's 01 / 02 / 03 / 04 sections. */
function DetailBlock({ number, icon: Icon, title, action = null, last = false, children }) {
  return (
    <Box sx={{ px: { xs: 2.25, sm: 2.75 }, py: 2.25, borderBottom: last ? 'none' : '1px solid', borderColor: 'divider' }}>
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.75 }}>
        <Box
          sx={{
            width: 28,
            height: 28,
            flexShrink: 0,
            borderRadius: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'var(--ok-bg)',
            color: 'success.main',
          }}
        >
          <Icon sx={{ fontSize: 16 }} />
        </Box>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'success.main', letterSpacing: '0.06em' }}>
          {number}
        </Typography>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2, pl: { sm: 4.75 } }}>{children}</Box>
    </Box>
  );
}

/** A value that may wrap (names, descriptions), in place of Fact's single line. */
const Wrap = ({ children, sub, mono = false }) => (
  <Box sx={{ minWidth: 0 }}>
    <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere', ...(mono ? { fontFamily: 'monospace' } : {}) }}>
      {children}
    </Typography>
    {sub ? (
      <Typography variant="caption" color="text.secondary">
        {sub}
      </Typography>
    ) : null}
  </Box>
);

/** Right-hand card: where the entry stands with debit notes, and the next step. */
function StandingCard({ entry, noteCode }) {
  const cancelled = entry.status === JOURNAL_STATUS.CANCELLED;
  const state = cancelled
    ? { icon: BlockIcon, tone: 'warning.main', bg: 'var(--warn-bg)', title: 'Cancelled', text: entry.cancelReason || 'No reason given.' }
    : noteCode
      ? {
          icon: CheckCircleOutlineIcon,
          tone: 'info.main',
          bg: 'var(--info-bg)',
          title: `On debit note ${noteCode}`,
          text: 'Picked up by a debit note, so it can’t be edited.',
        }
      : {
          icon: HourglassEmptyIcon,
          tone: 'warning.main',
          bg: 'var(--warn-bg)',
          title: 'Waiting for a debit note',
          text: 'Posted. Raise a debit note to settle it against the line.',
        };
  const Icon = state.icon;
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Stack direction="row" spacing={1.5} sx={{ p: 2.25, bgcolor: state.bg }}>
        <Icon sx={{ color: state.tone, fontSize: 22, mt: 0.2 }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {state.title}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {state.text}
          </Typography>
          {cancelled ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {entry.cancelledBy || '—'} · {entry.cancelledAt ? formatDateTime(entry.cancelledAt) : ''}
            </Typography>
          ) : null}
        </Box>
      </Stack>
      {!cancelled ? (
        <Box sx={{ p: 2 }}>
          {noteCode ? (
            <Button fullWidth variant="outlined" component={RouterLink} to={`/debit-notes/${noteCode}`} endIcon={<OpenInNewIcon />}>
              Open {noteCode}
            </Button>
          ) : (
            <Button fullWidth variant="outlined" component={RouterLink} to="/debit-notes/new" startIcon={<AddIcon />}>
              Raise debit note
            </Button>
          )}
        </Box>
      ) : null}
    </Card>
  );
}

/** The bill / receipt as a card: icon, name, size, and open / download; images also get a preview. */
function AttachmentCard({ attachment }) {
  const isImage = /^image\//.test(attachment.type || '') || /\.(png|jpe?g)$/i.test(attachment.name);
  const Icon = isImage ? ImageOutlinedIcon : PictureAsPdfOutlinedIcon;
  return (
    <Box
      sx={{
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'divider',
        overflow: 'hidden',
        maxWidth: 520,
      }}
    >
      {isImage && attachment.dataUrl ? (
        <Box
          component="img"
          src={attachment.dataUrl}
          alt={attachment.name}
          sx={{
            display: 'block',
            width: '100%',
            maxHeight: 150,
            objectFit: 'contain',
            bgcolor: 'var(--card2)',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        />
      ) : null}
      <Stack direction="row" alignItems="center" useFlexGap sx={{ px: 1.75, py: 1.25, gap: 1.5, flexWrap: 'wrap' }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'var(--err-bg)',
            color: 'error.main',
          }}
        >
          <Icon fontSize="small" />
        </Box>
        <Box sx={{ flex: 1, minWidth: 140 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
            {attachment.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {fileSize(attachment.size)}
          </Typography>
        </Box>
        {attachment.dataUrl ? (
          <Stack direction="row" spacing={1}>
            <Button size="small" startIcon={<OpenInNewIcon />} href={attachment.dataUrl} target="_blank" rel="noopener noreferrer">
              Open
            </Button>
            <Button size="small" variant="outlined" startIcon={<FileDownloadOutlinedIcon />} href={attachment.dataUrl} download={attachment.name}>
              Download
            </Button>
          </Stack>
        ) : (
          <Typography variant="caption" color="text.secondary">
            File not stored
          </Typography>
        )}
      </Stack>
    </Box>
  );
}

const DOT_COLOR = { success: 'success.main', warning: 'warning.main', info: 'info.main' };

/** Recorded, edited and cancelled (when they happened), as a vertical timeline. */
function Timeline({ entry }) {
  const events = [
    {
      key: 'recorded',
      label: 'Recorded',
      tone: 'success',
      by: entry.createdBy,
      at: entry.createdAt,
      detail: formatInrExact(entry.amount),
    },
  ];
  if (entry.updatedAt) {
    events.push({ key: 'edited', label: 'Edited', tone: 'info', by: entry.updatedBy, at: entry.updatedAt, detail: 'Details changed' });
  }
  if (entry.status === JOURNAL_STATUS.CANCELLED) {
    events.push({
      key: 'cancelled',
      label: 'Cancelled',
      tone: 'warning',
      by: entry.cancelledBy,
      at: entry.cancelledAt,
      detail: entry.cancelReason,
    });
  }
  return (
    <Box sx={{ mt: 1.5 }}>
      {events.map((e, i) => (
        <Stack key={e.key} direction="row" spacing={1.75}>
          <Stack alignItems="center" sx={{ pt: 0.5 }}>
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: DOT_COLOR[e.tone],
              }}
            />
            {i < events.length - 1 ? <Box sx={{ flex: 1, width: 2, bgcolor: 'divider', my: 0.5 }} /> : null}
          </Stack>
          <Box sx={{ pb: i < events.length - 1 ? 2 : 0, minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <StatusChip label={e.label} tone={e.tone} />
              <Typography variant="caption" color="text.secondary">
                {e.at ? formatDateTime(e.at) : ''}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {e.by || '—'}
              {e.detail ? (
                <Box component="span" sx={{ color: 'text.secondary', ...MONEY_SX }}>
                  {' '}
                  · {e.detail}
                </Box>
              ) : null}
            </Typography>
          </Box>
        </Stack>
      ))}
    </Box>
  );
}

/** Plain, printer-friendly journal voucher — same order as the form. */
function PrintableEntry({ entry, line, organisation }) {
  const cell = {
    border: '1px solid #999',
    padding: '6px 10px',
    fontSize: 12,
    textAlign: 'left',
  };
  const row = (label, value) => (
    <tr>
      <th style={{ ...cell, width: 180 }}>{label}</th>
      <td style={cell}>{value || '—'}</td>
    </tr>
  );
  return (
    <Box className="je-print" sx={{ fontFamily: 'Arial, sans-serif' }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          borderBottom: '2px solid #000',
          pb: 1,
          mb: 2,
        }}
      >
        <Box>
          <Box sx={{ fontSize: 18, fontWeight: 700 }}>{organisation || 'Organisation'}</Box>
          <Box sx={{ fontSize: 11 }}>Outflow budget journal</Box>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Box sx={{ fontSize: 20, fontWeight: 700, letterSpacing: 2 }}>JOURNAL VOUCHER</Box>
          <Box sx={{ fontSize: 12 }}>No. {entry.id}</Box>
          <Box sx={{ fontSize: 12 }}>Date {formatDate(entry.date)}</Box>
          {entry.status === JOURNAL_STATUS.CANCELLED ? <Box sx={{ fontSize: 12, fontWeight: 700 }}>CANCELLED</Box> : null}
        </Box>
      </Box>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 16 }}>
        <tbody>
          {row('Book', entry.book ? `${entry.book} · ${BOOK[entry.book] || ''}` : '')}
          {row('Outflow line', `${entry.outflowLineId || '—'} — ${line?.line || entry.lineDescription || '—'}`)}
          {row('Budget', line ? `${line.budgetName} · ${line.scope}` : '')}
          {row('Donor', entry.donor?.name)}
          {row('Fund profile', entry.fundProfile?.name)}
          {row('Payee', entry.payee ? `${entry.payee.name}${entry.payeeCategory ? ` (${payeeCategoryLabel(entry.payeeCategory)})` : ''}` : '')}
          {row('Group', entry.group?.name)}
          {row('Tally voucher', tallyLabel(entry))}
          {row('Remarks', entry.remarks)}
          {row('Attachment', entry.attachment?.name)}
          <tr>
            <th style={{ ...cell, fontSize: 14 }}>Amount</th>
            <td style={{ ...cell, fontSize: 14, fontWeight: 700 }}>{formatInrExact(entry.amount)}</td>
          </tr>
        </tbody>
      </table>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          mt: 8,
          fontSize: 12,
        }}
      >
        <Box sx={{ borderTop: '1px solid #000', pt: 0.5, width: 200 }}>Prepared by: {entry.createdBy || ''}</Box>
        <Box sx={{ borderTop: '1px solid #000', pt: 0.5, width: 200 }}>Approved by</Box>
      </Box>
    </Box>
  );
}
/** One journal entry — /journal-entries/:id. */
export function JournalEntryDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const entryQuery = useJournalEntry(id);
  const lineQuery = useOutflowRow(entryQuery.data?.outflowLineId || undefined);
  const debitNotesQuery = useDebitNotes();
  const journalQuery = useJournalEntries();
  const cancel = useCancelJournalEntry();
  const [justPosted, setJustPosted] = useState(Boolean(location.state?.justPosted));
  const [justEdited, setJustEdited] = useState(Boolean(location.state?.justEdited));
  const { links } = useJournalNoteLinks();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const back = (
    <Button startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 2, color: 'text.secondary' }} onClick={() => navigate('/journal-entries')}>
      Journal Entries
    </Button>
  );

  if (entryQuery.isPending) return <LoadingState label="Loading journal entry…" />;
  if (entryQuery.isError) {
    return (
      <>
        {back}
        <ErrorState error={entryQuery.error} onRetry={entryQuery.refetch} />
      </>
    );
  }

  const entry = entryQuery.data;
  const line = lineQuery.data || null;
  const cancelled = entry.status === JOURNAL_STATUS.CANCELLED;
  // On a debit note already → not editable (the issued note would no longer match).
  const noteCode = links.get(entry.id) || null;
  const effect = budgetEffect({ entry, line, debitNotes: debitNotesQuery.data, journals: journalQuery.data, noteCode });
  const effectLoading = (Boolean(entry.outflowLineId) && lineQuery.isPending) || debitNotesQuery.isPending;
  const handleCancel = () =>
    cancel.mutate(
      { code: entry.id, reason: cancelReason, actor: user?.name || 'You' },
      {
        onSuccess: () => {
          setCancelOpen(false);
          setJustPosted(false);
        },
      },
    );

  return (
    <Box sx={{ maxWidth: 1400 }}>
      <GlobalStyles styles={PRINT_STYLES} />
      {back}

      <PageHeader
        eyebrow="Journal entry"
        title={entry.id}
        subtitle={`Recorded by ${entry.createdBy || '—'} on ${formatDateTime(entry.createdAt)}${entry.updatedAt ? ` · edited ${formatDateTime(entry.updatedAt)}` : ''}`}
        actions={
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>
              Print
            </Button>
            {!cancelled ? (
              <Button variant="outlined" color="warning" startIcon={<BlockIcon />} onClick={() => setCancelOpen(true)}>
                Cancel entry
              </Button>
            ) : null}
            {!cancelled ? (
              <Tooltip title={noteCode ? `On debit note ${noteCode} — it can't be edited` : ''}>
                <span>
                  <Button
                    variant="contained"
                    startIcon={<EditOutlinedIcon />}
                    disabled={Boolean(noteCode)}
                    onClick={() => navigate(`/journal-entries/${entry.id}/edit`)}
                  >
                    Edit
                  </Button>
                </span>
              </Tooltip>
            ) : null}
          </Stack>
        }
      />

      {justPosted ? (
        <Alert severity="success" onClose={() => setJustPosted(false)} sx={{ mb: 3 }}>
          {entry.id} saved — {formatInrExact(entry.amount)} against {entry.outflowLineId}
          {entry.fundProfile ? `, charged to ${entry.fundProfile.name}` : ''}.
        </Alert>
      ) : null}
      {justEdited ? (
        <Alert severity="success" onClose={() => setJustEdited(false)} sx={{ mb: 3 }}>
          Changes to {entry.id} saved.
        </Alert>
      ) : null}
      {cancelled ? (
        <Alert severity="warning" sx={{ mb: 3 }}>
          This entry was cancelled by {entry.cancelledBy || '—'} on {formatDateTime(entry.cancelledAt)}
          {entry.cancelReason ? ` — ${entry.cancelReason}` : ''}. It stays on record but is left out of the totals.
        </Alert>
      ) : null}

      <Grid container spacing={3} alignItems="flex-start">
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={3}>
            <EntryHero entry={entry} line={line} noteCode={noteCode} />
            <BudgetEffectPanel entry={entry} line={line} effect={effect} noteCode={noteCode} loading={effectLoading} />

            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <DetailBlock number="01" icon={AccountBalanceWalletOutlinedIcon} title="Outflow line">
                <Fact label="Line">
                  <Wrap mono sub={line?.line || entry.lineDescription}>
                    {line ? `${line.budgetCode} · ${line.lineCode} · Q${line.quarter}` : entry.outflowLineId || '—'}
                  </Wrap>
                </Fact>
                <Fact label="Budget">{line ? <Wrap sub={line.scope}>{line.budgetName || '—'}</Wrap> : MUTED(lineQuery.isPending ? 'Loading…' : '—')}</Fact>
              </DetailBlock>
              <DetailBlock number="02" icon={PersonOutlineIcon} title="Payee & group">
                <Fact label="Payee">
                  <Wrap sub={payeeCategoryLabel(entry.payeeCategory)}>{entry.payee?.name || '—'}</Wrap>
                </Fact>
                <Fact label="Group">{entry.group?.name || MUTED('—')}</Fact>
              </DetailBlock>
              <DetailBlock
                number="03"
                icon={VolunteerActivismOutlinedIcon}
                title="Donor & fund"
                action={
                  entry.fundProfile?.id != null ? (
                    <Button size="small" component={RouterLink} to={`/funding/${entry.fundProfile.id}`}>
                      Open fund
                    </Button>
                  ) : null
                }
              >
                <Fact label="Donor">{entry.donor?.name ? <Wrap>{entry.donor.name}</Wrap> : MUTED('No donor')}</Fact>
                <Fact label="Fund profile">
                  {entry.fundProfile?.name ? (
                    entry.fundProfile.id != null ? (
                      <Link component={RouterLink} to={`/funding/${entry.fundProfile.id}`} underline="hover" variant="body2" sx={{ fontWeight: 600 }}>
                        {entry.fundProfile.name}
                      </Link>
                    ) : (
                      <Wrap>{entry.fundProfile.name}</Wrap>
                    )
                  ) : (
                    MUTED('Not charged to a fund')
                  )}
                </Fact>
              </DetailBlock>
              <DetailBlock number="04" icon={DescriptionOutlinedIcon} title="Tally, remarks & attachment" last>
                <Fact label="Tally voucher">
                  {entry.tallyVoucherNo ? (
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <ReceiptLongOutlinedIcon sx={{ fontSize: 17, color: 'text.secondary' }} />
                      <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                        {tallyLabel(entry)}
                      </Typography>
                    </Stack>
                  ) : (
                    MUTED('Not in Tally yet')
                  )}
                </Fact>
                <Fact label="Remarks">
                  {entry.remarks ? (
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      {entry.remarks}
                    </Typography>
                  ) : (
                    MUTED('No remarks')
                  )}
                </Fact>
                <Box sx={{ gridColumn: '1 / -1' }}>
                  <Fact label="Bill / receipt">{entry.attachment ? <AttachmentCard attachment={entry.attachment} /> : MUTED('Nothing attached')}</Fact>
                </Box>
              </DetailBlock>
            </Card>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }} sx={{ position: { md: 'sticky' }, top: { md: 16 } }}>
          <Stack spacing={3}>
            <StandingCard entry={entry} noteCode={noteCode} />
            <Panel icon={HistoryOutlinedIcon} title="History">
              <Timeline entry={entry} />
            </Panel>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 0.5 }}>
              Saved in this browser only. It does not change Spent, fund balances, reports or Tally.
            </Typography>
          </Stack>
        </Grid>
      </Grid>

      <PrintableEntry entry={entry} line={line} organisation={user?.organisationName} />

      <ConfirmDialog
        open={cancelOpen}
        title={`Cancel ${entry.id}?`}
        description="The entry stays on record, marked Cancelled, and is left out of the totals. This cannot be undone."
        confirmLabel="Cancel entry"
        confirmColor="warning"
        busy={cancel.isPending}
        onConfirm={handleCancel}
        onClose={() => setCancelOpen(false)}
      >
        <TextField fullWidth label="Reason (optional)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} sx={{ mt: 2 }} />
        {cancel.isError ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {cancel.error?.message}
          </Alert>
        ) : null}
      </ConfirmDialog>
    </Box>
  );
}
