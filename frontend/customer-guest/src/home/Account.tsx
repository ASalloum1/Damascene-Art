import { Fragment } from 'react';
import { Link } from 'react-router';
import { useAccountHome, type OwnPage } from '../account/useAccountHome';
import { ACCOUNT_COPY } from '../account/words/account';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import '../styles/home.css';
import { Details } from './Details';
import { useFit } from './fit';
import { Now } from './Now';
import { Password } from './Password';

/** The door of the customer's own house: their name over it, what is on its way to them, and the ways to their things. */
export function Account() {
  const { t, lang } = useLang();
  const { person, pages, account, orders, requests, signOut, signingOut } = useAccountHome(), words = ACCOUNT_COPY[lang];
  return (
    <div className="easy">
      <div className="hm">
        <header className="hm-door">
          <Name of={person?.name || words.title} />
          <p>{t('هنا طلباتك وما حفظته وعناوينك. وتحتها بياناتك، تعدّلها متى تريد.', 'Your orders, what you saved and your addresses are here. Below are your details, to change when you want.')}</p>
        </header>
        <Now orders={orders} requests={requests} />
        <Ways of={pages} />
      </div>
      <section className="hm-self" aria-labelledby="hm-self">
        <h2 id="hm-self">{t('بياناتك', 'Your details')}</h2>
        <Details account={account} />
        <div className="hm-calm"><Password />
        <div className="hm-says"><p>{t('على جهاز يستخدمه غيرك، سجّل الخروج حين تنتهي.', 'On a device that others use too, sign out when you are done.')}</p>
          <div className="hm-do"><button type="button" className="outline" onClick={signOut} aria-disabled={signingOut || undefined}>{signingOut ? words.signingOut : words.signOut}</button></div></div></div>
      </section>
      <Help />
    </div>
  );
}

function Name({ of }: { of: string }) {
  const { lang } = useLang();
  const { wall, fit } = useFit(of, 0.33), lines = fit?.lines ?? [of], page = ACCOUNT_COPY[lang].title;
  return (
    <h1 ref={wall} className="hm-name" data-latin={!/[\u0600-\u06ff]/.test(of) || undefined} data-ready={fit ? true : undefined} style={fit ? { fontSize: fit.size, paddingBlock: `${fit.above}em ${fit.below}em` } : undefined}>
      {of !== page && <span className="sr">{page}: </span>}
      {lines.map((line, i) => <Fragment key={i}>{i > 0 && ' '}<span><bdi>{line}</bdi></span></Fragment>)}
    </h1>
  );
}

/** The customer's things. What is there is written in ink; where there is nothing yet, its name is only carved. */
const Ways = ({ of }: { of: OwnPage[] }) => {
  const { t } = useLang();
  return (
    <nav className="hm-ways" aria-label={t('أقسام حسابك', 'Your pages')}><ul>{of.map(({ key, to, name, count, text }) => (
      <li key={key}><Link to={to}><strong className={count === 0 && key !== 'messages' ? 'carved' : undefined}>{name}</strong> {count ? <b aria-label={text}>{count}</b> : <span>{text}</span>}</Link></li>
    ))}</ul></nav>
  );
};
