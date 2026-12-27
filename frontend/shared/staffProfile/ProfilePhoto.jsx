import { useId, useRef, useState } from 'react';
import { focusWasLost } from '../focusWasLost.js';
import { profileInitials } from '../staffProfile.mjs';
import Button from '../ui/Button.jsx';
import Avatar from './Avatar.jsx';
import { removePhoto, uploadPhoto } from './profileApi.js';
import s from './ProfilePage.module.css';

const MEGABYTE = 1024 * 1024;

/** The photo with its own buttons, saved at once. `children` is the name beside it. */
export default function ProfilePhoto({ profile, imageUrl, copy, notify, onPhoto, children }) {
  const [busy, setBusy] = useState(null);
  // The name of the sentence in `copy`, so another language says it too.
  const [failed, setFailed] = useState(null);
  const picker = useRef(null);
  const change = useRef(null);
  const noteId = useId();
  const limits = profile.profile_photo_limits;
  const megabytes = Math.floor(limits.max_bytes / MEGABYTE);
  const url = imageUrl(profile.profile_photo_url);

  async function send(kind, request, done, notDone) {
    setBusy(kind);
    setFailed(null);
    try {
      onPhoto(await request());
      notify({ message: done, type: 'success' });
    } catch (error) {
      console.error(`ProfilePhoto.${kind}: the photo was not changed`, { status: error?.status, message: error?.serverMessage });
      setFailed(error?.status === 422 || error?.status === 413 ? 'photoWrong' : notDone);
    } finally {
      setBusy(null);
      // With the photo its «remove» goes too.
      requestAnimationFrame(() => { if (focusWasLost()) change.current?.focus(); });
    }
  }

  function pick(event) {
    const [file] = event.target.files;
    // The same file can be chosen again after a failure.
    event.target.value = '';
    if (!file) return;
    if (!limits.types.includes(file.type) || file.size > limits.max_bytes) {
      setFailed('photoWrong');
      return;
    }
    void send('upload', () => uploadPhoto(file), copy.photoSaved, 'photoFailed');
  }

  return (
    <div className={s.person}>
      <Avatar className={s.avatar} url={url} initials={profileInitials(profile)} data-busy={busy ? '' : undefined} />
      <div>
        {children}
        <div className={s.photoButtons}>
          <input ref={picker} type="file" accept={limits.types.join(',')} onChange={pick} hidden aria-label={url ? copy.changePhoto : copy.addPhoto} />
          <Button ref={change} variant="outline" size="sm" loading={busy === 'upload'} disabled={Boolean(busy)} aria-describedby={noteId} onClick={() => picker.current.click()}>
            {url ? copy.changePhoto : copy.addPhoto}
          </Button>
          {url ? <Button variant="ghost" size="sm" loading={busy === 'remove'} disabled={Boolean(busy)} onClick={() => send('remove', removePhoto, copy.photoRemoved, 'photoRemoveFailed')}>{copy.removePhoto}</Button> : null}
        </div>
        <p id={noteId} className={failed ? s.failed : s.quiet} role={failed ? 'alert' : undefined}>{failed === 'photoWrong' ? copy.photoWrong(megabytes) : copy[failed] ?? copy.photoNote(megabytes)}</p>
      </div>
    </div>
  );
}
