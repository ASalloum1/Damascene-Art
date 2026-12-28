import { useState } from 'react';
import { countWords } from '../countWords.mjs';
import { tr } from './reportFormat.js';
import s from './SalesReport.module.css';

const FIRST = 4;

/** The products by the pieces sold. The first four; the rest on demand. */
export default function TopProducts({ products = [], english, all: showAll = false }) {
  const t = tr(english);
  const [all, setAll] = useState(showAll);
  const shown = all ? products : products.slice(0, FIRST);
  return (
    <section className={s.panel} aria-labelledby="report-products">
      <div className={s.panelHead}>
        <h3 id="report-products">{t('أكثر المنتجات مبيعاً', 'Best-selling products')}</h3>
        {products.length > FIRST && !showAll ? (
          <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t('الأربعة الأولى فقط', 'Only the first four') : t(`كل الـ${products.length}`, `All ${products.length}`)}
          </button>
        ) : null}
      </div>
      {products.length ? (
        <ol className={s.ranking}>
          {shown.map((product) => (
            <li key={product.id}>
              <span className={s.rankName}><bdi>{(english && product.english_name) || product.name}</bdi></span>
              <span className={s.rankCount}>{countWords('piece', product.sold_count, english ? 'en' : 'ar')}</span>
              <span className={s.rankBar} aria-hidden="true"><span style={{ inlineSize: `${(100 * product.sold_count) / products[0].sold_count}%` }} /></span>
            </li>
          ))}
        </ol>
      ) : <p className={s.muted}>{t('لا منتجات مباعة في هذه الفترة.', 'No products sold in this period.')}</p>}
    </section>
  );
}
