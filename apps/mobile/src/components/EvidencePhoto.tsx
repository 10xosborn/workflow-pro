import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { rounded, spacing } from '@/theme/tokens';

import { Block } from './Block';
import { StatusPill } from './StatusPill';
import { Text } from './Text';

export type EvidencePhotoProps = {
  /** The spot's name, such as "Front wall". */
  title: string;
  /** The proof strip: date, Ghana time, who took it, the check-in it comes from, distance and accuracy. */
  strip: string;
  /** The photo itself, drawn full width at 4:3. */
  image: ReactNode;
  /** A photo that doesn't count yet says so in words (PLAN.md, section 14, Evidence states). */
  status?: { tone: 'in-review' | 'neutral'; label: string };
  /** Opens the spot day by day. */
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
};

/** A photo as evidence (DESIGN.md, Components): large, with its proof strip, never a thumbnail. */
export function EvidencePhoto({ title, strip, image, status, onPress, accessibilityLabel, testID }: EvidencePhotoProps) {
  return (
    <Block onPress={onPress} accessibilityLabel={accessibilityLabel} testID={testID}>
      <View style={styles.frame}>{image}</View>
      <View style={styles.words}>
        <Text variant="body-strong">{title}</Text>
        <Text variant="caption" color="ink-secondary">
          {strip}
        </Text>
        {status ? <StatusPill tone={status.tone} icon={status.tone === 'in-review' ? 'hourglass' : 'info'} label={status.label} /> : null}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  // DESIGN.md: photos run full width inside blocks, with 8 corners.
  frame: { width: '100%', aspectRatio: 4 / 3, borderRadius: rounded['photo-in-block'], overflow: 'hidden' },
  words: { marginTop: spacing.md, gap: spacing.xs },
});
