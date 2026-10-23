import { Stack } from 'expo-router';

/* Authentication stack for sign-in and sign-up routes. */

/* *******************************************
      Navigation for Sign-in and Sign-up
   ******************************************* */
export default function AuthLayout() {
  // Stack the login and sign-up routes without navigation headers.
  return <Stack screenOptions={{ headerShown: false }} />;
}
