import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppointmentCard } from '@/components/appointment-card';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { notify, toDateString } from '@/lib/format';

type Filter = 'pending' | 'upcoming' | 'history';

const isActive = (a: Appointment) => a.status === 'pending' || a.status === 'approved';

export default function AppointmentsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('upcoming');

  const isStaff = user?.role === 'staff';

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

  const visible = useMemo(() => {
    const all = appointments ?? [];
    const today = toDateString(new Date());
    // Staff browse by filter; patients get upcoming first, then everything else.
    const upcoming = all.filter((a) => isActive(a) && a.date >= today);
    const history = all.filter((a) => !(isActive(a) && a.date >= today)).reverse();
    if (!isStaff) return { upcoming, history };
    if (filter === 'pending') return { upcoming: all.filter((a) => a.status === 'pending'), history: [] };
    if (filter === 'upcoming') return { upcoming, history: [] };
    return { upcoming: [], history };
  }, [appointments, filter, isStaff]);

  function refresh() {
    setRefreshing(true);
    load();
  }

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

  const pendingCount = (appointments ?? []).filter((a) => a.status === 'pending').length;

  return (
    <Screen tabs refreshing={refreshing} onRefresh={refresh}>
      <View style={styles.header}>
        <ThemedText type="subtitle">{isStaff ? 'Appointments' : `Hi, ${user?.firstName}`}</ThemedText>
        {!isStaff ? (
          <ThemedText themeColor="textSecondary">Your upcoming visits and booking history.</ThemedText>
        ) : null}
      </View>

      {!isStaff ? <Button label="Book an appointment" onPress={() => router.push('/book')} /> : null}

      {isStaff ? (
        <View style={styles.row}>
          <Chip label={`Needs approval${pendingCount ? ` (${pendingCount})` : ''}`} selected={filter === 'pending'} onPress={() => setFilter('pending')} />
          <Chip label="Upcoming" selected={filter === 'upcoming'} onPress={() => setFilter('upcoming')} />
          <Chip label="History" selected={filter === 'history'} onPress={() => setFilter('history')} />
        </View>
      ) : null}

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

const styles = StyleSheet.create({
  header: { gap: Spacing.one },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  gap: { gap: Spacing.two },
});
