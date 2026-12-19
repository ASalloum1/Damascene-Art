// Keeps the staff toast region above an open modal <dialog> (#297 owner review, 2026-12-19).
//
// A modal dialog makes the rest of the page inert: "every node that is connected to document, with
// the exception of the subject element and its flat tree descendants, must become inert" (WHATWG
// HTML §6.3.1, Modal dialogs and inert subtrees). A popover left in <body> is in the top layer but
// still inert, so it ignores clicks; in Chromium 159 and Firefox 156 `elementFromPoint` hit the
// dialog, not the popover's close X. So while a toast shows over a modal dialog, the region moves
// into the topmost one and becomes a manual popover there: it paints above that dialog and its
// backdrop, and the top layer frees it from the dialog's overflow and transforms. With no modal
// dialog open, or no toast, the region stays in <body> with no popover attribute, as before.
//
// `host` is a `display: contents` element this code owns and moves; React portals the region into
// it, so React never sees its own nodes reparented. Returns `{ update(active, raise), dispose() }`.
export function keepToastsAboveModalDialogs(host, region) {
  const doc = host.ownerDocument;
  doc.body.append(host);
  // Without the Popover API (it came with `:modal` support) the region keeps today's place.
  if (typeof region.showPopover !== 'function') return { update() {}, dispose: () => host.remove() };
  // Modal dialogs in the order they opened. The last is the topmost: document order is not top-layer
  // order, for example when sibling dialogs open in reverse order.
  const opened = [];
  let active = false;

  function topmostModal() {
    const open = [...doc.querySelectorAll('dialog:modal')];
    for (let i = opened.length - 1; i >= 0; i -= 1) if (!open.includes(opened[i])) opened.splice(i, 1);
    // Dialogs already open when this started go underneath, in document order.
    opened.unshift(...open.filter((dialog) => !opened.includes(dialog)));
    return opened.at(-1) ?? null;
  }

  function place(raise = false) {
    const dialog = active ? topmostModal() : null;
    const target = dialog ?? doc.body;
    // Moving a shown popover hides it (HTML infrastructure, "removing steps": an element with a
    // popover attribute runs "hide popover"; seen in both browsers), so it is shown again below.
    const moved = host.parentNode !== target;
    if (moved) target.append(host);
    if (!dialog) {
      if (region.matches(':popover-open')) region.hidePopover();
      region.removeAttribute('popover');
      return;
    }
    if (region.getAttribute('popover') !== 'manual') region.setAttribute('popover', 'manual');
    if (region.matches(':popover-open')) {
      // Showing again restarts the toasts' progress bars, so only when another popover may sit above.
      const covered = [...doc.querySelectorAll(':popover-open')].some((element) => element !== region);
      if (!moved && !(raise && covered)) return;
      region.hidePopover();
    }
    region.showPopover();
  }

  const observer = new MutationObserver((records) => {
    for (const { type, target } of records) {
      if (type !== 'attributes' || target.localName !== 'dialog' || !target.matches(':modal')) continue;
      const index = opened.indexOf(target);
      if (index >= 0) opened.splice(index, 1);
      opened.push(target);
    }
    if (active) place();
  });
  // `open` tracks the dialog order; while a toast shows, `childList` also catches a dialog that is
  // removed while still open, which takes the region with it.
  const watch = () =>
    observer.observe(doc.documentElement, { subtree: true, attributeFilter: ['open'], childList: active });

  watch();
  return {
    update(nextActive, raise = false) {
      active = nextActive;
      watch();
      place(raise);
    },
    dispose() {
      observer.disconnect();
      active = false;
      place();
      host.remove();
    },
  };
}
