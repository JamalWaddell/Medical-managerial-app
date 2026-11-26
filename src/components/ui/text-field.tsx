import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TextFieldProps = TextInputProps & {
  label: string;
  hint?: string;
  labelHidden?: boolean;
  secureToggleLabel?: string;
};

export function TextField({
  label,
  hint,
  labelHidden = false,
  secureToggleLabel = 'password',
  style,
  multiline,
  secureTextEntry,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  // Password fields get a Show/Hide toggle.
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.wrapper}>
      {!labelHidden ? <ThemedText type="smallBold">{label}</ThemedText> : null}
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.textSecondary}
          multiline={multiline}
          secureTextEntry={secureTextEntry && !revealed}
          style={[
            styles.input,
            { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
            multiline && styles.multiline,
            secureTextEntry && styles.withToggle,
            style,
          ]}
          {...rest}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Hide ${secureToggleLabel}` : `Show ${secureToggleLabel}`}
            hitSlop={8}
            onPress={() => setRevealed((r) => !r)}
            style={styles.toggle}>
            <ThemedText type="smallBold" themeColor="primary">
              {revealed ? 'Hide' : 'Show'}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.one },
  input: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
    borderWidth: 1,
    fontSize: 16,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.three },
  withToggle: { paddingRight: 64 },
  toggle: { position: 'absolute', right: Spacing.three, top: 0, bottom: 0, justifyContent: 'center' },
});
