import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';

// AdminDashboardScreen is a component that renders the administration dashboard screen with a title, description etc.
export default function AdminDashboardScreen() {
  const router = useRouter();

  return (
    <Screen tabs>
      <ThemedText type="subtitle">Administration</ThemedText>
      <ThemedText themeColor="textSecondary">
        Manage clinic access and keep medicine inventory up to date.
      </ThemedText>
      <Button
        label="Review practitioner applications"
        onPress={() => router.push('/practitionerApplications')}
      />
    </Screen>
  );
}
