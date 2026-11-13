/* *******************************************
            Pending Practitioner Screen
   ******************************************* */

import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/api';
import { confirm } from '@/lib/format';

// Shows application status and account actions to pending practitioners.
export function PendingPractitionerScreen() {
  const { user, refreshUser, signOut } = useAuth();
  const theme = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const denied = user?.applicationStatus === 'denied';

  // Refreshes the signed-in practitioner’s application status.
  async function checkStatus() {
    setChecking(true);
    setError(null);
    setStatusMessage(null);
    try {
      const currentUser = await refreshUser();
      if (currentUser.role === 'pending_practitioner' && currentUser.applicationStatus === 'pending') {
        setStatusMessage('Your application is still under review. Please check again later.');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }

  // Confirms before ending the current session.
  async function confirmSignOut() {
    if (await confirm('Are you sure?', 'Do you want to sign out?', 'Sign out')) {
      await signOut();
    }
  }

  return (
    <Screen centered>
      <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
        <Image
          source={require('@/assets/images/extras/stamp.png')}
          accessibilityLabel="Application review stamp"
          resizeMode="contain"
          style={styles.stamp}
        />
        <View style={styles.message}>
          <ThemedText type="subtitle" style={styles.title}>
            {denied ? 'Application not approved' : 'Application pending'}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.description}>
            {denied
              ? 'Your practitioner application was not approved. Contact the clinic administrator if you believe this is a mistake.'
              : `Your ${user?.requestedStaffRole ?? 'practitioner'} account is awaiting clinic administrator approval. Patient and clinic information will remain unavailable until approval.`}
          </ThemedText>
        </View>
        {statusMessage ? <ThemedText themeColor="textSecondary" accessibilityRole="alert" style={styles.centered}>{statusMessage}</ThemedText> : null}
        {error ? <ThemedText themeColor="danger" accessibilityRole="alert" style={styles.centered}>{error}</ThemedText> : null}
        {!denied ? (
          <Button
            label="Check application status"
            variant="secondary"
            loading={checking}
            onPress={checkStatus}
          />
        ) : null}
        <Button
          label="Sign out"
          style={[styles.signOut, { backgroundColor: '#D93025', borderColor: '#D93025' }]}
          onPress={() => void confirmSignOut()}
        />
      </ThemedView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    padding: Spacing.four,
    borderRadius: Spacing.three,
    borderWidth: 1,
    gap: Spacing.three,
  },
  stamp: { width: 112, height: 112 },
  message: { alignItems: 'center', gap: Spacing.two },
  title: { textAlign: 'center', fontSize: 26, lineHeight: 34 },
  description: { textAlign: 'center' },
  centered: { textAlign: 'center' },
  signOut: { backgroundColor: '#D93025' },
});
