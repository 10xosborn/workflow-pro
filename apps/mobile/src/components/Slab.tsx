import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { components, spacing } from '@/theme/tokens';

import { Button, type ButtonProps } from './Button';
import { Money } from './Money';
import { TabBar, type TabItem } from './TabBar';
import { Text } from './Text';

export type SlabProps = {
  /** The screen's one fact, such as "Kofi has waited 4 days for milestone 2". None while it loads. */
  fact?: string;
  /** An amount that goes with the fact, set as a figure on the right. */
  pesewas?: number;
  /** The screen's one orange action, if it has one. */
  action?: Omit<ButtonProps, 'kind' | 'size'>;
  /** Tabbed screens show their tabs; pushed screens (approval, signing, the camera) don't. */
  tabs?: TabItem[];
};

/**
 * The foundation slab (DESIGN.md, Layout): blue, with 24 top corners and the only top-level
 * shadow. It holds the screen's fact, at most one primary action, under the thumb, and the tabs.
 */
export function Slab({ fact, pesewas, action, tabs }: SlabProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.slab, { paddingBottom: insets.bottom + (tabs ? 0 : spacing.lg) }]}>
      {fact === undefined ? null : (
        <View role="summary" style={styles.fact}>
          <Text variant="body-strong" color="white" style={styles.factWords}>
            {fact}
          </Text>
          {pesewas === undefined ? null : <Money pesewas={pesewas} tone="on-blue" />}
        </View>
      )}
      {action ? <Button {...action} kind="primary" /> : null}
      {tabs ? <TabBar tabs={tabs} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slab: {
    backgroundColor: components.slab.backgroundColor,
    borderTopLeftRadius: components.slab.rounded,
    borderTopRightRadius: components.slab.rounded,
    // DESIGN.md, Elevation: the slab and sheets carry the app's only shadow.
    boxShadow: '0 -8px 24px rgba(0, 55, 96, 0.18)',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 32 },
  factWords: { flex: 1 },
});
