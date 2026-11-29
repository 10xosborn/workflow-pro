import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import { useSignedPhoto } from './spot-review';

/**
 * A spot's photo from the private bucket, filling its frame, kept by expo-image under the photo's
 * id (ENG-15). A link that can't be had, or a picture that won't load, says so with Retry (DS-10).
 */
export function SpotImage({ path, photoId }: { path: string | null | undefined; photoId: string | undefined }) {
  const { t } = useTranslation();
  const link = useSignedPhoto(path);
  const [broken, setBroken] = useState(false);

  if (link.isError || broken) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.failed]}>
        <Text variant="caption" color="ink-secondary">
          {t('photo.loadFailed')}
        </Text>
        <Button
          size="small"
          label={t('state.retry')}
          onPress={() => {
            setBroken(false);
            void link.refetch();
          }}
        />
      </View>
    );
  }
  if (!link.data) return null;
  return <Image source={{ uri: link.data, cacheKey: photoId }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(true)} />;
}

const styles = StyleSheet.create({
  failed: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
});
