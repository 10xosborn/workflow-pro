import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { colors, components, spacing, typography } from '@/theme/tokens';

import { FormError } from './FormError';
import { Text } from './Text';

export type OTPInputProps = {
  /** What a screen reader names the field, such as "Code from the SMS". */
  label: string;
  value: string;
  onChangeText: (code: string) => void;
  /** Called once the last digit is in, with the whole code. */
  onComplete?: (code: string) => void;
  /** One sentence under the boxes: what's wrong and what to do. */
  error?: string;
  length?: number;
  autoFocus?: boolean;
  editable?: boolean;
  testID?: string;
};

/**
 * DESIGN.md's OTPInput: six 48×56 boxes with Barlow figures, the current box edged in blue. One
 * hidden field takes the typing, so pasting a code and the phone's SMS autofill both work.
 */
export function OTPInput({ label, value, onChangeText, onComplete, error, length = 6, autoFocus = false, editable = true, testID }: OTPInputProps) {
  const [focused, setFocused] = useState(false);
  const digits = value.split('');
  const current = Math.min(value.length, length - 1);

  const change = (text: string) => {
    const code = text.replace(/\D/g, '').slice(0, length);
    onChangeText(code);
    if (code.length === length && code !== value) onComplete?.(code);
  };

  return (
    <View style={styles.field}>
      <View style={styles.row}>
        {Array.from({ length }, (_, index) => {
          const edge = error
            ? components['input-error'].borderColor
            : focused && index === current
              ? components['input-focus'].borderColor
              : components.input.borderColor;
          return (
            <View key={index} style={[styles.box, { borderColor: edge }, !editable && styles.locked]}>
              <Text variant="figure-row">{digits[index] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          aria-label={label}
          value={value}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          maxLength={length}
          autoFocus={autoFocus}
          editable={editable}
          caretHidden
          testID={testID}
          // Covers the boxes, so a tap on any of them opens the keyboard. It draws nothing itself.
          style={styles.typing}
        />
      </View>
      {error ? <FormError message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  // As wide as the boxes, so the field over them covers nothing else.
  row: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'flex-start' },
  box: {
    width: 48,
    height: 56,
    borderWidth: 2,
    borderRadius: components.input.rounded,
    backgroundColor: components.input.backgroundColor,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locked: { backgroundColor: colors.page },
  typing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    ...typography.body,
    color: 'transparent',
    opacity: 0.02,
  },
});
