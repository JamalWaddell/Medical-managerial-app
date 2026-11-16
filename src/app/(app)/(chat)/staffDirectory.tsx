import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type StaffMember } from '@/lib/api';
import { personName, staffTitle } from '@/lib/format';

/* ***************************************************
    Medical Staff Directory: pick someone to message
   *************************************************** */

export default function StaffDirectoryScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Load every doctor and nurse on the app.
  const load = useCallback(async () => {
    try {
      setError(null);
      setStaff((await api.staff()).staff);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Match the search text against name and role.
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (staff ?? []).filter(
      (member) => !term || `${member.firstName} ${member.lastName} ${member.staffRole}`.toLowerCase().includes(term),
    );
  }, [staff, search]);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">Medical staff</ThemedText>
      <ThemedText themeColor="textSecondary">Choose a doctor or nurse to start a chat.</ThemedText>
      <TextField label="Search" value={search} onChangeText={setSearch} placeholder="Name or role" autoCapitalize="none" />

      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : staff === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading staff…</ThemedText>
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">
            {staff.length === 0 ? 'No medical staff are available yet.' : 'No matching staff.'}
          </ThemedText>
        </View>
      ) : (
        visible.map((member) => (
          <Pressable
            key={member.id}
            accessibilityRole="button"
            accessibilityLabel={`Chat with ${personName(member)}, ${staffTitle(member.staffRole)}`}
            onPress={() => router.push({ pathname: '/messages', params: { contactId: member.id } })}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
              <ThemedText type="smallBold" style={styles.name}>
                {personName(member)}
              </ThemedText>
              <PillBadge label={staffTitle(member.staffRole)} tone={member.staffRole === 'doctor' ? 'primary' : 'success'} />
            </ThemedView>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

// Keep the staff directory layout styles together.
const styles = StyleSheet.create({
  card: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  name: { flexShrink: 1 },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.75 },
});
