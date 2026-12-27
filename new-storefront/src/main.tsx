import './lib/before';
import './header/choice';
import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/aref-ruqaa/latin-700.css';
import '@fontsource-variable/alyamama/index.css';
import './styles/base.css';
import './styles/frame.css';
import './styles/hero.css';
import './styles/pieces.css';
import './styles/shell-box.css';
import './styles/mosaic-box.css';
import './styles/clutch.css';
import './styles/pages.css';
import './styles/forms.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
