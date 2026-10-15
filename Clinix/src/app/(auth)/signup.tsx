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

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Keeps only digits and inserts the dashes as you type: 19900515 -> 1990-05-15. */
function formatDobInput(text: string) {
  const d = text.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

const DOB_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export default function SignupScreen() {
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validate() {
    if (!firstName.trim() || !lastName.trim()) return 'Enter your first and last name';
    if (!EMAIL_PATTERN.test(emailAddress.trim())) return 'Enter a valid email address';
    if (phoneNumber.trim().length < 7) return 'Enter a valid phone number';
    if (!DOB_PATTERN.test(dateOfBirth.trim())) return 'Enter your date of birth as YYYY-MM-DD';
    if (password.length < 8) return 'Password must be at least 8 characters';
    if (password !== confirmPassword) return "Passwords don't match";
    return null;
  }

  async function submit() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signUp({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        emailAddress: emailAddress.trim(),
        phoneNumber: phoneNumber.trim(),
        dateOfBirth: dateOfBirth.trim(),
        password,
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.fill}>
      <Screen>
        <View style={styles.header}>
          <ThemedText type="subtitle">Create your account</ThemedText>
          <ThemedText themeColor="textSecondary">Book and manage clinic visits in one place.</ThemedText>
        </View>

        <TextField label="First name" value={firstName} onChangeText={setFirstName} autoComplete="given-name" textContentType="givenName" />
        <TextField label="Last name" value={lastName} onChangeText={setLastName} autoComplete="family-name" textContentType="familyName" />
        <TextField
          label="Email"
          value={emailAddress}
          onChangeText={setEmailAddress}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <TextField
          label="Phone number"
          value={phoneNumber}
          onChangeText={setPhoneNumber}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
        />
        <TextField
          label="Date of birth"
          value={dateOfBirth}
          onChangeText={(t) => setDateOfBirth(formatDobInput(t))}
          placeholder="YYYY-MM-DD"
          hint="Type the numbers only, e.g. 19900515. Dashes are added for you."
          keyboardType="number-pad"
          maxLength={10}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          hint="At least 8 characters."
        />
        <TextField
          label="Confirm password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          onSubmitEditing={submit}
        />

        {error ? (
          <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
            {error}
          </ThemedText>
        ) : null}

        <Button label="Sign up" onPress={submit} loading={busy} />

        <View style={styles.footer}>
          <ThemedText type="small" themeColor="textSecondary">
            Already have an account?
          </ThemedText>
          <Link href="/login">
            <ThemedText type="linkPrimary">Log in</ThemedText>
          </Link>
        </View>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { gap: Spacing.one, marginTop: Spacing.four },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
});
