import SearchInput from './ui/SearchInput.jsx';
import styles from './inventoryTable.module.css';

export default function StockSearch(props) {
  return <div className={styles.searchField}><SearchInput {...props} /></div>;
}
