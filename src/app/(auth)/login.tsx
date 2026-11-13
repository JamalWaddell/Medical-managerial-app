import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ClinixWordmark } from '@/components/clinix-header';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage } from '@/lib/api';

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
  const [recoveryStage, setRecoveryStage] = useState<'request' | 'reset' | 'success' | null>(null);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetRequestSent, setResetRequestSent] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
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

  function toggleRecovery() {
    if (recoveryStage !== null) {
      closeRecovery();
      return;
    }

    setRecoveryError(null);
    setRecoveryMessage(null);
    if (!recoveryEmail) setRecoveryEmail(emailAddress.trim());
    setRecoveryStage(resetRequestSent ? 'reset' : 'request');
  }

  function closeRecovery() {
    if (recoveryBusy) return;
    setRecoveryError(null);
    setRecoveryMessage(null);
    setRecoveryStage(null);
  }

  async function submitResetRequest() {
    const normalizedEmail = recoveryEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)) {
      setRecoveryError('Enter a valid email address.');
      return;
    }

    setRecoveryBusy(true);
    setRecoveryError(null);
    setRecoveryMessage(null);
    try {
      const { message } = await api.requestPasswordReset(normalizedEmail);
      setRecoveryEmail(normalizedEmail);
      setResetRequestSent(true);
      setRecoveryMessage(message);
    } catch (err) {
      setRecoveryError(errorMessage(err));
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function submitPasswordReset() {
    const normalizedEmail = recoveryEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)) {
      setRecoveryError('Enter a valid email address.');
      return;
    }
    if (temporaryPassword.length !== 8) {
      setRecoveryError('Enter the 8-character temporary password from your administrator.');
      return;
    }
    if (newPassword.length < 8) {
      setRecoveryError('Your new password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setRecoveryError('The new passwords do not match.');
      return;
    }

    setRecoveryBusy(true);
    setRecoveryError(null);
    setRecoveryMessage(null);
    try {
      const { message } = await api.resetPassword({
        emailAddress: normalizedEmail,
        temporaryPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setEmailAddress(normalizedEmail);
      setPassword('');
      setTemporaryPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetRequestSent(false);
      setRecoveryMessage(message);
      setRecoveryStage('success');
    } catch (err) {
      setRecoveryError(errorMessage(err));
    } finally {
      setRecoveryBusy(false);
    }
  }

  return (
    <>
      <Screen centered>
        <View style={styles.loginForm}>
          <View style={styles.brandPlaceholder}>
            <ClinixWordmark style={styles.loginWordmark} />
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
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: recoveryStage !== null }}
            onPress={toggleRecovery}
            style={styles.forgotPassword}>
            <ThemedText type="linkPrimary">Forgot password?</ThemedText>
          </Pressable>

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
        </View>
      </Screen>
      <Modal
        visible={recoveryStage !== null}
        transparent
        animationType="fade"
        onRequestClose={closeRecovery}>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            style={styles.modalKeyboard}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ThemedView type="backgroundElement" style={styles.recoveryCard}>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.recoveryContent}>
                <View style={styles.modalHeader}>
                  <View style={styles.modalTitleGroup}>
                    <ThemedText type="smallBold" themeColor="primary">ACCOUNT RECOVERY</ThemedText>
                    <ThemedText type="smallBold" accessibilityRole="header">
                      {recoveryStage === 'request'
                        ? 'Request a password reset'
                        : recoveryStage === 'reset'
                          ? 'Set a new password'
                          : 'Password updated'}
                    </ThemedText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close password recovery"
                    onPress={closeRecovery}
                    disabled={recoveryBusy}
                    style={styles.closeButton}>
                    <ThemedText type="small" themeColor="textSecondary">Close</ThemedText>
                  </Pressable>
                </View>
                {recoveryStage === 'success' ? (
                  <ThemedText type="small" themeColor="success" accessibilityRole="alert">
                    {recoveryMessage}
                  </ThemedText>
                ) : (
                  <>
                    <ThemedText type="small" themeColor="textSecondary">
                      {recoveryStage === 'request'
                        ? 'Enter the email address associated with your account. An administrator will receive your request.'
                        : 'Enter the temporary password provided by an administrator. It expires after one hour.'}
                    </ThemedText>
                    <TextField
                      label="Account email"
                      value={recoveryEmail}
                      onChangeText={setRecoveryEmail}
                      autoCapitalize="none"
                      autoComplete="email"
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      placeholder="you@example.com"
                    />
                    {recoveryStage === 'request' ? (
                      <>
                        <Button label="Send reset request" onPress={() => void submitResetRequest()} loading={recoveryBusy} />
                        <Button
                          label="I already have a temporary password"
                          variant="secondary"
                          onPress={() => {
                            setRecoveryError(null);
                            setRecoveryMessage(null);
                            setRecoveryStage('reset');
                          }}
                          disabled={recoveryBusy}
                        />
                      </>
                    ) : (
                      <>
                        <TextField
                          label="8-character temporary password"
                          value={temporaryPassword}
                          onChangeText={setTemporaryPassword}
                          autoCapitalize="none"
                          autoCorrect={false}
                          spellCheck={false}
                          autoComplete="one-time-code"
                          textContentType="oneTimeCode"
                          maxLength={8}
                        />
                        <TextField
                          label="New password"
                          value={newPassword}
                          onChangeText={setNewPassword}
                          secureTextEntry
                          autoComplete="new-password"
                          textContentType="newPassword"
                          hint="At least 8 characters."
                        />
                        <TextField
                          label="Confirm new password"
                          value={confirmNewPassword}
                          onChangeText={setConfirmNewPassword}
                          secureTextEntry
                          autoComplete="new-password"
                          textContentType="newPassword"
                        />
                        <Button label="Update password" onPress={() => void submitPasswordReset()} loading={recoveryBusy} />
                        <Button
                          label="Request another temporary password"
                          variant="secondary"
                          onPress={() => {
                            setRecoveryError(null);
                            setRecoveryMessage(null);
                            setRecoveryStage('request');
                          }}
                          disabled={recoveryBusy}
                        />
                      </>
                    )}
                    {recoveryMessage ? (
                      <ThemedText type="small" themeColor="success" accessibilityRole="alert">
                        {recoveryMessage}
                      </ThemedText>
                    ) : null}
                    {recoveryStage === 'request' && resetRequestSent ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        When your administrator shares the code, click “Forgot password?” again or choose the temporary-password option above.
                      </ThemedText>
                    ) : null}
                    {recoveryError ? (
                      <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
                        {recoveryError}
                      </ThemedText>
                    ) : null}
                  </>
                )}
                {recoveryStage === 'success' ? (
                  <Button label="Back to sign in" onPress={closeRecovery} disabled={recoveryBusy} />
                ) : null}
              </ScrollView>
            </ThemedView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
}

// Keep the login layout styles together.
const styles = StyleSheet.create({
  loginForm: { width: '100%', maxWidth: 480, gap: Spacing.three },
  header: { gap: Spacing.one },
  forgotPassword: { alignSelf: 'flex-end', paddingVertical: Spacing.one },
  modalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.55)', padding: Spacing.three },
  modalKeyboard: { flex: 1, justifyContent: 'center' },
  recoveryCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    alignSelf: 'center',
    borderRadius: Spacing.three,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  recoveryContent: { padding: Spacing.three, gap: Spacing.three },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two },
  modalTitleGroup: { flex: 1, gap: Spacing.one },
  closeButton: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.two },

  //For logo
  brandPlaceholder: {
    alignSelf: 'center',
    paddingTop: Spacing.two,
  },
  loginWordmark: { fontSize: 36, lineHeight: 44 },
});
