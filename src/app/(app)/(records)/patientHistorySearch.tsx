import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { UserAvatar } from '@/components/user-avatar';
import { Spacing } from '@/constants/theme';
import { api, errorMessage, type PatientSummary } from '@/lib/api';

/* *******************************************
   Staff: find a patient to view their history
   ******************************************* */

const SEARCH_DELAY_MS = 300;

export default function PatientHistorySearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search as the user types, waiting for a short pause so each keystroke doesn't hit the server.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { patients: found } = await api.patients(query.trim() || undefined);
        if (active) {
          setPatients(found);
          setError(null);
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <Screen>
      <TextField
        label="Search patients"
        placeholder="First or last name"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoFocus
        maxLength={50}
      />
      {error ? <ThemedText themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      {!error && !loading && patients.length === 0 ? (
        <ThemedText themeColor="textSecondary">No patients match “{query.trim()}”.</ThemedText>
      ) : null}
      <View style={styles.list}>
        {patients.map((patient) => (
          <Pressable
            key={patient.id}
            accessibilityRole="button"
            accessibilityLabel={`View medical history for ${patient.firstName} ${patient.lastName}`}
            onPress={() => router.push({ pathname: '/medicalHistory', params: { patientId: patient.id } })}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type="backgroundElement" style={styles.row}>
              <UserAvatar firstName={patient.firstName} lastName={patient.lastName} size={40} />
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{patient.firstName} {patient.lastName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">Born {patient.dateOfBirth}</ThemedText>
              </View>
              <ThemedText type="small" themeColor="primary">View history</ThemedText>
            </ThemedView>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1, gap: Spacing.half },
  pressed: { opacity: 0.75 },
});
