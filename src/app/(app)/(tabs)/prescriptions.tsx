import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { StyleSheet, View } from 'react-native';

/* **********************************************
    Prescriptions Screen/Medication Overview
   ********************************************** */

// Define layout spacing for the patient medication card.
const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  content: { gap: Spacing.two },
});

export default function PrescriptionsScreen() {
  // Navigate patients to the medication details screen.
  const router = useRouter();
  // Read the signed-in account to show the correct medication view.
  const { user } = useAuth();
  if (!user) return null;
  // Keep prescribing details limited to patient accounts.
  const isPatient = user.role === 'patient' && user.staffRole !== 'doctor' && user.staffRole !== 'nurse';

  if (!isPatient) {
    return (
      <Screen tabs>
        {/*Checks Database for medicine*/}
        <ThemedText type="subtitle">Medicines</ThemedText>
        <ThemedText themeColor="textSecondary">
          Need to connect to the database to display medicines. Also a search button is needed.
        </ThemedText>
      </Screen>
    );
  }

  return (
    <Screen tabs>
      {/*Medicine Details*/}
      <ThemedText type="subtitle">Prescribed Medication</ThemedText>
      <ThemedView type="backgroundElement" style={styles.card}>
        <View style={styles.content}>
          <ThemedText type="smallBold">Medicine details</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            View a prescribed medicine, its instructions, and the doctor or nurse who prescribed it.
          </ThemedText>
        </View>
        <Button label="View medication details" variant="secondary" onPress={() => router.push('/prescriptionDetails')} />
      </ThemedView>
    </Screen>
  );
}
