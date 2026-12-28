/**
 * What a rendered page looks like to a reader, measured in the page itself (#201): its
 * address, direction, how light its background is, white cards left on a dark page, small text
 * and icon buttons below WCAG AA, colours that lost their value, interface text left in Arabic,
 * and sideways overflow. Pass it to `browser.evaluate`; it uses nothing from here.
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
  // The bar over a staff page. The page's name and actions lie on it (#404), although they are the page's own in
  // the document: what is painted behind them is the bar, as long as they really stand within it.
  const bar = document.querySelector('[data-role] > header');
  const below = (node, element) => {
    if (!bar || !node.matches('[data-staff-page-head]')) return node.parentElement;
    const [frame, box] = [bar.getBoundingClientRect(), element.getBoundingClientRect()];
    const middle = (box.top + box.bottom) / 2;
    return middle > frame.top && middle < frame.bottom ? bar : node.parentElement;
  };
  // The darkest and the lightest colour painted behind an element: the same one twice, unless a
  // gradient is among the layers. Null over a picture or for text filled by its own gradient.
  const behind = (element) => {
    if (getComputedStyle(element).backgroundClip.includes('text')) return null;
    const layers = [];
    for (let node = element; node; node = below(node, element)) {
      const style = getComputedStyle(node);
      if (style.backgroundImage.includes('url(')) return null;
      // A gradient drawn once at its own size is a line or a corner, not what the text stands on.
      const drawn = style.backgroundSize === 'auto' || !style.backgroundRepeat.startsWith('no-repeat');
      const stops = (drawn && style.backgroundImage.match(/[a-z]+\([^()]*\)/g)?.map(rgba)) || [];
      if (stops.length) layers.push(stops);
      const color = rgba(style.backgroundColor);
      if (color[3] > 0) layers.push([color]);
      if (color[3] === 1 || (stops.length && stops.every((stop) => stop[3] === 1))) break;
    }
    return layers.reverse().reduce((under, layer) => {
      const mixed = under.flatMap((ground) => layer.map((color) => over(color, ground)));
      mixed.sort((one, two) => luminance(one) - luminance(two));
      return [mixed[0], mixed.at(-1)];
    }, [[255, 255, 255], [255, 255, 255]]);
  };
  // Contrast against the harder of the two.
  const contrastOver = (color, grounds) => Math.min(...grounds.map((ground) => contrast(over(rgba(color), ground), ground)));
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
    const ratio = contrastOver(style.color, background);
    if (ratio < (large ? 3 : 4.5)) lowContrast.push(`${text.slice(0, 40)} (${ratio.toFixed(2)})`);
  }
  for (const element of document.querySelectorAll('nav, input, textarea, form, section, aside')) {
    for (const name of ['aria-label', 'placeholder']) {
      const value = element.getAttribute(name);
      if (value && seen(element) && /[\u0600-\u06FF]/.test(value)) arabic.push(`${name}: ${value}`);
    }
  }
  // A placeholder is text too, and an icon alone on a button needs 3:1.
  for (const field of document.querySelectorAll('input:placeholder-shown:enabled, textarea:placeholder-shown:enabled')) {
    const background = seen(field) && behind(field);
    if (!background) continue;
    const ratio = contrastOver(getComputedStyle(field, '::placeholder').color, background);
    if (ratio < 4.5) lowContrast.push(`placeholder ${field.placeholder} (${ratio.toFixed(2)})`);
  }
  // An empty free-text field has no language yet, so its cursor stands where the page starts.
  const wrongSide = [...document.querySelectorAll('input[dir="auto"], textarea[dir="auto"]')]
    .filter((field) => !field.value && seen(field)
      && getComputedStyle(field).direction !== getComputedStyle(field.parentElement).direction)
    .map((field) => field.name || field.id || field.getAttribute('aria-label'));
  for (const icon of document.querySelectorAll(':is(button:enabled, a) > svg:only-child')) {
    const background = seen(icon) && !icon.parentElement.textContent.trim() && behind(icon);
    if (!background) continue;
    const ratio = contrastOver(getComputedStyle(icon).color, background);
    if (ratio < 3) lowContrast.push(`icon ${icon.parentElement.getAttribute('aria-label')} (${ratio.toFixed(2)})`);
  }

  // Large light areas, which a dark page must not have, and colour names without a value: two
  // names that point at each other lose both, and the text silently takes its parent's colour.
  // The frame round a dark staff page is pearl (#404): the bar and the sign-in's side, in that one colour only.
  const lightAreas = [];
  const framed = (element, ground) => element.closest('[data-role] > header, [data-staff-page-head], [data-auth-theme] aside')
    && luminance(rgba(getComputedStyle(element).getPropertyValue('--color-frame'))) === luminance(ground);
  const lostColors = new Set();
  const names = ['navy', 'white', 'cream', 'gold', 'gold-dark', 'red', 'green', 'orange', 'blue', 'text-primary', 'text-secondary'];
  for (const element of document.body.querySelectorAll('*')) {
    if (element.closest('svg, canvas, .maplibregl-map')) continue;
    const style = getComputedStyle(element);
    for (const name of names) if (!style.getPropertyValue(`--color-${name}`)) lostColors.add(name);
    const { width, height } = element.getBoundingClientRect();
    if (width < 160 || height < 60 || rgba(style.backgroundColor)[3] < 0.5 || !seen(element)) continue;
    const background = behind(element);
    if (background && luminance(background[0]) > 0.5 && !framed(element, background[0])) lightAreas.push(element.className?.toString().slice(0, 60) || element.tagName);
  }
  const page = document.querySelector('main');
  const body = page.querySelector('[data-page-body]') ?? page.firstElementChild ?? page;
  return {
    path: window.location.pathname,
    loading: loading(),
    lightAreas,
    lostColors: [...lostColors],
    dir: document.documentElement.dir,
    brightness: luminance((behind(body) ?? behind(page))[0]),
    lowContrast,
    wrongSide,
    arabic,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  };
}

/** What is wrong with a look for the chosen language and theme, one line per problem. */
export function lookProblems(look, { language, theme, where, path }) {
  const problems = [];
  if (path && look.path.replace(/\/$/, '') !== path.replace(/\/$/, '')) problems.push(`opened ${look.path}`);
  if (look.loading) problems.push('still loading');
  if (look.dir !== (language === 'en' ? 'ltr' : 'rtl')) problems.push(`dir ${look.dir}`);
  if (theme === 'dark' ? look.brightness > 0.05 : look.brightness < 0.7) {
    problems.push(`brightness ${look.brightness.toFixed(2)}`);
  }
  if (theme === 'dark') problems.push(...look.lightAreas.map((area) => `light area, ${area}`));
  problems.push(...look.lostColors.map((name) => `--color-${name} has no value`));
  if (look.overflow > 0) problems.push(`${look.overflow}px too wide`);
  problems.push(...look.lowContrast.map((text) => `low contrast, ${text}`));
  problems.push(...look.wrongSide.map((field) => `empty field on the wrong side, ${field}`));
  if (language === 'en') problems.push(...look.arabic.map((text) => `Arabic, ${text}`));
  return problems.map((problem) => `${where}: ${problem}`);
}
