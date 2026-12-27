// Three headers to choose from (#202): ?header=a, b or c. The choice stays in this tab while one moves between the pages;
// ?header=now goes back to today's header. When one is chosen, this file and the other two go.
export type Choice = 'a' | 'b' | 'c' | 'now';
const KEY = 'damascene.prototype.header';
const known = (value: string | null): value is Choice => value === 'a' || value === 'b' || value === 'c' || value === 'now';

function read(): Choice {
  const asked = new URLSearchParams(location.search).get('header');
  try {
    if (known(asked)) sessionStorage.setItem(KEY, asked);
    const kept = sessionStorage.getItem(KEY);
    if (known(kept)) return kept;
  } catch { /* private window: the address alone decides */ }
  return known(asked) ? asked : 'now';
}

export const choice = read();
document.documentElement.dataset.header = choice;
