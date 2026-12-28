import ProfilePage from '../../../../shared/staffProfile/ProfilePage.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';

export default function AdminProfilePage() {
  const { showToast } = useToast();
  const { replaceProfile } = useAdmin();
  return <ProfilePage role="admin" onProfile={replaceProfile} notify={showToast} imageUrl={resolveImageUrl} />;
}
