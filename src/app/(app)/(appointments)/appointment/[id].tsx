import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { StatusBadge } from '@/components/ui/status-badge';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { formatLongDate, formatTime, notify, staffTitle } from '@/lib/format';

/* *******************************************
          Appointment Details Screen   
   ******************************************* */


// Display one labeled appointment detail.
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{value}</ThemedText>
    </View>
  );
}

// Render details and actions for the selected appointment.
export default function AppointmentDetailsScreen() {
  // Read the appointment ID from this dynamic route.
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read the signed-in user to determine available actions.
  const { user } = useAuth();
  // Navigate to the reschedule route when requested.
  const router = useRouter();
  // Store the appointment loaded from the API.
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  // Keep any loading or request error for display.
  const [error, setError] = useState<string | null>(null);
  // Track which appointment action is currently running.
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);

  // Reload details when returning to this screen.
  useFocusEffect(
    useCallback(() => {
      api
        .appointment(id)
        .then((res) => setAppointment(res.appointment))
        .catch((err) => setError(errorMessage(err)));
    }, [id]),
  );

  // Stop rendering actions until appointment and user details are available.
  if (!appointment || !user) {
    return (
      <Screen>
        <ThemedText themeColor={error ? 'danger' : 'textSecondary'}>{error ?? 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  // Use a short local name for the loaded appointment.
  const a = appointment;
  // Identify whether the signed-in account is medical staff.
  const isStaff = user.role === 'staff';
  // Only pending or approved appointments can be changed.
  const active = a.status === 'pending' || a.status === 'approved';

  // Run an appointment action and update its details.
  async function run(key: string, action: () => Promise<{ appointment: Appointment }>, success?: string) {
    setBusy(key);
    try {
      setAppointment((await action()).appointment);
      if (success) notify(success);
    } catch (err) {
      notify("That didn't work", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  // Collect a cancellation reason before cancelling an appointment.
  async function cancel() {
    const reason = cancelReason.trim();
    if (reason.length < 3) {
      setCancelReasonError('Please provide a reason (at least 3 characters).');
      return;
    }

    setBusy('cancel');
    setCancelReasonError(null);
    try {
      setAppointment((await api.cancel(a.id, reason)).appointment);
      setCancelModalVisible(false);
      setCancelReason('');
    } catch (err) {
      notify("Couldn't cancel appointment", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  // Completes Appointments
  async function completeAppointment() {
    setBusy('completed');
    try {
      await api.setStatus(a.id, 'completed');
      setAppointment({ ...a, status: 'completed' });
      router.push({ pathname: '/medical-records', params: { appointmentId: a.id } });
    } catch (err) {
      notify("Couldn't complete appointment", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      {/*Screen That Deals With Appointments */}
      <View style={styles.title}>
        <ThemedText type="subtitle" style={styles.titleText}>
          {formatTime(a.time)}
        </ThemedText>
        <StatusBadge status={a.status} />
      </View>
      <ThemedText themeColor="textSecondary">{formatLongDate(a.date)}</ThemedText>

      {a.status === 'approved' && a.reminderSentAt && !isStaff ? (
        <ThemedView type="backgroundElement" style={styles.banner}>
          <ThemedText type="smallBold">Reminder from the clinic</ThemedText>
          <ThemedText type="small">
            Please arrive 10 minutes early for your visit on {formatLongDate(a.date)} at {formatTime(a.time)}.
          </ThemedText>
        </ThemedView>
      ) : null}

      {a.status === 'pending' && !isStaff ? (
        <ThemedView type="backgroundElement" style={styles.banner}>
          <ThemedText type="small">Waiting for the clinic to confirm this time.</ThemedText>
        </ThemedView>
      ) : null}

      <ThemedView type="backgroundElement" style={styles.card}>
        {isStaff ? (
          <>
            <Field label="Patient" value={`${a.patient.firstName} ${a.patient.lastName}`} />
            <Field label="Phone" value={a.patient.phoneNumber} />
          </>
        ) : (
          <Field
            label="With"
            value={`${a.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${a.staff.firstName} ${a.staff.lastName} · ${staffTitle(a.staff.staffRole)}`}
          />
        )}
        <Field label="Reason" value={a.reason} />
        {a.cancelReason ? <Field label="Cancellation note" value={a.cancelReason} /> : null}
        {isStaff && a.reminderSentAt ? (
          <Field label="Last reminder" value={new Date(a.reminderSentAt).toLocaleString()} />
        ) : null}
      </ThemedView>

      {isStaff && a.status === 'pending' ? (
        <Button label="Approve appointment" loading={busy === 'approve'} onPress={() => run('approve', () => api.approve(a.id))} />
      ) : null}

      {isStaff && a.status === 'approved' ? (
        <>
          <Button
            label="Send reminder to patient"
            loading={busy === 'remind'}
            onPress={() => run('remind', () => api.remind(a.id), 'Reminder sent. The patient will see it on their appointment.')}
          />
          <Button label="Mark completed & write record" variant="secondary" loading={busy === 'completed'} onPress={completeAppointment} />
          <Button label="Mark no-show" variant="secondary" loading={busy === 'no_show'} onPress={() => run('no_show', () => api.setStatus(a.id, 'no_show'))} />
        </>
      ) : null}

      {isStaff ? (
        <Button label="Call patient" variant="secondary" onPress={() => Linking.openURL(`tel:${a.patient.phoneNumber}`)} />
      ) : null}

      {a.status === 'approved' || a.status === 'completed' ? (
        <Button
          label={`Chat with ${isStaff ? a.patient.firstName : `${a.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${a.staff.firstName}`}`}
          variant="secondary"
          onPress={() => router.push({ pathname: '/messages', params: { appointmentId: a.id } })}
        />
      ) : null}

      {active ? (
        <>
          <Button
            label="Reschedule"
            variant="secondary"
            onPress={() => router.push({ pathname: '/reschedule/[id]', params: { id: a.id } })}
          />
          <Button
            label="Cancel appointment"
            variant="danger"
            onPress={() => {
              setCancelReason('');
              setCancelReasonError(null);
              setCancelModalVisible(true);
            }}
          />
        </>
      ) : null}

      <Modal
        visible={cancelModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView style={styles.modalKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ThemedView type="background" style={styles.modalCard}>
              <ThemedText type="subtitle">Cancel appointment?</ThemedText>
              <ThemedText themeColor="textSecondary">
                {isStaff ? `${a.patient.firstName} will see this reason.` : 'The appointment time will be released for other patients.'}
              </ThemedText>
              <TextField
                label="Reason for cancellation"
                value={cancelReason}
                onChangeText={(value) => {
                  setCancelReason(value);
                  setCancelReasonError(null);
                }}
                multiline
                maxLength={300}
                placeholder="Enter a reason"
              />
              {cancelReasonError ? (
                <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
                  {cancelReasonError}
                </ThemedText>
              ) : null}
              <Button label="Confirm cancellation" variant="danger" loading={busy === 'cancel'} onPress={cancel} />
              <Button
                label="Keep appointment"
                variant="secondary"
                disabled={busy === 'cancel'}
                onPress={() => setCancelModalVisible(false)}
              />
            </ThemedView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </Screen>
  );
}

// Keep the appointment details layout styles together.
const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  titleText: { flexShrink: 1 },
  banner: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  field: { gap: Spacing.half },
  modalOverlay: { flex: 1, justifyContent: 'center', padding: Spacing.three, backgroundColor: '#00000080' },
  modalKeyboard: { flex: 1, justifyContent: 'center' },
  modalCard: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
});
