import { StarRating } from './StarRating.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { toLatinDigits } from '../utils/locale.js';
import styles from './TestimonialCard.module.css';

export function TestimonialCard({ name, text, rating, location }) {
  const { preferences } = useAuthPreferences();
  return (
    <article className={styles.card}>
      <div className={styles.stars}>
        <StarRating rating={rating} size="sm" language={preferences.language} />
      </div>

      <p dir="auto" className={styles.text}>“{toLatinDigits(text)}”</p>

      <footer className={styles.footer}>
        <p className={styles.name}><bdi>{toLatinDigits(name)}</bdi></p>
        {location ? <p className={styles.location}><bdi>{location}</bdi></p> : null}
      </footer>
    </article>
  );
}

export default TestimonialCard;
