// #250 sign-in, variant C «صفحة مفتوحة بتبويبين / Open page with tabs».
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import { AuthTabsFrame } from './AuthTabsFrame.jsx';
import { LoginForm } from './LoginForm.jsx';
import styles from './authForm.module.css';

export default function LoginC(props) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].login;
  return (
    <AuthTabsFrame active="login" onNavigate={props.onNavigate}>
      <header>
        <h1 className={styles.heading}>{copy.welcome}</h1>
        <p className={styles.lede}>{copy.welcomeLine}</p>
      </header>
      <LoginForm {...props} variant="C" showHeading={false} />
    </AuthTabsFrame>
  );
}
