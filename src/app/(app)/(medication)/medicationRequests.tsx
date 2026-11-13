import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { api, errorMessage, type MedicationRequest } from '@/lib/api';
import { formatMoney, notify } from '@/lib/format';

// Displays medication requests and role-specific review actions.
export default function MedicationRequestsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [requests, setRequests] = useState<MedicationRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [denyingId, setDenyingId] = useState<string | null>(null);
  const [responseNote, setResponseNote] = useState('');

  // Loads medication requests for the signed-in user.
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

  // Refreshes requests whenever this screen regains focus.
  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  if (!user) return null;
  const isPatient = user.role === 'patient';

  // Approves or denies a request and refreshes after failure.
  async function resolve(request: MedicationRequest, status: 'approved' | 'denied') {
    setBusy(`${request.id}-${status}`);
    try {
      const { medicationRequest } = await api.resolveMedicationRequest(
        request.id,
        status,
        status === 'denied' ? responseNote.trim() : '',
      );
      setRequests((current) => current?.map((item) => item.id === request.id ? medicationRequest : item) ?? null);
      setDenyingId(null);
      setResponseNote('');
      if (medicationRequest.prescriptionId) {
        notify('Request approved', 'A new prescription has been created for the patient.');
      }
    } catch (err) {
      notify("That didn't work", errorMessage(err));
      await load();
    } finally {
      setBusy(null);
    }
  }

  const pending = (requests ?? []).filter((request) => request.status === 'pending');
  const history = (requests ?? []).filter((request) => request.status !== 'pending');

  // Renders one medication request with actions for the current role.
  function renderRequest(request: MedicationRequest) {
    const pendingRequest = request.status === 'pending';
    const statusTone = request.status === 'approved' ? 'success' : request.status === 'denied' ? 'danger' : 'warning';
    return (
      <ThemedView key={request.id} type="backgroundElement" style={styles.card}>
        <View style={styles.header}>
          <ThemedText type="smallBold">{new Date(request.createdAt).toLocaleDateString()}</ThemedText>
          <PillBadge label={request.status[0].toUpperCase() + request.status.slice(1)} tone={statusTone} />
        </View>
        {isPatient ? null : (
          <ThemedText>
            Patient: {request.patient ? `${request.patient.firstName} ${request.patient.lastName}` : 'Patient'}
          </ThemedText>
        )}
        <ThemedText type="smallBold">{request.medicine?.medicineName ?? 'Medicine unavailable'} × {request.quantity}</ThemedText>
        {request.medicine ? (
          <ThemedText type="small" themeColor="textSecondary">
            {formatMoney(request.medicine.price)} each · {request.medicine.quantityInStock} currently in stock
          </ThemedText>
        ) : null}
        {request.note ? (
          <ThemedText type="small" themeColor="textSecondary">{isPatient ? 'Your note: ' : 'Patient note: '}{request.note}</ThemedText>
        ) : null}
        {request.responseNote ? (
          <ThemedText type="small" themeColor="textSecondary">Clinic response: {request.responseNote}</ThemedText>
        ) : null}

        {!isPatient && pendingRequest ? (
          denyingId === request.id ? (
            <>
              <TextField
                label="Reason for denying (optional)"
                value={responseNote}
                onChangeText={setResponseNote}
                multiline
                maxLength={300}
                placeholder="The patient will see this"
              />
              <Button
                label="Confirm denial"
                variant="danger"
                loading={busy === `${request.id}-denied`}
                onPress={() => resolve(request, 'denied')}
              />
              <Button label="Back" variant="secondary" onPress={() => setDenyingId(null)} />
            </>
          ) : (
            <>
              <Button
                label="Approve and create prescription"
                loading={busy === `${request.id}-approved`}
                onPress={() => resolve(request, 'approved')}
              />
              <Button
                label="Deny request"
                variant="secondary"
                onPress={() => {
                  setResponseNote('');
                  setDenyingId(request.id);
                }}
              />
            </>
          )
        ) : null}
        {request.prescriptionId ? (
          <Button
            label={isPatient ? 'View prescription' : 'Review prescription'}
            variant="secondary"
            onPress={() => router.push({ pathname: '/prescription/[id]', params: { id: request.prescriptionId! } })}
          />
        ) : null}
      </ThemedView>
    );
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText type="subtitle">Medication requests</ThemedText>
      {isPatient ? <Button label="Request medication" onPress={() => router.push('/medicationRequest')} /> : null}
      {error ? (
        <View style={styles.message}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : requests === null ? (
        <View style={styles.message}><ThemedText themeColor="textSecondary">Loading requests…</ThemedText></View>
      ) : requests.length === 0 ? (
        <View style={styles.message}>
          <ThemedText type="smallBold">No medication requests</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {isPatient ? 'Requests you send to the clinic will appear here.' : 'Patient medication requests will appear here.'}
          </ThemedText>
        </View>
      ) : (
        <>
          <ThemedText type="smallBold">{isPatient ? 'Waiting for the clinic' : 'Waiting for review'}</ThemedText>
          {pending.length ? pending.map(renderRequest) : <ThemedText themeColor="textSecondary">Nothing is waiting.</ThemedText>}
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

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  centered: { textAlign: 'center' },
});
