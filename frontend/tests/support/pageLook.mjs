/**
 * What a rendered page looks like to a reader, measured in the page itself (#201): its
 * direction, how light its background is, small text below WCAG AA, interface text left in
 * Arabic, and sideways overflow. Pass it to `browser.evaluate`; it uses nothing from here.
 * Text the store or a customer typed sits in <bdi>, [dir=auto] or [lang=ar], so it may stay
 * in Arabic on an English page.
 */
export async function readPageLook() {
  await document.fonts.ready;
  // Loaded: nothing says so any more, and the page stood still for a moment.
  const loading = () => /جار[يٍ] (ال)?تحميل|Loading/.test(document.querySelector('main')?.innerText ?? 'Loading');
  let changedAt = performance.now();
  const watcher = new MutationObserver(() => { changedAt = performance.now(); });
  watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
  const deadline = performance.now() + 15_000;
  while (performance.now() < deadline && (loading() || performance.now() - changedAt < 400)) {
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  watcher.disconnect();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  // The canvas resolves every CSS colour form, such as color-mix() results, to RGBA.
  const rgba = (color) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const luminance = (color) => {
    const [r, g, b] = color.slice(0, 3).map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (one, two) => {
    const [light, dark] = [luminance(one), luminance(two)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  // The colours painted behind an element; null when a picture or a gradient is among them.
  const behind = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none') return null;
      const color = rgba(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 1) break;
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
  };
  const seen = (element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    && element.getBoundingClientRect().width > 1;

  const lowContrast = [];
  const arabic = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    const element = node.parentElement;
    if (!text || element.closest('script, style') || !seen(element)) continue;
    // The two system locations have English names (storeDisplayName), so theirs count anywhere.
    const systemStore = ['المتجر الإلكتروني', 'المستودع المركزي'].includes(text);
    if (systemStore || (/[\u0600-\u06FF]/.test(text) && !element.closest('bdi, [dir="auto"], [lang="ar"]'))) arabic.push(text);
    if (element.closest(':disabled, [aria-disabled="true"], select, .skip-link')) continue;
    const background = behind(element);
    if (!background) continue;
    const style = getComputedStyle(element);
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const ratio = contrast(over(rgba(style.color), background), background);
    if (ratio < (large ? 3 : 4.5)) lowContrast.push(`${text.slice(0, 40)} (${ratio.toFixed(2)})`);
  }
  for (const element of document.querySelectorAll('nav, input, textarea, form, section, aside')) {
    for (const name of ['aria-label', 'placeholder']) {
      const value = element.getAttribute(name);
      if (value && seen(element) && /[\u0600-\u06FF]/.test(value)) arabic.push(`${name}: ${value}`);
    }
  }
  const page = document.querySelector('main');
  return {
    loading: loading(),
    dir: document.documentElement.dir,
    brightness: luminance(behind(page.firstElementChild ?? page) ?? behind(page)),
    lowContrast,
    arabic,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  };
}

/** What is wrong with a look for the chosen language and theme, one line per problem. */
export function lookProblems(look, { language, theme, where }) {
  const problems = [];
  if (look.loading) problems.push('still loading');
  if (look.dir !== (language === 'en' ? 'ltr' : 'rtl')) problems.push(`dir ${look.dir}`);
  if (theme === 'dark' ? look.brightness > 0.05 : look.brightness < 0.7) {
    problems.push(`brightness ${look.brightness.toFixed(2)}`);
  }
  if (look.overflow > 0) problems.push(`${look.overflow}px too wide`);
  problems.push(...look.lowContrast.map((text) => `low contrast, ${text}`));
  if (language === 'en') problems.push(...look.arabic.map((text) => `Arabic, ${text}`));
  return problems.map((problem) => `${where}: ${problem}`);
}
