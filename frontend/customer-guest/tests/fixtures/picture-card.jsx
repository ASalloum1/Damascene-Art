import '../../src/lib/before';
import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/aref-ruqaa/latin-700.css';
import '@fontsource-variable/alyamama/index.css';
import '../../src/styles/base.css';
import '../../src/styles/frame.css';
import '../../src/styles/pages.css';
import '../../src/styles/forms.css';
import '../../src/styles/assistant.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { LangProvider } from '../../src/lib/lang.tsx';
import { SessionProvider } from '../../src/lib/session.tsx';
import { ToastProvider } from '../../src/parts/Toasts.tsx';
import { PictureCard } from '../../src/picture/PictureCard.tsx';

// A conversation of cards and nothing else, kept as the assistant keeps its own: as JSON that outlives a reload.
// A test writes it before it opens the page: `stage`, a list of { id, picture, among }.
const read = () => JSON.parse(localStorage.getItem('stage') ?? '[]');

const Where = () => { const { pathname, search } = useLocation(); return <output>{pathname}{search}</output>; };

function Stage() {
  const [cards, setCards] = useState(read), [open, setOpen] = useState(true);
  useEffect(() => { localStorage.setItem('stage', JSON.stringify(cards)); }, [cards]);
  const change = (id) => (fields) => setCards((now) => now.map((one) => (one.id === id ? { ...one, picture: { ...one.picture, ...fields } } : one)));
  return (
    <>
      <p style={{ position: 'fixed', zIndex: 50, bottom: 0, right: 0 }}><button type="button" onClick={() => setOpen((was) => !was)}>window</button> <Where /></p>
      {open && <main className="as"><div className="as-thread">{cards.map(({ id, picture, among }) => <PictureCard key={id} id={id} picture={picture} among={among} change={change(id)} signIn={<p>sign in first</p>} />)}</div></main>}
    </>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><LangProvider><ToastProvider><SessionProvider><MemoryRouter><Stage /></MemoryRouter></SessionProvider></ToastProvider></LangProvider></StrictMode>);
