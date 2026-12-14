// The existing copy formatters return plain strings. Format with a placeholder so
// a name that also occurs in the translated words cannot match the wrong substring.
export function inlineValue(format, value, ...rest) {
  const marker = '\ufffc';
  const [before, after] = format(marker, ...rest).split(marker);
  if (after === undefined) return before;
  return <>{before}<bdi>{value}</bdi>{after}</>;
}
