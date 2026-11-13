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
import { api, errorMessage, type RefillRequest } from '@/lib/api';
import { confirm, notify, personName } from '@/lib/format';

/* *******************************************
        Refill Requests Screen
   ******************************************* */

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

// Displays refill requests and role-specific review actions.
export default function PrescriptionRequestsScreen() {
  const router = useRouter();
  // Patients see their own requests; staff and administrators review them.
  const { user } = useAuth();
  const [requests, setRequests] = useState<RefillRequest[] | null>(null);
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
      setRequests((await api.refillRequests()).refillRequests);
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
  function replace(updated: RefillRequest) {
    setRequests((current) => current?.map((r) => (r.id === updated.id ? updated : r)) ?? null);
  }

  // Approve, deny or cancel a request.
  async function resolve(request: RefillRequest, status: 'approved' | 'denied' | 'cancelled', responseNote = '') {
    if (status === 'cancelled' && !(await confirm('Cancel refill request?', 'The clinic will no longer see this request.', 'Cancel request'))) {
      return;
    }
    setBusy(`${request.id}-${status}`);
    try {
      const { refillRequest } = await api.resolveRefill(request.id, status, responseNote);
      replace(refillRequest);
      setDenyingId(null);
      setDenyNote('');
      if (status === 'approved') {
        notify('Refill approved', 'A new prescription was created. Review and approve it so the patient can pay and pick it up.');
      }
    } catch (err) {
      notify("That didn't work", errorMessage(err));
      load();
    } finally {
      setBusy(null);
    }
  }

  // Render one refill request with the actions that fit the signed-in role.
  function renderRequest(request: RefillRequest) {
    const p = request.prescription;
    const waiting = request.status === 'pending';
    return (
      <ThemedView key={request.id} type="backgroundElement" style={styles.card}>
        <View style={styles.header}>
          <ThemedText type="smallBold">{new Date(request.createdAt).toLocaleDateString()}</ThemedText>
          <RefillBadge status={request.status} />
        </View>
        {isPatient ? (
          <Field label="Prescribed by" value={personName(p?.staff)} />
        ) : (
          <Field label="Patient" value={personName(p?.patient)} />
        )}
        <Field
          label="Medicines"
          value={p?.details.map((item) => `${item.medicine?.medicineName ?? 'Unknown'} × ${item.quantity}`).join(', ') || 'None'}
        />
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
                label="Approve refill"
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
      <ThemedText type="subtitle">Refill requests</ThemedText>
      {isPatient ? <Button label="Request a refill" onPress={() => router.push('/prescriptionRefill')} /> : null}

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
          <ThemedText type="smallBold">No refill requests</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {isPatient ? 'Requests you send to your clinic will appear here.' : 'Patient refill requests will appear here.'}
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

// Keep the refill request layout styles together.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  field: { gap: Spacing.half },
  message: { minHeight: 200, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  centered: { textAlign: 'center' },
});
