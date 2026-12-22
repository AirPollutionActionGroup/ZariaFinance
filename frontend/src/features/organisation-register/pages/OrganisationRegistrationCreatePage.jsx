import { useState, useEffect } from 'react';
import { Alert, Box, Button, ButtonBase, Card, Grid, Stack, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import SaveIcon from '@mui/icons-material/Save';
import {
  Breadcrumbs,
  FormStep,
  PageHeader,
  RhfSelect,
  RhfTextField,
  SaveRail,
  ShortNameField,
} from '../../../shared/components/index.js';
import {
  organisationCreateSchema,
  organisationCreateDefaults,
} from '../validation/organisationCreateSchema.js';
import { geographyService } from '../../geography/services/geographyService.js';
import { useCreateOrganisation, useVerifyShortName } from '../hooks/useOrganisations.js';

/** Lowercase letters only — mirrors the backend's shortName validation. */
const cleanShortName = (value) => value.toLowerCase().replace(/[^a-z]/g, '');

/** Square logo picker: the preview is the button. The logo is not sent to the backend yet. */
function LogoTile({ file, preview, onPick, onRemove }) {
  return (
    <Stack spacing={0.75} sx={{ alignItems: 'center', width: 112, flexShrink: 0 }}>
      <ButtonBase
        component="label"
        aria-label={file ? 'Change logo' : 'Add logo'}
        sx={{
          width: 112,
          height: 112,
          borderRadius: 2.5,
          overflow: 'hidden',
          border: preview ? '1px solid var(--line)' : '1.5px dashed var(--line)',
          bgcolor: 'var(--card2)',
          display: 'grid',
          placeItems: 'center',
          cursor: 'pointer',
          transition: 'border-color .15s',
          '&:hover': { borderColor: 'var(--ink)' },
          '&:focus-within': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
        }}
      >
        {preview ? (
          <Box component="img" src={preview} alt="" sx={{ width: '100%', height: '100%', objectFit: 'contain', bgcolor: 'var(--card)' }} />
        ) : (
          <Stack spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
            <AddPhotoAlternateOutlinedIcon />
            <Typography sx={{ fontSize: 12, fontWeight: 600 }}>Add logo</Typography>
          </Stack>
        )}
        <input type="file" accept="image/*" hidden onChange={onPick} />
      </ButtonBase>
      {file ? (
        <Button size="small" color="error" onClick={onRemove} sx={{ fontWeight: 600, minWidth: 0, py: 0 }}>
          Remove
        </Button>
      ) : (
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>Optional</Typography>
      )}
    </Stack>
  );
}

export function OrganisationRegistrationCreatePage() {
  const navigate = useNavigate();
  const createOrganisation = useCreateOrganisation();
  const verifyShortName = useVerifyShortName();
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);

  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  // status: 'idle' | 'checking' | 'available' | 'taken' | 'error'; value is the
  // short name that status refers to — any edit afterwards invalidates it.
  const [shortNameCheck, setShortNameCheck] = useState({ status: 'idle', value: '' });

  const handleLogoChange = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  const handleRemoveLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
  };

  const { control, handleSubmit, watch, setValue } = useForm({
    resolver: zodResolver(organisationCreateSchema),
    defaultValues: organisationCreateDefaults,
  });

  const selectedState = watch('stateId');
  const selectedCity = watch('cityId');
  const shortNameValue = watch('shortName');
  const [name, email, phone, address1, zipCode] = watch(['name', 'email', 'phone', 'address1', 'zipCode']).map((v) =>
    String(v ?? '').trim(),
  );
  // Compared on the same normalised value that is sent to the backend, so a
  // check result only counts for exactly the text now in the field.
  const normalizedShortName = (shortNameValue || '').trim().toLowerCase();
  const shortNameVerified =
    shortNameCheck.value === normalizedShortName && Boolean(normalizedShortName) && shortNameCheck.status === 'available';

  const handleVerifyShortName = async () => {
    const value = normalizedShortName;
    if (!value) return;
    setShortNameCheck({ status: 'checking', value });
    try {
      const available = await verifyShortName.mutateAsync(value);
      setShortNameCheck({ status: available ? 'available' : 'taken', value });
    } catch {
      setShortNameCheck({ status: 'error', value });
    }
  };

  // 1. Fetch States on mount from reusable geography service
  useEffect(() => {
    geographyService
      .listStates(1)
      .then((data) => setStates(data || []))
      .catch((err) => console.error('Error fetching states:', err));
  }, []);

  // 2. Fetch Cities dynamically when a State is selected
  useEffect(() => {
    setValue('cityId', '');
    if (selectedState) {
      geographyService
        .listCities(selectedState)
        .then((data) => setCities(data || []))
        .catch((err) => console.error('Error fetching cities:', err));
    } else {
      setCities([]);
    }
  }, [selectedState, setValue]);

  const onSubmit = async (values) => {
    const created = await createOrganisation.mutateAsync(values);
    navigate(`/organisation-register/${created.id}`);
  };

  const stateLabel = states.find((s) => String(s.value) === String(selectedState))?.label;
  const cityLabel = cities.find((c) => String(c.value) === String(selectedCity))?.label;

  const steps = [
    { id: 'step-identity', title: 'Identity', hint: 'Name, short name, logo', status: name.length >= 2 && shortNameVerified ? 'done' : 'todo' },
    { id: 'step-contact', title: 'Contact', hint: 'Email and phone', status: email && phone ? 'done' : 'todo' },
    {
      id: 'step-address',
      title: 'Address',
      hint: 'Registered office',
      status: address1 && selectedState && selectedCity && zipCode ? 'done' : 'todo',
    },
  ];
  const facts = [
    { label: 'Organisation', value: name },
    { label: 'Short name', value: normalizedShortName, mono: true },
    { label: 'Usernames', value: normalizedShortName ? `…@${normalizedShortName}` : '', mono: true },
    { label: 'Email', value: email },
    { label: 'Place', value: [cityLabel, stateLabel].filter(Boolean).join(', ') },
  ];
  const note = shortNameVerified
    ? 'Its people can request an account once it is saved.'
    : 'Check the short name to turn Save on.';
  const cancel = () => navigate('/organisation-register');

  return (
    <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
      <Breadcrumbs items={[{ label: 'Organisation Register', onClick: cancel }, { label: 'New organisation' }]} />
      <PageHeader title="New organisation" subtitle="A partner whose people can then request an account on the sign-up page." />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 320px' }, gap: 3, alignItems: 'start' }}>
        <Stack spacing={2.5}>
          {createOrganisation.isError ? (
            <Alert severity="error">
              Nothing was saved: {createOrganisation.error?.message || 'the organisation could not be registered.'}
            </Alert>
          ) : null}

          <FormStep
            id="step-identity"
            step={1}
            total={3}
            title="Identity"
            subtitle="The full name, and a short name that ends every username here — apag gives hr@apag."
            status={steps[0].status}
          >
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} sx={{ alignItems: { xs: 'center', sm: 'flex-start' } }}>
              <LogoTile file={logoFile} preview={logoPreview} onPick={handleLogoChange} onRemove={handleRemoveLogo} />
              <Box sx={{ flex: 1, width: '100%' }}>
                <RhfTextField
                  name="name"
                  control={control}
                  label="Organisation name"
                  placeholder="e.g. Air Pollution Action Group"
                  required
                />
                <Box sx={{ mt: 1 }}>
                  <ShortNameField
                    control={control}
                    placeholder="e.g. apag"
                    check={shortNameCheck}
                    normalized={normalizedShortName}
                    onInput={(raw) => {
                      setValue('shortName', cleanShortName(raw), { shouldValidate: true });
                      setShortNameCheck({ status: 'idle', value: '' });
                    }}
                    onCheck={handleVerifyShortName}
                    idleHint="Lowercase letters only. Must be unused by any other organisation."
                    takenHint={`“${normalizedShortName}” is already used by another organisation.`}
                  />
                </Box>
              </Box>
            </Stack>
          </FormStep>

          <FormStep
            id="step-contact"
            step={2}
            total={3}
            title="Contact"
            subtitle="Where we reach the organisation."
            status={steps[1].status}
          >
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <RhfTextField
                  name="email"
                  control={control}
                  label="Email"
                  type="email"
                  placeholder="contact@organisation.org"
                  autoComplete="email"
                  required
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <RhfTextField
                  name="phone"
                  control={control}
                  label="Phone"
                  type="tel"
                  placeholder="+91 98765 43210"
                  autoComplete="tel"
                  required
                />
              </Grid>
              <Grid size={12}>
                <RhfTextField
                  name="webUrl"
                  control={control}
                  label="Website (optional)"
                  type="url"
                  placeholder="https://www.organisation.org"
                />
              </Grid>
            </Grid>
          </FormStep>

          <FormStep
            id="step-address"
            step={3}
            total={3}
            title="Address"
            subtitle="The registered office. Pick the state first to load its cities."
            status={steps[2].status}
          >
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <RhfTextField
                  name="address1"
                  control={control}
                  label="Address line 1"
                  placeholder="Building and street"
                  autoComplete="address-line1"
                  required
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <RhfTextField
                  name="address2"
                  control={control}
                  label="Address line 2 (optional)"
                  placeholder="Area or landmark"
                  autoComplete="address-line2"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <RhfSelect name="stateId" control={control} label="State" required options={states} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <RhfSelect
                  name="cityId"
                  control={control}
                  label="City"
                  required
                  disabled={!selectedState}
                  options={cities}
                  helperText={selectedState ? undefined : 'Choose a state first.'}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <RhfTextField
                  name="zipCode"
                  control={control}
                  label="PIN code"
                  placeholder="110001"
                  autoComplete="postal-code"
                  required
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                />
              </Grid>
            </Grid>
          </FormStep>

          {/* Narrow screens: the rail is hidden, so Save sticks to the bottom instead. */}
          <Card
            sx={{
              position: 'sticky',
              bottom: { xs: 8, sm: 16 },
              zIndex: 2,
              px: { xs: 1.5, md: 3 },
              py: 1.25,
              display: { xs: 'flex', lg: 'none' },
              gap: 1.5,
              alignItems: 'center',
              boxShadow: 'var(--shadow)',
            }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0, display: { xs: 'none', sm: 'block' } }}>
              {note}
            </Typography>
            <Button color="inherit" onClick={cancel} sx={{ ml: { xs: 'auto', sm: 0 } }} disabled={createOrganisation.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              startIcon={<SaveIcon />}
              disabled={createOrganisation.isPending || !shortNameVerified}
            >
              {createOrganisation.isPending ? 'Saving…' : 'Register'}
            </Button>
          </Card>
        </Stack>

        <Box sx={{ display: { xs: 'none', lg: 'block' }, position: 'sticky', top: 76 }}>
          <SaveRail
            steps={steps}
            facts={facts}
            saving={createOrganisation.isPending}
            saveLabel="Register organisation"
            saveDisabled={!shortNameVerified}
            onCancel={cancel}
            note={note}
          />
        </Box>
      </Box>
    </Box>
  );
}
