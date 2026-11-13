/* *******************************************
             Appointment Card Component
   ******************************************* */

import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Spacing } from '@/constants/theme';
import type { Appointment, Role } from '@/lib/api';
import { formatDate, formatTime, staffTitle } from '@/lib/format';

type Props = {
  appointment: Appointment;
  viewerRole: Role;
  onPress: () => void;
  /** Staff-only shortcut shown on pending appointments. */
  onApprove?: () => void;
  approving?: boolean;
};

// Renders appointment details and an optional staff approval action.
export function AppointmentCard({ appointment: a, viewerRole, onPress, onApprove, approving }: Props) {
  const who =
    viewerRole === 'patient'
      ? `${a.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${a.staff.firstName} ${a.staff.lastName} · ${staffTitle(a.staff.staffRole)}`
      : `${a.patient.firstName} ${a.patient.lastName}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatDate(a.date)} at ${formatTime(a.time)}, ${who}, ${a.status}`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView type="backgroundElement" style={styles.card}>
        <View style={styles.top}>
          <ThemedText type="smallBold">
            {formatDate(a.date)} · {formatTime(a.time)}
          </ThemedText>
          <StatusBadge status={a.status} />
        </View>
        <ThemedText>{who}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {a.reason}
        </ThemedText>
        {viewerRole === 'staff' && a.status === 'pending' && onApprove ? (
          <Button label="Approve" onPress={onApprove} loading={approving} style={styles.approve} />
        ) : null}
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  approve: { marginTop: Spacing.two, minHeight: 40 },
  pressed: { opacity: 0.8 },
});
