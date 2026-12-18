import { LoginForm } from '@/components/LoginForm';
import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/config';

export const metadata: Metadata = { title: `Entrar · ${APP_NAME}` };

export default function LoginPage() {
  return <LoginForm appName={APP_NAME} />;
}
