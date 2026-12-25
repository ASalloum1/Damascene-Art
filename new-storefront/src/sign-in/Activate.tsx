import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { EmailedLink } from './EmailedLink';
import { NewLink } from './NewLink';
import { useActivation, useAddressToken } from './useEmailedLink';
import { ACTIVATION_COPY } from './words/activation';

export function Activate() {
  const token = useAddressToken();
  return <Opened key={token} token={token} />;
}

function Opened({ token }: { token: string }) {
  const words = ACTIVATION_COPY[useLang().lang].activate;
  return <EmailedLink link={useActivation(token)} retry={words.retry} answers={{ already_active: <Link className="solid" to="/login">{words.login}</Link>, link_expired: <NewLink />, link_invalid: <NewLink /> }} />;
}
