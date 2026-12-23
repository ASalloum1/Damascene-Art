import { Mail, Phone, MapPin } from 'lucide-react';
import { StoreMark, StoreName } from '../../../shared/StoreBrand.jsx';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import { Ornament } from './Ornament.jsx';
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

  const contactItems = [
    { icon: Mail, text: 'info@damascene-art.com', ltr: true },
    { icon: Phone, text: '+963 11 XXX XXXX', ltr: true },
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
          <h4 className={styles.colHeading}>{english ? 'Quick links' : 'روابط سريعة'}</h4>
          {quickLinks.map((link) => (
            <button
              key={link.pageId}
              type="button"
              className={styles.colLink}
              onClick={() => onNavigate?.(link.pageId)}
            >
              {link.label}
            </button>
          ))}
        </div>

        {/* Col 3 — Help */}
        <div>
          <h4 className={styles.colHeading}>{english ? 'Help' : 'المساعدة'}</h4>
          {helpLinks.map((link) => (
            <button
              key={link.pageId}
              type="button"
              className={styles.colLink}
              onClick={() => onNavigate?.(link.pageId)}
            >
              {link.label}
            </button>
          ))}
        </div>

        {/* Col 4 — Contact */}
        <div>
          <h4 className={styles.colHeading}>{english ? 'Contact us' : 'تواصل معنا'}</h4>
          {contactItems.map((item) => {
            const ContactIcon = item.icon;
            return (
              <div key={item.text} className={styles.contactItem}>
                <ContactIcon size={16} className={styles.contactIcon} />
                <span>{item.ltr ? <bdi dir="ltr">{item.text}</bdi> : item.text}</span>
              </div>
            );
          })}
          <a className={styles.contactItem} href="/branches">
            <MapPin size={16} className={styles.contactIcon} aria-hidden="true" />
            {english ? 'Our branches' : 'فروعنا'}
          </a>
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
