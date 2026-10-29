import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { errorMessage } from '@/lib/api';

/* *******************************************
                Login Screen
   ******************************************* */

// Render the sign-in form and handle authentication errors.
export default function LoginScreen() {
  // Get the sign-in action from the shared auth context.
  const { signIn } = useAuth();
  // Store the email entered in the form.
  const [emailAddress, setEmailAddress] = useState('');
  // Store the password entered in the form.
  const [password, setPassword] = useState('');
  // Keep any sign-in validation or server error for display.
  const [error, setError] = useState<string | null>(null);
  // Track whether a sign-in request is in progress.
  const [busy, setBusy] = useState(false);

  // Check required fields before sending the login request.
  async function submit() {
    if (!emailAddress.trim() || !password) {
      setError('Enter your email and password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(emailAddress.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.fill}>
          {/*Login in screen */}
      <Screen>
        <View style={styles.logoPlaceholder} >
          <ThemedText type="subtitle">LOGO</ThemedText>
        </View>

        <View style={styles.header}>
          <ThemedText type="subtitle">Login</ThemedText>
          <ThemedText themeColor="textSecondary">Sign in to manage your appointments.</ThemedText>
        </View>

        <TextField
          label="Email"
          value={emailAddress}
          onChangeText={setEmailAddress}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
          placeholder="Your password"
        />

        {error ? (
          <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
            {error}
          </ThemedText>
        ) : null}

        <Button label="Sign in" onPress={submit} loading={busy} />

        <View style={styles.footer}>
          <ThemedText type="small" themeColor="textSecondary">
            New to Clinix?
          </ThemedText>
          <Link href="/signup">
            <ThemedText type="linkPrimary">Create an account</ThemedText>
          </Link>
        </View>
      </Screen>
    </SafeAreaView>
  );
}

// Keep the login layout styles together.
const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { gap: Spacing.one, marginTop: Spacing.five },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.two },

  //For logo
  logoPlaceholder: {
    width: 160,
    height: 100,
    borderWidth: 2,
    borderColor: '#208AEF',
    backgroundColor: '#EAF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
