/**
 * Read an optional Expo JSI native module from `globalThis.expo.modules` without
 * introducing a static `require()` that Metro would fail on if unlinked.
 */
export function getOptionalExpoModule<T = Record<string, unknown>>(moduleName: string): T | null {
  const expoGlobal = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo;
  const mod = expoGlobal?.modules?.[moduleName];
  return (mod as T | undefined) ?? null;
}
