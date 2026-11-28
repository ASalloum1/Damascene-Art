export function isLineOpen(line) {
  return ['open', 'partial', 'awaiting_purchase'].includes(line.status);
}

export function isRequestOpen(item) {
  if (item.type === 'restock') return item.lines.some(isLineOpen);
  return item.status === 'pending';
}
