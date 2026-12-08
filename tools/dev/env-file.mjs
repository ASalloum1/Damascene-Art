// Reads and updates .env files line by line. Values are returned to the caller and
// written to files; nothing here prints them.
import { chmodSync, copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';

const assignment = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=(.*)$/;

function unquote(raw, seen) {
  const text = raw.trim();
  if (text.startsWith("'")) {
    const end = text.indexOf("'", 1);
    return end === -1 ? text.slice(1) : text.slice(1, end);
  }
  if (text.startsWith('"')) {
    let value = '';
    for (let i = 1; i < text.length; i++) {
      const char = text[i];
      if (char === '"') break;
      if (char === '\\' && i + 1 < text.length) {
        const next = text[++i];
        value += next === 'n' ? '\n' : next === 't' ? '\t' : next;
      } else {
        value += char;
      }
    }
    return expand(value, seen);
  }
  // Unquoted: a `#` after whitespace starts a comment.
  return expand(text.replace(/\s+#.*$/, '').trim(), seen);
}

// `${NAME}` refers to a key defined earlier in the same file, as in phpdotenv and Vite.
function expand(value, seen) {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => seen.get(name) ?? '');
}

export function parseEnv(text) {
  const values = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(assignment);
    if (match) values.set(match[1], unquote(match[2], values));
  }
  return values;
}

export function readEnvFile(file) {
  if (!existsSync(file)) return { exists: false, values: new Map() };
  return { exists: true, values: parseEnv(readFileSync(file, 'utf8')) };
}

function format(value) {
  if (/^[A-Za-z0-9_\-.:/+=@,~]*$/.test(value)) return value;
  if (!value.includes("'")) return `'${value}'`;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$')}"`;
}

// Sets each key to its value, replacing every line that defines it and appending keys the
// file lacks. Returns the keys whose value changed. Other lines are kept as they are.
export function setEnvValues(file, updates) {
  const original = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const current = parseEnv(original);
  const changed = [...updates].filter(([key, value]) => current.get(key) !== value).map(([key]) => key);
  if (changed.length === 0) return [];

  const lines = original.length ? original.replace(/\n$/, '').split('\n') : [];
  const written = new Set();
  const next = lines.map((line) => {
    const key = line.match(assignment)?.[1];
    if (!key || !updates.has(key)) return line;
    written.add(key);
    return `${key}=${format(updates.get(key))}`;
  });
  for (const [key, value] of updates) {
    if (!written.has(key)) next.push(`${key}=${format(value)}`);
  }

  const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600;
  const temporary = `${file}.tmp-${process.pid}`;
  writeFileSync(temporary, `${next.join('\n')}\n`, { mode });
  chmodSync(temporary, mode);
  renameSync(temporary, file);
  return changed;
}

// Creates a missing .env from its template (or empty), readable only by its owner.
export function createEnvFile(file, exampleFile) {
  if (existsSync(exampleFile)) copyFileSync(exampleFile, file);
  else writeFileSync(file, '');
  chmodSync(file, 0o600);
}
