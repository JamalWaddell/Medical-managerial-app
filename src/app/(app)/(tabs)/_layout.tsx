import { StyleSheet, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { ClinixHeader } from '@/components/clinix-header';
import { ThemedView } from '@/components/themed-view';

/* Signed-in tab navigator for Home, Appointments, Prescriptions, Chat, and Profile. */
/* *******************************************
          Addss Signed in Navigation Tabs
   ******************************************* */
export default function TabsLayout() {
  // Render the shared tabs for the signed-in app.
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
