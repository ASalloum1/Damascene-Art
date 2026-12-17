import { UnitChoice, UnitFields } from './ReturnFields.jsx';
import styles from './GuidedReturn.module.css';

export function GuidedReturn({ rows, details, ...fields }) {
  const { lang, copy, firstUnit } = fields;
  const arabic = lang === 'ar';
  const heading = details
    ? (arabic ? 'أسباب الإرجاع' : 'Return reasons')
    : (arabic ? 'اختيار المنتجات' : 'Choose products');
  return (
    <div className={styles.guide}>
      <h3 className={styles.heading}>
        <span>{arabic ? 'الخطوة' : 'Step'} {details ? 2 : 1} {arabic ? 'من' : 'of'} 2</span>
        {heading}
      </h3>
      {details ? rows.filter((row) => row.unit.selected).map((row, index) => (
        <section key={row.id} className={styles.detail}>
          <h4>
            <bdi>{row.line.name}</bdi>
            <span>{copy.unit(row.number, row.total)}</span>
          </h4>
          <UnitFields row={row} {...fields} reasonRef={index === 0 ? firstUnit : null} />
        </section>
      )) : rows.map((row) => (
        <div key={row.id} className={styles.pick}>
          <UnitChoice row={row} {...fields} />
        </div>
      ))}
    </div>
  );
}
