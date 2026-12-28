import { useNavigate } from 'react-router';
import { useLang } from './lang';
import { useSession } from './session';
import { useToast } from './toast';

/** Signs out and opens the home page. When the server does not answer, the customer stays signed in and is told. */
export function useSignOut() {
  const { t } = useLang();
  const { signOut } = useSession();
  const say = useToast(), go = useNavigate();
  return async () => {
    try {
      await signOut();
      void go('/', { replace: true });
    } catch (error) {
      console.error('useSignOut: the customer is still signed in', error);
      say({ kind: 'error', text: t('تعذّر تسجيل الخروج، أعد المحاولة.', 'Could not sign out. Try again.') });
    }
  };
}
