// Secret values never reach the terminal or a log: every known value is replaced with
// [redacted] wherever the dev tools print it.
import { readEnvFile } from './env-file.mjs';
import { GMAIL_KEYS, GOOGLE_KEYS } from './layout.mjs';

// Values to hide in the output: every key, secret, token and password in the .env files, the
// store's Gmail address, its client ID at Google, and every value in the secrets files.
export function secretValues(layout) {
  const values = [];
  const files = [layout.backend.envFile, ...Object.values(layout.services).map((service) => service.envFile)];
  for (const file of files) {
    for (const [key, value] of readEnvFile(file).values) {
      if ((/(KEY|SECRET|TOKEN|PASSWORD)$/i.test(key) || [...GMAIL_KEYS, ...GOOGLE_KEYS].includes(key)) && value) values.push(value);
    }
  }
  for (const file of [layout.secretsFile, layout.jevSecretsFile, layout.gmailSecretsFile, layout.googleSecretsFile]) {
    for (const value of readEnvFile(file).values.values()) if (value) values.push(value);
  }
  return values;
}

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
