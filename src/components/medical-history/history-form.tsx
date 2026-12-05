/* *******************************************
     Add / edit a medical history condition
   ******************************************* */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import type { MedicalHistoryInput, MedicalHistoryStatus } from '@/lib/api';

type HistoryFormProps = {
  initial?: MedicalHistoryInput;
  saving: boolean;
  onSave: (input: MedicalHistoryInput) => void;
  onCancel: () => void;
};

const STATUS_OPTIONS: { value: MedicalHistoryStatus; label: string }[] = [
  { value: 'current', label: 'Current (ongoing)' },
  { value: 'past', label: 'Past (resolved)' },
];

/** The fields for one condition: what it is, whether it is ongoing, when, and any details. */
export function HistoryForm({ initial, saving, onSave, onCancel }: HistoryFormProps) {
  const [condition, setCondition] = useState(initial?.condition ?? '');
  const [status, setStatus] = useState<MedicalHistoryStatus>(initial?.status ?? 'current');
  const [since, setSince] = useState(initial?.since ?? '');
  const [details, setDetails] = useState(initial?.details ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (!condition.trim()) {
      setError('Describe the condition, for example "Asthma" or "Broken left wrist".');
      return;
    }
    setError(null);
    onSave({ condition: condition.trim(), status, since: since.trim(), details: details.trim() });
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <TextField
        label="Condition or medical issue"
        placeholder="e.g. Asthma, Type 2 diabetes, knee surgery"
        value={condition}
        onChangeText={setCondition}
        maxLength={120}
      />
      <View style={styles.group}>
        <ThemedText type="smallBold">Is it ongoing?</ThemedText>
        <View style={styles.chips}>
          {STATUS_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={status === option.value}
              onPress={() => setStatus(option.value)}
            />
          ))}
        </View>
      </View>
      <TextField
        label={status === 'current' ? 'Since when (optional)' : 'When (optional)'}
        placeholder={status === 'current' ? 'e.g. Since 2019' : 'e.g. 2015 to 2017'}
        value={since}
        onChangeText={setSince}
        maxLength={60}
      />
      <TextField
        label="Details (optional)"
        placeholder="Symptoms, treatment, medication, doctors involved…"
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        hint={`${details.length}/2000`}
      />
      {error ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      <View style={styles.actions}>
        <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={saving} style={styles.action} />
        <Button label="Save" onPress={submit} loading={saving} style={styles.action} />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1 },
});
