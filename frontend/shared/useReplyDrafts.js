import { useState } from 'react';

const EMPTY = { body: '', image: null };

/**
 * The unsent reply of each conversation, so text typed for one person never shows, or goes, to another.
 *
 * @param {number | null} openId — the open conversation
 * @returns `body` and `image` of the open conversation and their setters; `clear` empties the
 *   conversation that was open when the render read it, so call it after a send; `edited` is true
 *   while any conversation holds an unsent reply (for `data-edited`).
 */
export function useReplyDrafts(openId) {
  const [drafts, setDrafts] = useState({});
  const write = (part) => setDrafts((all) => ({ ...all, [openId]: { ...EMPTY, ...all[openId], ...part } }));
  return {
    ...(drafts[openId] ?? EMPTY),
    setBody: (body) => write({ body }),
    setImage: (image) => write({ image }),
    clear: () => write(EMPTY),
    edited: Object.values(drafts).some(({ body, image }) => body.trim() || image),
  };
}
