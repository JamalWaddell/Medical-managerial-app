import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { errorMessage } from '@/lib/api';
import type { StaffRole } from '@/lib/api';

/* *******************************************
               Sign up Screen
   ******************************************* */


// Match the basic email format expected by the signup form.
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Keeps only digits and inserts the dashes as you type: 19900515 -> 1990-05-15. */
function formatDobInput(text: string) {
  // Keep up to eight digits for the YYYY-MM-DD date.
  const d = text.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

/** Keeps up to ten digits and formats them as (868)-123-4567. */
function formatPhoneInput(text: string) {
  const d = text.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0, 3)})-${d.slice(3)}`;
  return `(${d.slice(0, 3)})-${d.slice(3, 6)}-${d.slice(6)}`;
}

// Require the date-of-birth text to use YYYY-MM-DD.
const DOB_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_PATTERN = /^\(\d{3}\)-\d{3}-\d{4}$/;

// Render the account signup form and validate its input.
export default function SignupScreen() {
  // Get the registration action from the shared auth context.
  const { signUp } = useAuth();
  const [accountType, setAccountType] = useState<'patient' | 'practitioner'>('patient');
  const [staffRole, setStaffRole] = useState<StaffRole>('doctor');
  // Store the first name entered in the form.
  const [firstName, setFirstName] = useState('');
  // Store the last name entered in the form.
  const [lastName, setLastName] = useState('');
  // Store the email address entered in the form.
  const [emailAddress, setEmailAddress] = useState('');
  // Store the phone number entered in the form.
  const [phoneNumber, setPhoneNumber] = useState('');
  // Store the date of birth entered in the form.
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [address, setAddress] = useState('');
  // Store the password entered in the form.
  const [password, setPassword] = useState('');
  // Store the repeated password for confirmation.
  const [confirmPassword, setConfirmPassword] = useState('');
  // Keep any validation or server error for display.
  const [error, setError] = useState<string | null>(null);
  // Track whether a signup request is in progress.
  const [busy, setBusy] = useState(false);

  // Validate the form before creating the selected account type.
  function validate() {
    if (!firstName.trim() || !lastName.trim()) return 'Enter your first and last name';
    if (!EMAIL_PATTERN.test(emailAddress.trim())) return 'Enter a valid email address';
    if (!PHONE_PATTERN.test(phoneNumber.trim())) return 'Enter a valid phone number';
    if (!DOB_PATTERN.test(dateOfBirth.trim())) return 'Enter your date of birth as YYYY-MM-DD';
    if (!address.trim()) return 'Enter your address';
    if (password.length < 8) return 'Password must be at least 8 characters';
    if (password !== confirmPassword) return "Passwords don't match";
    return null;
  }

  // Submit the validated account details through the auth context.
  async function submit() {
    // Stop and show the first validation error, if any.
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
        ...(gender.trim() ? { gender: gender.trim() } : {}),
        address: address.trim(),
        password,
        accountType,
        ...(accountType === 'practitioner' ? { staffRole } : {}),
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.fill}>
      {/*Account Creation Screen*/}
      <Screen>
        <View style={styles.header}>
          <ThemedText type="subtitle">Create your account</ThemedText>
          <ThemedText themeColor="textSecondary">Book and manage clinic visits in one place.</ThemedText>
        </View>

        <ThemedText type="smallBold">I am registering as</ThemedText>
        <View style={styles.choices}>
          <Chip label="Patient" selected={accountType === 'patient'} onPress={() => setAccountType('patient')} />
          <Chip label="Practitioner" selected={accountType === 'practitioner'} onPress={() => setAccountType('practitioner')} />
        </View>
        {accountType === 'patient' ? (
          <ThemedText type="small" themeColor="textSecondary">
            Your account will be connected to this clinic when you register.
          </ThemedText>
        ) : (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              Practitioner access requires administrator approval. Until approved, you cannot access patient or clinic information.
            </ThemedText>
            <ThemedText type="smallBold">Practitioner role</ThemedText>
            <View style={styles.choices}>
              <Chip label="Doctor" selected={staffRole === 'doctor'} onPress={() => setStaffRole('doctor')} />
              <Chip label="Nurse" selected={staffRole === 'nurse'} onPress={() => setStaffRole('nurse')} />
            </View>
          </>
        )}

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
          onChangeText={(t) => setPhoneNumber(formatPhoneInput(t))}
          placeholder="(868)-123-4567"
          hint="Type the numbers only. Brackets and dashes are added for you."
          keyboardType="phone-pad"
          maxLength={14}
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
        <TextField label="Gender (optional)" value={gender} onChangeText={setGender} maxLength={80} />
        <TextField label="Address" value={address} onChangeText={setAddress} multiline maxLength={300} hint="Required." />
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

// Keep the signup layout styles together.
const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { gap: Spacing.one, marginTop: Spacing.four },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
});
