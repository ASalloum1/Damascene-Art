// Secret values never reach the terminal or a log: every known value is replaced with
// [redacted] wherever the dev tools print it.

// Values shorter than 6 characters would match ordinary text, so they are left alone.
export function redactor(secrets) {
  const values = [...new Set(secrets.filter((value) => typeof value === 'string' && value.length >= 6))]
    .sort((a, b) => b.length - a.length);
  return (line) => values.reduce((text, value) => text.split(value).join('[redacted]'), line);
}

// Redacts everything written to the streams, so check findings and error messages that quote
// a subprocess's output (php, pip, the Python helpers) are covered as well as the parts' lines.
export function redactStreams(secrets, streams = [process.stdout, process.stderr]) {
  const redact = redactor(secrets);
  for (const stream of streams) {
    const write = stream.write.bind(stream);
    stream.write = (chunk, ...rest) => write(
      typeof chunk === 'string' || Buffer.isBuffer(chunk) ? redact(chunk.toString()) : chunk,
      ...rest,
    );
  }
}
