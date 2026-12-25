import { useEffect, useRef } from 'react';
import { ApiError } from '../lib/answer';
import { api } from '../lib/api';
import { updateCustomer } from '../lib/customer';
import { mine, put, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { MIN_PASSWORD_LENGTH, type FieldTrouble } from './words/account';

/** A new email waits in `pending_email` until the link sent to it is opened (ADR 0055). */
export type Profile = { first_name: string; last_name: string; email: string; pending_email: string | null; phone: string | null; address: string | null };
type PhotoLimits = { max_bytes: number; types: string[] };
type Account = { profile: Profile; profile_photo_limits: PhotoLimits };
type Answer = { data: { profile: Profile & { profile_photo_url: string | null } } };

export const PROFILE_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address'] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type ProfileForm = Record<ProfileField, string>;

export function useAccount() {
  const { user } = useSession();
  const key = user ? mine('profile') : null, email = user?.email;
  const answer = useLoad(key, () => api<{ data: Account }>('/customers/profile').then(({ data }) => data), 0);
  // The link can be opened in another tab or on a phone. The session check on the way back tells the new email first.
  const known = useRef(email);
  useEffect(() => {
    if (!key || !email || email === known.current) return;
    known.current = email;
    void reload(key);
  }, [key, email]);
  return answer;
}
function keep(profile: Profile) {
  const key = mine('profile');
  if (key) put<Account>(key, (now) => ({ ...now, profile }));
  updateCustomer({ first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone }); // the header shows it at once
  return profile;
}

/** `email` only when the customer changed it: the page can still show one that was replaced elsewhere. */
export const saveProfile = async (form: Partial<ProfileForm>) => keep((await api<Answer>('/customers/profile', { method: 'PUT', body: form })).data.profile);
/** The same new email saved again gets a new link, and the earlier one stops working. */
export const sendEmailLink = (email: string) => saveProfile({ email });
export const cancelEmailChange = async () => keep((await api<Answer>('/customers/profile/pending-email', { method: 'DELETE' })).data.profile);

/** The session shows the photo in the header and on this page. A session check would hide the page while it runs. */
const showPhoto = ({ data }: Answer) => updateCustomer({ profile_photo_url: data.profile.profile_photo_url ?? null });
export async function uploadPhoto(photo: File) {
  const form = new FormData();
  form.append('photo', photo);
  showPhoto(await api<Answer>('/customers/profile/photo', { method: 'POST', form }));
}
export const removePhoto = async () => showPhoto(await api<Answer>('/customers/profile/photo', { method: 'DELETE' }));
/** The server's own rule (ProfilePhotoService), which it hands over with the profile. */
export const takesPhoto = (photo: File, { types, max_bytes }: PhotoLimits) => types.includes(photo.type) && photo.size <= max_bytes;

export type PasswordForm = { current_password: string; password: string; password_confirmation: string };
export const changePassword = (form: PasswordForm) => api('/customers/profile/password', { method: 'PUT', body: form });
/** The link of «نسيت كلمة المرور؟» for the signed-in account, to choose a first password (ADR 0057). */
export const sendPasswordLink = () => api('/customers/profile/password-link', { method: 'POST' });

export type Troubles<Field extends string> = Partial<Record<Field, FieldTrouble>>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, MOST = 255;

/** The rules of PortalController::updateProfile. */
export function checkProfile(form: ProfileForm) {
  const troubles: Troubles<ProfileField> = {};
  for (const field of ['first_name', 'last_name', 'email', 'phone'] as const) if (form[field].length > MOST) troubles[field] = 'tooLong';
  for (const field of ['first_name', 'last_name', 'email'] as const) if (!form[field].trim()) troubles[field] = 'required';
  if (!troubles.email && !EMAIL.test(form.email.trim())) troubles.email = 'email';
  return troubles;
}
/** The rules of PortalController::updatePassword. */
export function checkPassword(form: PasswordForm) {
  const troubles: Troubles<keyof PasswordForm> = {};
  if (!form.current_password) troubles.current_password = 'currentRequired';
  if (form.password.length < MIN_PASSWORD_LENGTH) troubles.password = 'tooShort';
  if (form.password_confirmation !== form.password) troubles.password_confirmation = 'mismatch';
  return troubles;
}

// These two requests answer in English only, without codes (ValidatesApiRequests).
const MESSAGES: [RegExp, FieldTrouble][] = [
  [/must be a valid email/i, 'email'], [/confirmation does not match/i, 'mismatch'], [/must be at least/i, 'tooShort'], [/must not be greater than/i, 'tooLong'], [/is required/i, 'required'],
];
/** What a 422 says about each field, or null for any other failure. */
export function troublesFrom<Field extends string>(error: unknown): Troubles<Field> | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  if (!error.body.errors && /current password/i.test(error.message)) return { current_password: 'currentWrong' } as Troubles<Field>;
  return Object.fromEntries(Object.entries((error.body.errors ?? {}) as Record<string, string[]>).map(([field, [message]]) => [field, MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? 'invalid'])) as Troubles<Field>;
}
