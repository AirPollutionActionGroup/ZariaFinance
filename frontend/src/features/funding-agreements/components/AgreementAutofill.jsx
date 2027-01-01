import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Card, LinearProgress, Link, Stack, Typography } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { StatusChip } from '../../../shared/components/index.js';
import { MAX_DOC_BYTES } from '../../../lib/format.ts';
import { fundingService } from '../services/fundingService.js';
import { planAutofill } from '../lib/agreementAutofill.js';

const ACCEPT = '.pdf,.jpg,.jpeg,.png';

/** One value from the document: what it is, where it was read, and why it may need a closer look. */
function ResultRow({ item, fileUrl, onUse }) {
  const look = item.inferred ? 'Worked out' : item.warning ? 'Check' : null;
  return (
    <Box component="li" sx={{ py: 1, borderTop: '1px solid var(--line)' }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary" sx={{ minWidth: 130 }}>
          {item.label}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, flex: '1 1 180px', minWidth: 0, overflowWrap: 'anywhere' }}>
          {item.display}
        </Typography>
        {look ? <StatusChip label={look} tone="warning" /> : null}
        {item.page ? (
          <Link href={`${fileUrl}#page=${item.page}`} target="_blank" rel="noopener" variant="body2">
            Page {item.page}
          </Link>
        ) : null}
        {onUse ? (
          <Button size="small" variant="outlined" onClick={onUse}>
            Use this
          </Button>
        ) : null}
      </Stack>
      {item.current ? (
        <Typography variant="caption" component="div" color="text.secondary">
          The form has: {item.current}
        </Typography>
      ) : null}
      {item.warning ? (
        <Typography variant="caption" component="div" sx={{ color: 'var(--warn)' }}>
          {item.warning}
        </Typography>
      ) : null}
      {item.quote ? (
        <Typography variant="caption" component="div" color="text.secondary" sx={{ fontStyle: 'italic', overflowWrap: 'anywhere' }}>
          “{item.quote}”
        </Typography>
      ) : null}
    </Box>
  );
}

function ResultList({ title, items, fileUrl, onUse }) {
  if (!items.length) return null;
  return (
    <Box>
      <Typography variant="subtitle2">{title}</Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 0.5 }}>
        {items.map((item) => (
          <ResultRow key={item.label} item={item} fileUrl={fileUrl} onUse={onUse ? () => onUse(item) : undefined} />
        ))}
      </Box>
    </Box>
  );
}

/** What was filled, what needs a decision, and what is still to be entered by hand. */
export function AutofillResult({ plan, fileUrl, onUse }) {
  const nothing = !plan.filled.length && !plan.conflicts.length && !plan.unchanged.length;
  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <Alert severity={nothing ? 'warning' : 'info'}>
        {nothing
          ? 'Nothing could be read for this form. Fill it in by hand.'
          : 'Check every value against the document before you save. Nothing is saved yet.'}
      </Alert>
      <ResultList title="Different from the form" items={plan.conflicts} fileUrl={fileUrl} onUse={onUse} />
      <ResultList title="Filled in" items={plan.filled} fileUrl={fileUrl} />
      <ResultList title="Already the same" items={plan.unchanged} fileUrl={fileUrl} />
      {plan.missing.length ? (
        <Typography variant="body2">
          <strong>Not found, enter by hand:</strong> {plan.missing.join(', ')}
        </Typography>
      ) : null}
      {plan.notes.map((note) => (
        <Alert key={note} severity="warning">
          {note}
        </Alert>
      ))}
    </Stack>
  );
}

/**
 * "Auto-fill from document": reads an agreement on the server and fills the
 * form's empty fields. Values that differ from what the form already holds
 * wait for "Use this".
 *
 * `formContext()` gives the form as it is when the reading finishes:
 * { values, isEdit, modeTouched }. `onApply(sets)` writes { field path: value }.
 */
export function AgreementAutofill({ donors, formContext, onApply }) {
  const [reading, setReading] = useState(null); // file name while reading
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { plan, fileUrl, fileName }
  const request = useRef(null);
  // The latest form and callbacks: the user may keep typing while a document is read.
  const latest = useRef({ donors, formContext, onApply });
  useEffect(() => {
    latest.current = { donors, formContext, onApply };
  });

  useEffect(() => () => request.current?.abort(), []);
  const fileUrl = result?.fileUrl;
  useEffect(() => () => fileUrl && URL.revokeObjectURL(fileUrl), [fileUrl]);

  const read = async (file) => {
    request.current?.abort();
    setError(null);
    setResult(null);
    if (file.size > MAX_DOC_BYTES) {
      setReading(null);
      setError('File is larger than 25 MB.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setReading(file.name);
    try {
      const extraction = await fundingService.extract(file, controller.signal);
      if (controller.signal.aborted) return;
      const form = latest.current;
      const plan = planAutofill(extraction, { ...form.formContext(), donors: form.donors, fileName: file.name });
      for (const item of plan.filled) form.onApply(item.sets);
      setResult({ plan, fileUrl: URL.createObjectURL(file), fileName: file.name });
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (request.current === controller) setReading(null);
    }
  };

  const cancel = () => {
    request.current?.abort();
    setReading(null);
  };

  const use = (item) => {
    onApply(item.sets);
    setResult((r) => ({
      ...r,
      plan: {
        ...r.plan,
        conflicts: r.plan.conflicts.filter((c) => c !== item),
        filled: [...r.plan.filled, { ...item, current: null }],
      },
    }));
  };

  return (
    <Card sx={{ p: { xs: 2, md: 3 } }}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }}>Auto-fill from document</Typography>
          <Typography variant="body2" color="text.secondary">
            {result
              ? `Read from ${result.fileName}`
              : 'Choose the agreement or grant letter to fill in what it says. PDF, JPG or PNG, up to 25 MB.'}
          </Typography>
        </Box>
        {reading ? (
          <Button color="inherit" onClick={cancel}>
            Cancel
          </Button>
        ) : (
          <Button component="label" variant="outlined" startIcon={<UploadFileIcon />}>
            {result ? 'Read another file' : 'Choose file'}
            <input
              type="file"
              hidden
              accept={ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // so the same file can be chosen again
                if (file) read(file);
              }}
            />
          </Button>
        )}
      </Stack>
      {reading ? (
        <Box sx={{ mt: 2 }} role="status">
          <LinearProgress aria-label="Reading the document" />
          <Typography variant="caption" color="text.secondary">
            Reading {reading}… A long scan can take a minute. You can keep filling in the form.
          </Typography>
        </Box>
      ) : null}
      {error ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error} You can still fill in the form by hand.
        </Alert>
      ) : null}
      {result ? <AutofillResult plan={result.plan} fileUrl={result.fileUrl} onUse={use} /> : null}
    </Card>
  );
}
