import { StarRating } from './StarRating.jsx';
import styles from './TestimonialCard.module.css';

export function TestimonialCard({ name, text, rating, location }) {
  return (
    <article className={styles.card}>
      <div className={styles.stars}>
        <StarRating rating={rating} size="sm" />
      </div>

      <p dir="auto" className={styles.text}>"{text}"</p>

      <footer className={styles.footer}>
        <p dir="auto" className={styles.name}>{name}</p>
        {location ? <p dir="auto" className={styles.location}>{location}</p> : null}
      </footer>
    </article>
  );
}

export default TestimonialCard;
