import { storeDisplayName } from '../storeDisplayName.mjs';
import Change from './Change.jsx';
import { moneyOf } from './overviewModel.mjs';
import { tr } from './reportFormat.js';
import TrendChart from './TrendChart.jsx';
import s from './SalesReport.module.css';

/** Every site beside the others, the best first. All the small charts share one scale, so their heights compare. */
export default function SitesCompared({ overview, to, english, onOpen }) {
  const t = tr(english);
  const { sites, step } = overview;
  const top = Math.max(1, ...sites.flatMap((site) => site.points.flatMap((point) => [Number(point.sales_amount) || 0, Number(point.before_sales_amount) || 0])));
  return (
    <section className={s.panel} aria-labelledby="report-sites">
      <h3 id="report-sites">{t('المتاجر', 'Stores')}</h3>
      <ol className={s.sites}>
        {sites.map((site) => {
          const name = storeDisplayName(site.store, english);
          return (
            <li key={site.store.id}>
              <p className={s.siteHead}>
                <button type="button" className={s.siteName} onClick={() => onOpen(site.store)} title={t('تقرير هذا المتجر وحده', 'The report of this store alone')}><bdi>{name}</bdi></button>
                {site.share_percent === null ? null : <span>{t(`${site.share_percent}% من الصافي`, `${site.share_percent}% of the net`)}</span>}
              </p>
              <p className={s.siteNet}><bdi dir="ltr">{moneyOf(site.net_amount)}</bdi><Change change={site.change} english={english} empty={null} /></p>
              <div className={s.sitePlot}>
                <TrendChart small points={site.points} step={step} to={to} top={top} english={english} name={t(`مبيعات ${name}`, `Sales of ${name}`)} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
