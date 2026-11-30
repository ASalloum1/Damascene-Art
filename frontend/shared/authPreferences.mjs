const DEFAULTS = { language: 'ar', theme: 'system' };
const STORAGE_KEYS = {
  customer: {
    language: 'damascene.auth.customer.language.v1',
    theme: 'damascene.auth.customer.theme.v1',
  },
  staff: {
    language: 'damascene.auth.staff.language.v1',
    theme: 'damascene.auth.staff.theme.v1',
  },
};
const VALID_VALUES = {
  language: ['ar', 'en'],
  theme: ['system', 'light', 'dark'],
};

export function readAuthPreferences(scope) {
  const keys = STORAGE_KEYS[scope];
  if (!keys) return { ...DEFAULTS };

  try {
    const storage = globalThis.localStorage;
    const language = storage?.getItem(keys.language);
    const theme = storage?.getItem(keys.theme);
    return {
      language: VALID_VALUES.language.includes(language) ? language : DEFAULTS.language,
      theme: VALID_VALUES.theme.includes(theme) ? theme : DEFAULTS.theme,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeAuthPreference(scope, preference, value) {
  const key = STORAGE_KEYS[scope]?.[preference];
  if (!key || !VALID_VALUES[preference]?.includes(value)) return DEFAULTS[preference];

  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // The current screen still reflects the preference when storage is unavailable.
  }
  return value;
}
