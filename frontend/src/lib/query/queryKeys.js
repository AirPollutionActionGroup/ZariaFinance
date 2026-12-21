/**
 * Central query-key factory.
 *
 * Keys are hierarchical so invalidation can be performed at any level,
 * e.g. invalidating queryKeys.donors.all() refetches lists and details.
 */
export const queryKeys = {
  donors: {
    all: () => ['donors'],
    list: (search) => ['donors', 'list', { search: search || '' }],
    detail: (id) => ['donors', 'detail', String(id)],
  },
  programmes: {
    all: () => ['programmes'],
    detail: (id) => ['programmes', 'detail', String(id)],
  },
  funding: {
    all: () => ['funding'],
    list: (filters) => ['funding', 'list', filters || {}],
    detail: (id) => ['funding', 'detail', String(id)],
    history: (id) => ['funding', 'history', String(id)],
  },
  fxRates: {
    all: () => ['fxRates'],
    lookup: (currency, date) => ['fxRates', 'lookup', { currency: currency || '', date: date || '' }],
  },
  users: {
    all: () => ['users'],
  },
  organisations: {
    all: () => ['organisations'],
    list: (search) => ['organisations', 'list', { search: search || '' }],
    detail: (id) => ['organisations', 'detail', String(id)],
  },
  roles: {
    all: () => ['roles'],
    list: (search) => ['roles', 'list', { search: search || '' }],
    detail: (id) => ['roles', 'detail', String(id)],
    assignedUsers: (id) => ['roles', 'assignedUsers', String(id)],
  },
  userRequests: {
    all: () => ['userRequests'],
    detail: (id) => ['userRequests', 'detail', String(id)],
  },
  tallyMappings: {
    all: () => ['tallyMappings'],
  },
  geographyMasters: {
    all: () => ['geographyMasters'],
    list: (level) => ['geographyMasters', level],
  },
  geography: {
    all: () => ['geography'],
    countries: () => ['geography', 'countries'],
    states: (countryId) => ['geography', 'states', String(countryId)],
    cities: (stateId) => ['geography', 'cities', String(stateId)],
  },
  paymentModes: {
    all: () => ['paymentModes'],
    list: (search) => ['paymentModes', 'list', { search: search || '' }],
  },
  vendors: {
    all: () => ['vendors'],
    list: (search) => ['vendors', 'list', { search: search || '' }],
    detail: (id) => ['vendors', 'detail', String(id)],
  },
  departments: {
    all: () => ['departments'],
    list: (search) => ['departments', 'list', { search: search || '' }],
  },
  designations: {
    all: () => ['designations'],
    list: (search) => ['designations', 'list', { search: search || '' }],
  },
  donorTypes: {
    all: () => ['donorTypes'],
    list: (search) => ['donorTypes', 'list', { search: search || '' }],
  },
  releaseCriterionTypes: {
    all: () => ['releaseCriterionTypes'],
    list: (search, activeOnly) => ['releaseCriterionTypes', 'list', { search: search || '', activeOnly: Boolean(activeOnly) }],
  },
  overBudgetReasons: {
    all: () => ['overBudgetReasons'],
    list: (search, activeOnly) => ['overBudgetReasons', 'list', { search: search || '', activeOnly: Boolean(activeOnly) }],
  },
  documentTypes: {
    all: () => ['documentTypes'],
    list: (search, activeOnly) => ['documentTypes', 'list', { search: search || '', activeOnly: Boolean(activeOnly) }],
  },
  budgetCategories: {
    all: () => ['budgetCategories'],
    list: (search) => ['budgetCategories', 'list', { search: search || '' }],
  },
  outflow: {
    all: () => ['outflow'],
    list: (financialYear) => ['outflow', 'list', { financialYear: financialYear || '' }],
    detail: (id) => ['outflow', 'detail', String(id)],
  },
  debitNotes: {
    all: () => ['debitNotes'],
    list: () => ['debitNotes', 'list'],
    detail: (code) => ['debitNotes', 'detail', String(code)],
    fundSuggestions: (params) => ['debitNotes', 'fundSuggestions', params || {}],
    fundSuggestionWeights: () => ['debitNotes', 'fundSuggestionWeights'],
  },
  creditNotes: {
    all: () => ['creditNotes'],
    list: () => ['creditNotes', 'list'],
    detail: (code) => ['creditNotes', 'detail', String(code)],
  },
  journalEntries: {
    all: () => ['journalEntries'],
    list: () => ['journalEntries', 'list'],
    detail: (code) => ['journalEntries', 'detail', String(code)],
  },
  budgets: {
    all: () => ['budgets'],
    list: () => ['budgets', 'list'],
    detail: (id) => ['budgets', 'detail', String(id)],
    categoryUsage: () => ['budgets', 'categoryUsage'],
  },
  paymentTypeGroups: {
    all: () => ['paymentTypeGroups'],
    list: (search) => ['paymentTypeGroups', 'list', { search: search || '' }],
  },
  paymentTypeLedgers: {
    all: () => ['paymentTypeLedgers'],
    list: (search) => ['paymentTypeLedgers', 'list', { search: search || '' }],
  },
  financialYears: {
    all: () => ['financialYears'],
  },
  bankDetails: {
    all: () => ['bankDetails'],
    list: (search) => ['bankDetails', 'list', { search: search || '' }],
    detail: (id) => ['bankDetails', 'detail', id],
  },
  employees: {
    all: () => ['employees'],
    list: (search) => ['employees', 'list', { search: search || '' }],
    detail: (id) => ['employees', 'detail', String(id)],
    updateLogs: (id) => ['employees', 'updateLogs', String(id)],
  },
  employeeAllocations: {
    all: () => ['employeeAllocations'],
    list: () => ['employeeAllocations', 'list'],
    history: (employeeId) => ['employeeAllocations', 'history', String(employeeId)],
  },
  inflowBudgetLines: {
    all: () => ['inflowBudgetLines'],
    detail: (id) => ['inflowBudgetLines', 'detail', String(id)],
  },
};
