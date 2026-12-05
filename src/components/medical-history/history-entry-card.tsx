/* *******************************************
   One condition in a patient's medical history
   ******************************************* */

import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Spacing } from '@/constants/theme';
import type { MedicalDocument, MedicalHistoryEntry } from '@/lib/api';
import { formatBytes, MAX_DOCUMENTS_PER_ENTRY, UPLOAD_RULES } from '@/lib/medical-history';

export type UploadSource = 'file' | 'library' | 'camera';

type HistoryEntryCardProps = {
  entry: MedicalHistoryEntry;
  /** Patients can edit their own history; staff and administrators only read it. */
  editable: boolean;
  /** What is in progress for this card: an upload, or a document being opened or removed. */
  busy: { kind: 'upload' } | { kind: 'open' | 'remove'; documentId: string } | null;
  onOpenDocument: (entry: MedicalHistoryEntry, document: MedicalDocument) => void;
  onRemoveDocument?: (entry: MedicalHistoryEntry, document: MedicalDocument) => void;
  onUpload?: (entry: MedicalHistoryEntry, source: UploadSource) => void;
  onEdit?: (entry: MedicalHistoryEntry) => void;
  onDelete?: (entry: MedicalHistoryEntry) => void;
};

const documentLabel = (doc: MedicalDocument) => (doc.format === 'pdf' ? 'PDF' : 'Image');

export function HistoryEntryCard({
  entry,
  editable,
  busy,
  onOpenDocument,
  onRemoveDocument,
  onUpload,
  onEdit,
  onDelete,
}: HistoryEntryCardProps) {
  const canAddMore = entry.documents.length < MAX_DOCUMENTS_PER_ENTRY;
  const uploading = busy?.kind === 'upload';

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

      <View style={styles.documents}>
        <ThemedText type="smallBold">
          Supporting documents ({entry.documents.length}/{MAX_DOCUMENTS_PER_ENTRY})
        </ThemedText>
        {entry.documents.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">No documents attached.</ThemedText>
        ) : (
          entry.documents.map((doc) => {
            const opening = busy?.kind === 'open' && busy.documentId === doc.id;
            const removing = busy?.kind === 'remove' && busy.documentId === doc.id;
            return (
              <View key={doc.id} style={styles.documentRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${doc.originalName}`}
                  disabled={busy !== null}
                  onPress={() => onOpenDocument(entry, doc)}
                  style={({ pressed }) => [styles.documentInfo, pressed && styles.pressed]}>
                  <ThemedText type="linkPrimary" numberOfLines={1}>
                    {opening ? 'Opening…' : doc.originalName}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {documentLabel(doc)} · {formatBytes(doc.bytes)} · {new Date(doc.uploadedAt).toLocaleDateString()}
                  </ThemedText>
                </Pressable>
                {editable && onRemoveDocument ? (
                  <Button
                    label="Remove"
                    variant="danger"
                    loading={removing}
                    disabled={busy !== null}
                    onPress={() => onRemoveDocument(entry, doc)}
                    style={styles.smallButton}
                  />
                ) : null}
              </View>
            );
          })
        )}

        {editable && onUpload ? (
          canAddMore ? (
            <View style={styles.uploadGroup}>
              <View style={styles.row}>
                <Button
                  label={uploading ? 'Uploading…' : 'Upload file'}
                  variant="secondary"
                  disabled={busy !== null}
                  onPress={() => onUpload(entry, 'file')}
                  style={styles.flexButton}
                />
                <Button
                  label="Choose photo"
                  variant="secondary"
                  disabled={busy !== null}
                  onPress={() => onUpload(entry, 'library')}
                  style={styles.flexButton}
                />
                {Platform.OS !== 'web' ? (
                  <Button
                    label="Take photo"
                    variant="secondary"
                    disabled={busy !== null}
                    onPress={() => onUpload(entry, 'camera')}
                    style={styles.flexButton}
                  />
                ) : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">{UPLOAD_RULES}</ThemedText>
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              This condition has the maximum of {MAX_DOCUMENTS_PER_ENTRY} documents. Remove one to add another.
            </ThemedText>
          )
        ) : null}
      </View>

      {editable && (onEdit || onDelete) ? (
        <View style={styles.row}>
          {onEdit ? (
            <Button label="Edit" variant="secondary" disabled={busy !== null} onPress={() => onEdit(entry)} style={styles.flexButton} />
          ) : null}
          {onDelete ? (
            <Button label="Delete" variant="danger" disabled={busy !== null} onPress={() => onDelete(entry)} style={styles.flexButton} />
          ) : null}
        </View>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  title: { flex: 1, fontSize: 16 },
  documents: { gap: Spacing.two, marginTop: Spacing.one },
  documentRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  documentInfo: { flex: 1, gap: Spacing.half },
  pressed: { opacity: 0.7 },
  uploadGroup: { gap: Spacing.one },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  flexButton: { flexGrow: 1, minHeight: 40, paddingHorizontal: Spacing.three },
  smallButton: { minHeight: 36, paddingHorizontal: Spacing.three },
});
