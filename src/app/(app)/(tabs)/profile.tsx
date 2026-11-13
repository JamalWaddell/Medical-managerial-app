import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { confirm, formatLongDate, staffTitle } from '@/lib/format';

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
      <ThemedText type="smallBold" style={styles.rowValue}>{value}</ThemedText>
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
  const roleLabel = user.role === 'staff'
    ? `Medical staff · ${staffTitle(user.staffRole ?? 'staff')}`
    : staffTitle(user.role);

  async function confirmSignOut() {
    if (await confirm('Are you sure?', 'Do you want to sign out?', 'Sign out')) {
      await signOut();
    }
  }

  return (
    <Screen
      tabs
      // Sign out button
      footer={(
        <Button
          label="Sign out"
          variant="primary"
          style={[styles.signOut, { backgroundColor: theme.danger, borderColor: theme.danger }]}
          onPress={() => void confirmSignOut()}
        />
      )}>

      <ThemedView
        type="backgroundElement"
        style={[styles.profileHero, { borderColor: theme.border, borderTopColor: theme.primary }]}>
        <UserAvatar firstName={user.firstName} lastName={user.lastName} size={76} />
        <View style={styles.identity}>
          <ThemedText type="smallBold" themeColor="primary">YOUR PROFILE</ThemedText>
          <ThemedText type="subtitle" style={styles.name}>{user.firstName} {user.lastName}</ThemedText>
          <PillBadge label={roleLabel} tone="primary" />
        </View>
      </ThemedView>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <ThemedText type="smallBold">Contact information</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Your account contact details</ThemedText>
        </View>
        <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
          <Row label="Email address" value={user.emailAddress} />
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <Row label="Phone number" value={user.phoneNumber} />
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <Row label="Address" value={user.address || 'Not provided'} />
        </ThemedView>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <ThemedText type="smallBold">Personal details</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Basic information linked to your account</ThemedText>
        </View>
        <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
          {user.gender ? (
            <>
              <Row label="Gender" value={user.gender} />
              <View style={[styles.divider, { backgroundColor: theme.border }]} />
            </>
          ) : null}
          <Row label="Date of birth" value={formatLongDate(user.dateOfBirth)} />
        </ThemedView>
      </View>
    </Screen>
  );
}

// Style Sheets for the page
const styles = StyleSheet.create({
  profileHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderTopWidth: 4,
  },
  identity: { flex: 1, gap: Spacing.one, alignItems: 'flex-start' },
  name: { fontSize: 28, lineHeight: 34 },
  section: { gap: Spacing.two },
  sectionHeading: { gap: Spacing.half },
  card: { paddingHorizontal: Spacing.three, borderRadius: Spacing.three, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two, paddingVertical: Spacing.three },
  rowValue: { flex: 1, textAlign: 'right' },
  divider: { height: StyleSheet.hairlineWidth },
  signOut: { alignSelf: 'center', minHeight: 36, marginBottom: Spacing.two, paddingHorizontal: Spacing.three },
});
