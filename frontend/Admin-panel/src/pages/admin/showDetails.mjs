/** Under 1050 px the details stand below the list: a chosen record is brought into sight. */
export function showDetails() {
  if (window.matchMedia('(max-width: 1050px)').matches) document.getElementById('record-details')?.focus();
}
