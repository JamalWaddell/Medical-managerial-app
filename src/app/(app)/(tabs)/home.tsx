import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { UserAvatar } from '@/components/user-avatar';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import {
  api,
  errorMessage,
  type Appointment,
  type MedicationRequest,
  type Prescription,
  type RefillRequest,
} from '@/lib/api';
import { formatLongDate, formatTime, personName } from '@/lib/format';

/* **********************************************
    Home Screen/Entry Point for Signed-in Users
   ********************************************** */

type UpdateDestination = 'appointments' | 'refills' | 'medication-requests' | 'prescription';

type HomeUpdate = {
  id: string;
  title: string;
  detail: string;
  occurredAt: string;
  statusLabel: string;
  tone: ThemeColor;
  destination: UpdateDestination;
  prescriptionId?: string;
};

const RECENT_UPDATE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Check whether a timestamp falls within the recent-update window.
function isRecent(timestamp: string | null | undefined, now: number) {
  if (!timestamp) return false;
  const time = Date.parse(timestamp);
  return Number.isFinite(time) && time >= now - RECENT_UPDATE_WINDOW_MS && time <= now;
}

// Format the medicine names associated with a prescription update.
function medicineNames(prescription: Prescription | null | undefined) {
  return prescription?.details.map((item) => item.medicine?.medicineName ?? 'Medicine').join(', ') || 'your prescription';
}

// Build a small, role-specific list of recent appointment and medication updates.
function buildHomeUpdates(
  role: 'patient' | 'staff',
  appointments: Appointment[],
  refills: RefillRequest[],
  medicationRequests: MedicationRequest[],
  prescriptions: Prescription[],
  now: number,
): HomeUpdate[] {
  const updates: HomeUpdate[] = [];

  for (const appointment of appointments) {
    if (role === 'staff') {
      if (appointment.status === 'pending') {
        updates.push({
          id: `appointment-${appointment.id}`,
          title: 'Appointment request to review',
          detail: `${personName(appointment.patient)} · ${formatLongDate(appointment.date)} at ${formatTime(appointment.time)}`,
          occurredAt: appointment.statusUpdatedAt,
          statusLabel: 'Review',
          tone: 'warning',
          destination: 'appointments',
        });
      }
      continue;
    }

    if (appointment.status === 'pending') {
      updates.push({
        id: `appointment-${appointment.id}`,
        title: 'Appointment request sent',
        detail: `${formatLongDate(appointment.date)} at ${formatTime(appointment.time)} · ${personName(appointment.staff)}`,
        occurredAt: appointment.statusUpdatedAt,
        statusLabel: 'Pending',
        tone: 'warning',
        destination: 'appointments',
      });
    } else if (isRecent(appointment.statusUpdatedAt, now) && appointment.status === 'approved') {
      updates.push({
        id: `appointment-${appointment.id}`,
        title: 'Appointment confirmed',
        detail: `${formatLongDate(appointment.date)} at ${formatTime(appointment.time)} · ${personName(appointment.staff)}`,
        occurredAt: appointment.statusUpdatedAt,
        statusLabel: 'Confirmed',
        tone: 'success',
        destination: 'appointments',
      });
    } else if (isRecent(appointment.statusUpdatedAt, now) && appointment.status === 'cancelled') {
      updates.push({
        id: `appointment-${appointment.id}`,
        title: 'Appointment cancelled',
        detail: `${formatLongDate(appointment.date)} at ${formatTime(appointment.time)}`,
        occurredAt: appointment.statusUpdatedAt,
        statusLabel: 'Cancelled',
        tone: 'danger',
        destination: 'appointments',
      });
    }
  }

  for (const request of refills) {
    if (role === 'staff') {
      if (request.status === 'pending') {
        updates.push({
          id: `refill-${request.id}`,
          title: 'Refill request to review',
          detail: `${personName(request.prescription?.patient)} · ${medicineNames(request.prescription)}`,
          occurredAt: request.createdAt,
          statusLabel: 'Review',
          tone: 'warning',
          destination: 'refills',
        });
      }
      continue;
    }

    const pending = request.status === 'pending';
    const resolved = (request.status === 'approved' || request.status === 'denied') &&
      isRecent(request.resolvedAt, now);
    if (!pending && !resolved) continue;
    const approved = request.status === 'approved';
    updates.push({
      id: `refill-${request.id}`,
      title: pending ? 'Refill request sent' : approved ? 'Refill request approved' : 'Refill request denied',
      detail: medicineNames(request.prescription),
      occurredAt: pending ? request.createdAt : request.resolvedAt!,
      statusLabel: pending ? 'Pending' : approved ? 'Approved' : 'Denied',
      tone: pending ? 'warning' : approved ? 'success' : 'danger',
      destination: 'refills',
    });
  }

  for (const request of medicationRequests) {
    if (role === 'staff') {
      if (request.status === 'pending') {
        updates.push({
          id: `medication-${request.id}`,
          title: 'Medication request to review',
          detail: `${personName(request.patient)} · ${request.medicine?.medicineName ?? 'Medicine'}`,
          occurredAt: request.createdAt,
          statusLabel: 'Review',
          tone: 'warning',
          destination: 'medication-requests',
        });
      }
      continue;
    }

    const pending = request.status === 'pending';
    const resolved = (request.status === 'approved' || request.status === 'denied') &&
      isRecent(request.resolvedAt, now);
    if (!pending && !resolved) continue;
    const approved = request.status === 'approved';
    updates.push({
      id: `medication-${request.id}`,
      title: pending ? 'Medication request sent' : approved ? 'Medication request approved' : 'Medication request denied',
      detail: request.medicine?.medicineName ?? 'Medication',
      occurredAt: pending ? request.createdAt : request.resolvedAt!,
      statusLabel: pending ? 'Pending' : approved ? 'Approved' : 'Denied',
      tone: pending ? 'warning' : approved ? 'success' : 'danger',
      destination: 'medication-requests',
    });
  }

  if (role === 'patient') {
    for (const prescription of prescriptions) {
      if (prescription.pickupStatus !== 'approved') continue;
      const paid = prescription.payment?.paymentStatus === 'paid';
      updates.push({
        id: `prescription-${prescription.id}`,
        title: paid ? 'Prescription ready for pickup' : 'Prescription ready for payment',
        detail: medicineNames(prescription),
        occurredAt: prescription.updatedAt,
        statusLabel: paid ? 'Ready' : 'Payment due',
        tone: paid ? 'success' : 'warning',
        destination: 'prescription',
        prescriptionId: prescription.id,
      });
    }
  }

  return updates
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, 4);
}

// Keep each dashboard request's failure separate so the other cards can still load.
function settle<T>(promise: Promise<T>): Promise<{ value: T } | { error: unknown }> {
  return promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
}

// Show the next appointment and recent care updates for the signed-in account.
export default function HomeScreen() {
  // Provide navigation and load dashboard data for the signed-in user.
  const router = useRouter();
  const { user } = useAuth();
  const theme = useTheme();
  const [nextAppointment, setNextAppointment] = useState<Appointment | null>(null);
  const [appointmentError, setAppointmentError] = useState<string | null>(null);
  const [loadingAppointments, setLoadingAppointments] = useState(true);
  const [updates, setUpdates] = useState<HomeUpdate[]>([]);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const [loadingUpdates, setLoadingUpdates] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState<{ current: number; past: number } | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Load a patient's own medical history counts for the Medical history card.
  const loadHistory = useCallback(async () => {
    if (user?.role !== 'patient') return;
    try {
      const { entries } = await api.medicalHistory();
      setHistory({
        current: entries.filter((entry) => entry.status === 'current').length,
        past: entries.filter((entry) => entry.status === 'past').length,
      });
      setHistoryError(null);
    } catch (err) {
      setHistoryError(errorMessage(err));
    }
  }, [user]);

  // Load appointment, refill, medication, and patient prescription data together.
  const loadHomeData = useCallback(async () => {
    setLoadingAppointments(true);
    setLoadingUpdates(true);
    try {
      setAppointmentError(null);
      setUpdatesError(null);
      const prescriptionsRequest = user?.role === 'patient'
        ? api.prescriptions()
        : Promise.resolve({ prescriptions: [] as Prescription[] });
      const [appointmentResult, refillResult, medicationResult, prescriptionResult] = await Promise.all([
        settle(api.appointments()),
        settle(api.refillRequests()),
        settle(api.medicationRequests()),
        settle(prescriptionsRequest),
      ]);
      const now = Date.now();
      const errors: string[] = [];

      if ('error' in appointmentResult) {
        setAppointmentError(errorMessage(appointmentResult.error));
        errors.push(errorMessage(appointmentResult.error));
      } else {
        const upcoming = appointmentResult.value.appointments
          .filter((appointment) =>
            ['pending', 'approved'].includes(appointment.status) &&
            new Date(`${appointment.date}T${appointment.time}:00`).getTime() >= now,
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
        setNextAppointment(upcoming[0] ?? null);
      }

      if ('error' in refillResult) errors.push(errorMessage(refillResult.error));
      if ('error' in medicationResult) errors.push(errorMessage(medicationResult.error));
      if ('error' in prescriptionResult) errors.push(errorMessage(prescriptionResult.error));

      const nextUpdates = buildHomeUpdates(
        user?.role === 'staff' ? 'staff' : 'patient',
        'value' in appointmentResult ? appointmentResult.value.appointments : [],
        'value' in refillResult ? refillResult.value.refillRequests : [],
        'value' in medicationResult ? medicationResult.value.medicationRequests : [],
        'value' in prescriptionResult ? prescriptionResult.value.prescriptions : [],
        now,
      );
      setUpdates(nextUpdates);
      if (errors.length) setUpdatesError(`Some updates couldn't be loaded. ${errors.join(' ')}`);
    } catch (err) {
      const message = errorMessage(err);
      setAppointmentError((current) => current ?? message);
      setUpdatesError((current) => current ?? message);
    } finally {
      setLoadingAppointments(false);
      setLoadingUpdates(false);
      setRefreshing(false);
    }
  }, [user]);

  // Refresh dashboard information whenever the user returns to Home.
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void loadHomeData();
      void loadHistory();
    }, [loadHomeData, loadHistory, user]),
  );

  if (!user) return null;

  const appointmentContact = nextAppointment
    ? user.role === 'staff'
      ? `Patient: ${personName(nextAppointment.patient)}`
      : `With ${personName(nextAppointment.staff)}`
    : '';

  // Route each update card to the screen where that item can be reviewed.
  function openUpdate(update: HomeUpdate) {
    if (update.destination === 'appointments') router.push('/appointments');
    else if (update.destination === 'refills') router.push('/prescriptionRequests');
    else if (update.destination === 'medication-requests') router.push('/medicationRequests');
    else if (update.prescriptionId) {
      router.push({ pathname: '/prescription/[id]', params: { id: update.prescriptionId } });
    }
  }

  return (
    <Screen
      tabs
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void loadHomeData();
        void loadHistory();
      }}
      footer={(
        <Button
          label={user.role === 'patient' ? 'View all medical records' : 'View patient records'}
          variant="primary"
          accessibilityHint={
            user.role === 'patient'
              ? 'Opens your full medical record history'
              : 'Opens the patient records list'
          }
          style={styles.recordsButton}
          onPress={() => router.push('/medical-records')}
        />
      )}>
      <View style={styles.welcomeHeader}>
        <UserAvatar firstName={user.firstName} lastName={user.lastName} size={52} />
        <ThemedText type="smallBold" style={styles.name}>Welcome back, {user.firstName}</ThemedText>
      </View>
      <View style={styles.appointmentSection}>
        <ThemedText type="smallBold">Next appointment</ThemedText>
        {appointmentError ? (
          <ThemedView type="backgroundElement" style={styles.appointmentCard}>
            <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{appointmentError}</ThemedText>
            <Button label="Try again" variant="secondary" onPress={() => void loadHomeData()} />
          </ThemedView>
        ) : loadingAppointments ? (
          <ThemedView type="backgroundElement" style={styles.appointmentCard}>
            <ThemedText type="small" themeColor="textSecondary">Loading appointment…</ThemedText>
          </ThemedView>
        ) : nextAppointment ? (
          <ThemedView type="backgroundElement" style={styles.appointmentCard}>
            <View style={styles.appointmentTopRow}>
              <ThemedText type="smallBold">{formatLongDate(nextAppointment.date)}</ThemedText>
              <PillBadge
                label={nextAppointment.status === 'approved' ? 'Confirmed' : 'Pending'}
                tone={nextAppointment.status === 'approved' ? 'success' : 'warning'}
              />
            </View>
            <ThemedText type="small" themeColor="textSecondary">{formatTime(nextAppointment.time)}</ThemedText>
            <ThemedText type="small">{appointmentContact}</ThemedText>
            <Button label="View appointments" variant="secondary" onPress={() => router.push('/appointments')} />
          </ThemedView>
        ) : (
          <ThemedView type="backgroundElement" style={styles.appointmentCard}>
            <ThemedText type="small" themeColor="textSecondary">No upcoming appointments.</ThemedText>
            {user.role === 'patient' ? (
              <Button label="Book an appointment" onPress={() => router.push('/book')} />
            ) : null}
          </ThemedView>
        )}
      </View>
      <View style={styles.appointmentSection}>
        <ThemedText type="smallBold">Medical history</ThemedText>
        <ThemedView type="backgroundElement" style={styles.appointmentCard}>
          {user.role === 'patient' ? (
            <>
              {historyError ? (
                <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{historyError}</ThemedText>
              ) : history && history.current + history.past > 0 ? (
                <ThemedText type="small">
                  {history.current} current · {history.past} past condition{history.past === 1 ? '' : 's'}
                </ThemedText>
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  Tell the clinic about medical issues you have had or have now.
                </ThemedText>
              )}
              <Button
                label={history && history.current + history.past > 0 ? 'Update medical history' : 'Add medical history'}
                variant="secondary"
                onPress={() => router.push('/medicalHistory')}
              />
            </>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                Look up a patient’s past and current conditions.
              </ThemedText>
              <Button label="Find a patient" variant="secondary" onPress={() => router.push('/patientHistorySearch')} />
            </>
          )}
        </ThemedView>
      </View>
      <View style={styles.updatesSection}>
        <View style={styles.updatesHeading}>
          <ThemedText type="smallBold">Updates</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Recent activity and items that need attention</ThemedText>
        </View>
        <ThemedView type="backgroundElement" style={styles.updatesCard}>
          {updatesError ? (
            <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{updatesError}</ThemedText>
          ) : null}
          {loadingUpdates && updates.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">Loading updates…</ThemedText>
          ) : updates.length === 0 ? (
            updatesError ? null : (
              <ThemedText type="small" themeColor="textSecondary">No recent updates. You’re all caught up.</ThemedText>
            )
          ) : (
            updates.map((update, index) => (
              <Pressable
                key={update.id}
                accessibilityRole="button"
                accessibilityLabel={`${update.title}. ${update.detail}`}
                accessibilityHint="Opens the related section"
                onPress={() => openUpdate(update)}
                style={({ pressed }) => [
                  styles.updateRow,
                  index < updates.length - 1 && {
                    borderBottomColor: theme.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                  pressed && styles.updatePressed,
                ]}>
                <View style={styles.updateHeader}>
                  <ThemedText type="smallBold" style={styles.updateTitle}>{update.title}</ThemedText>
                  <PillBadge label={update.statusLabel} tone={update.tone} />
                </View>
                <ThemedText type="small" themeColor="textSecondary">{update.detail}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {new Date(update.occurredAt).toLocaleString()}
                </ThemedText>
              </Pressable>
            ))
          )}
          {updatesError ? (
            <Button label="Retry updates" variant="secondary" onPress={() => void loadHomeData()} />
          ) : null}
        </ThemedView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  welcomeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  name: { flex: 1, fontSize: 24, lineHeight: 30 },
  appointmentSection: { gap: Spacing.two },
  appointmentCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  appointmentTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  updatesSection: { gap: Spacing.two },
  updatesHeading: { gap: Spacing.half },
  updatesCard: { paddingHorizontal: Spacing.three, borderRadius: Spacing.three },
  updateRow: { gap: Spacing.one, paddingVertical: Spacing.three },
  updateHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  updateTitle: { flex: 1 },
  updatePressed: { opacity: 0.7 },
  recordsButton: {
    alignSelf: 'center',
    minHeight: 36,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
