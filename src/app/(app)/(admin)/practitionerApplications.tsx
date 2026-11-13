import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type PractitionerApplication } from '@/lib/api';
import { confirm, formatLongDate, notify } from '@/lib/format';

// Reviews pending practitioner applications and records administrator decisions.
export default function PractitionerApplicationsScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const [applications, setApplications] = useState<PractitionerApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Loads pending practitioner applications and reports request errors.
  const load = useCallback(async () => {
    try {
      setError(null);
      setApplications((await api.practitionerApplications()).applications);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Refreshes applications when an administrator opens this screen.
  useFocusEffect(useCallback(() => {
    if (user?.role === 'admin') load();
  }, [load, user?.role]));

  if (user?.role !== 'admin') {
    return (
      <Screen>
        <ThemedText themeColor="textSecondary">Only administrators can review practitioner applications.</ThemedText>
      </Screen>
    );
  }

  // Confirms and submits an approval or denial for the selected application.
  async function review(application: PractitionerApplication, decision: 'approved' | 'denied') {
    const name = `${application.firstName} ${application.lastName}`;
    if (
      !(await confirm(
        decision === 'approved' ? 'Approve practitioner?' : 'Deny application?',
        decision === 'approved'
          ? `Approving ${name} grants access to staff workflows.`
          : `Denying ${name} keeps the account restricted.`,
        decision === 'approved' ? 'Approve' : 'Deny',
      ))
    ) {
      return;
    }
    setBusy(`${application.id}-${decision}`);
    try {
      await api.reviewPractitionerApplication(application.id, decision);
      setApplications((current) => current?.filter((item) => item.id !== application.id) ?? null);
      notify(
        decision === 'approved' ? 'Practitioner approved' : 'Application denied',
        decision === 'approved'
          ? `${name} can now access staff features.`
          : `${name} will see the decision when checking their application status.`,
      );
    } catch (err) {
      notify("Couldn't review application", errorMessage(err));
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedView type="backgroundElement" style={[styles.introCard, { borderColor: theme.border }]}>
        <Image
          source={require('@/assets/images/extras/stamp.png')}
          accessibilityLabel="Approval stamp"
          style={styles.stamp}
          resizeMode="contain"
        />
        <View style={styles.introText}>
          <ThemedText type="subtitle">Practitioner applications</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Review each application before granting access to clinic and patient workflows.
          </ThemedText>
          {applications ? (
            <PillBadge
              label={`${applications.length} ${applications.length === 1 ? 'application' : 'applications'} to review`}
              tone={applications.length ? 'warning' : 'success'}
            />
          ) : null}
        </View>
      </ThemedView>
      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : applications === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading applications…</ThemedText>
        </View>
      ) : applications.length === 0 ? (
        <ThemedView type="backgroundElement" style={[styles.emptyCard, { borderColor: theme.border }]}>
          <Image source={require('@/assets/images/extras/stamp.png')} style={styles.emptyStamp} resizeMode="contain" />
          <ThemedText type="smallBold">No pending applications</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.centered}>
            New practitioner applications will appear here for review.
          </ThemedText>
        </ThemedView>
      ) : (
        applications.map((application) => (
          <ThemedView key={application.id} type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
            <View style={styles.applicantHeader}>
              <View style={[styles.avatar, { backgroundColor: theme.backgroundSelected }]}>
                <ThemedText type="smallBold" themeColor="primary">
                  {`${application.firstName[0]}${application.lastName[0]}`.toUpperCase()}
                </ThemedText>
              </View>
              <View style={styles.applicantIdentity}>
                <ThemedText type="smallBold">{application.firstName} {application.lastName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Applying as {application.requestedStaffRole === 'doctor' ? 'Doctor' : 'Nurse'}
                </ThemedText>
              </View>
              <PillBadge label="Pending" tone="warning" />
            </View>

            <View style={styles.divider} />
            <View style={styles.details}>
              <View style={styles.detail}>
                <ThemedText type="small" themeColor="textSecondary">Email</ThemedText>
                <ThemedText>{application.emailAddress}</ThemedText>
              </View>
              <View style={styles.detail}>
                <ThemedText type="small" themeColor="textSecondary">Phone</ThemedText>
                <ThemedText>{application.phoneNumber}</ThemedText>
              </View>
              <View style={styles.detail}>
                <ThemedText type="small" themeColor="textSecondary">Date of birth</ThemedText>
                <ThemedText>{formatLongDate(application.dateOfBirth)}</ThemedText>
              </View>
              <View style={styles.detail}>
                <ThemedText type="small" themeColor="textSecondary">Applied</ThemedText>
                <ThemedText>{new Date(application.createdAt).toLocaleDateString()}</ThemedText>
              </View>
            </View>

            <View style={styles.actions}>
              <Button
                label="Approve"
                loading={busy === `${application.id}-approved`}
                disabled={busy !== null}
                onPress={() => review(application, 'approved')}
                style={styles.actionButton}
              />
              <Button
                label="Deny"
                variant="danger"
                loading={busy === `${application.id}-denied`}
                disabled={busy !== null}
                onPress={() => review(application, 'denied')}
                style={styles.actionButton}
              />
            </View>
          </ThemedView>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  introCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
  },
  stamp: { width: 76, height: 76 },
  introText: { flex: 1, alignItems: 'flex-start', gap: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Spacing.three, borderWidth: 1, gap: Spacing.three },
  applicantHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  applicantIdentity: { flex: 1, gap: Spacing.half },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#88888855' },
  details: { gap: Spacing.two },
  detail: { gap: Spacing.half },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actionButton: { flexGrow: 1, flexBasis: 140 },
  emptyCard: { alignItems: 'center', padding: Spacing.four, borderRadius: Spacing.three, borderWidth: 1, gap: Spacing.two },
  emptyStamp: { width: 64, height: 64, opacity: 0.8 },
  centered: { textAlign: 'center' },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
});
