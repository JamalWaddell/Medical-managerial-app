import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Medicine } from '@/lib/api';
import { formatMoney, notify } from '@/lib/format';

// Lets patients request additional medicine from the clinic.
export default function MedicationRequestScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Loads the medicine catalogue for the signed-in patient.
  useEffect(() => {
    if (user?.role !== 'patient') return;
    let active = true;
    api.medicines()
      .then(({ medicines: available }) => {
        if (active) setMedicines(available);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [user?.role]);

  if (user?.role !== 'patient') {
    return (
      <Screen>
        <ThemedText themeColor="textSecondary">Only patients can request medication.</ThemedText>
      </Screen>
    );
  }

  const selected = medicines?.find((medicine) => medicine.id === selectedId) ?? null;

  // Validates and sends the selected medication request.
  async function submit() {
    if (!selected) {
      setError('Choose a medicine to request.');
      return;
    }
    if (quantity > selected.quantityInStock) {
      setError(`Only ${selected.quantityInStock} of ${selected.medicineName} are currently available.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.requestMedication({ medicineId: selected.id, quantity, note: note.trim() });
      notify('Request sent', 'Medical staff will review your medication request.');
      router.replace('/medicationRequests');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Request medication</ThemedText>
      <ThemedText themeColor="textSecondary">
        This request is separate from your existing prescriptions. A clinician must review it before a prescription is created.
      </ThemedText>

      {medicines === null && !error ? <ThemedText themeColor="textSecondary">Loading medicines…</ThemedText> : null}
      {medicines?.length === 0 ? <ThemedText themeColor="textSecondary">No medicines are listed in the catalogue.</ThemedText> : null}
      {medicines?.map((medicine) => {
        const selectedMedicine = medicine.id === selectedId;
        const outOfStock = medicine.quantityInStock <= 0;
        return (
          <Pressable
            key={medicine.id}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedMedicine, disabled: outOfStock }}
            disabled={outOfStock}
            onPress={() => {
              setSelectedId(medicine.id);
              setQuantity(1);
              setError(null);
            }}
            style={({ pressed }) => [pressed && styles.pressed, outOfStock && styles.disabled]}>
            <ThemedView type={selectedMedicine ? 'backgroundSelected' : 'backgroundElement'} style={styles.card}>
              <View style={styles.medicineRow}>
                <View style={styles.medicineInfo}>
                  <ThemedText type="smallBold">{medicine.medicineName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{medicine.medicineType}</ThemedText>
                </View>
                <ThemedText type="small" themeColor={outOfStock ? 'danger' : 'textSecondary'}>
                  {outOfStock ? 'Out of stock' : `${formatMoney(medicine.price)} · ${medicine.quantityInStock} available`}
                </ThemedText>
              </View>
            </ThemedView>
          </Pressable>
        );
      })}

      {selected ? (
        <>
          <View style={styles.quantityRow}>
            <ThemedText type="smallBold">Requested quantity</ThemedText>
            <View style={styles.stepper}>
              <Button
                label="−"
                variant="secondary"
                accessibilityLabel="Decrease quantity"
                disabled={quantity <= 1 || saving}
                onPress={() => setQuantity((value) => Math.max(1, value - 1))}
              />
              <ThemedText type="subtitle" style={styles.quantity}>{quantity}</ThemedText>
              <Button
                label="+"
                variant="secondary"
                accessibilityLabel="Increase quantity"
                disabled={quantity >= Math.min(99, selected.quantityInStock) || saving}
                onPress={() => setQuantity((value) => value + 1)}
              />
            </View>
          </View>
          <TextField
            label="Note for the clinic (optional)"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={300}
            placeholder="Tell the clinic why you need this medication"
          />
          <ThemedText type="small" themeColor="textSecondary">
            Estimated catalogue price: {formatMoney(selected.price * quantity)}. Payment is only available after a prescription is approved.
          </ThemedText>
        </>
      ) : null}

      {error ? <ThemedText themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      <Button label="Send medication request" loading={saving} disabled={!selected} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  medicineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  medicineInfo: { flexShrink: 1, gap: Spacing.half },
  quantityRow: { gap: Spacing.two },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  quantity: { minWidth: 48, textAlign: 'center' },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
});
