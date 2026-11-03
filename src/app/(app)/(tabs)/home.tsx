import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';

/* **********************************************
    Home Screen/Entry Point for Signed-in Users
   ********************************************** */

export default function HomeScreen() {
  // Navigate to the medical records screen.
  const router = useRouter();

  // Render the signed-in user's home page and records shortcut.
  return (
    <Screen
      tabs
      footer={(
        <Button
          label="View Medical Records"
          variant="primary"
          style={styles.recordsButton}
          onPress={() => router.push('/medical-records')}
        />
      )}>
      <ThemedText type="subtitle">Home</ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  recordsButton: {
    alignSelf: 'center',
    minHeight: 36,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
