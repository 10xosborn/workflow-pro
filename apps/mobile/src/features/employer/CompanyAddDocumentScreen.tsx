import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Button, TextLink } from '@/components/Button';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import type { PhotoSource } from '@/features/documents/document-photo';
import { idTypes, type CompanyDocumentType } from '@/features/documents/documents';
import { PhotoSlot } from '@/features/documents/PhotoSlot';
import { colors, spacing } from '@/theme/tokens';

import { sidesFor, takesExpiry, type CompanyAddProblems, type CompanyAddValues } from './company-documents';

export type CompanyAddDocumentScreenProps = {
  type: CompanyDocumentType;
  values: CompanyAddValues;
  /** Shown once the person has tried to send. */
  problems: CompanyAddProblems;
  /** The phone said no to the camera, or the photo couldn't be read. */
  photoProblem?: 'denied' | 'failed';
  sending: boolean;
  offline: boolean;
  /** Why the last send failed, in the app's words. */
  error?: string;
  onChange: (values: CompanyAddValues) => void;
  onPhoto: (side: 'front' | 'back', from: PhotoSource) => void;
  onSend: () => void;
  onBack: () => void;
  /** Opens the phone's settings, where the camera can be allowed. */
  onOpenSettings?: () => void;
};

/**
 * Adds one of a company's documents (combined slice 1, part 3): a photo of the registration, the TIN
 * certificate, insurance or a licence, with insurance's or a licence's expiry month if it has one;
 * or a director's ID, both sides of a Ghana Card or a passport's photo page. Each photo shows before
 * it's sent, and can be taken again.
 */
export function CompanyAddDocumentScreen({
  type,
  values,
  problems,
  photoProblem,
  sending,
  offline,
  error,
  onChange,
  onPhoto,
  onSend,
  onBack,
  onOpenSettings,
}: CompanyAddDocumentScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const set = (change: Partial<CompanyAddValues>) => onChange({ ...values, ...change });
  const sides = sidesFor(type, values.idType);
  // What each photo is of, as its heading and, in a sentence, for its buttons' names.
  const photo = (side: 'front' | 'back') =>
    type !== 'director_id' ? 'document' : values.idType === 'passport' ? 'photoPage' : side;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID={`company-documents-add-${type}`}>
      <ScreenTitle context={t('employer.documents.title')} title={t(`employer.documents.add.${type}`)} back={{ label: t('employer.back'), onPress: onBack }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]} keyboardShouldPersistTaps="handled">
        {offline ? <Banner message={t('documents.offline')} testID="company-documents-add-offline" /> : null}
        <Text color="ink-secondary">{t(`employer.documents.hint.${type}`)}</Text>
        {type === 'director_id' ? (
          <Section title={t('documents.add.whichId')}>
            {idTypes.map((idType) => (
              <ChoiceBlock
                key={idType}
                title={t(`documents.type.${idType}`)}
                selected={values.idType === idType}
                // A passport takes one photo, so a Ghana Card's back doesn't carry over.
                onPress={() => set({ idType, photos: idType === values.idType ? values.photos : {} })}
                testID={`company-documents-add-type-${idType}`}
              />
            ))}
            <Text color="ink-secondary">{t('documents.add.idHint')}</Text>
          </Section>
        ) : null}
        {takesExpiry(type) ? (
          <Section title={t('documents.add.expiryHeading')}>
            <View style={styles.expiry}>
              <View style={styles.month}>
                <Input label={t('documents.add.month')} value={values.month} onChangeText={(month) => set({ month })} keyboardType="number-pad" testID="company-documents-add-month" />
              </View>
              <View style={styles.year}>
                <Input label={t('documents.add.year')} value={values.year} onChangeText={(year) => set({ year })} keyboardType="number-pad" testID="company-documents-add-year" />
              </View>
            </View>
            {problems.expiry ? (
              <FormError
                message={t(problems.expiry === 'passed' ? 'employer.documents.problem.expiryPassed' : 'documents.add.problem.expiry')}
                testID="company-documents-add-expiry-problem"
              />
            ) : null}
          </Section>
        ) : null}
        {sides.map((side) => (
          <PhotoSlot
            key={side}
            side={side}
            title={t(`employer.documents.photo.${photo(side)}`)}
            sideName={t(`employer.documents.photoName.${photo(side)}`)}
            uri={values.photos[side]}
            onPhoto={onPhoto}
          />
        ))}
        {photoProblem ? <FormError message={t(`documents.add.problem.${photoProblem}`)} testID="company-documents-add-photo-problem" /> : null}
        {photoProblem === 'denied' && onOpenSettings ? <TextLink label={t('documents.add.openSettings')} onPress={onOpenSettings} testID="company-documents-add-settings" /> : null}
        {problems.photos ? (
          <FormError message={t(sides.length > 1 ? 'documents.add.problem.photos' : 'documents.add.problem.photo')} testID="company-documents-add-photos-problem" />
        ) : null}
        {error ? <FormError message={error} testID="company-documents-add-error" /> : null}
        <Button kind="primary" label={t('documents.add.send')} onPress={onSend} loading={sending} disabled={offline} testID="company-documents-add-send" />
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
});
