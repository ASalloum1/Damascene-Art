import Button from '../components/ui/Button.jsx';
import StandaloneMain from '../components/StandaloneMain.jsx';
import StaffSessionScreen from '../../../shared/StaffSessionScreen.jsx';

export default function SessionScreen(props) {
  return <StaffSessionScreen as={StandaloneMain} Button={Button} {...props} />;
}
