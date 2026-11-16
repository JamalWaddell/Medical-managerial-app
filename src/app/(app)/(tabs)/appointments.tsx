import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppointmentCard } from '@/components/appointments/appointment-card';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { notify, toDateString } from '@/lib/format';

/* **********************************************
    Appointments Screen/First Screen User Enters
   ********************************************** */

type Filter = 'pending' | 'upcoming' | 'history';

// Treat pending and approved appointments as active.
const isActive = (a: Appointment) => a.status === 'pending' || a.status === 'approved';

// Exported component for the Appointments screen, which displays a list of appointments for the user.
// Render appointment lists and role-specific actions.
export default function AppointmentsScreen() {
  /* Get the signed-in user. */
  const { user } = useAuth();
  // Navigate to booking and appointment detail screens.
  const router = useRouter();
  // Store appointments after they are loaded.
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  // Store any appointment loading error.
  const [error, setError] = useState<string | null>(null);
  // Track whether the appointment list is refreshing.
  const [refreshing, setRefreshing] = useState(false);
  // Track which appointment is being approved.
  const [approvingId, setApprovingId] = useState<string | null>(null);
  // Track the current appointment filter for staff.
  const [filter, setFilter] = useState<Filter>('upcoming');
  // Check whether the signed-in account is staff.
  const isStaff = user?.role === 'staff';

  // Load the current user's appointments from the API.
  const load = useCallback(async () => {
    try {
      setError(null);
      setAppointments((await api.appointments()).appointments);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Reload whenever the tab regains focus, so changes made on other screens show up.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Group appointments for the selected role and filter.
  const visible = useMemo(() => {
    // Use an empty list until appointments finish loading.
    const all = appointments ?? [];
    // Format today's date for comparing appointment dates.
    const today = toDateString(new Date());
    // Staff browse by filter; patients get upcoming first, then everything else.
    // Keep active future appointments separate from appointment history.
    const upcoming = all.filter((a) => isActive(a) && a.date >= today);
    // Put older and inactive appointments in reverse chronological order.
    const history = all.filter((a) => !(isActive(a) && a.date >= today)).reverse();
    if (!isStaff) return { upcoming, history };
    if (filter === 'pending') return { upcoming: all.filter((a) => a.status === 'pending'), history: [] };
    if (filter === 'upcoming') return { upcoming, history: [] };
    return { upcoming: [], history };
  }, [appointments, filter, isStaff]);

  // Refresh the list after a pull gesture.
  function refresh() {
    setRefreshing(true);
    load();
  }

  // Approve the appointment, then reload the updated list.
  async function approve(id: string) {
    setApprovingId(id);
    try {
      await api.approve(id);
      await load();
    } catch (err) {
      notify("Couldn't approve", errorMessage(err));
    } finally {
      setApprovingId(null);
    }
  }

  // Render an appointment with actions for the signed-in role.
  const renderCard = (a: Appointment) => (
    <AppointmentCard
      key={a.id}
      appointment={a}
      viewerRole={user!.role}
      onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: a.id } })}
      onApprove={() => approve(a.id)}
      approving={approvingId === a.id}
    />
  );

  // Show staff how many appointments still need approval.
  const pendingCount = (appointments ?? []).filter((a) => a.status === 'pending').length;

  return (
    <Screen tabs refreshing={refreshing} onRefresh={refresh}>
      <View style={styles.header}>
        <ThemedText type="subtitle">{isStaff ? 'Appointments' : `Hi, ${user?.firstName}`}</ThemedText>
        {!isStaff ? (
          <ThemedText themeColor="textSecondary">Your upcoming visits and booking history.</ThemedText>
        ) : null}
      </View>

      {/* Patients can book appointments; staff use the status filters below. */}
      {!isStaff ? <Button label="Book an appointment" onPress={() => router.push('/book')} /> : null}

      {/* Staff can switch between approvals, upcoming visits, and history. */}
      {isStaff ? (
        <View style={styles.row}>
          <Chip label={`Needs approval${pendingCount ? ` (${pendingCount})` : ''}`} selected={filter === 'pending'} onPress={() => setFilter('pending')} />
          <Chip label="Upcoming" selected={filter === 'upcoming'} onPress={() => setFilter('upcoming')} />
          <Chip label="History" selected={filter === 'history'} onPress={() => setFilter('history')} />
        </View>
      ) : null}

{/*Shows error message*/}
      {error ? (
        <View style={styles.gap}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : appointments === null ? (
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      ) : (
        <>
          {visible.upcoming.length > 0 ? (
            <View style={styles.gap}>
              {!isStaff ? <ThemedText type="smallBold">Upcoming</ThemedText> : null}
              {visible.upcoming.map(renderCard)}
            </View>
          ) : null}
          {visible.history.length > 0 ? (
            <View style={styles.gap}>
              {!isStaff ? <ThemedText type="smallBold">Past &amp; cancelled</ThemedText> : null}
              {visible.history.map(renderCard)}
            </View>
          ) : null}
          {visible.upcoming.length === 0 && visible.history.length === 0 ? (
            <ThemedText themeColor="textSecondary">
              {isStaff
                ? filter === 'pending'
                  ? 'Nothing waiting for approval.'
                  : 'No appointments here yet.'
                : 'No appointments yet. Book your first visit above.'}
            </ThemedText>
          ) : null}
        </>
      )}
    </Screen>
  );
}

// Shared spacing for the appointment list.
// Keep the appointment list layout styles together.
const styles = StyleSheet.create({
  header: { gap: Spacing.one },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  gap: { gap: Spacing.two },
});
