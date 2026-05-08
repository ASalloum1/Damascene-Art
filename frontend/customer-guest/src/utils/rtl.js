// RTL detection helper.
//
// Returns true when the input string contains at least one character in the
// Arabic Unicode block (U+0600..U+06FF). The check is intentionally narrow:
// the SceneEditor only needs to flip a single textarea between LTR and RTL,
// not perform full bidi resolution. Callers that want broader coverage
// (Hebrew, Persian variants, Syriac, etc.) should add the relevant ranges
// here rather than scattering the regex around the codebase.
//
// The regex is hoisted to module scope so we don't rebuild it on every
// keystroke — `isRTL` is called from PromptInput's onChange.
const ARABIC_RANGE_RE = /[؀-ۿ]/;

/**
 * Detect whether a string should be rendered right-to-left.
 *
 * @param {string|null|undefined} str
 * @returns {boolean}
 */
export function isRTL(str) {
  if (!str || typeof str !== 'string') return false;
  return ARABIC_RANGE_RE.test(str);
}

export default isRTL;
