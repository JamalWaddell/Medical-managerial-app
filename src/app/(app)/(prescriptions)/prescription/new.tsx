import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MedicinePicker } from '@/components/medication/medicine-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import {
  api,
  errorMessage,
  type Medicine,
  type PatientSummary,
  type PrescriptionItemInput,
} from '@/lib/api';
import { formatLongDate, formatMoney, notify } from '@/lib/format';

/* *******************************************
          New Prescription Screen
   ******************************************* */

type DraftItem = { input: PrescriptionItemInput; medicine: Medicine };

// Lets medical staff create a prescription for a selected patient.
export default function NewPrescriptionScreen() {
  const router = useRouter();
  // Only staff can write prescriptions.
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  // Step 1: find and choose the patient.
  const [search, setSearch] = useState('');
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  // Step 2: build the list of medicines. Nothing is saved until "Create prescription".
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search patients as the staff member types, waiting a moment between keystrokes.
  useEffect(() => {
    if (!isStaff || patient) return;
    let active = true;
    const timer = setTimeout(
      () => {
        api
          .patients(search.trim() || undefined)
          .then((res) => {
            if (!active) return;
            setPatients(res.patients);
            setError(null);
          })
          .catch((err) => {
            if (active) setError(errorMessage(err));
          });
      },
      search ? 300 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isStaff, patient, search]);

  // Load the medicine list once.
  useEffect(() => {
    if (!isStaff) return;
    api
      .medicines()
      .then((res) => setMedicines(res.medicines))
      .catch((err) => setError(errorMessage(err)));
  }, [isStaff]);

  if (!isStaff) {
    return (
      <Screen>
        <ThemedText themeColor="textSecondary">Only doctors and nurses can write prescriptions.</ThemedText>
      </Screen>
    );
  }

  const total = items.reduce((sum, { input, medicine }) => sum + medicine.price * input.quantity, 0);

  // Save the prescription with all chosen medicines, then open it.
  async function create() {
    if (!patient) return;
    if (items.length === 0) {
      setError('Add at least one medicine.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { prescription } = await api.createPrescription({
        patientId: patient.id,
        details: items.map((item) => item.input),
      });
      notify('Prescription created', 'Review it, then approve it so the patient can pay and pick it up.');
      router.replace({ pathname: '/prescription/[id]', params: { id: prescription.id } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // Step 1: choose a patient.
  if (!patient) {
    return (
      <Screen>
        <ThemedText type="subtitle">Choose a patient</ThemedText>
        <TextField
          label="Search by name"
          value={search}
          onChangeText={setSearch}
          placeholder="First or last name"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {error ? (
          <ThemedText themeColor="danger" accessibilityRole="alert">
            {error}
          </ThemedText>
        ) : patients === null ? (
          <ThemedText themeColor="textSecondary">Loading patients…</ThemedText>
        ) : patients.length === 0 ? (
          <ThemedText themeColor="textSecondary">No patients found.</ThemedText>
        ) : (
          <View style={styles.list}>
            {patients.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Prescribe for ${p.firstName} ${p.lastName}`}
                onPress={() => setPatient(p)}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedView type="backgroundElement" style={styles.card}>
                  <ThemedText type="smallBold">
                    {p.firstName} {p.lastName}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Born {formatLongDate(p.dateOfBirth)}
                  </ThemedText>
                </ThemedView>
              </Pressable>
            ))}
          </View>
        )}
      </Screen>
    );
  }

  // Step 2: add medicines for the chosen patient.
  return (
    <Screen>
      <ThemedText type="subtitle">New prescription</ThemedText>
      <ThemedText themeColor="textSecondary">This is not saved until you tap Create prescription.</ThemedText>

      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="small" themeColor="textSecondary">
          Patient
        </ThemedText>
        <ThemedText type="smallBold">
          {patient.firstName} {patient.lastName}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Born {formatLongDate(patient.dateOfBirth)}
        </ThemedText>
        <Button
          label="Change patient"
          variant="secondary"
          disabled={saving}
          onPress={() => {
            setPatient(null);
            setItems([]);
            setPicking(false);
          }}
        />
      </ThemedView>

      <ThemedText type="smallBold">Medicines</ThemedText>
      {items.length === 0 ? <ThemedText themeColor="textSecondary">No medicines added yet.</ThemedText> : null}
      {items.map(({ input, medicine }) => (
        <ThemedView key={input.medicineId} type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">
            {medicine.medicineName} × {input.quantity}
          </ThemedText>
          <ThemedText type="small">{input.dosage}</ThemedText>
          {input.details ? (
            <ThemedText type="small" themeColor="textSecondary">
              {input.details}
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            {formatMoney(medicine.price * input.quantity)}
          </ThemedText>
          <Button
            label="Remove"
            variant="danger"
            disabled={saving}
            onPress={() => setItems((current) => current.filter((item) => item.input.medicineId !== input.medicineId))}
          />
        </ThemedView>
      ))}

      {picking ? (
        <MedicinePicker
          medicines={medicines}
          excludeIds={items.map((item) => item.input.medicineId)}
          onSubmit={(input, medicine) => {
            setItems((current) => [...current, { input, medicine }]);
            setPicking(false);
            setError(null);
          }}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <Button label="Add medicine" variant="secondary" disabled={saving} onPress={() => setPicking(true)} />
      )}

      <View style={styles.totalRow}>
        <ThemedText type="smallBold">Total</ThemedText>
        <ThemedText type="smallBold">{formatMoney(total)}</ThemedText>
      </View>

      {error ? (
        <ThemedText themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
      <Button label="Create prescription" loading={saving} onPress={create} />
    </Screen>
  );
}

// Keep the new prescription layout styles together.
const styles = StyleSheet.create({
  list: { gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  pressed: { opacity: 0.75 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
