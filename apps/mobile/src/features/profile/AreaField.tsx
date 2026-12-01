import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Icon } from '@/components/Icon';
import { Input } from '@/components/Input';
import { PlumbBob } from '@/components/PlumbBob';
import { Text } from '@/components/Text';
import { areaLine, areaOf, placeContext } from '@/features/projects/area';
import { colors, spacing } from '@/theme/tokens';

import type { PlaceRef } from './worker-profile';

export type PlaceResults = { status: 'idle' } | { status: 'searching' } | { status: 'error' } | { status: 'done'; places: PlaceRef[] };

export type AreaFieldProps = {
  place: PlaceRef | null;
  query: string;
  results: PlaceResults;
  error?: string;
  onQuery: (query: string) => void;
  onChoose: (place: PlaceRef | null) => void;
};

/**
 * Where the worker is based, from the places list until the map pin arrives (slice 1.2): search,
 * then choose one, as the project form does. Distances to jobs are measured from it, and shown
 * before a contract only in whole kilometres.
 */
export function AreaField({ place, query, results, error, onQuery, onChoose }: AreaFieldProps) {
  const { t } = useTranslation();
  if (place) {
    return (
      <View style={styles.chosen}>
        <Text variant="label">{t('profile.about.area')}</Text>
        <View style={styles.row}>
          <Icon name="map-pin" />
          <Text variant="body-strong" style={styles.grow}>
            {areaLine(t, areaOf(place))}
          </Text>
        </View>
        <TextLink label={t('profile.about.areaChange')} onPress={() => onChoose(null)} testID="profile-area-change" />
      </View>
    );
  }
  return (
    <View style={styles.search}>
      <Input label={t('profile.about.area')} value={query} onChangeText={onQuery} error={error} testID="profile-area" />
      <Text variant="body" color="ink-secondary">
        {t('profile.about.areaHint')}
      </Text>
      {results.status === 'searching' ? (
        <View style={styles.row}>
          <PlumbBob size={24} />
          <Text variant="body">{t('project.form.areaSearching')}</Text>
        </View>
      ) : null}
      {results.status === 'error' ? <FormError message={t('project.form.areaFailed')} /> : null}
      {results.status === 'done' && results.places.length === 0 ? (
        <Text variant="body" color="ink-secondary">
          {t('project.form.areaNone')}
        </Text>
      ) : null}
      {results.status === 'done' && results.places.length > 0 ? (
        <View role="list">
          {results.places.map((option, index) => (
            <Pressable
              key={option.id}
              role="button"
              accessibilityLabel={areaLine(t, areaOf(option))}
              onPress={() => onChoose(option)}
              style={({ pressed }) => [styles.place, index > 0 && styles.separated, pressed && styles.pressed]}
              testID={`profile-place-${option.id}`}
            >
              <Icon name="map-pin" />
              <View style={styles.grow}>
                <Text variant="body-strong">{option.name}</Text>
                <Text variant="caption" color="ink-secondary">
                  {placeContext(t, option)}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chosen: { gap: spacing.sm },
  search: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  // A worker-facing row is at least 64 high (DESIGN.md, Layout).
  place: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.7 },
});
