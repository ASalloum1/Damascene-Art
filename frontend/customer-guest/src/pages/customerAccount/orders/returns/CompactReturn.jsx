import { UnitChoice, UnitFields } from './ReturnFields.jsx';
import styles from './CompactReturn.module.css';

export function CompactReturn({ rows, ...fields }) {
  return (
    <div className={styles.list}>
      {rows.map((row) => (
        <div className={styles.entry} key={row.id}>
          <UnitChoice row={row} {...fields} />
          {row.unit.selected ? <UnitFields row={row} {...fields} /> : null}
        </div>
      ))}
    </div>
  );
}
