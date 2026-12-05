/* *******************************************
        One bill in the Payment Hub (admin)
   ******************************************* */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { BillingBadge, PillBadge } from '@/components/ui/pill-badge';
import { Spacing, type ThemeColor } from '@/constants/theme';
import type { PaymentBill, PickupStatus } from '@/lib/api';
import { BILL_SOURCE_LABEL, formatMoney, personName } from '@/lib/format';

export type BillAction = 'confirm' | 'fail' | 'refund';

type BillCardProps = {
  bill: PaymentBill;
  /** The action currently running for this bill, if any. */
  busy: BillAction | null;
  onAction: (bill: PaymentBill, action: BillAction) => void;
};

// Pickup wording from the billing point of view.
const PICKUP: Record<PickupStatus, { label: string; tone: ThemeColor }> = {
  pending: { label: 'Awaiting clinic approval', tone: 'warning' },
  approved: { label: 'Not yet picked up', tone: 'warning' },
  picked_up: { label: 'Picked up', tone: 'primary' },
  cancelled: { label: 'Cancelled', tone: 'textSecondary' },
};

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** Who owes what for which medicines, where the payment stands, and whether it was collected. */
export function BillCard({ bill, busy, onAction }: BillCardProps) {
  const medicines = bill.details
    .map((item) => `${item.medicine?.medicineName ?? 'Unknown medicine'} × ${item.quantity}`)
    .join(', ');
  const payment = bill.payment;
  const pickup = PICKUP[bill.pickupStatus];
  const canConfirm = payment?.paymentStatus === 'pending';
  const canRefund = payment?.paymentStatus === 'paid';

  let paymentLine = 'No payment yet';
  if (bill.lastPaymentFailed && payment) {
    paymentLine = `Last attempt failed (${payment.paymentMethod.toLowerCase()}, ${shortDate(payment.paymentDate)})`;
  } else if (payment) {
    const verb = {
      pending: 'Started',
      paid: 'Paid',
      refunded: 'Refunded',
      failed: 'Failed',
    }[payment.paymentStatus];
    paymentLine = `${verb} by ${payment.paymentMethod.toLowerCase()} on ${shortDate(payment.paymentDate)}`;
  } else if (bill.pickupStatus === 'pending') {
    paymentLine = 'Bill is sent once the clinic approves';
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {personName(bill.patient)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {BILL_SOURCE_LABEL[bill.source]} · {shortDate(bill.prescriptionDate)} · {personName(bill.staff)}
          </ThemedText>
        </View>
        <ThemedText type="subtitle" style={styles.amount}>
          {formatMoney(bill.amountDue)}
        </ThemedText>
      </View>

      <ThemedText type="small" numberOfLines={2}>
        {medicines || 'No medicines added yet'}
      </ThemedText>

      <View style={styles.badges}>
        <BillingBadge status={bill.billingStatus} />
        <PillBadge label={pickup.label} tone={pickup.tone} />
      </View>

      <ThemedText type="small" themeColor={bill.lastPaymentFailed ? 'danger' : 'textSecondary'}>
        {paymentLine}
      </ThemedText>

      {canConfirm || canRefund ? (
        <View style={styles.actions}>
          {canConfirm ? (
            <>
              <Button
                label="Confirm payment"
                variant="success"
                loading={busy === 'confirm'}
                disabled={busy !== null}
                onPress={() => onAction(bill, 'confirm')}
                style={styles.action}
              />
              <Button
                label="Mark failed"
                variant="danger"
                loading={busy === 'fail'}
                disabled={busy !== null}
                onPress={() => onAction(bill, 'fail')}
                style={styles.action}
              />
            </>
          ) : null}
          {canRefund ? (
            <Button
              label="Refund"
              variant="secondary"
              loading={busy === 'refund'}
              disabled={busy !== null}
              onPress={() => onAction(bill, 'refund')}
              style={styles.action}
            />
          ) : null}
        </View>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  headerText: { flex: 1, gap: Spacing.half },
  amount: { fontVariant: ['tabular-nums'] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
  action: { flexGrow: 1 },
});
