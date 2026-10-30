import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PickupStatus, RefillStatus } from '@/lib/api';
import { PICKUP_LABEL, REFILL_LABEL } from '@/lib/format';

type PillBadgeProps = { label: string; tone: ThemeColor };

/** Small rounded label tinted with one of the theme colors. */
export function PillBadge({ label, tone }: PillBadgeProps) {
  const theme = useTheme();
  const color = theme[tone];

  return (
    <View style={[styles.badge, { backgroundColor: `${color}22` }]}>
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </View>
  );
}

const PICKUP_TONE: Record<PickupStatus, ThemeColor> = {
  pending: 'warning',
  approved: 'success',
  picked_up: 'primary',
  cancelled: 'danger',
};

const REFILL_TONE: Record<RefillStatus, ThemeColor> = {
  pending: 'warning',
  approved: 'success',
  denied: 'danger',
  cancelled: 'textSecondary',
};

export const PickupBadge = ({ status }: { status: PickupStatus }) => (
  <PillBadge label={PICKUP_LABEL[status]} tone={PICKUP_TONE[status]} />
);

export const RefillBadge = ({ status }: { status: RefillStatus }) => (
  <PillBadge label={REFILL_LABEL[status]} tone={REFILL_TONE[status]} />
);

const styles = StyleSheet.create({
  badge: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.half, borderRadius: Spacing.five },
});
