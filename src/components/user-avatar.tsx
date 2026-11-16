/* *******************************************
                   User Avatar
   ******************************************* */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

type UserAvatarProps = {
  firstName: string;
  lastName: string;
  size?: number;
};

// Displays a circular avatar containing the user’s initials.
export function UserAvatar({ firstName, lastName, size = 64 }: UserAvatarProps) {
  const theme = useTheme();
  const initials = `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase() || '?';

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Initials: ${initials}`}
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.backgroundSelected,
        },
      ]}>
      <ThemedText
        type="subtitle"
        themeColor="primary"
        style={{ fontSize: Math.round(size * 0.375), lineHeight: Math.round(size * 0.5) }}>
        {initials}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
