import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { StoreMark, StoreName } from '../../../shared/StoreBrand.jsx';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import { STORE_CONTACT } from '../utils/storeContact.js';
import { Ornament } from './Ornament.jsx';
import { PageLink } from './PageLink.jsx';
import styles from './Footer.module.css';

export function Footer({ onNavigate }) {
  const { english, dir } = useAccountLanguage();
  const year = new Intl.NumberFormat('en-US', { useGrouping: false }).format(new Date().getFullYear());
  const quickLinks = [
    { label: english ? 'Shop' : 'المتجر', pageId: 'shop' },
    { label: english ? 'About Us' : 'من نحن', pageId: 'about' },
  ];

  const helpLinks = [
    { label: english ? 'FAQ' : 'الأسئلة الشائعة', pageId: 'faq' },
    { label: english ? 'Return Policy' : 'سياسة الإرجاع', pageId: 'return' },
    { label: english ? 'Privacy Policy' : 'الخصوصية', pageId: 'privacy' },
    { label: english ? 'Contact us' : 'تواصل معنا', pageId: 'contact' },
  ];

  // The icon says which number this is; a screen reader hears `name` instead.
  const contactItems = [
    { icon: Mail, ...STORE_CONTACT.email },
    { icon: Phone, name: english ? 'Phone: ' : 'هاتف: ', ...STORE_CONTACT.phone },
    { icon: MessageCircle, name: english ? 'WhatsApp: ' : 'واتساب: ', ...STORE_CONTACT.whatsapp, target: '_blank', rel: 'noreferrer' },
  ];

  return (
    <footer role="contentinfo" className={styles.footer} dir={dir}>
      <Ornament />
      <div className={styles.grid}>
        {/* Col 1 — Brand */}
        <div className={styles.brand}>
          <div className={styles.brandLogo}>
            <StoreMark place="storeFooter" size={28} className={styles.brandGem} />
            <span className={styles.brandName}><StoreName /></span>
          </div>
          <p className={styles.brandDesc} dir="auto">
            {english
              ? 'We share the heritage of Damascus through original works of art handmade by skilled Syrian artisans.'
              : 'نحمل إرث دمشق العريق إلى العالم من خلال منتجات فنية أصيلة مصنوعة بأيدي أمهر الحرفيين السوريين.'}
          </p>
        </div>

        {/* Col 2 — Quick Links */}
        <div>
          <h2 className={styles.colHeading}>{english ? 'Quick links' : 'روابط سريعة'}</h2>
          {quickLinks.map((link) => (
            <PageLink key={link.pageId} page={link.pageId} onNavigate={onNavigate} className={styles.colLink}>
              {link.label}
            </PageLink>
          ))}
        </div>

        {/* Col 3 — Help */}
        <div>
          <h2 className={styles.colHeading}>{english ? 'Help' : 'المساعدة'}</h2>
          {helpLinks.map((link) => (
            <PageLink key={link.pageId} page={link.pageId} onNavigate={onNavigate} className={styles.colLink}>
              {link.label}
            </PageLink>
          ))}
        </div>

        {/* Col 4 — Contact */}
        <div>
          <h2 className={styles.colHeading}>{english ? 'Contact us' : 'تواصل معنا'}</h2>
          {contactItems.map((item) => {
            const ContactIcon = item.icon;
            return (
              <a key={item.href} href={item.href} target={item.target} rel={item.rel} className={styles.contactItem}>
                <ContactIcon size={16} className={styles.contactIcon} aria-hidden="true" />
                <span>
                  {item.name ? <span className="visually-hidden">{item.name}</span> : null}
                  <bdi dir="ltr">{item.text}</bdi>
                </span>
              </a>
            );
          })}
          <PageLink page="branches" onNavigate={onNavigate} className={styles.contactItem}>
            <MapPin size={16} className={styles.contactIcon} aria-hidden="true" />
            {english ? 'Our branches' : 'فروعنا'}
          </PageLink>
        </div>
      </div>

      {/* Bottom bar */}
      <div className={styles.bottom}>
        <p>© {year} <StoreName />{english ? ', all rights reserved' : '، جميع الحقوق محفوظة'}</p>
      </div>
    </footer>
  );
}

export default Footer;
