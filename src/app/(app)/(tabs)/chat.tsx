import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { StatusBadge } from '@/components/ui/status-badge';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { formatDate, formatTime, staffTitle } from '@/lib/format';

/* **********************************************
    Chat Screen/Approved Appointment Contacts
   ********************************************** */

// Show approved appointment contacts; message exchange is not implemented yet.
export default function ChatScreen() {
  // Read an optional appointment ID when opening chat from an appointment.
  const { appointmentId } = useLocalSearchParams<{ appointmentId?: string }>();
  // Identify whether to show the clinician or patient as the chat contact.
  const { user } = useAuth();
  // Store approved appointments after loading them from the API.
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  // Keep any API error visible so the user can retry.
  const [error, setError] = useState<string | null>(null);
  // Track pull-to-refresh state for the appointment list.
  const [refreshing, setRefreshing] = useState(false);

  // Load only approved appointments available to the signed-in user.
  const load = useCallback(async () => {
    try {
      setError(null);
      setAppointments((await api.appointments()).appointments.filter((a) => a.status === 'approved'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Reload the list whenever the chat tab becomes active.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Use an empty list while loading and optionally narrow to one appointment.
  const approved = appointments ?? [];
  const visible = appointmentId ? approved.filter((a) => a.id === appointmentId) : approved;

  // Render the approved appointment contacts and their current chat placeholder.
  return (
    <Screen tabs refreshing={refreshing} onRefresh={() => {
      setRefreshing(true);
      load();
    }}>
      <View style={styles.header}>
        <ThemedText type="subtitle">Chat</ThemedText>
        <ThemedText themeColor="textSecondary">
          Approved appointments appear here for both patients and clinic staff.
        </ThemedText>
      </View>

      {error ? (
        <View style={styles.gap}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : appointments === null ? (
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      ) : visible.length ? (
        <View style={styles.gap}>
          <ThemedText type="smallBold">Approved appointments ({visible.length})</ThemedText>
          {visible.map((a) => {
            // Patients contact their assigned clinician; staff contact the patient.
            const otherPerson =
              user?.role === 'patient'
                ? `${a.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${a.staff.firstName} ${a.staff.lastName} · ${staffTitle(a.staff.staffRole)}`
                : `${a.patient.firstName} ${a.patient.lastName}`;

            return (
              <ThemedView key={a.id} type="backgroundElement" style={styles.card}>
                <View style={styles.row}>
                  <View style={styles.details}>
                    <ThemedText type="smallBold">
                      {formatDate(a.date)} · {formatTime(a.time)}
                    </ThemedText>
                    <ThemedText>Chat with {otherPerson}</ThemedText>
                  </View>
                  <StatusBadge status={a.status} />
                </View>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                  {a.reason}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Needs Work!!!!!.
                </ThemedText>
              </ThemedView>
            );
          })}
        </View>
      ) : (
        <ThemedText themeColor="textSecondary">
          {appointmentId ? 'This approved appointment is not available for chat.' : 'No approved appointments to chat about yet.'}
        </ThemedText>
      )}
    </Screen>
  );
}

// Keep chat list spacing and card layout consistent across platforms.
const styles = StyleSheet.create({
  header: { gap: Spacing.one },
  gap: { gap: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  details: { flex: 1, gap: Spacing.one },
});
