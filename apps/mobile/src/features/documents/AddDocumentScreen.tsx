import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { PhotoSource } from './document-photo';
import { certificateTypes, idTypes, sidesOf, typeOf, type AddKind, type AddProblems, type AddValues } from './documents';

export type AddDocumentScreenProps = {
  kind: AddKind;
  values: AddValues;
  /** Shown once the worker has tried to send. */
  problems: AddProblems;
  /** The phone said no to the camera, or the photo couldn't be read. */
  photoProblem?: 'denied' | 'failed';
  sending: boolean;
  offline: boolean;
  /** Why the last send failed, in the app's words. */
  error?: string;
  onChange: (values: AddValues) => void;
  onPhoto: (side: 'front' | 'back', from: PhotoSource) => void;
  onSend: () => void;
  onBack: () => void;
  /** Opens the phone's settings, where the camera can be allowed. */
  onOpenSettings?: () => void;
};

const titles = { id: 'documents.add.idTitle', selfie: 'documents.add.selfieTitle', certificate: 'documents.add.certificateTitle' } as const;

/**
 * Adds one document (slice 1.3, step 5): the ID, front and back for a Ghana Card or the photo page
 * of a passport; the selfie, taken live with the front camera and never picked from the photos
 * (SR-27); or a certificate, with its name when it's another kind, and its expiry month if it has
 * one. Each photo shows before it's sent, and can be taken again.
 */
export function AddDocumentScreen({ kind, values, problems, photoProblem, sending, offline, error, onChange, onPhoto, onSend, onBack, onOpenSettings }: AddDocumentScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const type = typeOf(kind, values);
  const set = (change: Partial<AddValues>) => onChange({ ...values, ...change });
  const slotLabel = (side: 'front' | 'back') =>
    kind === 'selfie'
      ? t('documents.add.side.selfie')
      : kind === 'certificate'
        ? t('documents.add.side.certificate')
        : type === 'passport'
          ? t('documents.add.side.photoPage')
          : t(`documents.add.side.${side}`);

  // The same side in a sentence, for each photo button's name (the /qa of 2 Dec 2026).
  const sideName = (side: 'front' | 'back') =>
    t(
      kind === 'selfie'
        ? 'documents.add.sideName.selfie'
        : kind === 'certificate'
          ? 'documents.add.sideName.certificate'
          : type === 'passport'
            ? 'documents.add.sideName.photoPage'
            : `documents.add.sideName.${side}`,
    );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID={`documents-add-${kind}`}>
      <ScreenTitle title={t(titles[kind])} back={{ label: t('nav.back'), onPress: onBack }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]} keyboardShouldPersistTaps="handled">
        {offline ? <Banner message={t('documents.offline')} testID="documents-add-offline" /> : null}
        {kind === 'id' ? (
          <Section title={t('documents.add.whichId')}>
            {idTypes.map((idType) => (
              <ChoiceBlock
                key={idType}
                title={t(`documents.type.${idType}`)}
                selected={values.idType === idType}
                // A passport takes one photo, so a Ghana Card's back doesn't carry over.
                onPress={() => set({ idType, photos: idType === values.idType ? values.photos : {} })}
                testID={`documents-add-type-${idType}`}
              />
            ))}
            <Text color="ink-secondary">{t('documents.add.idHint')}</Text>
          </Section>
        ) : null}
        {kind === 'selfie' ? <Text color="ink-secondary">{t('documents.add.selfieHint')}</Text> : null}
        {kind === 'certificate' ? (
          <Section title={t('documents.add.whichCertificate')}>
            {certificateTypes.map((certificateType) => (
              <ChoiceBlock
                key={certificateType}
                title={t(`documents.type.${certificateType}`)}
                selected={values.certificateType === certificateType}
                onPress={() => set({ certificateType })}
                testID={`documents-add-type-${certificateType}`}
              />
            ))}
            {values.certificateType === 'other_cert' ? (
              <Input
                label={t('documents.add.name')}
                value={values.label}
                onChangeText={(label) => set({ label })}
                error={problems.label ? t(`documents.add.problem.label.${problems.label}`) : undefined}
               
                testID="documents-add-label"
              />
            ) : null}
          </Section>
        ) : null}
        {kind === 'certificate' ? (
          <Section title={t('documents.add.expiryHeading')}>
            <View style={styles.expiry}>
              <View style={styles.month}>
                <Input label={t('documents.add.month')} value={values.month} onChangeText={(month) => set({ month })} keyboardType="number-pad" testID="documents-add-month" />
              </View>
              <View style={styles.year}>
                <Input label={t('documents.add.year')} value={values.year} onChangeText={(year) => set({ year })} keyboardType="number-pad" testID="documents-add-year" />
              </View>
            </View>
            {problems.expiry ? (
              <FormError message={t(problems.expiry === 'passed' ? 'documents.add.problem.expiryPassed' : 'documents.add.problem.expiry')} testID="documents-add-expiry-problem" />
            ) : null}
          </Section>
        ) : null}
        {sidesOf(type).map((side) => (
          <Section key={side} title={slotLabel(side)}>
            <Block>
              <View style={styles.slot}>
                {values.photos[side] ? (
                  <Image source={{ uri: values.photos[side] }} style={styles.photo} contentFit="contain" accessibilityLabel={slotLabel(side)} testID={`documents-add-photo-${side}`} />
                ) : null}
                <View style={styles.choices}>
                  <Button
                    kind="secondary"
                    size="small"
                    label={values.photos[side] ? t('documents.add.takeAgain') : t('documents.add.takePhoto')}
                    accessibilityLabel={t(values.photos[side] ? 'documents.add.takeAgainOf' : 'documents.add.takePhotoOf', { side: sideName(side) })}
                    onPress={() => onPhoto(side, kind === 'selfie' ? 'selfie' : 'camera')}
                    testID={`documents-add-camera-${side}`}
                  />
                  {/* The selfie is taken live; it never comes from the photos (SR-27). */}
                  {kind === 'selfie' ? null : (
                    <Button
                      kind="secondary"
                      size="small"
                      label={t('documents.add.choosePhoto')}
                      accessibilityLabel={t('documents.add.choosePhotoOf', { side: sideName(side) })}
                      onPress={() => onPhoto(side, 'photos')}
                      testID={`documents-add-photos-${side}`}
                    />
                  )}
                </View>
              </View>
            </Block>
          </Section>
        ))}
        {photoProblem ? <FormError message={t(`documents.add.problem.${photoProblem}`)} testID="documents-add-photo-problem" /> : null}
        {photoProblem === 'denied' && onOpenSettings ? <TextLink label={t('documents.add.openSettings')} onPress={onOpenSettings} testID="documents-add-settings" /> : null}
        {problems.photos ? (
          <FormError message={t(sidesOf(type).length > 1 ? 'documents.add.problem.photos' : 'documents.add.problem.photo')} testID="documents-add-photos-problem" />
        ) : null}
        {error ? <FormError message={error} testID="documents-add-error" /> : null}
        <Button kind="primary" label={t('documents.add.send')} onPress={onSend} loading={sending} disabled={offline} testID="documents-add-send" />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  expiry: { flexDirection: 'row', gap: spacing.md },
  month: { flex: 1 },
  year: { flex: 1.4 },
  slot: { gap: spacing.md },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8, backgroundColor: colors.page },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
