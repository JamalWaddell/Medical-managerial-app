import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type Appointment, type MedicalRecord } from '@/lib/api';
import { formatLongDate, formatTime, notify } from '@/lib/format';

/* **********************************************
    Medical Records Screen/Patient Records
   ********************************************** */

export default function MedicalRecordsScreen() {
  // Read the optional appointment ID used when creating a record after completion.
  const { appointmentId } = useLocalSearchParams<{ appointmentId?: string }>();
  // Access navigation, signed-in user details, and screen dimensions.
  const router = useRouter();
  const { user } = useAuth();
  const { height } = useWindowDimensions();
  // Store records, staff patient choices, and the selected appointment or patient.
  const [records, setRecords] = useState<MedicalRecord[] | null>(null);
  const [patients, setPatients] = useState<Appointment['patient'][] | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Appointment['patient'] | null>(null);
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [history, setHistory] = useState<MedicalRecord[]>([]);
  // Hold editable record fields and the current request states.
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [treatment, setTreatment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadingAppointment, setLoadingAppointment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Load the staff patient list or the signed-in patient's medical records.
  const load = useCallback(async () => {
    if (!user || appointmentId) return;
    try {
      setError(null);
      if (user.role === 'staff' || user.role === 'admin') {
        const { appointments } = await api.appointments();
        const patientById = new Map<string, Appointment['patient']>();
        for (const appointment of appointments) {
          if (appointment.status === 'completed') {
            patientById.set(appointment.patient.id, appointment.patient);
          }
        }
        setPatients(Array.from(patientById.values()).sort((a, b) =>
          `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`),
        ));
        setRecords(null);
      } else {
        setRecords((await api.medicalRecords(user.role === 'patient' ? user.id : undefined)).medicalRecords);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, [appointmentId, user]);

  // Refresh the list and return staff to the patient list when this screen opens.
  useFocusEffect(
    useCallback(() => {
      if (!appointmentId) {
        setSelectedPatient(null);
        setRecords(null);
        load();
      }
    }, [appointmentId, load]),
  );

  // Load appointment details and prior records when creating a new record.
  useEffect(() => {
    const requestedAppointmentId = appointmentId ?? '';
    if (!requestedAppointmentId) {
      setAppointment(null);
      return;
    }

    let active = true;
    setLoadingAppointment(true);
    setError(null);

    async function loadAppointment() {
      try {
        const { appointment: recordAppointment } = await api.appointment(requestedAppointmentId);
        if (recordAppointment.status !== 'completed') {
          throw new Error('Complete the appointment before creating its medical record.');
        }
        const { medicalRecords } = await api.medicalRecords(recordAppointment.patient.id);
        if (active) {
          setAppointment(recordAppointment);
          setHistory(medicalRecords);
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoadingAppointment(false);
      }
    }

    loadAppointment();
    return () => {
      active = false;
    };
  }, [appointmentId]);

  // Validate and save the new record for the completed appointment.
  async function saveRecord() {
    if (!appointment) return;
    if (!symptoms.trim() || !treatment.trim()) {
      setError('Enter the symptoms and treatment before saving.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.createMedicalRecord({
        patientId: appointment.patient.id,
        appointmentId: appointment.id,
        symptoms: symptoms.trim(),
        notes: notes.trim(),
        treatment: treatment.trim(),
      });
      notify('Medical record saved');
      router.replace('/medicalRecords');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // Load records after staff select a patient from their list.
  async function showPatientRecords(patient: Appointment['patient']) {
    setSelectedPatient(patient);
    setRecords(null);
    setError(null);
    try {
      setRecords((await api.medicalRecords(patient.id)).medicalRecords);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  // Refresh the currently selected patient or reload the default list.
  function refreshCurrentView() {
    setRefreshing(true);
    if ((user?.role === 'staff' || user?.role === 'admin') && selectedPatient) {
      showPatientRecords(selectedPatient);
    } else {
      load();
    }
  }

  // Render the appointment-linked record creation form when requested.
  if (appointmentId) {
    if (loadingAppointment) {
      return (
        <Screen>
          <ThemedText themeColor="textSecondary">Loading appointment…</ThemedText>
        </Screen>
      );
    }

    if (error && !appointment) {
      return (
        <Screen>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Go back" variant="secondary" onPress={() => router.back()} />
        </Screen>
      );
    }

    if (!appointment) return null;

    return (
      <Screen>
        <ThemedText type="subtitle">New Medical Record</ThemedText>
        <ThemedText themeColor="textSecondary">This form is not saved until you tap Save.</ThemedText>

        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Appointment details</ThemedText>
          <Field label="Patient" value={`${appointment.patient.firstName} ${appointment.patient.lastName}`} />
          <Field label="Date of birth" value={new Date(appointment.patient.dateOfBirth).toLocaleDateString()} />
          <Field label="Email" value={appointment.patient.emailAddress} />
          <Field
            label="Clinician"
            value={`${appointment.staff.staffRole === 'doctor' ? 'Dr. ' : ''}${appointment.staff.firstName} ${appointment.staff.lastName}`}
          />
          <Field label="Appointment" value={`${formatLongDate(appointment.date)} at ${formatTime(appointment.time)}`} />
          <Field label="Reason for visit" value={appointment.reason} />
        </ThemedView>

        <View style={styles.form}>
          <TextField label="Symptoms" value={symptoms} onChangeText={setSymptoms} multiline placeholder="Record the patient's symptoms" />
          <TextField label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Additional clinical notes (optional)" />
          <TextField label="Treatment" value={treatment} onChangeText={setTreatment} multiline placeholder="Treatment or care plan" />
        </View>

        {error ? <ThemedText themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
        <Button label="Save medical record" loading={saving} onPress={saveRecord} />

        <View style={styles.history}>
          <ThemedText type="smallBold">Previous medical records</ThemedText>
          {history.length ? (
            history.map((record) => (
              <ThemedView key={record.id ?? record._id ?? record.dateRecorded} type="backgroundElement" style={styles.card}>
                <ThemedText type="smallBold">{new Date(record.dateRecorded).toLocaleDateString()}</ThemedText>
                <Field label="Symptoms" value={record.symptoms} />
                <Field label="Treatment" value={record.treatment} />
                {record.notes ? <Field label="Notes" value={record.notes} /> : null}
              </ThemedView>
            ))
          ) : (
            <ThemedText themeColor="textSecondary">No previous records found.</ThemedText>
          )}
        </View>
      </Screen>
    );
  }

  // Show staff the patient list before any patient's records are selected.
  if ((user?.role === 'staff' || user?.role === 'admin') && !selectedPatient) {
    return (
      <Screen
        refreshing={refreshing}
        onRefresh={refreshCurrentView}>
        <ThemedText type="subtitle">Patients</ThemedText>
        {error ? (
          <View style={styles.message}>
            <ThemedText themeColor="danger">{error}</ThemedText>
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => selectedPatient ? showPatientRecords(selectedPatient) : load()}
            />
          </View>
        ) : patients === null ? (
          <View style={styles.message}>
            <ThemedText themeColor="textSecondary">Loading patients…</ThemedText>
          </View>
        ) : patients.length === 0 ? (
          <View style={[styles.empty, { minHeight: Math.max(280, height - 320) }]}>
            <ThemedText type="smallBold">No patients yet</ThemedText>
            <ThemedText themeColor="textSecondary">Patients with completed appointments will appear here.</ThemedText>
          </View>
        ) : (
          <View style={styles.list}>
            {patients.map((patient) => (
              <Pressable
                key={patient.id}
                accessibilityRole="button"
                accessibilityLabel={`View medical records for ${patient.firstName} ${patient.lastName}`}
                onPress={() => showPatientRecords(patient)}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedView type="backgroundElement" style={styles.patientCard}>
                  <ThemedText type="smallBold">{patient.firstName} {patient.lastName}</ThemedText>
                </ThemedView>
              </Pressable>
            ))}
          </View>
        )}
      </Screen>
    );
  }

  // Render patient records, with a back action for staff patient details.
  return (
    <Screen
      refreshing={refreshing}
      onRefresh={refreshCurrentView}>
      {selectedPatient ? (
        <>
          <Button
            label="Back to patients"
            variant="secondary"
            onPress={() => {
              setSelectedPatient(null);
              setRecords(null);
              load();
            }}
          />
          <ThemedText type="subtitle">{selectedPatient.firstName} {selectedPatient.lastName}</ThemedText>
          <ThemedText themeColor="textSecondary">Medical Records</ThemedText>
        </>
      ) : (
        <ThemedText type="subtitle">Medical Records</ThemedText>
      )}

      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : records === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading medical records…</ThemedText>
        </View>
      ) : records.length === 0 ? (
        <View style={[styles.empty, { minHeight: Math.max(280, height - 320) }]}>
          <ThemedText type="smallBold">No medical records yet</ThemedText>
        </View>
      ) : (
        <View style={styles.list}>
          {records.map((record) => (
            <ThemedView key={record.id ?? record._id} type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">
                {new Date(record.dateRecorded).toLocaleDateString()}
              </ThemedText>
              {user?.role !== 'patient' ? (
                <Field label="Patient" value={`${record.patient?.firstName ?? ''} ${record.patient?.lastName ?? ''}`.trim()} />
              ) : null}
              <Field
                label="Recorded by"
                value={`${record.staff?.staffRole === 'doctor' ? 'Dr. ' : ''}${record.staff?.firstName ?? ''} ${record.staff?.lastName ?? ''}`.trim()}
              />
              <Field label="Symptoms" value={record.symptoms} />
              <Field label="Treatment" value={record.treatment} />
              {record.notes ? <Field label="Notes" value={record.notes} /> : null}
            </ThemedView>
          ))}
        </View>
      )}
    </Screen>
  );
}

// Render a consistently styled label and value in record details.
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
      <ThemedText>{value || 'Not provided'}</ThemedText>
    </View>
  );
}

// Keep medical-record forms, patient lists, and detail cards consistently spaced.
const styles = StyleSheet.create({
  message: { minHeight: 240, justifyContent: 'center', alignItems: 'center', gap: Spacing.three },
  empty: { minHeight: 360, justifyContent: 'center', alignItems: 'center' },
  list: { gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  patientCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  pressed: { opacity: 0.75 },
  field: { gap: Spacing.half },
  form: { gap: Spacing.three },
  history: { gap: Spacing.two },
});
