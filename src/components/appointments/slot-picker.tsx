/* *******************************************
               Appointment Slot Picker
   ******************************************* */

import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip } from '@/components/ui/chip';
import { Spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatTime, upcomingDates } from '@/lib/format';

type Props = {
  staffId: string;
  /** When rescheduling, the appointment's own slot counts as free. */
  ignoreAppointmentId?: string;
  date: string | null;
  time: string | null;
  onChange: (next: { date: string | null; time: string | null }) => void;
};

const DAYS_SHOWN = 14;

// Lets users choose an available appointment date and time.
export function SlotPicker({ staffId, ignoreAppointmentId, date, time, onChange }: Props) {
  // Results are tagged with the query they answer, so stale responses are ignored without resetting state in the effect.
  const [result, setResult] = useState<{ key: string; slots?: string[]; error?: string } | null>(null);
  const dates = upcomingDates(DAYS_SHOWN);
  const queryKey = `${staffId}|${date}|${ignoreAppointmentId ?? ''}`;

  // Fetches availability for the selected date and ignores stale responses.
  useEffect(() => {
    if (!date) return;
    let stale = false;
    api
      .availability(staffId, date, ignoreAppointmentId)
      .then((res) => !stale && setResult({ key: queryKey, slots: res.slots }))
      .catch((err) => !stale && setResult({ key: queryKey, error: errorMessage(err) }));
    return () => {
      stale = true;
    };
  }, [staffId, date, ignoreAppointmentId, queryKey]);

  const current = result?.key === queryKey ? result : null;
  const slots = current?.slots ?? null;
  const error = current?.error ?? null;

  return (
    <View style={styles.wrapper}>
      <ThemedText type="smallBold">Date</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {dates.map((d) => (
          <Chip key={d} label={formatDate(d)} selected={d === date} onPress={() => onChange({ date: d, time: null })} />
        ))}
      </ScrollView>

      {date ? (
        <>
          <ThemedText type="smallBold">Time</ThemedText>
          {error ? (
            <ThemedText type="small" themeColor="danger">
              {error}
            </ThemedText>
          ) : slots === null ? (
            <ActivityIndicator />
          ) : slots.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              No free times on this day. Try another date.
            </ThemedText>
          ) : (
            <View style={styles.grid}>
              {slots.map((t) => (
                <Chip key={t} label={formatTime(t)} selected={t === time} onPress={() => onChange({ date, time: t })} />
              ))}
            </View>
          )}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.two },
  row: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
