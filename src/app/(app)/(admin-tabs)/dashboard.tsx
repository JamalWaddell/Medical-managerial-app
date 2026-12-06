import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PaymentSummary } from '@/components/payments/payment-summary';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { api, errorMessage, type PaymentHubSummary } from '@/lib/api';

// Render the administrator landing page: the payment hub overview and the practitioner-review shortcut.
export default function AdminDashboardScreen() {
  const router = useRouter();
  const [summary, setSummary] = useState<PaymentHubSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      setSummary((await api.paymentHub()).summary);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  // Refresh the totals whenever the admin comes back to the dashboard.
  useFocusEffect(
    useCallback(() => {
      loadSummary();
    }, [loadSummary]),
  );

  return (
    <Screen tabs>
      <ThemedText type="subtitle">Administration</ThemedText>
      <ThemedText themeColor="textSecondary">
        Manage clinic access, payments and medicine inventory.
      </ThemedText>

      <View style={styles.section}>
        <ThemedText type="smallBold">Payment Hub</ThemedText>
        {summary ? <PaymentSummary summary={summary} /> : null}
        {error ? <ThemedText type="small" themeColor="danger">{error}</ThemedText> : null}
        <Button label="Open payment hub" onPress={() => router.push('/paymentHub')} />
      </View>

      <Button
        label="Review practitioner applications"
        variant="secondary"
        onPress={() => router.push('/practitionerApplications')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
});
