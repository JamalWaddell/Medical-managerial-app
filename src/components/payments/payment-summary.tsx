/* *******************************************
        Payment Hub summary tiles (admin)
   ******************************************* */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, type ThemeColor } from '@/constants/theme';
import type { PaymentHubSummary } from '@/lib/api';
import { formatMoney } from '@/lib/format';

type Tile = { label: string; value: string; tone: ThemeColor };

/** Four headline numbers: money owed, money collected, payments to confirm, paid orders to hand out. */
export function PaymentSummary({ summary }: { summary: PaymentHubSummary }) {
  const tiles: Tile[] = [
    { label: 'Outstanding', value: formatMoney(summary.outstanding), tone: 'danger' },
    { label: 'Collected', value: formatMoney(summary.collected), tone: 'success' },
    { label: 'To confirm', value: String(summary.counts.pending_confirmation), tone: 'warning' },
    { label: 'Awaiting pickup', value: String(summary.awaitingPickup), tone: 'primary' },
  ];

  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <ThemedView key={tile.label} type="backgroundElement" style={styles.tile}>
          <ThemedText type="small" themeColor="textSecondary">
            {tile.label}
          </ThemedText>
          <ThemedText type="subtitle" themeColor={tile.tone} style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
            {tile.value}
          </ThemedText>
        </ThemedView>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.half,
  },
  value: { fontVariant: ['tabular-nums'] },
});
