/**
 * Plug-and-play module registry (Open/Closed Principle).
 *
 * A module is a self-contained feature package that declares:
 *   {
 *     id:        'donor-management'      // permission + registry key
 *     title:     'Donor Management'
 *     navSection:'CORE LAYERS'           // default sidebar group label
 *     navItems:  [{ label, path, icon, section }] // entries shown in the sidebar;
 *                                         // `section` overrides navSection per item
 *     routes:    [{ path, element }]     // mounted under the app shell
 *   }
 *
 * Adding a new business domain (Budget, Forecast, HR, …) means creating a
 * feature folder that exports such a definition and listing it once in
 * app/modules.js. No router, layout or navigation code changes.
 */

const registry = new Map();

export function registerModule(moduleDef) {
  if (!moduleDef?.id) {
    throw new Error('Module definition requires an id');
  }
  if (registry.has(moduleDef.id)) {
    throw new Error(`Module "${moduleDef.id}" is already registered`);
  }
  registry.set(moduleDef.id, Object.freeze({ navItems: [], routes: [], ...moduleDef }));
}

export function getModules() {
  return Array.from(registry.values());
}

export function getModuleRoutes() {
  return getModules().flatMap((mod) =>
    // A route may name its own permission module (e.g. 'employee-list') inside a bigger module.
    mod.routes.map((route) => ({ ...route, moduleId: route.moduleId || mod.id })),
  );
}

/** Sidebar model: sections in declaration order, filtered by permission. */
export function getNavSections(user, canView) {
  const sections = [];
  const byLabel = new Map();
  for (const mod of getModules()) {
    for (const item of mod.navItems) {
      // An item may name its own permission module; otherwise it uses its module's.
      const moduleId = item.moduleId || mod.id;
      if (!canView(user, moduleId)) continue;
      const label = item.section || mod.navSection || '';
      if (!byLabel.has(label)) {
        const section = { label, items: [] };
        byLabel.set(label, section);
        sections.push(section);
      }
      byLabel.get(label).items.push({ ...item, moduleId });
    }
  }
  return sections;
}

/** Test seam — production code must not call this. */
export function clearRegistryForTests() {
  registry.clear();
}
