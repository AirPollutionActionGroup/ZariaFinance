import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../lib/query/queryKeys.js';
import { geographyService } from '../../geography/services/geographyService.js';
import { useDonorTypes } from '../../masters/hooks/useDonorTypes.js';
import { useActiveDocumentTypes } from '../../masters/hooks/useDocumentTypes.js';
import { documentTypeAppliesTo, requiredDocumentTypes } from '../../masters/services/documentTypeService.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const isActive = (t) => t.status === 'ACTIVE' || t.status === true;
const HOUR = 60 * 60 * 1000;

/** 'Domestic' / 'DOMESTIC' / 'foreign' → 'DOMESTIC' | 'FOREIGN' | null. */
const domicileOf = (v) => {
  const s = String(v ?? '').trim().toUpperCase();
  return s === 'DOMESTIC' || s === 'FOREIGN' ? s : null;
};

/**
 * The donor import row editor's lists, from the masters — what the server
 * matches the row against: active donor types; ID types offered to the row's
 * domicile (the ones its donor type needs marked); countries; the country's
 * states (blank country with a state = India, as on import); the state's cities.
 * Each value is still typed or picked, and the row is checked again on save.
 */
export function useDonorImportOptions(draft) {
  const donorTypes = useDonorTypes();
  const docTypes = useActiveDocumentTypes();
  const countries = useQuery({
    queryKey: queryKeys.geography.countries(),
    queryFn: () => geographyService.listCountries(),
    staleTime: HOUR,
  });

  const domicile = domicileOf(draft.fundSourceDomicile);
  const countryName = String(draft.country ?? '').trim() || (String(draft.state ?? '').trim() ? 'India' : '');
  const country = (countries.data || []).find((c) => same(c.label, countryName)) || null;
  const states = useQuery({
    queryKey: queryKeys.geography.states(country?.value),
    queryFn: () => geographyService.listStates(country.value),
    enabled: Boolean(country),
    staleTime: HOUR,
  });
  const state = (states.data || []).find((s) => same(s.label, draft.state)) || null;
  const cities = useQuery({
    queryKey: queryKeys.geography.cities(state?.value),
    queryFn: () => geographyService.listCities(state.value),
    enabled: Boolean(state),
    staleTime: HOUR,
  });

  const activeTypes = (donorTypes.data || []).filter(isActive);
  const donorType = activeTypes.find((t) => same(t.name, draft.donorType)) || null;
  const required = donorType ? requiredDocumentTypes(docTypes.data || [], donorType.id, domicile) : [];
  const requiredIds = new Set(required.map((t) => String(t.id)));
  const idTypeOptions = (docTypes.data || [])
    .filter((t) => documentTypeAppliesTo(t, domicile))
    .map((t) => ({ value: t.name, label: requiredIds.has(String(t.id)) ? `Accepted for ${donorType.name} donors` : '' }))
    .sort((a, b) => Boolean(b.label) - Boolean(a.label) || a.value.localeCompare(b.value));

  const countryOptions = (countries.data || []).map((c) => ({ value: c.label }));
  const notIndia = countryOptions.filter((c) => !same(c.value, 'India'));
  const typed = (v) => String(v ?? '').trim();

  return {
    donorType: {
      // Types not offered to the row's domicile are left out (a type with no domiciles set is offered to both).
      options: activeTypes
        .filter((t) => !domicile || !(t.allowedFundSourceDomiciles || []).length || t.allowedFundSourceDomiciles.includes(domicile))
        .map((t) => ({ value: t.name })),
      loading: donorTypes.isPending,
      error: typed(draft.donorType) && !donorType && !donorTypes.isPending ? 'Not an active donor type — pick one' : null,
    },
    idType: {
      options: idTypeOptions,
      loading: docTypes.isPending,
      hint: required.length ? `${donorType.name} donors need one of: ${required.map((t) => t.name).join(', ')}` : null,
      error:
        required.length && typed(draft.idType) && !required.some((t) => same(t.name, draft.idType))
          ? `${donorType.name} donors need ${required.map((t) => t.name).join(' or ')}`
          : null,
    },
    country: {
      options: domicile === 'FOREIGN' ? notIndia : countryOptions,
      loading: countries.isPending,
      error: typed(draft.country) && !country && !countries.isPending ? 'Not a country in Masters — pick one' : null,
    },
    state: {
      options: (states.data || []).map((s) => ({ value: s.label })),
      loading: Boolean(country) && states.isPending,
      hint: country && !states.isPending && !(states.data || []).length ? `No states in Masters for ${country.label} — leave blank` : null,
      error:
        typed(draft.state) && country && !states.isPending && !state ? `Not a state of ${country.label} — pick one or leave blank` : null,
    },
    city: {
      options: (cities.data || []).map((c) => ({ value: c.label })),
      loading: Boolean(state) && cities.isPending,
      hint: state && !cities.isPending && !(cities.data || []).length ? `No cities in Masters for ${state.label} — leave blank` : null,
      error: typed(draft.city) && state && !cities.isPending && !(cities.data || []).some((c) => same(c.label, draft.city))
        ? `Not a city of ${state.label} — pick one or leave blank`
        : typed(draft.city) && !typed(draft.state) ? 'A city needs its state' : null,
    },
    foreignCountry: {
      options: notIndia,
      loading: countries.isPending,
      error: typed(draft.foreignCountry) && !notIndia.some((c) => same(c.value, draft.foreignCountry)) && !countries.isPending
        ? 'Not a country in Masters — pick one'
        : null,
    },
  };
}
