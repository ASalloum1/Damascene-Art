import { useState } from 'react';
import { productDraftErrors } from './productDraft.mjs';

/**
 * Checks a product form when it is sent. From the first refused try on, the messages follow the
 * typing, so each one goes as soon as its field is right.
 *
 * @param {object} errors — what the server refused, by field
 * @returns {{ errors: object, check: function }} `errors` to show; `check()` returns what is wrong now
 */
export default function useProductDraftCheck(draft, errors, { english, fields }) {
  const [checked, setChecked] = useState(false);
  const problems = productDraftErrors(draft, { english, fields });
  return {
    errors: checked ? { ...errors, ...problems } : errors,
    check: () => {
      setChecked(true);
      return problems;
    },
  };
}
