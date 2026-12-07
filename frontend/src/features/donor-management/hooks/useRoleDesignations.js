import { useMemo } from 'react';
import { useDesignations } from '../../masters/hooks/useDesignations.js';

/**
 * The "who" for a disbursement criterion or reminder (verification sign-off,
 * responsible role): the active designations from Master Configuration → Designation.
 * Org-level roles with no department (CEO, CFO, Programme Manager, …) come first;
 * the department ones follow as "Name · Department", so the list is never empty
 * while any designation exists.
 */
export function useRoleDesignations() {
  const designationsQuery = useDesignations();

  const options = useMemo(() => {
    const active = (designationsQuery.data || []).filter((d) => d.status === 'ACTIVE');
    const byName = (a, b) => a.name.localeCompare(b.name);
    const orgLevel = active.filter((d) => d.departmentId == null).sort(byName);
    const inDepartment = active
      .filter((d) => d.departmentId != null)
      .sort((a, b) => (a.departmentName || '').localeCompare(b.departmentName || '') || byName(a, b));
    return [
      ...orgLevel.map((d) => ({ value: d.id, label: d.name })),
      ...inDepartment.map((d) => ({
        value: d.id,
        label: d.departmentName ? `${d.name} · ${d.departmentName}` : d.name,
      })),
    ];
  }, [designationsQuery.data]);

  return { ...designationsQuery, options };
}
