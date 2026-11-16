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
    Medicine Catalogue (everyone) and Inventory (medical staff)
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

// Shows the medicine catalogue and role-specific stock management controls.
export default function MedicinesScreen({ tabs = false }: { tabs?: boolean }) {
  // Medical staff can edit stock; administrators can also edit prices.
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isPatient = user?.role === 'patient';
  const canManageStock = isAdmin || user?.role === 'staff';
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Only one medicine is expanded at a time so its editable fields stay focused.
  const [openId, setOpenId] = useState<string | null>(null);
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
  }

  // Add or remove stock by the typed amount (medical staff and administrators).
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

  // Validate and save a medicine's stock, plus its price for administrators.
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
      <ThemedText type="subtitle">{canManageStock ? 'Medicine inventory' : 'Medicines'}</ThemedText>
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
                ) : canManageStock ? (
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
                  {canManageStock ? (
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
                      {isAdmin ? <TextField label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" /> : null}
                      <TextField label="Quantity in stock" value={stock} onChangeText={setStock} keyboardType="number-pad" />
                      <Button label="Save changes" loading={saving} onPress={() => save(m)} />
                    </>
                  ) : null}
                  {isPatient ? (
                    <Button
                      label={m.quantityInStock > 0 ? 'Request this medication' : 'Out of stock'}
                      disabled={m.quantityInStock <= 0}
                      onPress={() => router.push('/medicationRequest')}
                    />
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
