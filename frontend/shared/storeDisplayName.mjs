// The name of a store or site on a staff page (#243). A store has one stored name, in Arabic for the
// two system locations, so an English page names those two by their kind, in the wording the staff
// apps already use; a branch keeps its stored name in both languages.
const ENGLISH_SYSTEM_NAMES = { online: 'Online Store', warehouse: 'Central Warehouse' };

/**
 * @param store `{ name, kind }` or a workbench site `{ store_name, kind }`
 * @param english whether the page is in English
 */
export function storeDisplayName(store, english) {
  if (english && ENGLISH_SYSTEM_NAMES[store?.kind]) return ENGLISH_SYSTEM_NAMES[store.kind];
  return store?.name ?? store?.store_name ?? '';
}

/**
 * The stores a report can be read for: the working ones, and the chosen one even when it was disabled since. Without it
 * the list would say «كل المتاجر» over the figures of one store.
 */
export function storeChoices(stores, chosenId, english) {
  return stores
    .filter((store) => store.status === 'active' || String(store.id) === chosenId)
    .map((store) => ({
      value: String(store.id),
      label: `\u2068${storeDisplayName(store, english)}\u2069${store.status === 'active' ? '' : english ? ' (disabled)' : ' (معطّل)'}`,
    }));
}
