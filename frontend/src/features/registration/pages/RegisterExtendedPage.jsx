import { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CancelIcon from '@mui/icons-material/Cancel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import { AuthLayout } from '../../auth-pages/AuthLayout.jsx';
import { RhfTextField, RhfSelect } from '../../../shared/components/index.js';
import { applyServerErrors } from '../../../lib/forms/applyServerErrors.js';
import { registrationService } from '../services/registrationService.js';
import {
  registerExtendedSchema,
  registerExtendedFormDefaults,
} from '../validation/registerExtendedSchema.js';
import { useRoles } from '../../role-directory/hooks/useRoles.js';
import { useOrganisations } from '../../organisation-register/hooks/useOrganisations.js';

export function RegisterExtendedPage() {
  const navigate = useNavigate();
  const { data: roles, isLoading: rolesLoading } = useRoles();
  const { data: organisations, isLoading: organisationsLoading } = useOrganisations();
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicPreview, setProfilePicPreview] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleProfilePicChange = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png')) {
        alert('Please select a valid PNG image file (.png).');
        return;
      }
      setProfilePic(file);
      setProfilePicPreview(URL.createObjectURL(file));
    }
  };

  const handleRemoveProfilePic = () => {
    setProfilePic(null);
    setProfilePicPreview(null);
  };

  const {
    control,
    handleSubmit,
    setError,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerExtendedSchema),
    defaultValues: registerExtendedFormDefaults,
  });

  const registerMutation = useMutation({
    mutationFn: (values) => registrationService.registerExtended(values),
  });

  const submit = handleSubmit(async (values) => {
    try {
      await registerMutation.mutateAsync(values);
      navigate('/pending-approval', { replace: true });
    } catch (error) {
      applyServerErrors(error, setError);
    }
  });

  const roleOptions = (roles || [])
    .filter((r) => r.status === 'ACTIVE')
    .map((r) => ({ value: r.id, label: r.roleName }));

  const organisationOptions = (organisations || [])
    .filter((o) => o.status === 'ACTIVE')
    .map((o) => ({ value: o.id, label: o.name }));

  // Username is the role's short name plus a fixed "@<organisation short
  // name>" suffix, e.g. role "ceo" + organisation "zto" → "ceo@zto". Only
  // the role side is user-editable — the organisation suffix renders as a
  // static, non-editable adornment so it can never be typed over.
  const roleValue = watch('role');
  const organisationValue = watch('organisation');

  const selectedRole = (roles || []).find((r) => r.id === roleValue);
  const selectedOrganisation = (organisations || []).find((o) => o.id === organisationValue);
  const organisationShortName = selectedOrganisation?.shortName || '';

  const [usernameLocalPart, setUsernameLocalPart] = useState('');
  const fullUsername =
    usernameLocalPart && organisationShortName
      ? `${usernameLocalPart}@${organisationShortName}`
      : '';

  useEffect(() => {
    setValue('username', fullUsername, { shouldValidate: Boolean(fullUsername) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullUsername]);

  const verifyUsername = useMutation({
    mutationFn: (username) => registrationService.isUsernameAvailable(username),
  });

  // status: 'idle' | 'checking' | 'available' | 'taken' | 'error'; value is
  // the full username that status refers to — any edit afterwards
  // invalidates it.
  const [usernameCheck, setUsernameCheck] = useState({ status: 'idle', value: '' });
  const usernameVerified =
    usernameCheck.status === 'available' && usernameCheck.value === fullUsername;

  const runUsernameCheck = async (value) => {
    if (!value) return;
    setUsernameCheck({ status: 'checking', value });
    try {
      const available = await verifyUsername.mutateAsync(value);
      setUsernameCheck({ status: available ? 'available' : 'taken', value });
    } catch {
      setUsernameCheck({ status: 'error', value });
    }
  };

  // Role + organisation can share a base username (e.g. two "Fundraising
  // Team" members at the same org both derive "fundraising@apag"), so on a
  // collision this appends a number to the role side — fundraising2@apag,
  // fundraising3@apag — until it finds one that's free.
  const MAX_USERNAME_SUFFIX = 20;
  const resolveUsername = async (roleShortName, orgShortName) => {
    setUsernameCheck({ status: 'checking', value: `${roleShortName}@${orgShortName}` });
    try {
      for (let suffix = 1; suffix <= MAX_USERNAME_SUFFIX; suffix += 1) {
        const candidateLocal = suffix === 1 ? roleShortName : `${roleShortName}${suffix}`;
        const candidateFull = `${candidateLocal}@${orgShortName}`;
        // Sequential by design — stop at the first free candidate.
        const available = await registrationService.isUsernameAvailable(candidateFull);
        if (available) {
          setUsernameLocalPart(candidateLocal);
          setUsernameCheck({ status: 'available', value: candidateFull });
          return;
        }
      }
      setUsernameLocalPart(roleShortName);
      setUsernameCheck({ status: 'taken', value: `${roleShortName}@${orgShortName}` });
    } catch {
      setUsernameLocalPart(roleShortName);
      setUsernameCheck({ status: 'error', value: `${roleShortName}@${orgShortName}` });
    }
  };

  useEffect(() => {
    if (selectedRole?.shortName && organisationShortName) {
      resolveUsername(selectedRole.shortName, organisationShortName);
    }
    // Recompute only when the derived pieces change — resolveUsername is
    // stable enough for this effect's purpose.
  }, [selectedRole?.shortName, organisationShortName]);

  const passwordAdornment = (shown, toggle) => ({
    input: {
      endAdornment: (
        <InputAdornment position="end">
          <IconButton size="small" edge="end" onClick={toggle} aria-label={shown ? 'Hide password' : 'Show password'}>
            {shown ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
          </IconButton>
        </InputAdornment>
      ),
    },
  });

  return (
    <AuthLayout maxWidth={860}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
          Request an account
        </Typography>
        <Typography sx={{ color: 'text.secondary', fontSize: 14, mt: 0.5 }}>
          Fill in your details and send the request. An administrator reviews it before you can sign in.
        </Typography>
        <Stack
          component="ol"
          direction={{ xs: 'column', sm: 'row' }}
          sx={{ listStyle: 'none', p: 0, m: 0, mt: 2, gap: { xs: 1, sm: 3 } }}
        >
          {['Send this request', 'An administrator approves it', 'Sign in with your username'].map((step, i) => (
            <Stack component="li" key={step} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Box
                aria-hidden
                sx={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  ...(i === 0
                    ? { bgcolor: 'text.primary', color: 'background.paper' }
                    : { border: 1.5, borderColor: 'divider', color: 'text.secondary' }),
                }}
              >
                {i + 1}
              </Box>
              <Typography sx={{ fontSize: 13, fontWeight: i === 0 ? 600 : 500, color: i === 0 ? 'text.primary' : 'text.secondary' }}>
                {step}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Box>

      <form onSubmit={submit} noValidate>
        <Stack spacing={3}>
          {registerMutation.error && !registerMutation.error.fieldErrors ? (
            <Alert severity="error" sx={{ borderRadius: 2 }}>
              {registerMutation.error.message}
            </Alert>
          ) : null}

          <FormSection title="Your details">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField name="firstName" control={control} label="First name" required autoComplete="given-name" />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField name="lastName" control={control} label="Last name" autoComplete="family-name" />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField name="emailId" control={control} label="Email" type="email" required autoComplete="email" />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField
                  name="mobileNo"
                  control={control}
                  label="Mobile number"
                  type="tel"
                  inputMode="numeric"
                  required
                  autoComplete="tel-national"
                  helperText="10 digits, starting with 6, 7, 8 or 9"
                />
              </Grid>
            </Grid>
          </FormSection>

          <FormSection title="Organisation and role" hint="Your username is made from the role and the organisation.">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfSelect
                  name="organisation"
                  control={control}
                  label="Organisation"
                  required
                  options={organisationOptions}
                  disabled={organisationsLoading}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfSelect name="role" control={control} label="Role" required options={roleOptions} disabled={rolesLoading} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Username"
                  required
                  fullWidth
                  value={usernameLocalPart}
                  disabled={!selectedRole || !organisationShortName}
                  onChange={(e) => {
                    setUsernameLocalPart(e.target.value);
                    setUsernameCheck({ status: 'idle', value: '' });
                  }}
                  error={Boolean(errors.username) || (usernameCheck.value === fullUsername && usernameCheck.status === 'taken')}
                  helperText={
                    errors.username?.message ||
                    (usernameCheck.value === fullUsername && fullUsername
                      ? {
                          idle: 'Press the check button to see if this username is free.',
                          checking: 'Checking availability…',
                          available: `${fullUsername} is free. You will sign in with it.`,
                          taken: `${fullUsername} is already taken. Change the part before the @.`,
                          error: 'Could not check right now. Try again.',
                        }[usernameCheck.status]
                      : fullUsername
                        ? 'Press the check button to see if this username is free.'
                        : 'Choose an organisation and a role first.')
                  }
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap', mr: 0.5, userSelect: 'none' }}>
                            @{organisationShortName || '…'}
                          </Typography>
                          <Tooltip title={usernameVerified ? 'Free. Click to check again' : 'Check if this username is free'}>
                            <span>
                              <IconButton
                                size="small"
                                edge="end"
                                aria-label="Check username"
                                onClick={() => runUsernameCheck(fullUsername)}
                                disabled={!fullUsername || usernameCheck.status === 'checking'}
                              >
                                {usernameCheck.status === 'checking' ? (
                                  <CircularProgress size={18} />
                                ) : usernameVerified ? (
                                  <CheckCircleIcon color="success" fontSize="small" />
                                ) : usernameCheck.value === fullUsername && usernameCheck.status === 'taken' ? (
                                  <CancelIcon color="error" fontSize="small" />
                                ) : (
                                  <FactCheckOutlinedIcon fontSize="small" />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
              </Grid>
            </Grid>
          </FormSection>

          <FormSection title="Password">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField
                  name="password"
                  control={control}
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  helperText="At least 8 characters"
                  slotProps={passwordAdornment(showPassword, () => setShowPassword((prev) => !prev))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <RhfTextField
                  name="confirmPassword"
                  control={control}
                  label="Confirm password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  slotProps={passwordAdornment(showConfirmPassword, () => setShowConfirmPassword((prev) => !prev))}
                />
              </Grid>
            </Grid>
          </FormSection>

          <FormSection title="Profile picture" hint="Optional. PNG only.">
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Avatar
                src={profilePicPreview || undefined}
                sx={{ width: 52, height: 52, bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: 'text.secondary', border: '1px solid', borderColor: 'divider' }}
              >
                {!profilePicPreview && <PersonOutlineIcon sx={{ fontSize: 26 }} />}
              </Avatar>
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Button component="label" variant="outlined" size="small" startIcon={<UploadFileIcon />} sx={{ fontWeight: 600, borderRadius: 2, textTransform: 'none' }}>
                    {profilePic ? 'Change picture' : 'Upload picture'}
                    <input type="file" accept="image/png" hidden onChange={handleProfilePicChange} />
                  </Button>
                  {profilePic && (
                    <Button variant="text" color="error" size="small" onClick={handleRemoveProfilePic} sx={{ fontWeight: 600, textTransform: 'none' }}>
                      Remove
                    </Button>
                  )}
                </Stack>
                {profilePic ? (
                  <Typography variant="caption" color="success.main" sx={{ fontWeight: 600, display: 'block', mt: 0.5 }}>
                    ✓ {profilePic.name}
                  </Typography>
                ) : null}
              </Box>
            </Stack>
          </FormSection>

          <Divider />

          <Stack
            direction={{ xs: 'column-reverse', sm: 'row' }}
            spacing={2}
            sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Typography variant="body2" color="text.secondary">
              Already approved?{' '}
              <Link component={RouterLink} to="/login" underline="hover" fontWeight={700}>
                Sign in
              </Link>
            </Typography>
            <Stack sx={{ alignItems: { xs: 'stretch', sm: 'flex-end' } }}>
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={registerMutation.isPending || !usernameVerified}
                endIcon={!registerMutation.isPending && <ArrowForwardIcon />}
                sx={{ py: 1.25, px: 3.5, fontSize: 15, fontWeight: 700, borderRadius: 2, textTransform: 'none' }}
              >
                {registerMutation.isPending ? 'Sending request…' : 'Send request'}
              </Button>
              {!usernameVerified ? (
                <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.75, textAlign: { sm: 'right' } }}>
                  Check that your username is free to send the request.
                </Typography>
              ) : null}
            </Stack>
          </Stack>
        </Stack>
      </form>
    </AuthLayout>
  );
}

/** A titled group of fields on the request form. */
function FormSection({ title, hint, children }) {
  return (
    <Box component="section">
      <Box sx={{ mb: 1.5 }}>
        <Typography component="h2" sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' }}>
          {title}
        </Typography>
        {hint ? <Typography sx={{ fontSize: 12.5, color: 'text.secondary', mt: 0.25 }}>{hint}</Typography> : null}
      </Box>
      {children}
    </Box>
  );
}
