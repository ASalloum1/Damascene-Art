import { Send } from 'lucide-react';
import styles from './ProductForm.module.css';

/** The paper plane of a "send" button. It points forward: left in Arabic. */
export default function ProductSendIcon({ className = '', ...props }) {
  return <Send {...props} className={`${className} ${styles.sendIcon}`} />;
}
