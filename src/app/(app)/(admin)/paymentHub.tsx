import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { BillCard, type BillAction } from '@/components/payments/bill-card';
import { PaymentSummary } from '@/components/payments/payment-summary';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import {
  api,
  errorMessage,
  type BillingStatus,
  type PaymentBill,
  type PaymentHubSummary,
} from '@/lib/api';
import { confirm, formatMoney, notify, personName } from '@/lib/format';

/* *******************************************
     Payment Hub: every bill in the clinic
   ******************************************* */

type Filter = 'all' | 'unpaid' | 'pending_confirmation' | 'paid' | 'completed' | 'closed';

const FILTERS: { value: Filter; label: string; statuses: BillingStatus[] }[] = [
  { value: 'all', label: 'All', statuses: [] },
  { value: 'unpaid', label: 'Unpaid', statuses: ['unpaid'] },
  { value: 'pending_confirmation', label: 'Pending confirmation', statuses: ['pending_confirmation'] },
  { value: 'paid', label: 'Paid, not picked up', statuses: ['paid'] },
  { value: 'completed', label: 'Completed', statuses: ['completed'] },
  { value: 'closed', label: 'Refunded / cancelled', statuses: ['refunded', 'cancelled'] },
];

const ACTIONS: Record<BillAction, { status: 'paid' | 'failed' | 'refunded'; title: string; verb: string; done: string }> = {
  confirm: { status: 'paid', title: 'Confirm payment?', verb: 'Confirm', done: 'Payment confirmed' },
  fail: { status: 'failed', title: 'Mark payment as failed?', verb: 'Mark failed', done: 'Payment marked as failed' },
  refund: { status: 'refunded', title: 'Refund payment?', verb: 'Refund', done: 'Payment refunded' },
};

// Shows administrators every prescription bill, its payment and pickup status, and lets them settle payments.
export default function PaymentHubScreen() {
  const [bills, setBills] = useState<PaymentBill[]>([]);
  const [summary, setSummary] = useState<PaymentHubSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<{ id: string; action: BillAction } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.paymentHub();
      setBills(data.bills);
      setSummary(data.summary);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => {
    const statuses = FILTERS.find((f) => f.value === filter)?.statuses ?? [];
    const query = search.trim().toLowerCase();
    return bills.filter((bill) => {
      if (statuses.length && !statuses.includes(bill.billingStatus)) return false;
      if (!query) return true;
      const haystack = [
        personName(bill.patient),
        personName(bill.staff),
        ...bill.details.map((item) => item.medicine?.medicineName ?? ''),
      ].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [bills, filter, search]);

  const countFor = (value: Filter) => {
    if (!summary) return 0;
    if (value === 'all') return bills.length;
    return (FILTERS.find((f) => f.value === value)?.statuses ?? [])
      .reduce((sum, status) => sum + summary.counts[status], 0);
  };

  async function runAction(bill: PaymentBill, action: BillAction) {
    if (!bill.payment) return;
    const { status, title, verb, done } = ACTIONS[action];
    const ok = await confirm(
      title,
      `${formatMoney(bill.amountDue)} from ${personName(bill.patient)} by ${bill.payment.paymentMethod.toLowerCase()}.`,
      verb,
    );
    if (!ok) return;
    setBusy({ id: bill.id, action });
    try {
      await api.setPaymentStatus(bill.payment.id, status);
      await load();
      notify(done);
    } catch (err) {
      notify("Couldn't update the payment", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <Screen centered>
        <ActivityIndicator />
      </Screen>
    );
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}>
      <ThemedText themeColor="textSecondary">
        Every bill from prescriptions, refills and medication requests, with its payment and pickup status.
      </ThemedText>

      {error ? (
        <View style={styles.errorBox}>
          <ThemedText themeColor="danger">{error}</ThemedText>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : null}

      {summary ? <PaymentSummary summary={summary} /> : null}

      <TextField
        label="Search bills"
        labelHidden
        placeholder="Search by patient, prescriber or medicine"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={`${f.label} (${countFor(f.value)})`}
            selected={filter === f.value}
            onPress={() => setFilter(f.value)}
          />
        ))}
      </ScrollView>

      {visible.length === 0 ? (
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          {bills.length === 0 ? 'No bills yet. They appear here once staff create a prescription.' : 'No bills match.'}
        </ThemedText>
      ) : (
        visible.map((bill) => (
          <BillCard
            key={bill.id}
            bill={bill}
            busy={busy?.id === bill.id ? busy.action : null}
            onAction={runAction}
          />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { gap: Spacing.two },
  errorBox: { gap: Spacing.two },
  empty: { textAlign: 'center', marginVertical: Spacing.four },
});
