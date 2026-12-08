// What every check returns, and how it is printed. A finding is
//   { level: 'ok' | 'warn' | 'fail', part, message, fix }
// `dev` refuses to start on any 'fail' and prints 'warn' findings; `doctor` exits non-zero
// on either. Messages name keys and files, never a key's value.
export const ok = (part, message) => ({ level: 'ok', part, message });
export const warn = (part, message, fix) => ({ level: 'warn', part, message, fix });
export const fail = (part, message, fix) => ({ level: 'fail', part, message, fix });

const ICONS = { ok: '✓', warn: '!', fail: '✗' };

export function formatFindings(findings, out = console.log) {
  for (const finding of findings) {
    out(`${ICONS[finding.level]} ${finding.message}`);
    if (finding.level !== 'ok' && finding.fix) out(`  fix: ${finding.fix}`);
  }
}

export const hasFailure = (findings) => findings.some((finding) => finding.level === 'fail');
export const hasProblem = (findings) => findings.some((finding) => finding.level !== 'ok');
