import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { UserAvatar } from '@/components/user-avatar';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type PatientSummary } from '@/lib/api';
import { parseDate, personName } from '@/lib/format';

/* ***************************************************
    Staff: search for a patient to start a direct chat
   *************************************************** */

const SEARCH_DELAY_MS = 300;

const formatBirthDate = (date: string) =>
  parseDate(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export default function PatientDirectoryScreen() {
  const router = useRouter();
  const theme = useTheme();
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

  const term = query.trim();

  return (
    <Screen>
      <ThemedText type="subtitle">Message a patient</ThemedText>
      <ThemedText themeColor="textSecondary">Search for a patient by name to start or continue a chat.</ThemedText>
      <TextField
        label="Search patients"
        placeholder="First or last name"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="words"
        maxLength={50}
      />

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">{error}</ThemedText>
      ) : loading && patients.length === 0 ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Searching…</ThemedText>
        </View>
      ) : !loading && patients.length === 0 ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">
            {term ? `No patients match “${term}”.` : 'No patients have signed up yet.'}
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.list}>
        {patients.map((patient) => (
          <Pressable
            key={patient.id}
            accessibilityRole="button"
            accessibilityLabel={`Chat with ${personName(patient)}`}
            onPress={() => router.push({ pathname: '/messages', params: { contactId: patient.id } })}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type="backgroundElement" style={[styles.row, { borderColor: theme.border }]}>
              <UserAvatar firstName={patient.firstName} lastName={patient.lastName} size={40} />
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{personName(patient)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">Born {formatBirthDate(patient.dateOfBirth)}</ThemedText>
              </View>
              <ThemedText type="small" themeColor="primary">Chat</ThemedText>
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
    borderWidth: 1,
  },
  rowText: { flex: 1, gap: Spacing.half },
  message: { minHeight: 120, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.75 },
});
