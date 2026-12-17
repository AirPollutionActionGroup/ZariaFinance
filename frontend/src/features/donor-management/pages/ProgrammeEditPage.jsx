import { Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, PageHeader } from '../../../shared/components/index.js';
import { useProgramme, useUpdateProgramme } from '../hooks/useProgrammes.js';
import { ProgrammeForm } from '../components/ProgrammeForm.jsx';
import { programmeFormDefaults } from '../validation/programmeSchema.js';

/** The saved record → form values (ids as the selects hold them, dates as yyyy-mm-dd). */
function toFormValues(p) {
  return {
    ...programmeFormDefaults,
    type: p.type || 'Programme',
    parentProgrammeId: p.parentProgrammeId != null ? String(p.parentProgrammeId) : '',
    programmeName: p.programmeName || '',
    description: p.description || '',
    startDate: p.startDate || '',
    endDate: p.endDate || '',
    stateIds: p.stateIds || [],
    cityIds: p.cityIds || [],
    status: p.status || 'Active',
  };
}

/** /programmes/:id/edit — a programme or a project. */
export function ProgrammeEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const programmeQuery = useProgramme(id);
  const updateProgramme = useUpdateProgramme(id);
  const back = () => navigate(`/programmes/${id}`);

  if (programmeQuery.isPending) return <LoadingState label="Loading programme…" />;
  if (programmeQuery.isError) return <ErrorState error={programmeQuery.error} onRetry={programmeQuery.refetch} />;

  const programme = programmeQuery.data;
  const isProject = programme.type === 'Project';

  const handleSubmit = async (values) => {
    await updateProgramme.mutateAsync(values);
    navigate(`/programmes/${id}`, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={`Edit ${isProject ? 'Project' : 'Programme'}`}
        subtitle={`${programme.programmeCode} · ${programme.programmeName}`}
        actions={
          <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={back}>
            Back
          </Button>
        }
      />
      <ProgrammeForm
        key={programme.id}
        mode="edit"
        code={programme.programmeCode}
        selfId={programme.id}
        defaultValues={toFormValues(programme)}
        onSubmit={handleSubmit}
        submitting={updateProgramme.isPending}
        submitError={updateProgramme.error}
        onCancel={back}
      />
    </>
  );
}
