import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { formatLongDate, staffTitle } from '@/lib/format';

/* *****************************************************
    Profile Screen/Shows user info and sign out button
   ***************************************************** */

// Display one labeled profile detail.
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

// Render the signed-in user's details and sign-out action.
export default function ProfileScreen() {
  // Read the current account and its sign-out action.
  const { user, signOut } = useAuth();
  const theme = useTheme();
  // The profile is only available while a user is signed in.
  if (!user) return null;

  return (
    <Screen
      tabs
      // Sign out button
      footer={(
        <Button
          label="Sign out"
          variant="primary"
          style={[styles.signOut, { backgroundColor: theme.danger, borderColor: theme.danger }]}
          onPress={() => void signOut()}
        />
      )}>

      <ThemedView type="backgroundElement" style={[styles.profileHeader, { borderColor: theme.border }]}>
        {/* Initials element */}
        <View style={[styles.avatar, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="subtitle" style={styles.initials} themeColor="primary">
            {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
          </ThemedText>
        </View>
        <View style={styles.identity}>
          <ThemedText type="smallBold">{user.firstName} {user.lastName}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {user.role === 'staff' ? `Medical staff · ${staffTitle(user.staffRole ?? 'staff')}` : staffTitle(user.role)}
          </ThemedText>
        </View>
      </ThemedView>

      {/* Personal information */}
      <View style={styles.section}>
        <ThemedText type="smallBold">Personal information</ThemedText>
        <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
          <Row label="Email address" value={user.emailAddress} />
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <Row label="Phone number" value={user.phoneNumber} />
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <Row label="Date of birth" value={formatLongDate(user.dateOfBirth)} />
        </ThemedView>
      </View>
    </Screen>
  );
}

// Style Sheets for the page
const styles = StyleSheet.create({
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 24, lineHeight: 32 },
  identity: { flex: 1, gap: Spacing.one },
  section: { gap: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Spacing.three, borderWidth: 1 },
  row: { gap: Spacing.half, paddingVertical: Spacing.two },
  divider: { height: StyleSheet.hairlineWidth },
  signOut: { alignSelf: 'center', minHeight: 36, marginBottom: Spacing.two, paddingHorizontal: Spacing.three },
});
