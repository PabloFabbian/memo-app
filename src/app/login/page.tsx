import { LoginForm } from '@/components/LoginForm';
import { APP_NAME } from '@/lib/config';

export default function LoginPage() {
  return <LoginForm appName={APP_NAME} />;
}
