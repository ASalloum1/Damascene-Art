// #250 sign-in, variant B «لوحة مقسومة / Split panel».
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from './authCopy.js';
import { AuthSplitFrame } from './AuthSplitFrame.jsx';
import { LoginForm } from './LoginForm.jsx';

export default function LoginB(props) {
  const { lang } = useAccountLanguage();
  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <LoginForm {...props} variant="B" />
    </AuthSplitFrame>
  );
}
