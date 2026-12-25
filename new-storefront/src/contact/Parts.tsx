import { ArrowUpRight, Clock, Mail, MapPin, MessageCircle, Phone, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { STORE_CONTACT } from '../lib/contact';
import { useLang } from '../lib/lang';
import { recordName, type Conversation, type LinkedRecord } from './support';
import { CONTACT_COPY } from './words/contact';

/** What a conversation is about: "Order #12". A rating of the shop has no number that a customer would know. */
export function About({ record }: { record: LinkedRecord }) {
  const { t } = useLang();
  return <span>{t(...recordName(record))}{record.type !== 'store_rating' && record.reference && <> <bdi dir={record.type === 'product_review' ? 'auto' : 'ltr'}>{toLatinDigits(record.reference)}</bdi></>}</span>;
}

export function Status({ of }: { of: Conversation['status'] }) {
  const { lang } = useLang();
  return <span>{of === 'closed' ? CONTACT_COPY[lang].closed : CONTACT_COPY[lang].open}</span>;
}

/** Something did not arrive. What was already here stays below it. */
export function Missing({ title, why, onRetry }: { title: string; why?: string; onRetry: () => void }) {
  const { lang } = useLang();
  return <div className="trouble ct-missing" role="alert"><p>{title}{why && why !== title && <span> {why}</span>}</p><button type="button" className="link" onClick={onRetry}><RotateCw aria-hidden /> {CONTACT_COPY[lang].retry}</button></div>;
}

/** The other ways to reach the store. */
export function Ways({ className = '' }: { className?: string }) {
  const { t, lang } = useLang();
  const { email, phone, whatsapp } = STORE_CONTACT;
  const line = (icon: ReactNode, name: string, href: string, text: string) => (
    <li>{icon}<span>{name}</span>
      {/* WhatsApp opens beside this page, which may hold a message that is not sent yet. */}
      <a href={href} {...(href.startsWith('https:') && { target: '_blank', rel: 'noreferrer' })}><bdi dir="ltr">{text}</bdi>{href.startsWith('https:') && <ArrowUpRight aria-hidden />}</a>
    </li>
  );
  return (
    <section className={`ct-ways ${className}`} aria-labelledby="ct-ways">
      <h2 id="ct-ways">{CONTACT_COPY[lang].otherWays}</h2>
      <ul>
        {line(<Mail aria-hidden />, t('البريد الإلكتروني', 'Email'), email.href, email.text)}
        {line(<Phone aria-hidden />, t('الهاتف', 'Phone'), phone.href, phone.text)}
        {line(<MessageCircle aria-hidden />, t('واتساب', 'WhatsApp'), whatsapp.href, whatsapp.text)}
        <li><MapPin aria-hidden /><Link to="/branches">{t('عناوين فروعنا', 'Branch locations')}</Link></li>
        <li><Clock aria-hidden /><Link to="/branches">{t('ساعات دوام الفروع', 'Branch opening hours')}</Link></li>
      </ul>
    </section>
  );
}
