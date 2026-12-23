// The picture of a customer who came with Google (#392, ADR 0057). The first sign-in only notes that
// there is one, so that nobody waits for it; the open page then asks the server to fetch it.
import { customerFetch, customerSessionSnapshot, isSignedIn, updateCustomer } from './customerAuth.js';

/**
 * Shows the picture in the header and on «حسابي» when it is there. Without one the initials stay and
 * nobody is told: the customer did not ask for anything.
 */
export async function takeGooglePicture() {
  const customerId = customerSessionSnapshot().user?.id;
  try {
    const response = await customerFetch('/api/customers/profile/photo/google', {
      method: 'POST',
      headers: { 'X-Portal-Activity': 'passive' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const url = (await response.json()).data.profile.profile_photo_url;
    // A session check that started before the picture was stored would take it off again.
    if (!await isSignedIn() || customerSessionSnapshot().user.id !== customerId) return;
    updateCustomer({ google_picture_waiting: false, ...(url ? { profile_photo_url: url } : {}) });
  } catch (err) {
    console.error('takeGooglePicture: the picture request failed', err);
  }
}
