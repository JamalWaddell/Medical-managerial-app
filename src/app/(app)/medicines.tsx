import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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

/* **********************************************************
    Medicine Catalogue (everyone), Stock (staff and administrators) and Requests (patients)
   ********************************************************** */

const LOW_STOCK = 10;

// Display one labeled detail.
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{value || 'Not provided'}</ThemedText>
    </View>
  );
}

export default function MedicinesScreen() {
  const router = useRouter();
  // Administrators can edit price and stock, staff can add or remove stock, patients can request a medicine.
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isPatient = user?.role === 'patient';
  const canAdjust = user?.role === 'staff' || isAdmin;
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Only one medicine is expanded at a time; its price and stock are editable for administrators.
  const [openId, setOpenId] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [saving, setSaving] = useState(false);
  // Staff stock adjustments: the amount typed and which direction is running.
  const [amount, setAmount] = useState('1');
  const [adjusting, setAdjusting] = useState<'add' | 'remove' | null>(null);
  // Patient request form for the expanded medicine.
  const [requesting, setRequesting] = useState(false);
  const [requestQty, setRequestQty] = useState('1');
  const [requestNote, setRequestNote] = useState('');
  const [sending, setSending] = useState(false);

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

  // Expand a medicine and load its values into the edit fields.
  function toggle(m: Medicine) {
    if (openId === m.id) {
      setOpenId(null);
      return;
    }
    setOpenId(m.id);
    setPrice(m.price.toFixed(2));
    setStock(String(m.quantityInStock));
    setAmount('1');
    setRequesting(false);
    setRequestQty('1');
    setRequestNote('');
  }

  // Replace one medicine in the list with its updated version.
  function replace(medicine: Medicine) {
    setMedicines((current) => current?.map((item) => (item.id === medicine.id ? medicine : item)) ?? null);
  }

  // Add or remove stock by the typed amount (staff and administrators).
  async function adjust(m: Medicine, direction: 'add' | 'remove') {
    const count = Number(amount);
    if (!amount.trim() || !Number.isInteger(count) || count < 1 || count > 10000) {
      notify('Check the amount', 'Enter a whole number from 1 to 10000.');
      return;
    }
    setAdjusting(direction);
    try {
      const { medicine } = await api.adjustStock(m.id, direction === 'add' ? count : -count);
      replace(medicine);
      setStock(String(medicine.quantityInStock));
    } catch (err) {
      notify("Couldn't update stock", errorMessage(err));
      load();
    } finally {
      setAdjusting(null);
    }
  }

  // Send a patient's request for this medicine to the clinic.
  async function sendRequest(m: Medicine) {
    const quantity = Number(requestQty);
    if (!requestQty.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      notify('Check the quantity', 'Enter a whole number from 1 to 99.');
      return;
    }
    setSending(true);
    try {
      await api.requestMedication({ medicineId: m.id, quantity, note: requestNote.trim() });
      setRequesting(false);
      setRequestNote('');
      notify('Request sent', 'Your doctor or nurse will review it. Follow it under Medication requests.');
      router.push('/medicationRequests');
    } catch (err) {
      notify("Couldn't send request", errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  // Validate and save a medicine's price and stock.
  async function save(m: Medicine) {
    const newPrice = Number(price);
    const newStock = Number(stock);
    if (!price.trim() || !Number.isFinite(newPrice) || newPrice < 0) {
      notify('Check the price', 'Enter a price of 0 or more.');
      return;
    }
    if (!stock.trim() || !Number.isInteger(newStock) || newStock < 0) {
      notify('Check the stock', 'Enter a whole number of 0 or more.');
      return;
    }
    setSaving(true);
    try {
      const { medicine } = await api.updateMedicine(m.id, { price: Math.round(newPrice * 100) / 100, quantityInStock: newStock });
      replace(medicine);
      notify('Saved', `${medicine.medicineName} was updated.`);
    } catch (err) {
      notify("Couldn't save", errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">{canAdjust ? 'Medicine inventory' : 'Medicines'}</ThemedText>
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
          const open = openId === m.id;
          return (
            <ThemedView key={m.id} type="backgroundElement" style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${m.medicineName}, ${open ? 'collapse' : 'expand'} details`}
                onPress={() => toggle(m)}
                style={({ pressed }) => [styles.header, pressed && styles.pressed]}>
                <View style={styles.headerText}>
                  <ThemedText type="smallBold">{m.medicineName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {m.medicineType} · {formatMoney(m.price)}
                  </ThemedText>
                </View>
                {m.quantityInStock <= 0 ? (
                  <PillBadge label="Out of stock" tone="danger" />
                ) : canAdjust ? (
                  <PillBadge label={`${m.quantityInStock} in stock`} tone={m.quantityInStock <= LOW_STOCK ? 'warning' : 'success'} />
                ) : (
                  <PillBadge label="In stock" tone="success" />
                )}
              </Pressable>

              {open ? (
                <View style={styles.details}>
                  <Field label="About" value={m.medicineDescription} />
                  <Field label="Standard dosage" value={m.standardDosage} />
                  <Field label="Possible side effects" value={m.sideEffects} />
                  {canAdjust ? (
                    <>
                      <TextField
                        label="Amount to add or remove"
                        value={amount}
                        onChangeText={setAmount}
                        keyboardType="number-pad"
                        hint={`Currently ${m.quantityInStock} in stock`}
                      />
                      <View style={styles.row}>
                        <Button
                          label="Add stock"
                          style={styles.rowButton}
                          loading={adjusting === 'add'}
                          disabled={adjusting !== null}
                          onPress={() => adjust(m, 'add')}
                        />
                        <Button
                          label="Remove stock"
                          variant="secondary"
                          style={styles.rowButton}
                          loading={adjusting === 'remove'}
                          disabled={adjusting !== null}
                          onPress={() => adjust(m, 'remove')}
                        />
                      </View>
                    </>
                  ) : null}
                  {isAdmin ? (
                    <>
                      <TextField label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
                      <TextField label="Quantity in stock" value={stock} onChangeText={setStock} keyboardType="number-pad" />
                      <Button label="Save changes" loading={saving} onPress={() => save(m)} />
                    </>
                  ) : null}
                  {isPatient ? (
                    requesting ? (
                      <>
                        <TextField label="Quantity" value={requestQty} onChangeText={setRequestQty} keyboardType="number-pad" />
                        <TextField
                          label="Note for the clinic (optional)"
                          value={requestNote}
                          onChangeText={setRequestNote}
                          multiline
                          maxLength={300}
                          placeholder="Why do you need it?"
                        />
                        <Button label="Send request" loading={sending} onPress={() => sendRequest(m)} />
                        <Button label="Back" variant="secondary" onPress={() => setRequesting(false)} />
                      </>
                    ) : (
                      <Button
                        label={m.quantityInStock > 0 ? 'Request this medication' : 'Out of stock'}
                        disabled={m.quantityInStock <= 0}
                        onPress={() => setRequesting(true)}
                      />
                    )
                  ) : null}
                </View>
              ) : null}
            </ThemedView>
          );
        })
      )}
    </Screen>
  );
}

// Keep the medicine list layout styles together.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  headerText: { flexShrink: 1, gap: Spacing.half },
  details: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.two },
  rowButton: { flex: 1 },
  field: { gap: Spacing.half },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.75 },
});
