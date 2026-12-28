import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { WantedProduct } from '../parts/WantedProduct';
import { REQUEST_COPY } from '../requests/words/request';
import { GoogleButton } from '../sign-in/GoogleButton';
import { Trouble } from '../sign-in/Trouble';
import { accountField } from '../sign-in/useAccountForm';
import { REGISTER_STEPS, useRegister } from '../sign-in/useRegister';
import { AUTH_COPY } from '../sign-in/words/auth';
import { Enter } from './Enter';

export function Register() {
  const { t, lang } = useLang(), words = AUTH_COPY[lang].register;
  const { form, step, submit, back, head, problem, way } = useRegister();
  const name = form.values.first_name?.trim();
  return (
    <Enter key="register" head={head} near={step ? 0.55 : 0}
      title={step ? t('اختر كلمة المرور', 'Choose a password') : words.title}
      lines={step ? [<>{t('أهلاً بك يا ', 'Welcome, ')}<bdi>{name}</bdi>{t('. هذه آخر خطوة، وتدخل بها إلى حسابك في كل مرة.', '. This is the last step. You sign in with it each time.')}</>] : [!way.add && words.line, t('خطوتان قصيرتان: بياناتك، ثم كلمة المرور.', 'Two short steps: your details, then a password.')]}>
      {step === 0 && <WantedProduct joining />}
      <form onSubmit={submit} noValidate>
        {step === 1 && <input name="username" autoComplete="username" value={form.values.email ?? ''} readOnly hidden />}
        {REGISTER_STEPS[step].map((field) => <Field key={field} {...accountField(form, field, lang)} placeholder={undefined} {...(field === 'phone' && { hint: t('مثل 0987654321', 'For example 0987654321') })} />)}
        <Trouble>{problem}</Trouble>
        <button className="solid" aria-disabled={form.busy || undefined}>{step === 0 ? `${REQUEST_COPY[lang].next}: ${words.password}` : form.busy ? words.submitting : words.submit}</button>
        {step === 1 && <button type="button" className="outline" onClick={back}>{t('رجوع إلى بياناتك', 'Back to your details')}</button>}
      </form>
      {step === 0 && <GoogleButton disabled={form.busy} />}
      <nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}><span>{words.haveAccount} <Link to="/login" state={way}>{words.login}</Link></span></nav>
    </Enter>
  );
}
