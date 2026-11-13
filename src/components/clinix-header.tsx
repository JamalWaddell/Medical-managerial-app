import { Platform, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';

// ClinixWordmark is a component that renders the CliniX wordmark with a specific style.

export function ClinixWordmark({ style }: { style?: StyleProp<TextStyle> }) {
  return (
    <ThemedText type="smallBold" style={[styles.wordmark, style]}>
      CliniX
    </ThemedText>
  );
}

export function ClinixHeader() {
  const insets = useSafeAreaInsets();

  return (
    <ThemedView
      style={[styles.header, { paddingTop: insets.top + Spacing.three }]}>
      <View style={styles.content}>
        <ClinixWordmark />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  wordmark: {
    fontFamily: Platform.select({
      ios: 'Helvetica',
      android: 'Helvetica',
      web: 'Helvetica, Arial, sans-serif',
      default: 'Helvetica',
    }),
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: 0.3,
    fontWeight: '700',
  },
});
