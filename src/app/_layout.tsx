import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/context/auth';

/* *******************************************
            Root Layout for the App
   ******************************************* */


// Select the signed-in or signed-out route group after auth loads.
function RootStack() {
  // Read the current account and saved-session loading state.
  const { user, loading } = useAuth();

  // Keep signed-out and signed-in screens in separate route groups.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!loading && !user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!loading && !!user && user.role !== 'pending_practitioner'}>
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
