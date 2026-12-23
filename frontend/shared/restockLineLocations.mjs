// Order of the approved branch comparison (#86): the warehouse, the branches, then the online store.
const KIND_ORDER = { warehouse: 0, physical: 1, online: 2 };

/** The comparison's locations in reading order. Locations of one kind keep the server's order, by name. */
export function comparisonLocations(locations) {
  return locations.toSorted((left, right) => (KIND_ORDER[left.kind] ?? 1) - (KIND_ORDER[right.kind] ?? 1));
}
