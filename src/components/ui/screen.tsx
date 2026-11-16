import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

type ScreenProps = {
  children: ReactNode;
  footer?: ReactNode;
  /** Reserve bottom-tab space. The authenticated app shell provides the top safe area. */
  tabs?: boolean;
  /** Fill the available height and center the screen content. */
  centered?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
};

/** Scrolling, keyboard-aware, width-limited page container. */
export function Screen({ children, footer, tabs, centered, refreshing, onRefresh }: ScreenProps) {
  const insets = useSafeAreaInsets();

  return (
    <ThemedView style={styles.fill}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
          contentContainerStyle={[
            styles.content,
            centered && styles.centeredContent,
            { paddingTop: centered ? insets.top + Spacing.three : Spacing.three },
            {
              paddingBottom: footer
                ? Spacing.three
                : centered
                  ? insets.bottom + Spacing.three
                  : (tabs ? BottomTabInset : 0) + insets.bottom + Spacing.four,
            },
          ]}>
          <View style={[styles.inner, centered && styles.centeredInner]}>{children}</View>
        </ScrollView>
        {footer ? (
          <View
            style={[
              styles.footer,
              { paddingBottom: tabs ? 0 : insets.bottom },
            ]}>
            <View style={styles.footerInner}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flex: 1 },
  content: { alignItems: 'center', paddingHorizontal: Spacing.three },
  centeredContent: { flexGrow: 1, justifyContent: 'center' },
  inner: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.three },
  centeredInner: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  footer: { alignItems: 'center', paddingHorizontal: Spacing.three, paddingTop: Spacing.one },
  footerInner: { width: '100%', maxWidth: MaxContentWidth },
});
