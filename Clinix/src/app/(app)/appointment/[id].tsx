import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { StatusBadge } from '@/components/ui/status-badge';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { confirm, formatLongDate, formatTime, notify, staffTitle } from '@/lib/format';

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

export default function AppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      api
        .appointment(id)
        .then((res) => setAppointment(res.appointment))
        .catch((err) => setError(errorMessage(err)));
    }, [id]),
  );

  if (!appointment || !user) {
    return (
      <Screen>
        <ThemedText themeColor={error ? 'danger' : 'textSecondary'}>{error ?? 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  const a = appointment;
  const isStaff = user.role === 'staff';
  const active = a.status === 'pending' || a.status === 'approved';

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

  async function cancel() {
    const ok = await confirm(
      'Cancel this appointment?',
      isStaff ? `${a.patient.firstName} will see it as cancelled.` : 'The time will be released for other patients.',
      'Cancel appointment',
    );
    if (ok) run('cancel', () => api.cancel(a.id));
  }

  return (
    <Screen>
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
          <Button label="Mark completed" variant="secondary" loading={busy === 'completed'} onPress={() => run('completed', () => api.setStatus(a.id, 'completed'))} />
          <Button label="Mark no-show" variant="secondary" loading={busy === 'no_show'} onPress={() => run('no_show', () => api.setStatus(a.id, 'no_show'))} />
        </>
      ) : null}

      {isStaff ? (
        <Button label="Call patient" variant="secondary" onPress={() => Linking.openURL(`tel:${a.patient.phoneNumber}`)} />
      ) : null}

      {active ? (
        <>
          <Button
            label="Reschedule"
            variant="secondary"
            onPress={() => router.push({ pathname: '/reschedule/[id]', params: { id: a.id } })}
          />
          <Button label="Cancel appointment" variant="danger" loading={busy === 'cancel'} onPress={cancel} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  titleText: { flexShrink: 1 },
  banner: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  field: { gap: Spacing.half },
});
