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
        <p className={styles.name}><bdi>{name}</bdi></p>
        {location ? <p className={styles.location}><bdi>{location}</bdi></p> : null}
      </footer>
    </article>
  );
}

export default TestimonialCard;
