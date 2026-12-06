import { ActivityIndicator, Image, Pressable, StyleSheet, type ImageSourcePropType, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = Omit<PressableProps, 'children'> & {
  label?: string;
  icon?: ImageSourcePropType;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  loading?: boolean;
};

export function Button({ label, icon, variant = 'primary', loading, disabled, style, ...rest }: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;

  const background =
    variant === 'primary' ? theme.primary
      : variant === 'success' ? theme.success
        : variant === 'danger' ? 'transparent' : theme.backgroundElement;
  const color =
    variant === 'primary' ? '#ffffff'
      : variant === 'success' ? theme.background
        : variant === 'danger' ? theme.danger : theme.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      style={(state) => [
        styles.base,
        {
          backgroundColor: background,
          borderColor: variant === 'danger' ? theme.danger : variant === 'secondary' ? theme.border : background,
        },
        inactive && styles.inactive,
        state.pressed && styles.pressed,
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {label ? (
            <ThemedText type="default" style={[styles.label, { color }]}>
              {label}
            </ThemedText>
          ) : null}
          {icon ? <Image source={icon} resizeMode="contain" style={[styles.icon, { tintColor: color }]} /> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.three,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontWeight: 600 },
  icon: { width: 18, height: 18 },
  inactive: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
});
