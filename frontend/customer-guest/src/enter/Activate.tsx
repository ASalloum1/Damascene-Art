import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { keptWay } from '../lib/places';
import { useActivation, useAddressToken } from '../sign-in/useEmailedLink';
import { ACTIVATION_COPY } from '../sign-in/words/activation';
import { AskLink } from './AskLink';
import { Enter } from './Enter';

function Activation({ token }: { token: string }) {
  const { lang } = useLang(), words = ACTIVATION_COPY[lang].activate;
  const { state, title, line, again, head } = useActivation(token);
  return (
    <Enter live head={head} title={title} lines={[line]} near={state === 'already_active' ? 1 : state === 'working' || state === 'failed' ? 0.8  : 0} answers>
      {again && <button type="button" className="solid" onClick={again}>{words.retry}</button>}
      {state === 'already_active' && <Link className="solid" to="/login" state={keptWay()}>{words.login}</Link>}
      {(state === 'link_expired' || state === 'link_invalid') && <AskLink />}
    </Enter>
  );
}
export function Activate() {
  const token = useAddressToken();
  return <Activation key={token} token={token} />;
}
