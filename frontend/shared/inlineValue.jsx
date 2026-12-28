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

// For copy built as one string: each signed dollar amount ("−$5", "+$1,000.00", "$220") becomes
// its own LTR run, so in Arabic its sign stays before the $ (ADR 0037, 0039). The text is unchanged.
// One wrapping span keeps the copy a single item inside an inline-flex pill, so no gap opens around the amounts.
// A subtraction in the copy needs a space before the amount ("… − $5"), or it is read as a negative sign.
export function isolateMoney(text) {
  if (typeof text !== 'string') return text;
  const parts = text.split(/([+−-]?\$[\d,]+(?:\.\d+)?)/);
  if (parts.length === 1) return text;
  return <span>{parts.map((part, index) => (index % 2 ? <bdi key={index} dir="ltr" className="one-line">{part}</bdi> : part))}</span>;
}

// For copy that holds a name and amounts: `write` puts the name it is given into the sentence.
// The name keeps its own direction and every amount stays one LTR run, inside one span as above.
export function nameAndMoney(name, write) {
  const marker = '\ufffc';
  const [before, after = ''] = write(marker).split(marker);
  return <span>{isolateMoney(before)}<bdi>{name}</bdi>{isolateMoney(after)}</span>;
}
