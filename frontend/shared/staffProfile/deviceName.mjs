// A device as its owner knows it, read from what the browser said about itself at sign-in. The order matters: Edge,
// Opera and Samsung Internet also call themselves Chrome, and Chrome also calls itself Safari.
const BROWSERS = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\bOPR\/|\bOpera\b/, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Headless)?Chrome\/|\bCriOS\//, 'Chrome'],
  [/\bSafari\//, 'Safari'],
];
const SYSTEMS = [
  [/\biPhone\b/, 'iPhone', true],
  [/\biPad\b/, 'iPad', true],
  [/\bAndroid\b/, 'Android', true],
  [/\bWindows\b/, 'Windows'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bMac OS X\b|\bMacintosh\b/, 'Mac'],
  [/\bLinux\b/, 'Linux'],
];

/** `{ browser, system, handheld }`; a part that the text does not tell is null. */
export function readDevice(userAgent) {
  const text = String(userAgent ?? '');
  const system = SYSTEMS.find(([sign]) => sign.test(text));
  return {
    browser: BROWSERS.find(([sign]) => sign.test(text))?.[1] ?? null,
    system: system?.[1] ?? null,
    handheld: Boolean(system?.[2]),
  };
}

/** «Chrome على Windows» / "Chrome on Windows". */
export function deviceName(userAgent, english) {
  const { browser, system } = readDevice(userAgent);
  if (browser && system) return english ? `${browser} on ${system}` : `${browser} على ${system}`;
  return browser ?? system ?? (english ? 'Unknown device' : 'جهاز غير معروف');
}
