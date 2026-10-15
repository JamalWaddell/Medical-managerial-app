import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { SlotPicker } from '@/components/slot-picker';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';

export default function RescheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [slot, setSlot] = useState<{ date: string | null; time: string | null }>({ date: null, time: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    api
      .appointment(id)
      .then((res) => setAppointment(res.appointment))
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  async function submit() {
    if (!slot.date || !slot.time) return setError('Pick a new date and time');
    setBusy(true);
    setError(null);
    try {
      await api.reschedule(id, slot.date, slot.time);
      router.back();
    } catch (err) {
      setError(errorMessage(err));
      setSlot((s) => ({ ...s, time: null }));
      setPickerKey((k) => k + 1);
      setBusy(false);
    }
  }

  if (!appointment) {
    return (
      <Screen>
        <ThemedText themeColor={error ? 'danger' : 'textSecondary'}>{error ?? 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        Currently {formatDate(appointment.date)} at {formatTime(appointment.time)}
      </ThemedText>

      <SlotPicker
        key={pickerKey}
        staffId={appointment.staff.id}
        ignoreAppointmentId={appointment.id}
        date={slot.date}
        time={slot.time}
        onChange={setSlot}
      />

      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <Button label="Confirm new time" onPress={submit} loading={busy} />
      {user?.role === 'patient' ? (
        <ThemedText type="small" themeColor="textSecondary">
          The clinic will need to approve the new time again.
        </ThemedText>
      ) : null}
    </Screen>
  );
}
