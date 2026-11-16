import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PrescriptionCard } from '@/components/prescription-card';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Prescription } from '@/lib/api';

/* **********************************************
    Prescriptions Screen/Medication Overview
   ********************************************** */

export default function PrescriptionsScreen() {
  // Navigate to prescription details, requests and the medicine list.
  const router = useRouter();
  // Read the signed-in account to show the correct view for patients, staff or administrators.
  const { user } = useAuth();
  // Store the prescriptions this account can see, plus how many refill requests are waiting.
  const [prescriptions, setPrescriptions] = useState<Prescription[] | null>(null);
  const [waitingRefills, setWaitingRefills] = useState(0);
  const [waitingMedications, setWaitingMedications] = useState(0);
  const [filter, setFilter] = useState<'active' | 'history'>('active');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Load prescriptions and refill requests together.
  const load = useCallback(async () => {
    try {
      setError(null);
      const [list, refills, medications] = await Promise.all([
        api.prescriptions(),
        api.refillRequests(),
        api.medicationRequests(),
      ]);
      setPrescriptions(list.prescriptions);
      setWaitingRefills(refills.refillRequests.filter((r) => r.status === 'pending').length);
      setWaitingMedications(medications.medicationRequests.filter((r) => r.status === 'pending').length);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Reload whenever the tab is shown so new payments and approvals appear.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!user) return null;
  const isPatient = user.role === 'patient';
  const isStaff = user.role === 'staff';

  // Active prescriptions still need approval, payment or pickup; the rest are history.
  const visible = (prescriptions ?? []).filter((p) =>
    filter === 'active' ? p.pickupStatus === 'pending' || p.pickupStatus === 'approved' : p.pickupStatus === 'picked_up' || p.pickupStatus === 'cancelled',
  );
  const paymentsDue = isPatient
    ? (prescriptions ?? []).filter((p) => p.pickupStatus === 'approved' && p.payment?.paymentStatus !== 'paid').length
    : 0;

  return (
    <Screen
      tabs
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">Prescriptions</ThemedText>

      <View style={styles.actions}>
        {isStaff ? <Button label="New prescription" onPress={() => router.push('/prescription/new')} /> : null}
        {isPatient ? <Button label="Request a refill" onPress={() => router.push('/prescriptionRefill')} /> : null}
        <Button
          label={waitingRefills ? `Refill requests (${waitingRefills} waiting)` : 'Refill requests'}
          variant="secondary"
          onPress={() => router.push('/prescriptionRequests')}
        />
        <Button
          label={waitingMedications ? `Medication requests (${waitingMedications} waiting)` : 'Medication requests'}
          variant="secondary"
          onPress={() => router.push('/medicationRequests')}
        />
        <Button
          label={user.role === 'patient' ? 'Medicine catalogue' : 'Medicine inventory'}
          variant="secondary"
          onPress={() => router.push('/medicines')}
        />
      </View>

      {paymentsDue ? (
        <ThemedText type="smallBold" themeColor="warning">
          {paymentsDue === 1 ? '1 prescription is ready for payment.' : `${paymentsDue} prescriptions are ready for payment.`}
        </ThemedText>
      ) : null}

      <View style={styles.filters}>
        <Chip label="Active" selected={filter === 'active'} onPress={() => setFilter('active')} />
        <Chip label="History" selected={filter === 'history'} onPress={() => setFilter('history')} />
      </View>

      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : prescriptions === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading prescriptions…</ThemedText>
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.message}>
          <ThemedText type="smallBold">{filter === 'active' ? 'No active prescriptions' : 'No past prescriptions'}</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {isPatient
              ? 'Prescriptions from your doctor or nurse will appear here.'
              : isStaff
                ? 'Create a prescription for a patient to get started.'
                : 'Prescriptions written by staff will appear here.'}
          </ThemedText>
        </View>
      ) : (
        <View style={styles.list}>
          {visible.map((p) => (
            <PrescriptionCard
              key={p.id}
              prescription={p}
              role={user.role}
              onPress={() => router.push({ pathname: '/prescription/[id]', params: { id: p.id } })}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

// Keep the prescription list layout styles together.
const styles = StyleSheet.create({
  actions: { gap: Spacing.two },
  filters: { flexDirection: 'row', gap: Spacing.two },
  list: { gap: Spacing.three },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  centered: { textAlign: 'center' },
});
