import type { Screen } from 'e2e';
import { expect } from 'e2e';

// The fields of a delivery address, the same on «عناويني» and at checkout (src/home/Paper.tsx).

/** The country field of an address: a button that shows the chosen country and opens a list with a search. */
export const countryField = (screen: Screen) => screen.getByRole('main').getByRole('combobox', /^(البلد|Country)/);

/** Chooses a country as a customer does: opens the list, types its name and presses the row. */
export async function chooseCountry(screen: Screen, name: string) {
  const field = countryField(screen);
  await field.tap();
  await screen.getByRole('combobox', /^(ابحث عن بلد|Search for a country)$/).fill(name);
  await screen.getByRole('option', name, { exact: true }).tap();
  await expect(field).toContainText(name);
}

/** Types a new address on an open Arabic page. The country is the one the form suggests, unless one is given. */
export async function fillAddress(screen: Screen, { country, city = 'دمشق', street = 'شارع باب توما' }: { country?: string; city?: string; street?: string } = {}) {
  const main = screen.getByRole('main');
  if (country) await chooseCountry(screen, country);
  await main.getByLabel('المدينة').fill(city);
  await main.getByLabel('الشارع والبناء').fill(street);
}
