// The page behind an emailed one-time link (#383, #385, ADR 0055), in the frame of the approved
// sign-in page (#250 B). It opens the link at once, then says how that went.
import { Button } from '../../../components/Button.jsx';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useAccountLanguage } from '../format.js';
import { useAddressToken } from '../useAddressToken.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { useEmailedLink } from './useEmailedLink.js';
import styles from '../login/authForm.module.css';

/**
 * `copy` has the heading, and a line, of 'working', 'failed' and each of `answers`. `wayOn` has what
 * the page offers after an answer. `done` and `onDone` are those of useEmailedLink.
 */
export function EmailedLinkPage(props) {
  const token = useAddressToken();
  return <OpenedLink key={token} token={token} {...props} />;
}

function OpenedLink({ token, endpoint, copy, answers, wayOn, done, onDone }) {
  const { lang } = useAccountLanguage();
  const { state, failedStatus, headingRef, retry } = useEmailedLink({ endpoint, token, answers, done, onDone });
  const failed = state === 'failed';
  const line = failed ? apiErrorMessage({ status: failedStatus }, { lang }) : copy[state].line;

  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>{copy[state].title}</h1>
        {line ? <p className={styles.lede}>{line}</p> : null}
      </header>
      {failed ? (
        <Button variant="primary" full className={styles.submit} onClick={retry}>{copy.retry}</Button>
      ) : wayOn[state]}
    </AuthSplitFrame>
  );
}
