// The four places the owner chooses from (#390). The button does nothing yet.
import { GoogleButton, OrDivider } from './GoogleSignIn.jsx';
import { googleVariant } from './googleVariant.js';
import styles from './GoogleSignIn.module.css';

/** A: first on the form, before the fields. */
export function GoogleAbove() {
  if (googleVariant() !== 'a') return null;
  return (
    <>
      <GoogleButton />
      <OrDivider email />
    </>
  );
}

/** B: after the submit button. */
export function GoogleBelow() {
  if (googleVariant() !== 'b') return null;
  return (
    <>
      <OrDivider />
      <GoogleButton />
    </>
  );
}

/** C: on the navy panel, away from the form. */
export function GoogleOnPanel() {
  if (googleVariant() !== 'c') return null;
  return <GoogleButton className={styles.onPanel} />;
}

/** D: a small button at the end of the title's row. */
export function TitleRow({ children }) {
  if (googleVariant() !== 'd') return children;
  return (
    <div className={styles.titleRow}>
      {children}
      <GoogleButton className={styles.compact} />
    </div>
  );
}
