import { Redirect } from 'expo-router';

import { useAuth } from '@/context/auth';

// Redirects the root route to the appropriate screen based on the user's role.
export default function IndexRoute() {
  const { user } = useAuth();

  return <Redirect href={user ? user.role === 'admin' ? '/dashboard' : '/home' : '/login'} />;
}
