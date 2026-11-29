const LEGACY_CREDENTIAL_KEYS = ['token', 'user'];

export function clearLegacyBrowserCredentials() {
  let storage;
  try {
    storage = globalThis.window?.localStorage;
  } catch {
    return;
  }

  if (!storage) return;

  for (const key of LEGACY_CREDENTIAL_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // Browser storage can be unavailable in private or restricted contexts.
    }
  }
}
