import { ApiError, api } from '../lib/api';
import { toRequest, type CustomerRequest, type SentRequestAnswer } from '../requests/sentRequests';

// What the page and the server say to each other (docs/api.md, "Restorations"). The server's own words stay in this file.

/** Where one photo stands. `corners`: the lid was not found, the customer shows its corners. */
export type RepairStatus = 'queued' | 'preparing' | 'corners' | 'ready' | 'refused' | 'failed';
export type Repair = {
  id: number; status: RepairStatus;
  /** Why it was refused: the photo itself, or too much of the lid is broken. */
  reason: 'photo' | 'place' | null;
  photo_url: string;
  /** The broken place: a picture as large as the photo, opaque where the customer painted. */
  place_url: string;
  result_url: string | null; width: number; height: number; created_at: string;
  /** How much of the lid is broken, from 0 to 1, once the engine has seen it. */
  broken: number | null;
  /** Set once it was sent to the store. */
  request_id: number | null;
};
/** `most` is how much of the photo may be painted, and from `large` on the picture is less certain: a part of the lid. */
export type Limits = { per_day: number; left_today: number; most: number; large: number };
export type Repairs = { repairs: Repair[]; limits: Limits };

type Answer = {
  id: number; status: 'queued' | 'processing' | 'needs_corners' | 'ready' | 'rejected' | 'failed'; reason: 'image_unsuitable' | 'damage_too_large' | null; damage_share: number | null;
  width: number; height: number; photo_url: string; mask_url: string; proposal_url: string | null; request_id: number | null; created_at: string;
};
type One = { data: { restoration: Answer } };
type List = { data: { restorations: Answer[]; limits: { per_day: number; left_today: number; max_painted_share_of_picture: number; large_damage_share: number } } };

const STATUS: Record<Answer['status'], RepairStatus> = { queued: 'queued', processing: 'preparing', needs_corners: 'corners', ready: 'ready', rejected: 'refused', failed: 'failed' };
const toRepair = (one: Answer): Repair => ({
  id: one.id, status: STATUS[one.status], reason: one.reason && (one.reason === 'damage_too_large' ? 'place' : 'photo'), photo_url: one.photo_url, place_url: one.mask_url, result_url: one.proposal_url,
  width: one.width, height: one.height, created_at: one.created_at, broken: one.damage_share, request_id: one.request_id,
});
const its = ({ data }: One) => toRepair(data.restoration);
const formOf = (parts: Record<string, Blob | string | null>) => {
  const form = new FormData();
  for (const [name, part] of Object.entries(parts)) if (typeof part === 'string') form.append(name, part); else if (part) form.append(name, part, name);
  return form;
};

const PLACE = '/customers/restorations', ASK = '/customers/restoration-requests';
const asked = ({ data }: { data: { special_order: SentRequestAnswer } }) => toRequest(data.special_order);
export const repairs = {
  /** The newest first. Every page asks for them by itself, so this never keeps the session awake. */
  list: () => api<List>(PLACE, { passive: true }).then(({ data }): Repairs => ({
    repairs: data.restorations.map(toRepair),
    limits: { per_day: data.limits.per_day, left_today: data.limits.left_today, most: data.limits.max_painted_share_of_picture, large: data.limits.large_damage_share },
  })),
  add: (photo: Blob, place: Blob) => api<One>(PLACE, { method: 'POST', form: formOf({ photo, mask: place }) }).then(its),
  /** Four or eight corners of the lid, in order, as parts of the width and the height. */
  corners: (id: number, corners: [number, number][]) => api<One>(`${PLACE}/${id}/corners`, { method: 'POST', body: { corners } }).then(its),
  retry: (id: number) => api<One>(`${PLACE}/${id}/retry`, { method: 'POST' }).then(its),
  /** Another window may have deleted it a moment ago: it is gone either way. */
  remove: (id: number) => api(`${PLACE}/${id}`, { method: 'DELETE' }).then(() => {}, (error: unknown) => { if (!(error instanceof ApiError && error.status === 404)) throw error; }),
  /** To the store, with what is here already. */
  send: (id: number, note: string): Promise<CustomerRequest> => api<Parameters<typeof asked>[0]>(ASK, { method: 'POST', body: { restoration_id: id, note } }).then(asked),
  /** Straight to the store, without a picture of the result. The same `key` a second time gives the request that is there. */
  ask: (one: { photo: Blob; place: Blob | null; note: string; key: string }): Promise<CustomerRequest> => api<Parameters<typeof asked>[0]>(ASK, { method: 'POST', form: formOf({ photo: one.photo, mask: one.place, note: one.note, request_key: one.key }) }).then(asked),
};

export type Problem = 'limit' | 'busy' | 'much' | 'empty' | 'corners' | 'moved';
const CODES: Record<string, Problem> = {
  daily_limit_reached: 'limit', restoration_in_progress: 'busy', mask_covers_too_much: 'much', mask_empty: 'empty', corners_invalid: 'corners',
  // Another window has gone on with this photo: the list says where it is now.
  corners_not_expected: 'moved', retry_not_possible: 'moved', not_found: 'moved',
};
/** What the server refused, where the page has words of its own for it. */
export const problemOf = (error: unknown): Problem | null => (error instanceof ApiError && error.code ? CODES[error.code] ?? null : null);
