/** How a figure stands against the one before it, the same words on every page: «أعلى 12%». Null where a percentage would say nothing. */
export function changeWords(percent, english) {
  if (percent === null || percent === undefined) return null;
  if (percent === 0) return { way: 'same', text: english ? 'Same' : 'مثله' };
  const more = percent > 0;
  const way = more ? 'more' : 'less';
  // Beside almost nothing the percentage runs into the thousands and says no more than this.
  if (Math.abs(percent) > 999) return { way, text: english ? (more ? 'Far above' : 'Far below') : (more ? 'أعلى بكثير' : 'أقل بكثير') };
  return { way, text: `${english ? (more ? 'Up' : 'Down') : (more ? 'أعلى' : 'أقل')} ${Math.abs(percent).toLocaleString('en-US')}%` };
}
