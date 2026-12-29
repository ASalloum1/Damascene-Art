import drawing from './lucide/instagram.svg?raw';

/** Lucide has no icons of companies any more, so this one is a file of an earlier release (lucide/LICENSE). It stands and takes its colour like the icons of the library. */
export const InstagramIcon = () => <span className="icon-file" aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawing }} />;
