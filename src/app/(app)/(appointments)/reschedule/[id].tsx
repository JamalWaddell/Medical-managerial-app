import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { SlotPicker } from '@/components/appointments/slot-picker';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';

/* *******************************************
          Appointment Reschedule Screen  
   ******************************************* */

export default function RescheduleAppointmentScreen() {
  // Read the appointment ID from this dynamic route.
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read the signed-in account to show role-specific guidance.
  const { user } = useAuth();
  // Return to appointment details after saving the new time.
  const router = useRouter();
  // Store the appointment being rescheduled.
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  // Track the new date and time selected by the user.
  const [slot, setSlot] = useState<{ date: string | null; time: string | null }>({ date: null, time: null });
  // Keep any loading or rescheduling error for display.
  const [error, setError] = useState<string | null>(null);
  // Track whether the reschedule request is in progress.
  const [busy, setBusy] = useState(false);
  // Remount the slot picker after a booking conflict.
  const [pickerKey, setPickerKey] = useState(0);

  // Load the appointment so the picker can use its assigned staff member.
  useEffect(() => {
    api
      .appointment(id)
      .then((res) => setAppointment(res.appointment))
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  // Save the selected date and time, then return to appointment details.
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

  // If appointment does not exists print error.
  if (!appointment) {
    return (
      <Screen>
        <ThemedText themeColor={error ? 'danger' : 'textSecondary'}>{error ?? 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  // Screen that shows rescheduling
  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        Currently {formatDate(appointment.date)} at {formatTime(appointment.time)}
      </ThemedText>

    {/* Choose new slot */}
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

      {/* Confirm new time */}
      <Button label="Confirm new time" onPress={submit} loading={busy} />
      {user?.role === 'patient' ? (
        <ThemedText type="small" themeColor="textSecondary">
          The clinic will need to approve the new time again.
        </ThemedText>
      ) : null}
    </Screen>
  );
}
