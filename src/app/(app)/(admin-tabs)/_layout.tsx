import { StyleSheet, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { ClinixHeader } from '@/components/clinix-header';
import { ThemedView } from '@/components/themed-view';

// AdminTabsLayout is a layout component that wraps the AppTabs component with a ClinixHeader and a ThemedView.

export default function AdminTabsLayout() {
  return (
    <ThemedView style={styles.fill}>
      <ClinixHeader />
      <View style={styles.fill}>
        <AppTabs />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
