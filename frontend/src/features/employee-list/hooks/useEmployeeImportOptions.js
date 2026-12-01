import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { geographyService } from '../../donor-management/services/geographyService.js';
import { useDepartments } from '../../masters/hooks/useDepartments.js';
import { useDesignations } from '../../masters/hooks/useDesignations.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const typed = (v) => String(v ?? '').trim();
const isActive = (t) => t.status === 'ACTIVE' || t.status === true;
const HOUR = 60 * 60 * 1000;

/**
 * The employee import row editor's lists, from the masters — what the server
 * matches the row against: active departments; that department's active
 * designations; India's states; the state's cities. Each value is still typed
 * or picked, and the row is checked again on save.
 */
export function useEmployeeImportOptions(draft) {
  const departments = useDepartments();
  const designations = useDesignations();
  const countries = useQuery({
    queryKey: queryKeys.geography.countries(),
    queryFn: () => geographyService.listCountries(),
    staleTime: HOUR,
  });
  const india = (countries.data || []).find((c) => same(c.label, 'India')) || null;
  const states = useQuery({
    queryKey: queryKeys.geography.states(india?.value),
    queryFn: () => geographyService.listStates(india.value),
    enabled: Boolean(india),
    staleTime: HOUR,
  });
  const state = (states.data || []).find((s) => same(s.label, draft.state)) || null;
  const cities = useQuery({
    queryKey: queryKeys.geography.cities(state?.value),
    queryFn: () => geographyService.listCities(state.value),
    enabled: Boolean(state),
    staleTime: HOUR,
  });

  const activeDepartments = (departments.data || []).filter(isActive);
  const department = activeDepartments.find((d) => same(d.name, draft.department)) || null;
  const designationList = (designations.data || []).filter((g) => isActive(g) && (!department || g.departmentId === department.id));
  const statesLoading = !countries.data || (Boolean(india) && states.isPending);

  return {
    department: {
      options: activeDepartments.map((d) => ({ value: d.name })),
      loading: departments.isPending,
      error: typed(draft.department) && !department && !departments.isPending ? 'Not an active department — pick one' : null,
    },
    designation: {
      // Before a department is picked every designation is offered, with its department.
      options: designationList.map((g) => ({ value: g.name, label: department ? '' : g.departmentName })),
      loading: designations.isPending,
      hint: department && !designations.isPending && !designationList.length ? `No active designations in ${department.name}` : null,
      error:
        typed(draft.designation) && department && !designations.isPending && !designationList.some((g) => same(g.name, draft.designation))
          ? `Not a designation of ${department.name} — pick one`
          : null,
    },
    state: {
      options: (states.data || []).map((s) => ({ value: s.label })),
      loading: statesLoading,
      error: typed(draft.state) && !statesLoading && !state ? 'Not a state of India — pick one' : null,
    },
    city: {
      options: (cities.data || []).map((c) => ({ value: c.label })),
      loading: Boolean(state) && cities.isPending,
      hint: state && !cities.isPending && !(cities.data || []).length ? `No cities in Masters for ${state.label} — leave blank` : null,
      error:
        typed(draft.city) && state && !cities.isPending && !(cities.data || []).some((c) => same(c.label, draft.city))
          ? `Not a city of ${state.label} — pick one or leave blank`
          : null,
    },
  };
}
