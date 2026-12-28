// Where the letters of the common mail services are read. On a phone these addresses open the service's own app where it is installed.
const INBOXES: [RegExp, string, string][] = [
  [/@(gmail|googlemail)\.com$/i, 'Gmail', 'https://mail.google.com/'],
  [/@(outlook|hotmail|live|msn)\.[a-z.]+$/i, 'Outlook', 'https://outlook.live.com/mail/'],
  [/@(yahoo|ymail)\.[a-z.]+$/i, 'Yahoo', 'https://mail.yahoo.com/'],
];
/** The service that holds this address, or null for any other. */
export function inboxOf(email: string | null | undefined) {
  const found = email ? INBOXES.find(([address]) => address.test(email)) : undefined;
  return found ? { name: found[1], href: found[2] } : null;
}
