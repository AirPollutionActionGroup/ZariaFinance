import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, Grid, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Breadcrumbs,
  ErrorState,
  LoadingState,
  PageHeader,
  RhfAutocomplete,
  RhfTextField,
  StatusChip,
} from '../../../shared/components/index.js';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { formatInrExact } from '../../../lib/format/currency.js';
import { useDonors } from '../../donor-management/hooks/useDonors.js';
import { toGrantFormValues } from '../../donor-management/mappers/grantMapper.js';
import { toFundProfileFormValues } from '../../donor-management/mappers/fundProfileMapper.js';
import { fundingService } from '../services/fundingService.js';
import { toFormErrors } from '../mappers/fundingMapper.js';
import { FundProfileFields } from '../../donor-management/components/FundProfileFields.jsx';
import { useFundingHistory, useFundingRecord } from '../hooks/useFunding.js';
import { useAuth } from '../../../core/auth/index.js';
import { formatDateTime } from '../../../lib/format/date.js';
import { FormStep } from '../../../shared/components/FormStep.jsx';
import { AgreementAutofill } from '../components/AgreementAutofill.jsx';
import { FundingSaveRail } from '../components/FundingSaveRail.jsx';
import SaveIcon from '@mui/icons-material/Save';
import { agreementFormDefaults, fundingFormDefaults, fundingSchema } from '../validation/fundingSchema.js';

/**
 * Scroll to the first field showing an error and put the cursor in it. Runs after a
 * failed save, once the sections holding errors have opened (a section still sliding
 * open would put the field somewhere else by the time the scroll ends).
 */
function focusFirstError(form, tries = 0) {
  window.setTimeout(() => {
    const box = form?.querySelector('.MuiInputBase-root.Mui-error, .MuiFormHelperText-root.Mui-error');
    if (!box) return;
    if (box.closest('.MuiCollapse-root:not(.MuiCollapse-entered)') && tries < 10) {
      focusFirstError(form, tries + 1);
      return;
    }
    const field = box.closest('.MuiFormControl-root') || box;
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
    field.querySelector('input:not([type=hidden]):not([aria-hidden=true]), textarea, [role=combobox]')?.focus({ preventScroll: true });
  }, tries ? 100 : 50);
}

const AGREEMENT_FIELDS = Object.keys(agreementFormDefaults);
const factLabelSx = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'text.secondary',
};

/** LC / FC — the donor's book. Shown once, under the donor (and in the summary). */
function bookOf(donor) {
  if (!donor) return null;
  return donor.fundSourceDomicile === 'FOREIGN' ? 'FC · Foreign contribution' : 'LC · Local contribution';
}

/** "12 months" / "45 days" between two ISO dates (inclusive), or null. */
function periodLength(start, end) {
  if (!start || !end || end < start) return null;
  const days = Math.round((new Date(end) - new Date(start)) / 86_400_000) + 1;
  if (days < 60) return `${days} day${days === 1 ? '' : 's'}`;
  return `${Math.round(days / 30.44)} months`;
}

/** Pick only the agreement fields out of grant form values. */
function agreementValuesOf(grant) {
  const all = toGrantFormValues(grant);
  return Object.fromEntries(AGREEMENT_FIELDS.map((k) => [k, all[k] ?? '']));
}

/**
 * What follows from the chosen donor: their book (LC / FC), FCRA status and type.
 * The name and code are already in the Donor box above, so they are not repeated.
 */
function DonorFacts({ donor }) {
  if (!donor) return null;
  const foreign = donor.fundSourceDomicile === 'FOREIGN';
  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      <StatusChip label={`Book: ${bookOf(donor)}`} tone={foreign ? 'graphite' : 'neutral'} />
      {foreign ? (
        <StatusChip
          label={donor.fcraApplicable ? 'FCRA applicable' : 'FCRA not applicable'}
          tone={donor.fcraApplicable ? 'warning' : 'outlined'}
        />
      ) : null}
      {donor.donorTypeLabel && donor.donorTypeLabel !== '—' ? <StatusChip label={donor.donorTypeLabel} tone="outlined" /> : null}
    </Stack>
  );
}

/**
 * The single Funding form: who the money is from, the terms attached to it
 * (fund profile) and the signed grant agreement — saved together.
 *
 * Saving is one call (POST/PUT /api/v1/funding): the server saves the terms
 * and the agreement together, or neither. It also names the agreement.
 */
function FundingForm({ mode, profile, grant, donors, initialValues }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEdit = mode === 'edit';
  // Server messages that don't belong to a single field on the form.
  const [serverMessages, setServerMessages] = useState([]);
  const { user } = useAuth();
  const [changeNote, setChangeNote] = useState('');
  const historyQuery = useFundingHistory(isEdit ? profile.id : null);
  const lastEdit = historyQuery.data?.[0];
  // Remarks are optional and rare: a link opens the box (open from the start when there are some).
  const [remarksOpen, setRemarksOpen] = useState(Boolean(initialValues.agreement?.description));
  // "Record agreement" on the funding page links here with ?step=agreement.
  const [searchParams] = useSearchParams();
  const jumpToAgreement = searchParams.get('step') === 'agreement';
  useEffect(() => {
    if (jumpToAgreement) document.getElementById('agreement')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [jumpToAgreement]);

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    getValues,
    formState: { errors, dirtyFields, isSubmitted },
  } = useForm({ resolver: zodResolver(fundingSchema), defaultValues: initialValues });

  // Watch the whole form: the summary panel and step markers update live.
  const values = useWatch({ control });
  const { donorId, withAgreement, totalAmount } = values;
  const agreement = values.agreement || {};

  const donor = donors.find((d) => String(d.id) === String(donorId));
  const foreignBook = donor?.fundSourceDomicile === 'FOREIGN';

  // FC fields are required for FC-book funding (they derive the INR total) —
  // except when editing a record saved before they existed.
  const hadFc = Boolean(profile?.disbursementRules?.[0]?.foreign);
  useEffect(() => {
    setValue('requireFc', foreignBook && (!isEdit || hadFc));
    setValue('fcActive', foreignBook);
  }, [foreignBook, isEdit, hadFc, setValue]);
  const donorOptions = donors.map((d) => ({ value: String(d.id), label: `${d.donorName} (${d.donorCode})` }));

  /** Put values read from a document into the form, as if typed: `sets` is { field path: value }. */
  const applyAutofill = (sets) => {
    for (const [path, value] of Object.entries(sets)) {
      setValue(path, value, { shouldDirty: true, shouldValidate: isSubmitted });
    }
  };

  const save = useMutation({
    // Who is saving and (when editing) why — stored in the record's change history.
    mutationFn: (formValues) => {
      const meta = { actor: user?.name, changeNote: isEdit ? changeNote : undefined };
      return isEdit ? fundingService.update(profile.id, formValues, meta) : fundingService.create(formValues, meta);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.funding.all() });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  // The form element comes from the submit event, to scroll to its first error.
  const submit = (event) => {
    const form = event.currentTarget;
    return handleSubmit(
      async (formValues) => {
        setServerMessages([]);
        try {
          const saved = await save.mutateAsync(formValues);
          navigate(`/funding/${saved.id}`, { replace: true });
        } catch (error) {
          // Server field errors are keyed by request path (terms.…, agreement.…).
          const { fieldErrors, otherMessages } = toFormErrors(error?.fieldErrors, formValues);
          for (const [field, message] of Object.entries(fieldErrors)) {
            setError(field, { type: 'server', message });
          }
          setServerMessages(otherMessages);
          if (Object.keys(fieldErrors).length) focusFirstError(form);
        }
      },
      () => focusFirstError(form),
    )(event);
  };

  const errorMessages = [
    ...serverMessages,
    ...Object.entries(errors)
      .filter(([key, e]) => key !== 'agreement' && !Array.isArray(e) && e?.message)
      .map(([, e]) => e.message),
    ...(errors.tranches ? ['One or more tranches have missing or invalid fields'] : []),
    ...(errors.lumpSumCriteria ? ['Lump sum: release criteria are missing or incomplete'] : []),
    ...Object.values(errors.agreement || {})
      .map((e) => e?.message)
      .filter(Boolean)
      .map((m) => `Agreement: ${m}`),
  ];

  const backTo = isEdit ? `/funding/${profile.id}` : '/funding';
  const dateProps = { type: 'date', slotProps: { inputLabel: { shrink: true } } };
  const committed = Number(totalAmount) > 0 ? formatInrExact(totalAmount) : null;
  const period = periodLength(agreement.startDate, agreement.endDate);
  const documentError = errors.agreement?.agreementDocumentPath?.message || null;
  const donorLocked = isEdit;
  const scheduleReady =
    values.disbursementType === 'LUMP_SUM' ? Boolean(values.receivingDate) : (values.tranches || []).length > 0;

  const agreementComplete = Boolean(
    agreement.startDate && agreement.endDate && agreement.agreementDate && agreement.agreementDocumentPath,
  );
  const steps = [
    {
      id: 'step-donor',
      title: 'Donor & agreement',
      hint: 'Whose money, and the signed agreement',
      label: withAgreement ? 'Donor & agreement set' : 'Donor chosen · agreement later',
      status: donor && (!withAgreement || agreementComplete) ? 'done' : 'todo',
    },
    { id: 'step-terms', title: 'Terms', hint: 'Class and payment schedule', label: 'Class & payment schedule set', status:
        values.fundClass && committed && scheduleReady && (!values.programmeTied || values.programmeId) ? 'done' : 'todo' },
  ];

  const trancheCount = (values.tranches || []).length;
  const facts = [
    { label: 'Donor', value: donor?.donorName },
    { label: 'Book', value: donor ? (foreignBook ? `FC${values.fcCurrency ? ` · ${values.fcCurrency}` : ''}` : 'LC') : null },
    { label: 'Committed', value: committed },
    {
      label: 'Schedule',
      value:
        values.disbursementType === 'LUMP_SUM'
          ? 'One payment'
          : trancheCount
            ? `${trancheCount} tranche${trancheCount === 1 ? '' : 's'}`
            : null,
    },
    {
      label: 'Agreement',
      value: withAgreement ? period || 'New' : 'Add later',
    },
  ];
  const saveLabel = isEdit ? 'Save changes' : withAgreement ? 'Save funding' : 'Save terms';
  const lastChange = isEdit
    ? `${lastEdit ? `Last change: ${lastEdit.actionLabel.toLowerCase()}${lastEdit.changedBy ? ` by ${lastEdit.changedBy}` : ''}, ${formatDateTime(lastEdit.changedAt)}. ` : ''}Every change is logged.`
    : 'Codes and the agreement name are assigned on save.';
  const problemCount = new Set(errorMessages).size + (save.error && !errorMessages.length ? 1 : 0);

  return (
    <Box
      component="form"
      onSubmit={submit}
      noValidate
      sx={{
        display: 'grid',
        gap: 2.5,
        alignItems: 'start',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 300px' },
        maxWidth: 1380,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        {save.error || errorMessages.length ? (
          <Stack spacing={1.5} sx={{ mb: 3 }}>
            {save.error ? (
              <Alert severity="error">
                {save.error.fieldErrors
                  ? 'Nothing was saved — fix the highlighted fields and save again.'
                  : `Nothing was saved: ${save.error.message}`}
              </Alert>
            ) : null}
            {errorMessages.length ? (
              <Alert severity="error">
                <Stack spacing={0.25}>
                  {[...new Set(errorMessages)].map((message) => (
                    <Typography key={message} variant="body2">
                      {message}
                    </Typography>
                  ))}
                </Stack>
              </Alert>
            ) : null}
          </Stack>
        ) : null}

        <Stack spacing={2.5}>
        <AgreementAutofill
          donors={donors}
          formContext={() => ({
            values: getValues(),
            isEdit,
            modeTouched: Boolean(dirtyFields.fundMode),
          })}
          onApply={applyAutofill}
        />

        {/* 1 · Donor — the only place in the form the book (LC / FC) is shown */}
        <FormStep
          id="step-donor"
          step={1}
          total={2}
          title="Donor & agreement"
          subtitle="Whose money this is, and the signed agreement — its period, signing date and document."
          status={steps[0].status}
        >
              <RhfAutocomplete
                name="donorId"
                control={control}
                label="Donor"
                required
                options={donorOptions}
                placeholder="Search by name or code…"
                disabled={donorLocked}
                helperText={
                  donorLocked
                    ? 'The donor cannot change once the terms are saved'
                    : donor
                      ? undefined
                      : 'Their book (LC / FC) and FCRA status show once picked'
                }
              />
              {donor ? (
                <Box sx={{ mt: donorLocked ? 1 : -0.5 }}>
                  <DonorFacts donor={donor} />
                </Box>
              ) : null}

              {/* Agreement: period, signing date, document, remarks. Saved with the terms when
                  "Signed" is chosen; otherwise only the terms are saved (Terms only). */}
              <Box
                id="agreement"
                sx={{ mt: 2.5, border: '1px solid var(--line)', borderRadius: 2, overflow: 'hidden', scrollMarginTop: 88 }}
              >
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  spacing={1}
                  sx={{
                    alignItems: { md: 'center' },
                    justifyContent: 'space-between',
                    px: 2,
                    py: 1.25,
                    bgcolor: 'var(--card2)',
                    borderBottom: '1px solid var(--line)',
                  }}
                >
                  <Box>
                    <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Grant agreement</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {withAgreement ? 'The period it covers, when it was signed, and the signed copy' : 'Recorded later — only the terms are saved now'}
                    </Typography>
                  </Box>
                  {grant ? null : (
                    <Controller
                      name="withAgreement"
                      control={control}
                      render={({ field }) => (
                        <ToggleButtonGroup
                          exclusive
                          size="small"
                          value={field.value ? 'signed' : 'later'}
                          onChange={(_e, next) => {
                            if (next) field.onChange(next === 'signed');
                          }}
                          aria-label="Is the agreement signed?"
                          sx={{ alignSelf: { xs: 'flex-start', md: 'center' }, flexShrink: 0, '& .MuiToggleButton-root': { textTransform: 'none', px: 1.5, py: 0.4, fontSize: 13, whiteSpace: 'nowrap' } }}
                        >
                          <ToggleButton value="signed">Signed — record it</ToggleButton>
                          <ToggleButton value="later">Not signed yet</ToggleButton>
                        </ToggleButtonGroup>
                      )}
                    />
                  )}
                </Stack>

                <Box sx={{ p: 2, pb: 1 }}>
                {withAgreement ? (
                  <>
                    <Grid container spacing={2} sx={{ alignItems: 'flex-start' }}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <RhfTextField name="agreement.startDate" control={control} label="Start date" required {...dateProps} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <RhfTextField name="agreement.endDate" control={control} label="End date" required {...dateProps} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Box sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: 'var(--card2)', minHeight: 56, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                          <Typography sx={factLabelSx}>Length</Typography>
                          <Typography sx={{ fontWeight: 700, color: period ? 'text.primary' : 'text.disabled' }}>
                            {period || 'Pick both dates'}
                          </Typography>
                        </Box>
                      </Grid>

                      {/* Signed on + the signed document: one piece of evidence, kept together. */}
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <RhfTextField name="agreement.agreementDate" control={control} label="Signed on" required {...dateProps} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 8 }}>
                        {/* Document picker (required) — records the file name only. The button
                            moves under the text when the box is too narrow for both on one line. */}
                        <Stack
                          direction="row"
                          useFlexGap
                          role="group"
                          aria-invalid={Boolean(documentError)}
                          sx={{
                            p: 1.5,
                            minHeight: 56,
                            borderRadius: 2,
                            border: '1px dashed',
                            borderColor: documentError ? 'error.main' : agreement.agreementDocumentPath ? 'var(--ok)' : 'divider',
                            bgcolor: documentError ? 'var(--err-bg)' : 'transparent',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            columnGap: 1.5,
                            rowGap: 1,
                          }}
                        >
                          <Stack direction="row" spacing={1.25} sx={{ flex: '1 1 200px', minWidth: 0, alignItems: 'center' }}>
                            <EventNoteOutlinedIcon
                              sx={{ color: documentError ? 'error.main' : agreement.agreementDocumentPath ? 'var(--ok)' : 'text.secondary' }}
                            />
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={agreement.agreementDocumentPath || undefined}>
                                {agreement.agreementDocumentPath || 'Signed agreement *'}
                              </Typography>
                              <Typography variant="caption" component="div" sx={{ color: documentError ? 'error.main' : 'text.secondary', lineHeight: 1.4 }}>
                                {documentError ||
                                  (agreement.agreementDocumentPath ? 'Name saved · file not uploaded' : 'Required · only its name is saved')}
                              </Typography>
                            </Box>
                          </Stack>
                          <Button
                            component="label"
                            variant={agreement.agreementDocumentPath ? 'outlined' : 'contained'}
                            color={documentError ? 'error' : 'primary'}
                            size="small"
                            startIcon={<UploadFileIcon />}
                            sx={{ whiteSpace: 'nowrap', flexShrink: 0, ml: 'auto' }}
                          >
                            {agreement.agreementDocumentPath ? 'Change file' : 'Choose file'}
                            <input
                              type="file"
                              hidden
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) setValue('agreement.agreementDocumentPath', file.name, { shouldValidate: true, shouldDirty: true });
                              }}
                            />
                          </Button>
                        </Stack>
                      </Grid>
                    </Grid>

                    {remarksOpen ? (
                      <Box sx={{ mt: 2 }}>
                        <RhfTextField name="agreement.description" control={control} label="Remarks (optional)" multiline minRows={2} />
                      </Box>
                    ) : (
                      <Button size="small" startIcon={<AddIcon />} onClick={() => setRemarksOpen(true)} sx={{ mt: 1 }}>
                        Add remarks
                      </Button>
                    )}
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ pb: 1 }}>
                    The funding shows as <strong>Terms only</strong> until the signed agreement is recorded — choose{' '}
                    <strong>Signed — record it</strong> here, now or later.
                  </Typography>
                )}
                </Box>
              </Box>
        </FormStep>

        {/* 2 · Terms (fund profile) — no bookValue passed, so no second Book field */}
        <FormStep
          id="step-terms"
          step={2}
          total={2}
          flush
          title="Terms"
          subtitle="How the money may be used — restriction class, spending rules, and when it arrives."
          status={steps[1].status}
        >
          <FundProfileFields
            control={control}
            setValue={setValue}
            errors={errors}
            bare
            foreignBook={foreignBook}
          />
        </FormStep>

        </Stack>
      </Box>

      {/* Save bar — narrow screens: sticks to the bottom of the viewport on this long form. */}
      <Card
        sx={{
          position: 'sticky',
          bottom: { xs: 8, sm: 16 },
          zIndex: 2,
          px: { xs: 1.5, md: 3 },
          py: { xs: 1, sm: 1.5 },
          display: { xs: 'flex', lg: 'none' },
          gap: 1.5,
          alignItems: 'center',
          flexWrap: 'wrap',
          boxShadow: 'var(--shadow)',
        }}
      >
        <Box sx={{ flex: 1, minWidth: 220, display: { xs: 'none', sm: 'block' } }}>
          <Typography variant="body2" color="text.secondary">
            {profile
              ? profile.profileCode
              : 'Codes and the agreement name are assigned automatically on save'}
            {!isEdit && withAgreement ? ' · agreement starts as pending approval' : ''}
          </Typography>
          {isEdit ? (
            <Typography variant="caption" color="text.secondary" component="div">
              {lastEdit
                ? `Last change: ${lastEdit.actionLabel.toLowerCase()}${lastEdit.changedBy ? ` by ${lastEdit.changedBy}` : ''} · ${formatDateTime(lastEdit.changedAt)} · `
                : ''}
              every change is logged
            </Typography>
          ) : null}
        </Box>
        {isEdit ? (
          <TextField
            size="small"
            label="Reason for change (optional)"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            inputProps={{ maxLength: 1000 }}
            sx={{ flex: '1 1 260px', maxWidth: 380 }}
          />
        ) : null}
        <Button color="inherit" onClick={() => navigate(backTo)} disabled={save.isPending} sx={{ ml: { xs: 'auto', sm: 0 } }}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" startIcon={<SaveIcon />} disabled={save.isPending}>
          {save.isPending ? 'Saving…' : saveLabel}
        </Button>
      </Card>

      {/* Wide screens: sections, summary and Save stay in view beside the form. */}
      <Box sx={{ display: { xs: 'none', lg: 'block' }, position: 'sticky', top: 76, gridColumn: 2, gridRow: '1 / span 2' }}>
        <FundingSaveRail
          steps={steps}
          facts={facts}
          isEdit={isEdit}
          changeNote={changeNote}
          onChangeNote={setChangeNote}
          lastChange={lastChange}
          problemCount={problemCount}
          saving={save.isPending}
          saveLabel={saveLabel}
          onCancel={() => navigate(backTo)}
        />
      </Box>
    </Box>
  );
}

/**
 * /funding/new[?donorId=]            — new funding (terms + agreement)
 * /funding/:id/edit[?step=agreement] — edit both; `step=agreement` turns on
 *                                      "Signed — record it" when there is no agreement yet, and scrolls to it.
 */
export function FundingFormPage({ mode }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const donorsQuery = useDonors('');
  const record = useFundingRecord(mode === 'edit' ? id : null);
  const isEdit = mode === 'edit';

  const loading = donorsQuery.isPending || (isEdit && record.query.isPending);
  if (loading) return <LoadingState label="Loading funding form…" />;
  const failed = [donorsQuery, ...(isEdit ? [record.query] : [])].find((q) => q.isError);
  if (failed) return <ErrorState error={failed.error} onRetry={failed.refetch} />;

  const { profile, grant } = record;
  const initialValues = isEdit
    ? {
        ...fundingFormDefaults,
        ...toFundProfileFormValues(profile),
        donorId: String(profile.donorId),
        withAgreement: Boolean(grant) || searchParams.get('step') === 'agreement',
        agreement: grant ? agreementValuesOf(grant) : agreementFormDefaults,
      }
    : { ...fundingFormDefaults, donorId: searchParams.get('donorId') || '' };

  return (
    <>
      <Breadcrumbs
        items={
          isEdit
            ? [
                { label: 'Funding Agreements', onClick: () => navigate('/funding') },
                { label: profile.profileCode, onClick: () => navigate(`/funding/${id}`) },
                { label: 'Edit' },
              ]
            : [{ label: 'Funding Agreements', onClick: () => navigate('/funding') }, { label: 'New funding' }]
        }
      />
      <PageHeader
        eyebrow={isEdit ? profile.profileCode : null}
        title={isEdit ? 'Edit funding' : 'New funding'}
        subtitle={
          isEdit
            ? `${profile.purpose || profile.profileCode} — terms and agreement are saved together, and every change is logged.`
            : 'The donor, the terms attached to their money, and the agreement signed on them — saved together.'
        }
      />
      <FundingForm
        mode={mode}
        profile={profile}
        grant={grant}
        donors={donorsQuery.data || []}
        initialValues={initialValues}
      />
    </>
  );
}
