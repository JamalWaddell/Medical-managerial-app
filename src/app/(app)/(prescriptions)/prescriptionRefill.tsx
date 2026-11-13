import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Prescription } from '@/lib/api';
import { notify, personName } from '@/lib/format';

/* *******************************************
          Request a Refill Screen
   ******************************************* */

// Lets patients request refills for prescriptions they have picked up.
export default function PrescriptionRefillScreen() {
  // A prescription can be preselected by opening this screen from its details page.
  const { prescriptionId } = useLocalSearchParams<{ prescriptionId?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  // Prescriptions that were picked up and do not already have a refill request waiting.
  const [eligible, setEligible] = useState<Prescription[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(prescriptionId ?? null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Load the prescriptions that can be refilled.
  useEffect(() => {
    if (!isPatient) return;
    let active = true;
    Promise.all([api.prescriptions(), api.refillRequests()])
      .then(([list, refills]) => {
        if (!active) return;
        const waiting = new Set(refills.refillRequests.filter((r) => r.status === 'pending').map((r) => r.prescriptionId));
        setEligible(list.prescriptions.filter((p) => p.pickupStatus === 'picked_up' && !waiting.has(p.id)));
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [isPatient]);

  if (!isPatient) {
    return (
      <Screen>
        <ThemedText themeColor="textSecondary">Only patients can request refills.</ThemedText>
      </Screen>
    );
  }

  // Send the refill request to the prescribing doctor or nurse.
  async function submit() {
    if (!selectedId) {
      setError('Choose the prescription you want refilled.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.requestRefill(selectedId, note.trim());
      notify('Refill requested', 'Your doctor or nurse will review it. You will see the result under Refill requests.');
      router.replace('/prescriptionRequests');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Request a refill</ThemedText>
      <ThemedText themeColor="textSecondary">Choose a prescription you have already picked up.</ThemedText>

      {eligible === null && !error ? <ThemedText themeColor="textSecondary">Loading prescriptions…</ThemedText> : null}
      {eligible?.length === 0 ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Nothing to refill right now</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Prescriptions you have picked up appear here, unless a refill request for them is already waiting.
          </ThemedText>
        </ThemedView>
      ) : null}

      {eligible?.map((p) => {
        const selected = p.id === selectedId;
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`Prescription from ${new Date(p.prescriptionDate).toLocaleDateString()}`}
            onPress={() => setSelectedId(p.id)}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.card}>
              <View style={styles.header}>
                <ThemedText type="smallBold">{new Date(p.prescriptionDate).toLocaleDateString()}</ThemedText>
                {selected ? <PillBadge label="Selected" tone="primary" /> : null}
              </View>
              <ThemedText>From {personName(p.staff)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {p.details.map((item) => item.medicine?.medicineName ?? 'Unknown medicine').join(', ')}
              </ThemedText>
            </ThemedView>
          </Pressable>
        );
      })}

      {eligible && eligible.length > 0 ? (
        <>
          <TextField
            label="Note for the clinic (optional)"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={300}
            placeholder="e.g. I have about 3 days left"
          />
          {error ? (
            <ThemedText themeColor="danger" accessibilityRole="alert">
              {error}
            </ThemedText>
          ) : null}
          <Button label="Send refill request" loading={saving} onPress={submit} />
        </>
      ) : error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
    </Screen>
  );
}

// Keep the refill request layout styles together.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  pressed: { opacity: 0.75 },
});
