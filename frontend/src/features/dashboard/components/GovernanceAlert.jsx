import { Box, Button, ButtonBase, Stack, Tooltip, Typography } from '@mui/material';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';

const SHOWN = 2;
const RULE = "An active agreement can't sit on an inactive donor — terminate the agreement or reactivate the donor.";

/**
 * One slim line: agreements still active on a donor that has been made inactive — a rule
 * break the finance team should fix (terminate the agreement, or reactivate the donor).
 */
export function GovernanceAlert({ grants, onOpenGrant, onViewAll }) {
  if (!grants.length) return null;
  const many = grants.length > 1;
  const shown = grants.slice(0, SHOWN);
  const more = grants.length - shown.length;

  return (
    <Box
      role="alert"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 1,
        px: 1.75,
        py: 1,
        borderRadius: 2.5,
        border: '1px solid',
        borderColor: (t) => (t.palette.mode === 'dark' ? 'rgba(244,67,54,0.35)' : 'rgba(211,47,47,0.25)'),
        bgcolor: (t) => (t.palette.mode === 'dark' ? 'rgba(244,67,54,0.08)' : 'rgba(211,47,47,0.045)'),
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
        <ErrorOutlineRoundedIcon sx={{ fontSize: 20, color: 'error.main', flexShrink: 0 }} />
        <Tooltip title={RULE} arrow>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {grants.length} active agreement{many ? 's' : ''} on an inactive donor
          </Typography>
        </Tooltip>
      </Stack>

      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center', flex: { xs: '1 1 100%', sm: '1 1 auto' }, minWidth: 0 }}>
        {shown.map((g) => (
          <ButtonBase
            key={g.id}
            onClick={() => onOpenGrant(g)}
            title={`Open ${g.profileCode || 'agreement'}`}
            sx={{
              borderRadius: 1.5,
              border: '1px solid var(--line)',
              bgcolor: 'var(--card)',
              pl: 1,
              pr: 0.5,
              py: 0.25,
              gap: 0.75,
              whiteSpace: 'nowrap',
              '&:hover': { borderColor: 'error.light' },
            }}
          >
            <Box component="code" sx={{ fontSize: 11.5, fontWeight: 700 }}>
              {g.profileCode || '—'}
            </Box>
            <Typography variant="caption" color="text.secondary">
              {g.donorName || 'Unknown donor'}
            </Typography>
            <ChevronRightRoundedIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
          </ButtonBase>
        ))}
        {more > 0 ? (
          <Typography variant="caption" color="text.secondary">
            +{more} more
          </Typography>
        ) : null}
      </Stack>

      <Button size="small" color="error" onClick={onViewAll} sx={{ whiteSpace: 'nowrap', fontWeight: 600, ml: 'auto' }}>
        Review{many ? ` all ${grants.length}` : ''}
      </Button>
    </Box>
  );
}
