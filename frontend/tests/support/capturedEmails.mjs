// The emails the E2E backend "sent", for any app's tests. The stack never sends one: it keeps
// each as a file beside the run's own database.
//
//   const email = await waitForEmail({ to: 'customer1@example.com', subject: 'فاتورة' });
//   email.html                // the whole HTML
//   await app.open(email.links.find((link) => link.includes('/orders/')));
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { databaseNames, databasePathFor, emailFolderFor } from '../../e2e-database.mjs';

// Every email of this run, oldest first: { to, from_name, subject, html, links }. The subject is as
// a reader sees it, without the invisible marks that keep an order number in its place.
export function capturedEmails() {
  // The runner's working folder is the app's, as for the stack's scripts/e2e-stack.js.
  const folder = emailFolderFor(databasePathFor(databaseNames[path.basename(process.cwd())]));
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => name.endsWith('.json')).sort().map((name) => {
    const email = JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
    return { ...email, subject: email.subject.replace(/[\u2066-\u2069]/g, ''), links: [...email.html.matchAll(/href="([^"]*)"/g)].map(([, link]) => link.replaceAll('&amp;', '&')) };
  });
}

// Waits for an email to `to` whose subject contains `subject`. With `count`, waits until that
// many have arrived and returns the latest, for an email the test asked for again.
export async function waitForEmail({ to, subject, count = 1, timeoutMs = 10_000 }) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const matching = capturedEmails().filter((email) => email.to.includes(to) && email.subject.includes(subject));
    if (matching.length >= count) return matching.at(-1);
    if (Date.now() >= deadline) {
      const seen = capturedEmails().map((email) => `"${email.subject}" to ${email.to.join(', ')}`);
      throw new Error(`waitForEmail: ${matching.length} of ${count} email(s) "${subject}" to ${to} within ${timeoutMs} ms; captured: ${seen.join('; ') || 'none'}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
