import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { HistoryEntryCard } from '@/components/medical-history/history-entry-card';
import { HistoryForm } from '@/components/medical-history/history-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { UserAvatar } from '@/components/user-avatar';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import {
  api,
  errorMessage,
  type MedicalHistoryEntry,
  type MedicalHistoryInput,
  type MedicalHistoryPatient,
} from '@/lib/api';
import { confirm, notify } from '@/lib/format';

/* *******************************************
     Medical History: past and current issues
   ******************************************* */

// Patients write and update their own history; staff and administrators open a patient's history read-only.
export default function MedicalHistoryScreen() {
  const params = useLocalSearchParams<{ patientId?: string }>();
  const patientId = Array.isArray(params.patientId) ? params.patientId[0] : params.patientId;
  const { user } = useAuth();
  const editable = user?.role === 'patient';

  const [patient, setPatient] = useState<MedicalHistoryPatient | null>(null);
  const [entries, setEntries] = useState<MedicalHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // null = no form open, 'new' = adding, otherwise the entry being edited.
  const [editing, setEditing] = useState<'new' | MedicalHistoryEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.medicalHistory(editable ? undefined : patientId);
      setPatient(data.patient);
      setEntries(data.entries);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [editable, patientId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const replaceEntry = (entry: MedicalHistoryEntry) =>
    setEntries((current) => current.map((item) => (item.id === entry.id ? entry : item)));

  async function save(input: MedicalHistoryInput) {
    setSaving(true);
    try {
      if (editing === 'new') {
        const { entry } = await api.addMedicalHistory(input);
        setEntries((current) => [entry, ...current]);
      } else if (editing) {
        replaceEntry((await api.updateMedicalHistory(editing.id, input)).entry);
      }
      setEditing(null);
    } catch (err) {
      notify("Couldn't save", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(entry: MedicalHistoryEntry) {
    const ok = await confirm(`Delete "${entry.condition}"?`, 'This cannot be undone.', 'Delete');
    if (!ok) return;
    try {
      await api.deleteMedicalHistory(entry.id);
      setEntries((current) => current.filter((item) => item.id !== entry.id));
    } catch (err) {
      notify("Couldn't delete", errorMessage(err));
    }
  }

  if (loading) {
    return (
      <Screen centered>
        <ActivityIndicator />
      </Screen>
    );
  }

  const current = entries.filter((entry) => entry.status === 'current');
  const past = entries.filter((entry) => entry.status === 'past');

  const renderEntry = (entry: MedicalHistoryEntry) =>
    editing !== 'new' && editing?.id === entry.id ? (
      <HistoryForm
        key={entry.id}
        initial={entry}
        saving={saving}
        onSave={save}
        onCancel={() => setEditing(null)}
      />
    ) : (
      <HistoryEntryCard
        key={entry.id}
        entry={entry}
        editable={editable}
        onEdit={editable ? (item) => setEditing(item) : undefined}
        onDelete={editable ? deleteEntry : undefined}
      />
    );

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load();
      }}>
      {!editable && patient ? (
        <ThemedView type="backgroundElement" style={styles.patientCard}>
          <UserAvatar firstName={patient.firstName} lastName={patient.lastName} size={48} />
          <View style={styles.patientText}>
            <ThemedText type="smallBold">{patient.firstName} {patient.lastName}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {[patient.dateOfBirth ? `Born ${patient.dateOfBirth}` : null, patient.gender].filter(Boolean).join(' · ') ||
                'Patient'}
            </ThemedText>
          </View>
        </ThemedView>
      ) : null}

      <ThemedText themeColor="textSecondary">
        {editable
          ? 'Keep your clinic up to date with medical issues you have had or are dealing with now. Only you and the clinic’s medical staff can see this.'
          : 'Written by the patient. Read-only.'}
      </ThemedText>

      {error ? (
        <View style={styles.gap}>
          <ThemedText themeColor="danger" accessibilityRole="alert">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={() => void load()} />
        </View>
      ) : null}

      {editable ? (
        editing === 'new' ? (
          <HistoryForm saving={saving} onSave={save} onCancel={() => setEditing(null)} />
        ) : (
          <Button label="Add a condition" onPress={() => setEditing('new')} disabled={editing !== null} />
        )
      ) : null}

      {!error && entries.length === 0 && editing !== 'new' ? (
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          {editable ? 'You haven’t added anything yet.' : 'This patient hasn’t added any medical history yet.'}
        </ThemedText>
      ) : null}

      {current.length ? (
        <View style={styles.section}>
          <ThemedText type="smallBold">Current conditions ({current.length})</ThemedText>
          {current.map(renderEntry)}
        </View>
      ) : null}
      {past.length ? (
        <View style={styles.section}>
          <ThemedText type="smallBold">Past conditions ({past.length})</ThemedText>
          {past.map(renderEntry)}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  patientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  patientText: { flex: 1, gap: Spacing.half },
  gap: { gap: Spacing.two },
  section: { gap: Spacing.two },
  empty: { textAlign: 'center', marginVertical: Spacing.three },
});
