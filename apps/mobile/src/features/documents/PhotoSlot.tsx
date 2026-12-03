import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { Button } from '@/components/Button';
import { Section } from '@/components/Section';
import { colors, spacing } from '@/theme/tokens';

import type { PhotoSource } from './document-photo';

export type PhotoSlotProps = {
  side: 'front' | 'back';
  /** What the photo is of, as the slot's heading: "Front", "The photo page", "The certificate". */
  title: string;
  /** The same in a sentence, for each button's name: "the front", "the certificate". */
  sideName: string;
  uri?: string;
  /** A selfie is taken live with the front camera, never picked from the photos (SR-27). */
  live?: boolean;
  onPhoto: (side: 'front' | 'back', from: PhotoSource) => void;
};

/** One photo a document needs: shown once taken, and taken again or chosen from the photos. */
export function PhotoSlot({ side, title, sideName, uri, live = false, onPhoto }: PhotoSlotProps) {
  const { t } = useTranslation();
  return (
    <Section title={title}>
      <Block>
        <View style={styles.slot}>
          {uri ? <Image source={{ uri }} style={styles.photo} contentFit="contain" accessibilityLabel={title} testID={`documents-add-photo-${side}`} /> : null}
          <View style={styles.choices}>
            <Button
              kind="secondary"
              size="small"
              label={uri ? t('documents.add.takeAgain') : t('documents.add.takePhoto')}
              accessibilityLabel={t(uri ? 'documents.add.takeAgainOf' : 'documents.add.takePhotoOf', { side: sideName })}
              onPress={() => onPhoto(side, live ? 'selfie' : 'camera')}
              testID={`documents-add-camera-${side}`}
            />
            {live ? null : (
              <Button
                kind="secondary"
                size="small"
                label={t('documents.add.choosePhoto')}
                accessibilityLabel={t('documents.add.choosePhotoOf', { side: sideName })}
                onPress={() => onPhoto(side, 'photos')}
                testID={`documents-add-photos-${side}`}
              />
            )}
          </View>
        </View>
      </Block>
    </Section>
  );
}

const styles = StyleSheet.create({
  slot: { gap: spacing.md },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8, backgroundColor: colors.page },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
