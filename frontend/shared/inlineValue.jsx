import { Fragment } from 'react';

// The existing copy formatters return plain strings. Format with a placeholder so
// a name that also occurs in the translated words cannot match the wrong substring.
export function inlineValue(format, value, ...rest) {
  const marker = '\ufffc';
  const [before, after] = format(marker, ...rest).split(marker);
  if (after === undefined) return before;
  return <>{before}{value}{after}</>;
}

// For display only. Keep the original values for filters, exports and comparisons.
export function isolatedList(values, separator) {
  return values.filter(Boolean).map((value, index) => (
    <Fragment key={index}>{index > 0 ? separator : ''}<bdi>{value}</bdi></Fragment>
  ));
}
