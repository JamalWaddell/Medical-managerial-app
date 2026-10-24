import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';

/* **********************************************
    Home Screen/Entry Point for Signed-in Users
   ********************************************** */

export default function HomeScreen() {
  // Navigate to the medical records screen.
  const router = useRouter();

  // Render the signed-in user's home page and records shortcut.
  return (
    <Screen tabs>
      <ThemedText type="subtitle">Home</ThemedText>
      <Button label="View Medical Records" onPress={() => router.push('/medicalRecords')} />
    </Screen>
  );
}
