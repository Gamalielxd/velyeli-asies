import { Redirect } from 'expo-router';
import { FullScreenLoader } from '../components/FullScreenLoader';
import { useApp } from '../lib/app-context';

export default function Index() {
  const { ready, isAuthenticated, loading, allowed, settings } = useApp();

  if (!ready) return <FullScreenLoader />;
  if (!isAuthenticated) return <Redirect href="/login" />;
  if (loading || allowed === null) {
    return <FullScreenLoader message="Verificando acceso privado..." />;
  }
  if (!allowed) return <Redirect href="/login" />;
  if (!settings?.onboarding_completed) return <Redirect href="/onboarding" />;

  return <Redirect href="/dashboard" />;
}
