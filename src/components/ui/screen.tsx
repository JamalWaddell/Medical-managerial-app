import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

type ScreenProps = {
  children: ReactNode;
  /** Leave room for the tab bar and the status bar (screens without a navigation header). */
  tabs?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
};

/** Scrolling, keyboard-aware, width-limited page container. */
export function Screen({ children, tabs, refreshing, onRefresh }: ScreenProps) {
  const insets = useSafeAreaInsets();

  return (
    <ThemedView style={styles.fill}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
          contentContainerStyle={[
            styles.content,
            { paddingTop: tabs ? insets.top + (Platform.OS === 'web' ? Spacing.six + Spacing.three : Spacing.three) : Spacing.three },
            { paddingBottom: (tabs ? BottomTabInset : 0) + insets.bottom + Spacing.four },
          ]}>
          <View style={styles.inner}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { alignItems: 'center', paddingHorizontal: Spacing.three },
  inner: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.three },
});
