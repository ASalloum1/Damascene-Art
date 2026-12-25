import { ArrowUpRight, Clock, Mail, MapPin, MessageCircle, Phone, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { waysToReach } from './ways';
import { CONTACT_COPY } from './words/contact';

/** Something did not arrive. What was already here stays below it. */
export function Missing({ title, why, onRetry }: { title: string; why?: string | null; onRetry: () => void }) {
  const { lang } = useLang();
  return <div className="trouble ct-missing" role="alert"><p>{title}{why && why !== title && <span> {why}</span>}</p><button type="button" className="link" onClick={onRetry}><RotateCw aria-hidden /> {CONTACT_COPY[lang].retry}</button></div>;
}

/** The other ways to reach the store. */
export function Ways({ className = '' }: { className?: string }) {
  const { lang } = useLang();
  const { email, phone, whatsapp, addresses, hours } = waysToReach(lang);
  const line = (icon: ReactNode, { name, href, text }: { name: string; href: string; text: string }, beside = false) => (
    <li>{icon}<span>{name}</span><a href={href} {...(beside && { target: '_blank', rel: 'noreferrer' })}><bdi dir="ltr">{text}</bdi>{beside && <ArrowUpRight aria-hidden />}</a></li>
  );
  return (
    <section className={`ct-ways ${className}`} aria-labelledby="ct-ways">
      <h2 id="ct-ways">{CONTACT_COPY[lang].otherWays}</h2>
      <ul>
        {line(<Mail aria-hidden />, email)}{line(<Phone aria-hidden />, phone)}{line(<MessageCircle aria-hidden />, whatsapp, whatsapp.opensBeside)}
        <li><MapPin aria-hidden /><Link to={addresses.to}>{addresses.name}</Link></li><li><Clock aria-hidden /><Link to={hours.to}>{hours.name}</Link></li>
      </ul>
    </section>
  );
}
