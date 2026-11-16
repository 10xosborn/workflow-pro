import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type TabItem = {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onPress: () => void;
};

/**
 * The tabs at the foot of the slab (DESIGN.md, Layout): two to five Duotone icons with their
 * words, white on blue. The active tab has a 24 by 4 white bar above its icon and a bold word;
 * hierarchy comes from size and weight, never grey.
 */
export function TabBar({ tabs }: { tabs: TabItem[] }) {
  if (__DEV__ && (tabs.length < 2 || tabs.length > 5)) {
    throw new Error(`A tab bar has two to five tabs, not ${tabs.length} (DESIGN.md, Layout).`);
  }
  return (
    <View role="tablist" style={styles.bar}>
      {tabs.map((tab) => (
        <Pressable
          key={tab.key}
          role="tab"
          aria-selected={tab.active ?? false}
          aria-label={tab.label}
          onPress={tab.onPress}
          style={styles.tab}
        >
          <View style={[styles.marker, tab.active && styles.markerOn]} />
          <Icon name={tab.icon} size={26} tone="on-blue" />
          <Text variant={tab.active ? 'label' : 'caption'} color="white" numberOfLines={1}>
            {tab.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  // Each tab is a full touch target.
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 56, paddingBottom: 6 },
  marker: { width: 24, height: 4, borderRadius: 2, marginBottom: 6 },
  markerOn: { backgroundColor: colors.white },
});
