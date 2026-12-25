import { useLang } from '../lib/lang';
import { useDark } from '../lib/theme';

/** The letter that is on its way: who writes it, and to whom. A wrong address is seen at once. */
export function Envelope({ to }: { to?: string }) {
  const { t } = useLang(), dark = useDark();
  return (
    <div className="en-letter" aria-hidden="true">
      <div>
        <p className="en-from">{t('من', 'From')} <b lang="en">Damascene Art</b></p>
        <span className="en-stamp"><img src={`/logo/${dark ? 'plain' : 'dark'}-64@2x.png`} alt="" width={64} height={64} /></span>
        <p className="en-to"><span>{t('إلى', 'To')}</span> <bdi dir="ltr" style={{ '--long': Math.max(16, to?.length ?? 0) } as React.CSSProperties}>{to ?? t('بريدك الإلكتروني', 'your email')}</bdi></p>
      </div>
    </div>
  );
}
