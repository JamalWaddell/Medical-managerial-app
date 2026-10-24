import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AppointmentStatus } from '@/lib/api';
import { STATUS_LABEL } from '@/lib/format';

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const theme = useTheme();
  const color = {
    pending: theme.warning,
    approved: theme.success,
    cancelled: theme.danger,
    completed: theme.primary,
    no_show: theme.textSecondary,
  }[status];

  return (
    <View style={[styles.badge, { backgroundColor: `${color}22` }]}>
      <ThemedText type="smallBold" style={{ color }}>
        {STATUS_LABEL[status]}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.half, borderRadius: Spacing.five },
});
