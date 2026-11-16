import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { RefillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type MedicationRequest } from '@/lib/api';
import { confirm, notify, personName } from '@/lib/format';

/* *******************************************************
    Medication Requests (outside of a prescription) Screen
   ******************************************************* */

// Display one labeled detail.
function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText>{value}</ThemedText>
    </View>
  );
}

export default function MedicationRequestsScreen() {
  const router = useRouter();
  // Patients see their own requests; staff and administrators review them.
  const { user } = useAuth();
  const [requests, setRequests] = useState<MedicationRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Track which request action is running, and which request is being denied with a note.
  const [busy, setBusy] = useState<string | null>(null);
  const [denyingId, setDenyingId] = useState<string | null>(null);
  const [denyNote, setDenyNote] = useState('');

  // Load the requests this account can see.
  const load = useCallback(async () => {
    try {
      setError(null);
      setRequests((await api.medicationRequests()).medicationRequests);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Reload whenever this screen is shown.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!user) return null;
  const isPatient = user.role === 'patient';

  // Update one request in the list after an action.
  function replace(updated: MedicationRequest) {
    setRequests((current) => current?.map((r) => (r.id === updated.id ? updated : r)) ?? null);
  }

  // Approve, deny or cancel a request.
  async function resolve(request: MedicationRequest, status: 'approved' | 'denied' | 'cancelled', responseNote = '') {
    if (status === 'cancelled' && !(await confirm('Cancel request?', 'The clinic will no longer see this request.', 'Cancel request'))) {
      return;
    }
    setBusy(`${request.id}-${status}`);
    try {
      const { medicationRequest } = await api.resolveMedicationRequest(request.id, status, responseNote);
      replace(medicationRequest);
      setDenyingId(null);
      setDenyNote('');
      if (status === 'approved') {
        notify('Request approved', 'A new prescription was created. Review and approve it so the patient can pay and pick it up.');
      }
    } catch (err) {
      notify("That didn't work", errorMessage(err));
      load();
    } finally {
      setBusy(null);
    }
  }

  // Render one request with the actions that fit the signed-in role.
  function renderRequest(request: MedicationRequest) {
    const waiting = request.status === 'pending';
    return (
      <ThemedView key={request.id} type="backgroundElement" style={styles.card}>
        <View style={styles.header}>
          <ThemedText type="smallBold">{new Date(request.createdAt).toLocaleDateString()}</ThemedText>
          <RefillBadge status={request.status} />
        </View>
        {!isPatient ? <Field label="Patient" value={personName(request.patient)} /> : null}
        <Field label="Medication" value={`${request.medicine?.medicineName ?? 'Unknown'} × ${request.quantity}`} />
        {!isPatient && request.medicine ? (
          <Field label="In stock" value={String(request.medicine.quantityInStock)} />
        ) : null}
        {request.note ? <Field label={isPatient ? 'Your note' : 'Patient note'} value={request.note} /> : null}
        {request.responseNote ? <Field label="Clinic response" value={request.responseNote} /> : null}

        {!isPatient && waiting ? (
          denyingId === request.id ? (
            <>
              <TextField
                label="Reason for denying (optional)"
                value={denyNote}
                onChangeText={setDenyNote}
                multiline
                maxLength={300}
                placeholder="The patient will see this"
              />
              <Button
                label="Confirm deny"
                variant="danger"
                loading={busy === `${request.id}-denied`}
                onPress={() => resolve(request, 'denied', denyNote.trim())}
              />
              <Button label="Back" variant="secondary" onPress={() => setDenyingId(null)} />
            </>
          ) : (
            <>
              <Button
                label="Approve request"
                loading={busy === `${request.id}-approved`}
                onPress={() => resolve(request, 'approved')}
              />
              <Button
                label="Deny"
                variant="secondary"
                onPress={() => {
                  setDenyNote('');
                  setDenyingId(request.id);
                }}
              />
            </>
          )
        ) : null}

        {isPatient && waiting ? (
          <Button
            label="Cancel request"
            variant="danger"
            loading={busy === `${request.id}-cancelled`}
            onPress={() => resolve(request, 'cancelled')}
          />
        ) : null}

        {request.status === 'approved' && request.newPrescriptionId ? (
          <Button
            label="View new prescription"
            variant="secondary"
            onPress={() => router.push({ pathname: '/prescription/[id]', params: { id: request.newPrescriptionId! } })}
          />
        ) : null}
      </ThemedView>
    );
  }

  const waitingRequests = (requests ?? []).filter((r) => r.status === 'pending');
  const history = (requests ?? []).filter((r) => r.status !== 'pending');

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">Medication requests</ThemedText>
      {isPatient ? (
        <>
          <ThemedText themeColor="textSecondary">
            Need a medicine that is not on one of your prescriptions? Open it in the catalogue and choose Request this medication.
          </ThemedText>
          <Button label="Browse medicines" onPress={() => router.push('/medicines')} />
        </>
      ) : null}

      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : requests === null ? (
        <View style={styles.message}>
          <ThemedText themeColor="textSecondary">Loading requests…</ThemedText>
        </View>
      ) : requests.length === 0 ? (
        <View style={styles.message}>
          <ThemedText type="smallBold">No medication requests</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {isPatient ? 'Requests you send to your clinic will appear here.' : 'Patient medication requests will appear here.'}
          </ThemedText>
        </View>
      ) : (
        <>
          <ThemedText type="smallBold">{isPatient ? 'Waiting for the clinic' : 'Waiting for review'}</ThemedText>
          {waitingRequests.length ? (
            waitingRequests.map(renderRequest)
          ) : (
            <ThemedText themeColor="textSecondary">Nothing is waiting.</ThemedText>
          )}
          {history.length ? (
            <>
              <ThemedText type="smallBold">History</ThemedText>
              {history.map(renderRequest)}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

// Keep the medication request layout styles together.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  field: { gap: Spacing.half },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  centered: { textAlign: 'center' },
});
