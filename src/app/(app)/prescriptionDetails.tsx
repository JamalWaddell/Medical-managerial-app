import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/context/auth';


/* *******************************************
               Prescritpion Screen
   ******************************************* */

export default function PrescriptionDetailsScreen() {
  // Restrict the medication details placeholder to patient accounts.
  const { user } = useAuth();
  if (user?.role !== 'patient') return null;

  // Show where prescribed medication details will appear once connected.
  return (
    <Screen>
      <ThemedText type="subtitle">Medication Details</ThemedText>
      <ThemedText themeColor="textSecondary">
        Prescribed medicine details, including instructions and the prescribing doctor or nurse, will appear here when prescriptions are connected.
      </ThemedText>
    </Screen>
  );
}
