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

type PatientVisit = {
  patient: Appointment['patient'];
  date: string;
  time: string;
};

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
  const [patients, setPatients] = useState<PatientVisit[] | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Appointment['patient'] | null>(null);
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [history, setHistory] = useState<MedicalRecord[]>([]);
  // Hold editable record fields and the current request states.
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [treatment, setTreatment] = useState('');
  const [medications, setMedications] = useState<string[]>([]);
  const [medicationDraft, setMedicationDraft] = useState('');
  const [addingMedication, setAddingMedication] = useState(false);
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
        const patientById = new Map<string, PatientVisit>();
        for (const appointment of appointments) {
          if (appointment.status !== 'completed') continue;
          const currentVisit = patientById.get(appointment.patient.id);
          const visitKey = `${appointment.date}T${appointment.time}`;
          const currentVisitKey = currentVisit ? `${currentVisit.date}T${currentVisit.time}` : '';
          if (!currentVisit || visitKey > currentVisitKey) {
            patientById.set(appointment.patient.id, {
              patient: appointment.patient,
              date: appointment.date,
              time: appointment.time,
            });
          }
        }
        setPatients(Array.from(patientById.values()).sort((a, b) =>
          `${a.patient.lastName} ${a.patient.firstName}`.localeCompare(`${b.patient.lastName} ${b.patient.firstName}`),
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
        medications,
      });
      notify('Medical record saved');
      router.replace('/medicalRecords');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function addMedication() {
    const medication = medicationDraft.trim();
    if (!medication) {
      setError('Enter a medication name to add it to the record.');
      return;
    }
    if (medications.some((item) => item.toLocaleLowerCase() === medication.toLocaleLowerCase())) {
      setError('That medication is already on this record.');
      return;
    }
    setMedications((current) => [...current, medication]);
    setMedicationDraft('');
    setAddingMedication(false);
    setError(null);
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
        <ThemedText themeColor="textSecondary">Review the visit details and complete each section. Nothing is saved until you tap Save.</ThemedText>

        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Visit information</ThemedText>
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

        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Clinical record</ThemedText>
          <TextField label="Symptoms" value={symptoms} onChangeText={setSymptoms} multiline placeholder="Record the patient's symptoms" />
          <TextField label="Clinical notes" value={notes} onChangeText={setNotes} multiline placeholder="Additional clinical notes (optional)" />
          <TextField label="Treatment and care plan" value={treatment} onChangeText={setTreatment} multiline placeholder="Record the treatment or care plan" />
        </ThemedView>

        {user?.staffRole === 'doctor' ? (
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">Medication notes for prescriber</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Add medication names for the separate prescriber to review. These notes are not a prescription.
            </ThemedText>
            {medications.length ? (
              <View style={styles.medicationList}>
                {medications.map((medication, index) => (
                  <View key={`${medication}-${index}`} style={styles.medicationRow}>
                    <ThemedText style={styles.medicationName}>{medication}</ThemedText>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${medication}`}
                      onPress={() => setMedications((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      hitSlop={8}>
                      <ThemedText themeColor="danger" type="smallBold">Remove</ThemedText>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">No medication notes added.</ThemedText>
            )}
            {addingMedication ? (
              <View style={styles.medicationEntry}>
                <TextField
                  label="Medication name"
                  value={medicationDraft}
                  onChangeText={setMedicationDraft}
                  placeholder="Enter the medication for the prescriber"
                  maxLength={120}
                  autoCapitalize="words"
                />
                <View style={styles.actions}>
                  <Button label="Add medication note" variant="secondary" onPress={addMedication} />
                  <Button
                    label="Cancel"
                    variant="secondary"
                    onPress={() => {
                      setMedicationDraft('');
                      setAddingMedication(false);
                    }}
                  />
                </View>
              </View>
            ) : (
              <Button label="Add medication to record" variant="secondary" onPress={() => setAddingMedication(true)} />
            )}
          </ThemedView>
        ) : null}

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
                {record.medications?.length ? (
                  <Field label="Medication notes for prescriber (not prescriptions)" value={record.medications.join(', ')} />
                ) : null}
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
                key={patient.patient.id}
                accessibilityRole="button"
                accessibilityLabel={`View medical records for ${patient.patient.firstName} ${patient.patient.lastName}, last visit ${formatLongDate(patient.date)} at ${formatTime(patient.time)}`}
                onPress={() => showPatientRecords(patient.patient)}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedView type="backgroundElement" style={styles.patientCard}>
                  <ThemedText type="smallBold">{patient.patient.firstName} {patient.patient.lastName}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Last visit: {formatLongDate(patient.date)} at {formatTime(patient.time)}
                  </ThemedText>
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
              <View style={styles.recordHeader}>
                <ThemedText type="smallBold">Medical record</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Recorded {new Date(record.dateRecorded).toLocaleDateString()}
                </ThemedText>
              </View>
              {user?.role !== 'patient' ? (
                <Field label="Patient" value={`${record.patient?.firstName ?? ''} ${record.patient?.lastName ?? ''}`.trim()} />
              ) : null}
              <ThemedView type="background" style={styles.recordSection}>
                <ThemedText type="smallBold">Visit information</ThemedText>
                {record.appointment?.date ? (
                  <Field
                    label="Appointment"
                    value={`${formatLongDate(record.appointment.date)}${record.appointment.time ? ` at ${formatTime(record.appointment.time)}` : ''}`}
                  />
                ) : null}
                {record.appointment?.reason ? <Field label="Reason for visit" value={record.appointment.reason} /> : null}
                <Field
                  label="Clinician"
                  value={`${record.staff?.staffRole === 'doctor' ? 'Dr. ' : ''}${record.staff?.firstName ?? ''} ${record.staff?.lastName ?? ''}`.trim()}
                />
              </ThemedView>
              <ThemedView type="background" style={styles.recordSection}>
                <ThemedText type="smallBold">Clinical record</ThemedText>
                <Field label="Symptoms" value={record.symptoms} />
                {record.notes ? <Field label="Clinical notes" value={record.notes} /> : null}
                <Field label="Treatment and care plan" value={record.treatment} />
              </ThemedView>
              {record.medications?.length ? (
                <ThemedView type="background" style={styles.recordSection}>
                  <ThemedText type="smallBold">Medication notes for prescriber</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">These notes are not prescriptions.</ThemedText>
                  {record.medications.map((medication, index) => (
                    <ThemedText key={`${record.id ?? record._id}-medication-${index}`}>- {medication}</ThemedText>
                  ))}
                </ThemedView>
              ) : null}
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
  recordHeader: { gap: Spacing.one, paddingBottom: Spacing.one },
  recordSection: { padding: Spacing.three, borderRadius: Spacing.two, gap: Spacing.two },
  patientCard: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  pressed: { opacity: 0.75 },
  field: { gap: Spacing.half },
  form: { gap: Spacing.three },
  history: { gap: Spacing.two },
  medicationList: { gap: Spacing.two },
  medicationRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  medicationName: { flex: 1 },
  medicationEntry: { gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
