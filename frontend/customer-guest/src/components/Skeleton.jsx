import styles from './Skeleton.module.css';

export function Skeleton({ variant = 'row', width, height, count = 1, className }) {
  const items = Array.from({ length: count }, (_, i) => i);
  const style = { width, height };
  return (
    <>
      {items.map((i) => (
        <div
          key={i}
          className={[styles.skeleton, styles[variant], className].filter(Boolean).join(' ')}
          style={style}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

export default Skeleton;
