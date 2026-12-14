// Plain-text destinations (native options, string formatters and PDF text) cannot contain <bdi>.
export function isolateText(value) {
  return value == null || value === '' ? '' : `\u2068${value}\u2069`;
}

// Ask the browser to resolve the same first-strong direction as an HTML block.
// The final mark supplies the report's direction if the value has no strong character.
export function pdfTextStyle(value, fallback = 'rtl') {
  const probe = document.createElement('span');
  probe.dir = 'auto';
  probe.textContent = String(value ?? '') + (fallback === 'rtl' ? '\u200f' : '\u200e');
  return probe.matches(':dir(rtl)')
    ? { direction: 'rtl', textAlign: 'right' }
    : { direction: 'ltr', textAlign: 'left' };
}
