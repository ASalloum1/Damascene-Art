import StaffProfilePage from '../../../shared/staffProfile/ProfilePage.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';

/** One page for the branch manager and the online manager; each role reads and saves through its own routes. */
export default function ProfilePage() {
  const { showToast } = useToast();
  const { user, replaceProfile } = useAuth();
  const role = user?.role === 'online-manager' ? 'online-manager' : 'store-manager';
  return <StaffProfilePage role={role} onProfile={replaceProfile} notify={showToast} imageUrl={resolveImageUrl} />;
}
