import { Redirect } from 'expo-router';

import { PendingPractitionerScreen } from '@/components/pending-practitioner';
import { useAuth } from '@/context/auth';

// Redirects the root route to the appropriate screen based on the user's role.
export default function IndexRoute() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (user?.role === 'pending_practitioner') return <PendingPractitionerScreen />;
  return <Redirect href={user ? user.role === 'admin' ? '/dashboard' : '/home' : '/login'} />;
}
