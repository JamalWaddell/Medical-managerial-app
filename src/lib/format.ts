import { Alert, Platform } from 'react-native';

import type { AppointmentStatus, BillingStatus, BillSource, PickupStatus, RefillStatus } from '@/lib/api';

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "YYYY-MM-DD" -> local Date at midnight (avoids the UTC shift of `new Date("YYYY-MM-DD")`). */
export const parseDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const formatDate = (date: string) =>
  parseDate(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export const formatLongDate = (date: string) =>
  parseDate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export function formatTime(time: string) {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The next `count` days starting today, as YYYY-MM-DD strings. */
export function upcomingDates(count: number) {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < count; i++) {
    out.push(toDateString(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
};

export const staffTitle = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);

export const formatMoney = (amount: number) => `$${amount.toFixed(2)}`;

export const PICKUP_LABEL: Record<PickupStatus, string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  picked_up: 'Picked up',
  cancelled: 'Cancelled',
};

export const BILLING_LABEL: Record<BillingStatus, string> = {
  unpaid: 'Unpaid',
  pending_confirmation: 'Pending confirmation',
  paid: 'Paid',
  completed: 'Completed',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export const BILL_SOURCE_LABEL: Record<BillSource, string> = {
  prescription: 'Prescription',
  refill: 'Refill',
  medication_request: 'Medication request',
};

export const REFILL_LABEL: Record<RefillStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  denied: 'Denied',
  cancelled: 'Cancelled',
};

/** "Dr. Jane Smith" for doctors, "Jane Smith" for everyone else. */
export const personName = (
  person: { firstName: string; lastName: string; staffRole?: string } | null | undefined,
) => (person ? `${person.staffRole === 'doctor' ? 'Dr. ' : ''}${person.firstName} ${person.lastName}` : 'Unknown');

/** Alert.alert does nothing on web, so fall back to window.confirm there. */
export function confirm(title: string, message: string, confirmLabel = 'Yes'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Go back', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

/** Same idea for simple notices. */
export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') globalThis.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}
