import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps, type TextStyle } from 'react-native';

import { colors, components, spacing, typography } from '@/theme/tokens';

import { FormError } from './FormError';
import { Icon } from './Icon';
import { Text } from './Text';

const input = components.input;

// The field's own edge shows focus (blue) and errors (red). In the web QA build the browser would
// draw its focus ring over that edge; CSS turns it off with `outline-style: none`, a value React
// Native's style types don't list, hence the cast. Native platforms draw no ring.
const noBrowserRing = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;

// A box for several lines starts about four lines tall: four lines of body text and the padding.
const textPadding = 12;
const severalLinesHeight = typography.body.lineHeight * 4 + textPadding * 2;

export type InputProps = Pick<
  TextInputProps,
  'autoCapitalize' | 'autoComplete' | 'autoFocus' | 'keyboardType' | 'onSubmitEditing' | 'placeholder' | 'returnKeyType' | 'textContentType'
> & {
  /** Sits above the field, and is what a screen reader names it. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** One sentence under the field: what's wrong and what to do. The edge turns red. */
  error?: string;
  /** A password: hidden, with a control to show it. */
  secret?: boolean;
  /** Several lines, such as a note: about four lines tall, growing with the text, which starts at the top. */
  multiline?: boolean;
  editable?: boolean;
  testID?: string;
};

/** DESIGN.md's Input: 56 high, 12 corners, a block-base edge that turns blue in focus and red on an error, the label above it. */
export function Input({ label, value, onChangeText, error, secret = false, multiline = false, editable = true, testID, ...field }: InputProps) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  // Phones grow a box of several lines with its text; a browser's text area keeps its height, so
  // the web build sets the height the text needs.
  const [webHeight, setWebHeight] = useState(0);
  const edge = error ? components['input-error'].borderColor : focused ? components['input-focus'].borderColor : input.borderColor;
  const growsOnWeb = multiline && Platform.OS === 'web';

  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <View style={[styles.box, multiline && styles.boxSeveralLines, { borderColor: edge }, !editable && styles.locked]}>
        <TextInput
          aria-label={label}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={secret && !shown}
          editable={editable}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : undefined}
          onContentSizeChange={growsOnWeb ? (event) => setWebHeight(event.nativeEvent.contentSize.height) : undefined}
          placeholderTextColor={colors['ink-secondary']}
          maxFontSizeMultiplier={2}
          testID={testID}
          style={[styles.text, multiline && styles.textSeveralLines, growsOnWeb && webHeight > severalLinesHeight && { height: webHeight }, noBrowserRing]}
          {...field}
        />
        {secret ? (
          <Pressable
            role="button"
            aria-label={shown ? t('input.hidePassword') : t('input.showPassword')}
            onPress={() => setShown((now) => !now)}
            style={styles.reveal}
          >
            <Icon name={shown ? 'eye-slash' : 'eye'} />
          </Pressable>
        ) : null}
      </View>
      {error ? <FormError message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  box: {
    minHeight: input.height,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderRadius: input.rounded,
    backgroundColor: input.backgroundColor,
  },
  boxSeveralLines: { alignItems: 'stretch' },
  locked: { backgroundColor: colors.page },
  text: {
    ...typography.body,
    flex: 1,
    alignSelf: 'stretch',
    color: input.textColor,
    paddingHorizontal: 14,
    paddingVertical: textPadding,
  },
  textSeveralLines: { minHeight: severalLinesHeight },
  // A full 48 touch target inside the field's right edge.
  reveal: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
});
