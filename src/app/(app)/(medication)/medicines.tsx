import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Medicine } from '@/lib/api';
import { formatMoney, notify } from '@/lib/format';

/* *******************************************************
    Medicine Catalogue (everyone) and Inventory (admins)
   ******************************************************* */

const LOW_STOCK = 10;

// Display one labeled detail.
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
        {label}
      </ThemedText>
      <ThemedText style={styles.fieldValue}>{value || 'Not provided'}</ThemedText>
    </View>
  );
}

function Divider() {
  return <ThemedView type="border" style={styles.divider} />;
}

// Shows the medicine catalogue and administrator-only inventory controls.
export default function MedicinesScreen({ tabs = false }: { tabs?: boolean }) {
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isPatient = user?.role === 'patient';
  const canViewStock = isAdmin || user?.role === 'staff';
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [saving, setSaving] = useState(false);
  // Quick stock changes: the amount typed and which direction is running.
  const [amount, setAmount] = useState('1');
  const [adjusting, setAdjusting] = useState<'add' | 'remove' | null>(null);

  // Load the medicine list.
  const load = useCallback(async () => {
    try {
      setError(null);
      setMedicines((await api.medicines()).medicines);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Reloads medicines whenever this screen regains focus.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Match the search text against name and type.
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (medicines ?? []).filter(
      (m) => !term || m.medicineName.toLowerCase().includes(term) || m.medicineType.toLowerCase().includes(term),
    );
  }, [medicines, search]);
  const selectedMedicine = medicines?.find((medicine) => medicine.id === selectedMedicineId) ?? null;

  // Open a medicine detail card and initialize its editable values.
  function openMedicine(m: Medicine) {
    setSelectedMedicineId(m.id);
    setPrice(m.price.toFixed(2));
    setStock(String(m.quantityInStock));
    setAmount('1');
  }

  function closeMedicine() {
    setSelectedMedicineId(null);
  }

  // Add or remove stock by the typed amount.
  async function adjust(m: Medicine, direction: 'add' | 'remove') {
    const count = Number(amount);
    if (!amount.trim() || !Number.isInteger(count) || count < 1 || count > 10000) {
      notify('Check the amount', 'Enter a whole number from 1 to 10000.');
      return;
    }
    setAdjusting(direction);
    try {
      const { medicine } = await api.adjustStock(m.id, direction === 'add' ? count : -count);
      setMedicines((current) => current?.map((item) => (item.id === medicine.id ? medicine : item)) ?? null);
      setStock(String(medicine.quantityInStock));
    } catch (err) {
      notify("Couldn't update stock", errorMessage(err));
      load();
    } finally {
      setAdjusting(null);
    }
  }

  // Validate and save a medicine's stock and price.
  async function save(m: Medicine) {
    const newStock = Number(stock);
    const newPrice = Number(price);
    if (isAdmin && (!price.trim() || !Number.isFinite(newPrice) || newPrice < 0)) {
      notify('Check the price', 'Enter a price of 0 or more.');
      return;
    }
    if (!stock.trim() || !Number.isInteger(newStock) || newStock < 0) {
      notify('Check the stock', 'Enter a whole number of 0 or more.');
      return;
    }
    setSaving(true);
    try {
      const { medicine } = await api.updateMedicine(m.id, {
        quantityInStock: newStock,
        ...(isAdmin ? { price: Math.round(newPrice * 100) / 100 } : {}),
      });
      setMedicines((current) => current?.map((item) => (item.id === medicine.id ? medicine : item)) ?? null);
      notify('Saved', `${medicine.medicineName} was updated.`);
    } catch (err) {
      notify("Couldn't save", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      tabs={tabs}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">{canViewStock ? 'Medicine inventory' : 'Medicines'}</ThemedText>
      <TextField label="Search" value={search} onChangeText={setSearch} placeholder="Name or type" autoCapitalize="none" />

      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : medicines === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading medicines…</ThemedText>
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">
            {medicines.length === 0 ? 'No medicines have been added yet.' : 'No matching medicines.'}
          </ThemedText>
        </View>
      ) : (
        visible.map((m) => {
          return (
            <ThemedView key={m.id} type="backgroundElement" style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${m.medicineName}, view details`}
                onPress={() => openMedicine(m)}
                style={({ pressed }) => [styles.header, pressed && styles.pressed]}>
                <View style={styles.headerText}>
                  <ThemedText type="smallBold">{m.medicineName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {m.medicineType} · {formatMoney(m.price)}
                  </ThemedText>
                </View>
                {m.quantityInStock <= 0 ? (
                  <PillBadge label="Out of stock" tone="danger" />
                ) : canViewStock ? (
                  <PillBadge label={`${m.quantityInStock} in stock`} tone={m.quantityInStock <= LOW_STOCK ? 'warning' : 'success'} />
                ) : (
                  <PillBadge label="In stock" tone="success" />
                )}
              </Pressable>
            </ThemedView>
          );
        })
      )}

      {selectedMedicine ? (
        <Modal visible transparent animationType="fade" onRequestClose={closeMedicine}>
          <View style={styles.modalBackdrop}>
            <KeyboardAvoidingView
              style={styles.modalKeyboard}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <ThemedView type="backgroundElement" style={styles.modalCard}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.modalContent}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalTitleGroup}>
                      <ThemedText type="smallBold" style={styles.modalTitle}>{selectedMedicine.medicineName}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" style={styles.modalMeta}>
                        {selectedMedicine.medicineType} · {formatMoney(selectedMedicine.price)}
                      </ThemedText>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Close medicine details"
                      onPress={closeMedicine}
                      style={styles.closeButton}>
                      <ThemedText type="smallBold" themeColor="primary">Close</ThemedText>
                    </Pressable>
                  </View>

                  <View style={styles.modalStatus}>
                    {selectedMedicine.quantityInStock <= 0 ? (
                      <PillBadge label="Out of stock" tone="danger" />
                    ) : canViewStock ? (
                      <PillBadge
                        label={`${selectedMedicine.quantityInStock} in stock`}
                        tone={selectedMedicine.quantityInStock <= LOW_STOCK ? 'warning' : 'success'}
                      />
                    ) : (
                      <PillBadge label="In stock" tone="success" />
                    )}
                  </View>

                  <ThemedView type="background" style={styles.detailsPanel}>
                    <ThemedText type="smallBold" style={styles.sectionTitle}>Medicine information</ThemedText>
                    <Field label="About" value={selectedMedicine.medicineDescription} />
                    <Divider />
                    <Field label="Standard dosage" value={selectedMedicine.standardDosage} />
                    <Divider />
                    <Field label="Possible side effects" value={selectedMedicine.sideEffects} />
                  </ThemedView>

                  {isAdmin ? (
                    <ThemedView type="background" style={styles.section}>
                      <ThemedText type="smallBold">Inventory controls</ThemedText>
                      <TextField
                        label="Amount to add or remove"
                        value={amount}
                        onChangeText={setAmount}
                        keyboardType="number-pad"
                        hint={`Currently ${selectedMedicine.quantityInStock} in stock`}
                      />
                      <View style={styles.row}>
                        <Button
                          label="Add stock"
                          style={styles.rowButton}
                          loading={adjusting === 'add'}
                          disabled={adjusting !== null}
                          onPress={() => adjust(selectedMedicine, 'add')}
                        />
                        <Button
                          label="Remove stock"
                          variant="secondary"
                          style={styles.rowButton}
                          loading={adjusting === 'remove'}
                          disabled={adjusting !== null}
                          onPress={() => adjust(selectedMedicine, 'remove')}
                        />
                      </View>
                      <Divider />
                      <TextField label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
                      <TextField
                        label="Quantity in stock"
                        value={stock}
                        onChangeText={setStock}
                        keyboardType="number-pad"
                      />
                      <Button label="Save changes" loading={saving} onPress={() => save(selectedMedicine)} />
                    </ThemedView>
                  ) : null}

                  {isPatient ? (
                    <>
                      <Divider />
                      <Button
                        label={selectedMedicine.quantityInStock > 0 ? 'Request this medication' : 'Out of stock'}
                        disabled={selectedMedicine.quantityInStock <= 0}
                        onPress={() => router.push('/medicationRequest')}
                      />
                    </>
                  ) : null}
                </ScrollView>
              </ThemedView>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}

// Keep the medicine list layout styles together.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  headerText: { flexShrink: 1, gap: Spacing.half },
  detailsPanel: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  section: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  sectionTitle: { marginBottom: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two },
  rowButton: { flex: 1 },
  field: { gap: Spacing.half },
  fieldLabel: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  fieldValue: { lineHeight: 22 },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.75 },
  modalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.55)', padding: Spacing.three },
  modalKeyboard: { flex: 1, justifyContent: 'center' },
  modalCard: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '90%',
    alignSelf: 'center',
    borderRadius: Spacing.three,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  modalContent: { padding: Spacing.three, gap: Spacing.two },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two },
  modalTitleGroup: { flex: 1, gap: Spacing.half },
  modalTitle: { fontSize: 22, lineHeight: 28 },
  modalMeta: { lineHeight: 20 },
  modalStatus: { alignItems: 'flex-start' },
  closeButton: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two, borderRadius: Spacing.two },
  divider: { height: 1, width: '100%' },
});
