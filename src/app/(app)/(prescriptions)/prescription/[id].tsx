import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MedicinePicker } from '@/components/medication/medicine-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { PickupBadge, PillBadge } from '@/components/ui/pill-badge';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import {
  api,
  errorMessage,
  type Medicine,
  type Prescription,
  type PrescriptionItem,
  type PrescriptionItemInput,
  type Receipt,
} from '@/lib/api';
import { confirm, formatMoney, notify, personName } from '@/lib/format';

/* *******************************************
          Prescription Details Screen
   ******************************************* */

const PAYMENT_METHODS = ['Credit card', 'Debit card', 'Cash'];
const EMPTY_CARD_DETAILS = {
  cardholderName: '',
  cardNumber: '',
  expiryDate: '',
  securityCode: '',
};

function formatCardNumber(value: string) {
  return value.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiryDate(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

function isValidCardNumber(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let doubleDigit = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

function isValidExpiryDate(value: string) {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(value);
  if (!match) return false;

  const expiryMonth = (2000 + Number(match[2])) * 12 + Number(match[1]);
  const currentMonth = new Date().getFullYear() * 12 + new Date().getMonth() + 1;
  return expiryMonth >= currentMonth;
}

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

// Render details and actions for the selected prescription.
export default function PrescriptionDetailsScreen() {
  // Read the prescription ID from this dynamic route.
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // Read the signed-in user to determine available actions.
  const { user } = useAuth();
  // Store the prescription loaded from the API and any loading or request error.
  const [prescription, setPrescription] = useState<Prescription | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Track which action is currently running.
  const [busy, setBusy] = useState<string | null>(null);
  // Staff add medicines from this list; it is loaded the first time they open the picker.
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [picking, setPicking] = useState(false);
  // Patients choose how to pay, and can open their receipt once paid.
  const [method, setMethod] = useState(PAYMENT_METHODS[0]);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [cardDetails, setCardDetails] = useState(EMPTY_CARD_DETAILS);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Load the latest prescription.
  const reload = useCallback(async () => {
    try {
      setPrescription((await api.prescription(id)).prescription);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  // Reload details when returning to this screen.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  // Stop rendering actions until the prescription and user are available.
  if (!prescription || !user) {
    return (
      <Screen>
        <ThemedText themeColor={error ? 'danger' : 'textSecondary'}>{error ?? 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  const p = prescription;
  const isPatient = user.role === 'patient';
  const paid = p.payment?.paymentStatus === 'paid';
  const editable = !isPatient && p.pickupStatus === 'pending';

  // Run a prescription action, refresh the details, and report failures.
  async function run(key: string, action: () => Promise<unknown>, success?: string) {
    setBusy(key);
    try {
      await action();
      await reload();
      if (success) notify(success);
    } catch (err) {
      notify("That didn't work", errorMessage(err));
      await reload();
    } finally {
      setBusy(null);
    }
  }

  // Confirm before cancelling, then update the pickup status.
  async function changeStatus(status: 'approved' | 'picked_up' | 'cancelled') {
    if (
      status === 'cancelled' &&
      !(await confirm('Cancel prescription?', 'The patient will no longer be able to pay for or pick up this prescription.', 'Cancel prescription'))
    ) {
      return;
    }
    await run(status, () => api.setPickupStatus(p.id, status));
  }

  // Open the medicine picker, loading the medicine list the first time.
  async function openPicker() {
    try {
      if (!medicines) setMedicines((await api.medicines()).medicines);
      setPicking(true);
    } catch (err) {
      notify("Couldn't load medicines", errorMessage(err));
    }
  }

  // Add the chosen medicine to this prescription.
  async function addItem(item: PrescriptionItemInput) {
    setBusy('add');
    try {
      await api.addPrescriptionItem(p.id, item);
      setPicking(false);
      await reload();
    } catch (err) {
      notify("Couldn't add medicine", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  // Remove a medicine after confirming.
  async function removeItem(item: PrescriptionItem) {
    const name = item.medicine?.medicineName ?? 'this medicine';
    if (!(await confirm('Remove medicine?', `Remove ${name} from this prescription?`, 'Remove'))) return;
    await run(`remove-${item.id}`, () => api.removePrescriptionItem(p.id, item.id));
  }

  // Updates the quantity of a medicine on a pending prescription.
  async function changeItemQuantity(item: PrescriptionItem, quantity: number) {
    await run(`quantity-${item.id}`, () => api.updatePrescriptionItem(p.id, item.id, { quantity }));
  }

  // Create the payment for the server-calculated total, then process it.
  async function pay() {
    if (method !== 'Cash') {
      if (!cardDetails.cardholderName.trim()) {
        setPaymentError('Enter the name on the card.');
        return;
      }
      if (!isValidCardNumber(cardDetails.cardNumber)) {
        setPaymentError('Enter a valid card number.');
        return;
      }
      if (!isValidExpiryDate(cardDetails.expiryDate)) {
        setPaymentError('Enter a valid, unexpired date as MM/YY.');
        return;
      }
      if (!/^\d{3,4}$/.test(cardDetails.securityCode)) {
        setPaymentError('Enter a 3- or 4-digit security code.');
        return;
      }
    }

    setPaymentError(null);
    setBusy('pay');
    try {
      const { payment } = await api.createPayment(p.id, method);
      await api.processPayment(payment.id);
      await reload();
      notify('Payment received', 'The clinic will have your prescription ready for pickup.');
    } catch (err) {
      notify("Payment didn't go through", errorMessage(err));
      await reload();
    } finally {
      setCardDetails({ ...EMPTY_CARD_DETAILS });
      setBusy(null);
    }
  }

  // Show or hide the receipt for a paid prescription.
  async function toggleReceipt() {
    if (receipt) {
      setReceipt(null);
      return;
    }
    if (!p.payment) return;
    setBusy('receipt');
    try {
      setReceipt((await api.receipt(p.payment.id)).receipt);
    } catch (err) {
      notify("Couldn't load the receipt", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <View style={styles.title}>
        <ThemedText type="subtitle" style={styles.titleText}>
          Prescription
        </ThemedText>
        <PickupBadge status={p.pickupStatus} />
      </View>
      <ThemedText themeColor="textSecondary">{new Date(p.prescriptionDate).toLocaleDateString()}</ThemedText>

      {isPatient && p.pickupStatus === 'pending' ? (
        <ThemedView type="backgroundElement" style={styles.banner}>
          <ThemedText type="small">Waiting for the clinic to approve this prescription.</ThemedText>
        </ThemedView>
      ) : null}
      {isPatient && p.pickupStatus === 'approved' && !paid ? (
        <ThemedView type="backgroundElement" style={styles.banner}>
          <ThemedText type="smallBold">Approved</ThemedText>
          <ThemedText type="small">Pay below and the clinic will have it ready for pickup.</ThemedText>
        </ThemedView>
      ) : null}
      {isPatient && p.pickupStatus === 'approved' && paid ? (
        <ThemedView type="backgroundElement" style={styles.banner}>
          <ThemedText type="smallBold">Ready for pickup</ThemedText>
          <ThemedText type="small">Your payment was received. Collect your medicine from the clinic.</ThemedText>
        </ThemedView>
      ) : null}

      <ThemedView type="backgroundElement" style={styles.card}>
        {isPatient ? (
          <Field label="Prescribed by" value={personName(p.staff)} />
        ) : (
          <>
            <Field label="Patient" value={personName(p.patient)} />
            <Field label="Prescribed by" value={personName(p.staff)} />
          </>
        )}
        {p.refillOf ? <Field label="Type" value="Refill of an earlier prescription" /> : null}
      </ThemedView>

      <ThemedText type="smallBold">Medicines</ThemedText>
      {p.details.length === 0 ? (
        <ThemedText themeColor="textSecondary">No medicines have been added yet.</ThemedText>
      ) : (
        p.details.map((item) => (
          <ThemedView key={item.id} type="backgroundElement" style={styles.card}>
            <View style={styles.itemHeader}>
              <View style={styles.itemTitle}>
                <ThemedText type="smallBold">{item.medicine?.medicineName ?? 'Unknown medicine'}</ThemedText>
                {item.medicine ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.medicine.medicineType}
                  </ThemedText>
                ) : null}
              </View>
              {editable ? (
                <View style={styles.quantityControls}>
                  <Button
                    label="−"
                    variant="secondary"
                    accessibilityLabel={`Decrease ${item.medicine?.medicineName ?? 'medicine'} quantity`}
                    disabled={item.quantity <= 1 || busy === `quantity-${item.id}`}
                    onPress={() => changeItemQuantity(item, item.quantity - 1)}
                    style={styles.quantityButton}
                  />
                  <PillBadge label={`× ${item.quantity}`} tone="primary" />
                  <Button
                    label="+"
                    variant="secondary"
                    accessibilityLabel={`Increase ${item.medicine?.medicineName ?? 'medicine'} quantity`}
                    disabled={item.quantity >= Math.min(99, item.medicine?.quantityInStock ?? item.quantity) || busy === `quantity-${item.id}`}
                    loading={busy === `quantity-${item.id}`}
                    onPress={() => changeItemQuantity(item, item.quantity + 1)}
                    style={styles.quantityButton}
                  />
                </View>
              ) : (
                <PillBadge label={`× ${item.quantity}`} tone="primary" />
              )}
            </View>
            <Field label="Dosage" value={item.dosage} />
            {item.details ? <Field label="Instructions" value={item.details} /> : null}
            {item.medicine?.sideEffects ? <Field label="Possible side effects" value={item.medicine.sideEffects} /> : null}
            {item.medicine ? (
              <ThemedText type="small" themeColor="textSecondary">
                {formatMoney(item.medicine.price)} each · {formatMoney(item.medicine.price * item.quantity)}
              </ThemedText>
            ) : null}
            {editable ? (
              <Button
                label="Remove medicine"
                variant="danger"
                loading={busy === `remove-${item.id}`}
                onPress={() => removeItem(item)}
              />
            ) : null}
          </ThemedView>
        ))
      )}

      <View style={styles.totalRow}>
        <ThemedText type="smallBold">Total</ThemedText>
        <ThemedText type="smallBold">{formatMoney(p.total)}</ThemedText>
      </View>

      {editable ? (
        picking && medicines ? (
          <MedicinePicker
            medicines={medicines}
            excludeIds={p.details.map((item) => item.medicineId)}
            submitting={busy === 'add'}
            onSubmit={addItem}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <Button label="Add medicine" variant="secondary" onPress={openPicker} />
        )
      ) : null}

      {isPatient && p.pickupStatus === 'approved' && !paid ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="smallBold">Pay for this prescription</ThemedText>
          <View style={styles.methods}>
            {PAYMENT_METHODS.map((m) => (
              <Chip
                key={m}
                label={m}
                selected={method === m}
                onPress={() => {
                  setMethod(m);
                  setCardDetails({ ...EMPTY_CARD_DETAILS });
                  setPaymentError(null);
                }}
                disabled={busy === 'pay'}
              />
            ))}
          </View>
          {method !== 'Cash' ? (
            <>
              <TextField
                label="Name on card"
                value={cardDetails.cardholderName}
                onChangeText={(cardholderName) => setCardDetails((current) => ({ ...current, cardholderName }))}
                autoCapitalize="words"
                maxLength={100}
                editable={busy !== 'pay'}
              />
              <TextField
                label="Card number"
                value={cardDetails.cardNumber}
                onChangeText={(cardNumber) => setCardDetails((current) => ({ ...current, cardNumber: formatCardNumber(cardNumber) }))}
                keyboardType="number-pad"
                maxLength={23}
                autoCapitalize="none"
                editable={busy !== 'pay'}
              />
              <View style={styles.cardFields}>
                <View style={styles.cardField}>
                  <TextField
                    label="Expiry date"
                    value={cardDetails.expiryDate}
                    onChangeText={(expiryDate) => setCardDetails((current) => ({ ...current, expiryDate: formatExpiryDate(expiryDate) }))}
                    keyboardType="number-pad"
                    placeholder="MM/YY"
                    maxLength={5}
                    editable={busy !== 'pay'}
                  />
                </View>
                <View style={styles.cardField}>
                  <TextField
                    label="Security code"
                    value={cardDetails.securityCode}
                    onChangeText={(securityCode) => setCardDetails((current) => ({ ...current, securityCode: securityCode.replace(/\D/g, '').slice(0, 4) }))}
                    keyboardType="number-pad"
                    maxLength={4}
                    secureTextEntry
                    secureToggleLabel="security code"
                    editable={busy !== 'pay'}
                  />
                </View>
              </View>
            </>
          ) : null}
          {paymentError ? (
            <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
              {paymentError}
            </ThemedText>
          ) : null}
          <Button label={`Pay ${formatMoney(p.total)}`} loading={busy === 'pay'} onPress={pay} />
          <ThemedText type="small" themeColor="textSecondary">
            Demo only—do not enter real card details. Card details are not sent or saved; the payment record is kept for the receipt.
          </ThemedText>
        </ThemedView>
      ) : null}

      {paid && p.payment ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <View style={styles.itemHeader}>
            <ThemedText type="smallBold">Payment</ThemedText>
            <PillBadge label="Paid" tone="success" />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {formatMoney(p.payment.amount)} by {p.payment.paymentMethod.toLowerCase()} on{' '}
            {new Date(p.payment.paymentDate).toLocaleDateString()}
          </ThemedText>
          <Button
            label={receipt ? 'Hide receipt' : 'View receipt'}
            variant="secondary"
            loading={busy === 'receipt'}
            onPress={toggleReceipt}
          />
          {receipt ? (
            <View style={styles.receipt}>
              <Field label="Receipt number" value={receipt.paymentId} />
              <Field label="Amount" value={formatMoney(receipt.amount)} />
              <Field label="Method" value={receipt.paymentMethod} />
              <Field label="Date" value={new Date(receipt.paymentDate).toLocaleString()} />
            </View>
          ) : null}
        </ThemedView>
      ) : null}

      {!isPatient && p.pickupStatus === 'pending' ? (
        <Button
          label="Approve prescription"
          disabled={p.details.length === 0}
          loading={busy === 'approved'}
          onPress={() => changeStatus('approved')}
        />
      ) : null}
      {!isPatient && p.pickupStatus === 'approved' ? (
        <>
          <Button
            label="Mark as picked up"
            disabled={!paid}
            loading={busy === 'picked_up'}
            onPress={() => changeStatus('picked_up')}
          />
          {!paid ? (
            <ThemedText type="small" themeColor="textSecondary">
              Waiting for the patient to pay before pickup.
            </ThemedText>
          ) : null}
        </>
      ) : null}
      {!isPatient && (p.pickupStatus === 'pending' || p.pickupStatus === 'approved') ? (
        <Button
          label="Cancel prescription"
          variant="danger"
          loading={busy === 'cancelled'}
          onPress={() => changeStatus('cancelled')}
        />
      ) : null}

      {isPatient && p.pickupStatus === 'picked_up' ? (
        <Button
          label="Request a refill"
          onPress={() => router.push({ pathname: '/prescriptionRefill', params: { prescriptionId: p.id } })}
        />
      ) : null}

      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
    </Screen>
  );
}

// Keep the prescription details layout styles together.
const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  titleText: { flexShrink: 1 },
  banner: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  field: { gap: Spacing.half },
  itemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  itemTitle: { flexShrink: 1, gap: Spacing.half },
  quantityControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  quantityButton: { minWidth: 48, minHeight: 40, paddingHorizontal: Spacing.two },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cardFields: { flexDirection: 'row', gap: Spacing.two },
  cardField: { flex: 1 },
  receipt: { gap: Spacing.two },
});
