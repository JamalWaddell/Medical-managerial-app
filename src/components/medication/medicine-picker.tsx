/* *******************************************
                 Medicine Picker
   ******************************************* */

import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import type { Medicine, PrescriptionItemInput } from '@/lib/api';
import { formatMoney } from '@/lib/format';

type MedicinePickerProps = {
  medicines: Medicine[];
  /** Medicines already on the prescription cannot be picked again. */
  excludeIds: string[];
  submitting?: boolean;
  onSubmit: (item: PrescriptionItemInput, medicine: Medicine) => void;
  onCancel: () => void;
};

/** Search the medicine list, pick one, then enter dosage, quantity and instructions. */
export function MedicinePicker({ medicines, excludeIds, submitting, onSubmit, onCancel }: MedicinePickerProps) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Medicine | null>(null);
  const [dosage, setDosage] = useState('');
  const [instructions, setInstructions] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);

  // Hide medicines already on the prescription and match the search against name and type.
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return medicines.filter(
      (m) =>
        !excludeIds.includes(m.id) &&
        (!term || m.medicineName.toLowerCase().includes(term) || m.medicineType.toLowerCase().includes(term)),
    );
  }, [medicines, excludeIds, search]);

  // Validate the entered values and hand the item back to the screen.
  function submit() {
    if (!selected) return;
    if (!dosage.trim()) {
      setError('Enter the dosage for this medicine.');
      return;
    }
    if (quantity > selected.quantityInStock) {
      setError(`Only ${selected.quantityInStock} of ${selected.medicineName} in stock.`);
      return;
    }
    setError(null);
    onSubmit({ medicineId: selected.id, dosage: dosage.trim(), details: instructions.trim(), quantity }, selected);
  }

  if (selected) {
    return (
      <ThemedView type="backgroundElement" style={styles.panel}>
        <ThemedText type="subtitle">{selected.medicineName}</ThemedText>
        <ThemedText themeColor="textSecondary">{selected.medicineType}</ThemedText>
        {selected.standardDosage ? (
          <View style={styles.reference}>
            <ThemedText type="smallBold">Standard dosage</ThemedText>
            <ThemedText type="small">{selected.standardDosage}</ThemedText>
            <Button label="Use standard dosage" variant="secondary" onPress={() => setDosage(selected.standardDosage)} />
          </View>
        ) : null}
        {selected.sideEffects ? (
          <View style={styles.reference}>
            <ThemedText type="smallBold">Side effects</ThemedText>
            <ThemedText type="small">{selected.sideEffects}</ThemedText>
          </View>
        ) : null}

        <TextField
          label="Dosage for this patient"
          value={dosage}
          onChangeText={(value) => {
            setDosage(value);
            setError(null);
          }}
          multiline
          maxLength={500}
          placeholder="e.g. 500 mg every 6 hours"
        />
        <TextField
          label="Instructions (optional)"
          value={instructions}
          onChangeText={setInstructions}
          multiline
          maxLength={500}
          placeholder="e.g. Take with food"
        />

        <View style={styles.quantityRow}>
          <ThemedText type="smallBold">Quantity</ThemedText>
          <View style={styles.stepper}>
            <Button
              label="−"
              variant="secondary"
              accessibilityLabel="Decrease quantity"
              disabled={quantity <= 1}
              onPress={() => setQuantity((q) => Math.max(1, q - 1))}
              style={styles.stepButton}
            />
            <ThemedText type="subtitle" style={styles.quantity}>
              {quantity}
            </ThemedText>
            <Button
              label="+"
              variant="secondary"
              accessibilityLabel="Increase quantity"
              disabled={quantity >= Math.min(99, selected.quantityInStock)}
              onPress={() => setQuantity((q) => q + 1)}
              style={styles.stepButton}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {formatMoney(selected.price * quantity)}
          </ThemedText>
        </View>

        {error ? (
          <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
            {error}
          </ThemedText>
        ) : null}
        <Button label="Add to prescription" loading={submitting} onPress={submit} />
        <Button label="Choose a different medicine" variant="secondary" disabled={submitting} onPress={() => setSelected(null)} />
      </ThemedView>
    );
  }

  return (
    <ThemedView type="backgroundElement" style={styles.panel}>
      <ThemedText type="smallBold">Choose a medicine</ThemedText>
      <TextField label="Search" value={search} onChangeText={setSearch} placeholder="Name or type" autoCapitalize="none" />
      {visible.length === 0 ? (
        <ThemedText themeColor="textSecondary">No matching medicines.</ThemedText>
      ) : (
        visible.map((m) => {
          const outOfStock = m.quantityInStock <= 0;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityState={{ disabled: outOfStock }}
              accessibilityLabel={`${m.medicineName}${outOfStock ? ', out of stock' : ''}`}
              disabled={outOfStock}
              onPress={() => {
                setSelected(m);
                setQuantity(1);
                setDosage('');
                setInstructions('');
                setError(null);
              }}
              style={({ pressed }) => [styles.row, outOfStock && styles.disabled, pressed && styles.pressed]}>
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{m.medicineName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {m.medicineType}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor={outOfStock ? 'danger' : 'textSecondary'}>
                {outOfStock ? 'Out of stock' : formatMoney(m.price)}
              </ThemedText>
            </Pressable>
          );
        })
      )}
      <Button label="Cancel" variant="secondary" onPress={onCancel} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  panel: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  reference: { gap: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  rowText: { flexShrink: 1, gap: Spacing.half },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  quantityRow: { gap: Spacing.two },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  stepButton: { minWidth: 56 },
  quantity: { minWidth: 48, textAlign: 'center' },
});
