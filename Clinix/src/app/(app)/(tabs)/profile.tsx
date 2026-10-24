import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { formatLongDate, staffTitle } from '@/lib/format';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{value}</ThemedText>
    </View>
  );
}

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  if (!user) return null;

  return (
    <Screen tabs>
      <ThemedText type="subtitle">
        {user.firstName} {user.lastName}
      </ThemedText>

      <ThemedView type="backgroundElement" style={styles.card}>
        <Row label="Account type" value={user.role === 'staff' ? `Medical staff · ${staffTitle(user.staffRole ?? 'staff')}` : staffTitle(user.role)} />
        <Row label="Email" value={user.emailAddress} />
        <Row label="Phone" value={user.phoneNumber} />
        <Row label="Date of birth" value={formatLongDate(user.dateOfBirth)} />
      </ThemedView>

      <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  row: { gap: Spacing.half },
});
