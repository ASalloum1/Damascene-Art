import { Send } from 'lucide-react';
import styles from './SendIcon.module.css';

/** The paper plane of a "send" action. It points forward: left in Arabic. */
export default function SendIcon({ className = '', ...props }) {
  return <Send {...props} className={`${className} ${styles.icon}`} />;
}
