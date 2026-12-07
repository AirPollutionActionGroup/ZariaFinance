import { releaseCriterionTypeApi } from '../api/releaseCriterionTypeApi.js';
import { MASTER_STATUS_LABEL } from '../constants.js';

/**
 * The extra fields a release criterion asks for, by the type's form. The set is
 * fixed in code (each has its own fields and checks); the types are the master.
 */
export const CRITERION_FORMS = Object.freeze([
  { value: 'NONE', label: 'No extra fields', hint: 'e.g. On Signing, a report, an approval' },
  { value: 'DATE', label: 'Release date', hint: 'Asks for the date it is released on' },
  { value: 'MILESTONE', label: 'Milestone and sign-off', hint: 'Milestone name, who signs it off, target date' },
  { value: 'THRESHOLD', label: 'Utilisation % and basis', hint: 'How much must be spent first' },
  { value: 'DESCRIPTION', label: 'Description', hint: 'A written condition' },
]);

/** ReleaseCriterionTypeResponse → view model. */
const fromResponse = (dto) => ({
  ...dto,
  description: dto.description || '',
  usedCount: Number(dto.usedCount) || 0,
  sortOrder: Number(dto.sortOrder) || 0,
  needsReminder: Boolean(dto.needsReminder),
  system: Boolean(dto.system),
  formLabel: dto.formLabel || CRITERION_FORMS.find((f) => f.value === dto.form)?.label || dto.form,
  statusLabel: MASTER_STATUS_LABEL[dto.status] || dto.status || '—',
});

const toPayload = (values) => ({
  name: values.name.trim(),
  description: values.description?.trim() || null,
  form: values.form,
  needsReminder: Boolean(values.needsReminder),
  sortOrder: values.sortOrder === '' || values.sortOrder == null ? null : Number(values.sortOrder),
});

/**
 * Release criterion type master — what must happen before a tranche is released
 * (On Signing, Fixed Date, Donor Approval, …). A criterion stores the type's code.
 */
export const releaseCriterionTypeService = {
  async listTypes(search) {
    return (await releaseCriterionTypeApi.list(search)).map(fromResponse);
  },

  /** Active types only, in list order — for the funding form. */
  async listActiveTypes() {
    return (await releaseCriterionTypeApi.list('', true)).map(fromResponse);
  },

  async createType(values) {
    return fromResponse(
      await releaseCriterionTypeApi.create({ ...toPayload(values), status: values.status !== 'INACTIVE' }),
    );
  },

  async updateType(id, values) {
    return fromResponse(await releaseCriterionTypeApi.update(id, toPayload(values)));
  },

  async activateType(id) {
    await releaseCriterionTypeApi.activate(id);
  },

  async deactivateType(id) {
    await releaseCriterionTypeApi.deactivate(id);
  },

  async deleteType(id) {
    await releaseCriterionTypeApi.remove(id);
  },
};
