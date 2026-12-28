import { Link } from 'react-router';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';

/** Where to see the products and who answers. The branches come from the server, any number of them. */
export function Door() {
  const { t, lang } = useLang();
  const { data: branches } = useLoad('branches', shop.branches);
  return (
    <section className="ab-door" aria-labelledby="ab-door">
      <picture>
        <source media="(min-width: 901px)" srcSet="/about/door-wide.webp" width={2160} height={1215} />
        <img src="/about/door-tall.webp" width={1080} height={972} loading="lazy" alt={t('صينية بيضوية مطعّمة على طاولة، وخلفها باب مفتوح على الشمس', 'An oval inlaid tray on a table, and behind it a door open to the sun')} />
      </picture>
      <div className="ab-door-words">
        <h2 id="ab-door">{t('بابنا مفتوح', 'Our door is open')}</h2>
        <p>{t('انظر إلى المنتجات عن قرب، والمسها بيدك.', 'See the products up close, and touch them.')}</p>
        {branches && branches.length > 0 && (
          <ul data-many={branches.length > 4 || undefined}>{branches.map((one) => (
            <li key={one.id}><strong><bdi>{(lang === 'en' && one.english_name) || one.name}</bdi></strong><span><bdi>{(lang === 'en' && one.english_address) || one.address}</bdi></span></li>
          ))}</ul>
        )}
        <Link className="outline" to="/branches">{t('شاهد الفروع ومواعيدها', 'See the branches and their hours')}</Link>
        <p>{t('خارج سوريا؟ يمكنك الطلب من الموقع. يتواصل معك الفريق لتوضيح طريقة الشحن وتكلفتها ووسيلة الدفع، ولا نشحن طلبك إلا بعد موافقتك.', 'Outside Syria? You can order on the site. Our team contacts you to explain the shipping method, cost and payment method. We ship only after you agree.')}</p>
        <p className="ab-far"><Link to="/custom-order">{t('اطلب منتجاً نصنعه لك', 'Order something made for you')}</Link> <Link to="/return-policy">{t('سياسة الإرجاع', 'Return policy')}</Link> <Link to="/contact">{t('اكتب لنا رسالة', 'Write to us')}</Link></p>
      </div>
    </section>
  );
}
