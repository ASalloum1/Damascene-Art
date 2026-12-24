/** What the focused field looks like now. Sent to the page as source text, so it must stay self-contained. */
function focusedNote() {
  const box = document.activeElement;
  const inputs = [...(box.closest('form, [role="dialog"], dialog') ?? document.body)
    .querySelectorAll('select, input:not([type="checkbox"], [type="radio"], [type="file"], [type="hidden"])')]
    .filter((input) => input.checkVisibility())
    .map((input) => input.offsetHeight);
  return {
    tag: box.tagName,
    height: box.offsetHeight,
    resize: getComputedStyle(box).resize,
    scrolls: box.scrollHeight > box.clientHeight + 1,
    inputHeight: inputs.length ? Math.min(...inputs) : 0,
  };
}

/**
 * What is wrong with a short note of the staff panels: it has no resize handle, starts at one line that
 * is no lower than the inputs beside it, grows with its text up to a limit, then scrolls inside (#179).
 * Leaves the field empty.
 */
export async function growingNoteProblems(browser, field) {
  const withLines = async (count) => {
    await field.fill(Array(count).fill('س').join('\n'));
    return browser.evaluate(focusedNote);
  };
  const long = await withLines(40);
  const five = await withLines(5);
  const two = await withLines(2);
  const one = await withLines(1);
  const empty = await withLines(0);
  if (empty.tag !== 'TEXTAREA') return [`the focused element is ${empty.tag}, not the note`];
  return [
    empty.resize !== 'none' && `it has a resize handle (${empty.resize})`,
    empty.height !== one.height && `empty it is ${empty.height}px, with one line ${one.height}px`,
    empty.height < empty.inputHeight && `one line (${empty.height}px) is lower than the inputs beside it (${empty.inputHeight}px)`,
    two.height <= one.height && `a second line does not make it higher than ${one.height}px`,
    five.height <= two.height && `five lines do not make it higher than two (${two.height}px)`,
    five.scrolls && 'five lines already scroll',
    (!long.scrolls || long.height > 400) && `forty lines take ${long.height}px${long.scrolls ? '' : ' and do not scroll'}`,
  ].filter(Boolean);
}
