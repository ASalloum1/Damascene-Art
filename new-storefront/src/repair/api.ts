import type { CustomerRequest } from '../requests/sentRequests';

/** Where one photo stands. `corners`: the lid was not found, the customer shows its corners. `plain`: sent to the store without a picture of the result. */
export type RepairStatus = 'queued' | 'preparing' | 'corners' | 'ready' | 'refused' | 'failed' | 'plain';
export type Repair = {
  id: number; status: RepairStatus;
  /** Why it was refused: the photo itself, or too much of the lid is broken. */
  reason: 'photo' | 'place' | null;
  photo_url: string;
  /** The broken place: a picture as large as the photo, opaque where the customer painted. Null when it was only described. */
  place_url: string | null;
  result_url: string | null; width: number; height: number; created_at: string;
  /** Set once it was sent to the store. */
  request_id: number | null; note: string | null;
};
export type NewRepair = { photo: Blob; place: Blob | null; width: number; height: number; /** False: straight to the store, with a note. */ prepare: boolean; note?: string };
type Server = {
  list: () => Promise<{ repairs: Repair[]; left_today: number }>;
  /** Fails with the code `limit` (ten a day) or `busy` (one at a time). */
  add: (one: NewRepair) => Promise<Repair>;
  /** Four or eight corners of the lid, in order, as parts of the width and the height. */
  corners: (id: number, corners: [number, number][]) => Promise<Repair>;
  retry: (id: number) => Promise<Repair>; remove: (id: number) => Promise<void>; send: (id: number, note: string) => Promise<Repair>;
  sent: () => Promise<Repair[]>;
};

// The server of this page is being built (tickets 413 to 415). Until it is there, a stand-in answers: a file in the designer's own folder,
// beside the photos, never in this repository. The real calls take the place of this function and of `trial`.
let loaded: Promise<{ repairs: Server; panel: (place: HTMLElement) => () => void }> | undefined;
const standIn = () => { loaded ??= import(/* @vite-ignore */ new URL('/repair/stand-in.js', location.origin).href) as NonNullable<typeof loaded>; return loaded; };
const call = <K extends keyof Server>(name: K) => (async (...given: unknown[]) => ((await standIn()).repairs[name] as (...all: unknown[]) => unknown)(...given)) as Server[K];

export const repairs: Server = { list: call('list'), add: call('add'), corners: call('corners'), retry: call('retry'), remove: call('remove'), send: call('send'), sent: call('sent') };
/** Only for the trial: the panel of the stand-in, which says itself that a customer never sees it. */
export const trial = (place: HTMLElement | null) => { if (place) void standIn().then(({ panel }) => panel(place), () => {}); };

export const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? null;

/** A repair among the custom orders of the customer: it goes through the same stages, with the same price and the same conversation. */
export const sentRepairs = (): Promise<CustomerRequest[]> => repairs.sent().then((all) => all.map((one) => ({
  id: one.request_id!, type: 'repair', customer_status: 'pending', organization: null, agreed_price: null, photo_url: null, created_at: one.created_at, stage_dates: {}, rejection_reason: null,
  items: [{ position: 1, quantity: 1, description: one.note, product_name: null, product: null }], repair: { photo: one.photo_url, place: one.place_url, result: one.result_url, ratio: one.width / one.height },
})), () => []);
