import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/context/auth';
import { PendingPractitionerScreen } from '@/components/pending-practitioner';

/* *******************************************
            Root Layout for the App
   ******************************************* */


// Select the signed-in or signed-out route group after auth loads.
function RootStack() {
  // Read the current account and saved-session loading state.
  const { user, loading } = useAuth();
  // Wait for the saved session check before choosing the route group.
  if (loading) return null;
  if (user?.role === 'pending_practitioner') return <PendingPractitionerScreen />;

  // Keep signed-out and signed-in screens in separate route groups.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

// Provide the app-wide theme and authentication context.
export default function RootLayout() {
  // Read the device's current light or dark preference.
  const colorScheme = useColorScheme();
  // Share authentication and the selected color theme across all screens.
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <RootStack />
      </AuthProvider>
    </ThemeProvider>
  );
}
