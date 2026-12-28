// The picture of a customer who came with Google (ADR 0057). The first sign-in only notes that there is one, so that
// nobody waits for it; the open page then asks the server to fetch it.
import { api } from './api';
import { customerSession, isSignedIn, updateCustomer } from './customer';

/** Shows the picture in the header and on the account page when it is there. Without one the first letter stays, and nobody is told. */
export async function takeGooglePicture() {
  const id = customerSession().user?.id;
  try {
    const { data } = await api<{ data: { profile: { profile_photo_url: string | null } } }>('/customers/profile/photo/google', { method: 'POST', passive: true });
    const url = data.profile.profile_photo_url;
    // A session check that started before the picture was stored would take it off again.
    if (!await isSignedIn() || customerSession().user?.id !== id) return;
    updateCustomer({ google_picture_waiting: false, ...(url ? { profile_photo_url: url } : {}) });
  } catch (error) {
    console.error('takeGooglePicture: the picture request failed', error);
  }
}
