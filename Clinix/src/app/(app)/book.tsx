import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SlotPicker } from '@/components/slot-picker';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { api, errorMessage, type StaffMember } from '@/lib/api';
import { staffTitle } from '@/lib/format';

export default function BookScreen() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ date: string | null; time: string | null }>({ date: null, time: null });
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Bumped after a conflict so the slot list reloads.
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    api
      .staff()
      .then((res) => setStaff(res.staff))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  async function submit() {
    if (!staffId) return setError('Choose who you want to see');
    if (!slot.date || !slot.time) return setError('Pick a date and time');
    if (reason.trim().length < 3) return setError("Tell us briefly why you're coming in");

    setBusy(true);
    setError(null);
    try {
      const { appointment } = await api.book({ staffId, date: slot.date, time: slot.time, reason: reason.trim() });
      router.replace({ pathname: '/appointment/[id]', params: { id: appointment.id } });
    } catch (err) {
      setError(errorMessage(err));
      setSlot((s) => ({ ...s, time: null }));
      setPickerKey((k) => k + 1);
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.section}>
        <ThemedText type="smallBold">Who would you like to see?</ThemedText>
        {staff === null && !error ? (
          <ThemedText themeColor="textSecondary">Loading…</ThemedText>
        ) : staff?.length === 0 ? (
          <ThemedText themeColor="textSecondary">No doctors or nurses are accepting appointments yet.</ThemedText>
        ) : (
          <View style={styles.row}>
            {staff?.map((s) => (
              <Chip
                key={s.id}
                label={`${s.staffRole === 'doctor' ? 'Dr. ' : ''}${s.firstName} ${s.lastName} · ${staffTitle(s.staffRole)}`}
                selected={s.id === staffId}
                onPress={() => {
                  setStaffId(s.id);
                  setSlot({ date: null, time: null });
                }}
              />
            ))}
          </View>
        )}
      </View>

      {staffId ? <SlotPicker key={pickerKey} staffId={staffId} date={slot.date} time={slot.time} onChange={setSlot} /> : null}

      <TextField
        label="Reason for visit"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        placeholder="e.g. Persistent cough for two weeks"
      />

      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}

      <Button label="Request appointment" onPress={submit} loading={busy} />
      <ThemedText type="small" themeColor="textSecondary">
        The clinic will confirm your request. You can reschedule or cancel anytime before your visit.
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
