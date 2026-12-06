/* *******************************************
              Prescription Card Component
   ******************************************* */

import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UserAvatar } from '@/components/user-avatar';
import { PickupBadge, PillBadge } from '@/components/ui/pill-badge';
import { Spacing } from '@/constants/theme';
import type { Prescription, Role } from '@/lib/api';
import { formatMoney, personName } from '@/lib/format';

type PrescriptionCardProps = {
  prescription: Prescription;
  /** Staff and administrators see the patient; patients see who prescribed it. */
  role: Role;
  onPress: () => void;
};

/** One prescription in a list: date, status, who it is for or from, and what was prescribed. */
export function PrescriptionCard({ prescription: p, role, onPress }: PrescriptionCardProps) {
  const medicines = p.details.map((item) => item.medicine?.medicineName ?? 'Unknown medicine').join(', ');
  const paymentDue = role === 'patient' && p.pickupStatus === 'approved' && p.payment?.paymentStatus !== 'paid';
  const person = role === 'patient' ? p.staff : p.patient;
  const who = role === 'patient' ? `From ${personName(p.staff)}` : `For ${personName(p.patient)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Prescription from ${new Date(p.prescriptionDate).toLocaleDateString()}, ${who}`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView type="backgroundElement" style={styles.card}>
        <View style={styles.header}>
          <ThemedText type="smallBold">{new Date(p.prescriptionDate).toLocaleDateString()}</ThemedText>
          <PickupBadge status={p.pickupStatus} />
        </View>
        <View style={styles.personRow}>
          <UserAvatar firstName={person?.firstName ?? ''} lastName={person?.lastName ?? ''} size={44} />
          <ThemedText style={styles.personName}>{who}</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {medicines || 'No medicines added yet'}
        </ThemedText>
        <View style={styles.footer}>
          <ThemedText type="smallBold">{formatMoney(p.total)}</ThemedText>
          {paymentDue ? <PillBadge label="Payment due" tone="warning" /> : null}
          {p.payment?.paymentStatus === 'paid' ? <PillBadge label="Paid" tone="success" /> : null}
        </View>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginVertical: Spacing.one },
  personName: { flex: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one },
  pressed: { opacity: 0.75 },
});
