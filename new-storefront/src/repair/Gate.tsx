import { Private } from '../parts/Private';
import '../styles/easy.css';
import '../styles/relief.css';
import '../styles/repair.css';
import { Guest } from './Repair';

export const Gate = () => <Private guest={<Guest />} />;
