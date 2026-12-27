// Four headers to choose from (#202): ?header=a, b, c or e. The choice stays in this tab while one moves between the pages;
// Without one it is the approved header, e; ?header=now is the one before. When one is chosen, this file and the other three go.
const ALL = ['a', 'b', 'c', 'e', 'now'] as const;
export type Choice = (typeof ALL)[number];
const KEY = 'damascene.prototype.header';
const known = (value: string | null): value is Choice => ALL.some((one) => one === value);

function read(): Choice {
  const asked = new URLSearchParams(location.search).get('header');
  try {
    if (known(asked)) sessionStorage.setItem(KEY, asked);
    const kept = sessionStorage.getItem(KEY);
    if (known(kept)) return kept;
  } catch { /* private window: the address alone decides */ }
  return known(asked) ? asked : 'e';
}

export const choice = read();
document.documentElement.dataset.header = choice;
