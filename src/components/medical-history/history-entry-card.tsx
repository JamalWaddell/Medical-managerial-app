/* *******************************************
   One condition in a patient's medical history
   ******************************************* */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Spacing } from '@/constants/theme';
import type { MedicalHistoryEntry } from '@/lib/api';

type HistoryEntryCardProps = {
  entry: MedicalHistoryEntry;
  /** Patients can edit their own history; staff and administrators only read it. */
  editable: boolean;
  onEdit?: (entry: MedicalHistoryEntry) => void;
  onDelete?: (entry: MedicalHistoryEntry) => void;
};

export function HistoryEntryCard({ entry, editable, onEdit, onDelete }: HistoryEntryCardProps) {
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="smallBold" style={styles.title}>{entry.condition}</ThemedText>
        <PillBadge
          label={entry.status === 'current' ? 'Current' : 'Past'}
          tone={entry.status === 'current' ? 'warning' : 'textSecondary'}
        />
      </View>
      {entry.since ? <ThemedText type="small" themeColor="textSecondary">{entry.since}</ThemedText> : null}
      {entry.details ? <ThemedText type="small">{entry.details}</ThemedText> : null}

      {editable && (onEdit || onDelete) ? (
        <View style={styles.row}>
          {onEdit ? <Button label="Edit" variant="secondary" onPress={() => onEdit(entry)} style={styles.flexButton} /> : null}
          {onDelete ? <Button label="Delete" variant="danger" onPress={() => onDelete(entry)} style={styles.flexButton} /> : null}
        </View>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  title: { flex: 1, fontSize: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  flexButton: { flexGrow: 1, minHeight: 40, paddingHorizontal: Spacing.three },
});
