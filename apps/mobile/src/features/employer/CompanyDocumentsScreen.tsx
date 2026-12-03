import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenError } from '@/components/ScreenError';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import type { CompanyDocumentType, DocumentStatus } from '@/features/documents/documents';
import { DocumentRow, statusPill } from '@/features/documents/DocumentsScreen';
import { colors, spacing } from '@/theme/tokens';

import {
  canAddOptional,
  canAddRequired,
  firstToAdd,
  optionalOf,
  optionalTypes,
  slotView,
  type CompanyDocument,
  type RequiredSlot,
  type RequiredType,
} from './company-documents';
import type { OrgVerification } from './employer';

export type CompanyDocumentsView =
  | { status: 'loading' }
  | { status: 'error' }
  /** Uploads aren't open on this project yet. */
  | { status: 'closed' }
  /**
   * The company's documents. `closed`: uploads were closed again after some were added, so they show
   * read-only, with nothing to add or take back.
   */
  | {
      status: 'ready';
      verification: OrgVerification;
      documents: CompanyDocument[];
      slots: RequiredSlot[];
      removingId: string | null;
      error?: string;
      closed?: boolean;
    };

export type CompanyDocumentsScreenProps = {
  view: CompanyDocumentsView;
  offline: boolean;
  onAdd: (type: CompanyDocumentType) => void;
  onRemove: (id: string) => void;
  onRetry: () => void;
  onBack: () => void;
};

/**
 * A company's documents (combined slice 1, part 3; SUPER_PROMPT 5.3's step 3): the registration, the
 * TIN certificate and a director's ID, which verify it once approved, and any insurance and licences.
 * Each shows its status and, when it wasn't accepted, the reason in plain words; one still waiting
 * can be taken back. A director's ID someone else on the team added shows only its status.
 */
export function CompanyDocumentsScreen({ view, offline, onAdd, onRemove, onRetry, onBack }: CompanyDocumentsScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const back = { label: t('employer.back'), onPress: onBack };

  if (view.status === 'error') return <ScreenError onRetry={onRetry} />;
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="company-documents-screen">
      <ScreenTitle context={t('employer.profile.context')} title={t('employer.documents.title')} back={back} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]}>
        {offline ? <Banner message={t('documents.offline')} testID="company-documents-offline" /> : null}
        {view.status === 'loading' ? <RowSkeleton rows={4} accessibilityLabel={t('employer.documents.loading')} /> : null}
        {view.status === 'closed' ? <Banner message={t('documents.closed')} testID="company-documents-closed" /> : null}
        {view.status === 'ready' ? <CompanyDocumentsPanel view={view} offline={offline} onAdd={onAdd} onRemove={onRemove} /> : null}
      </ScrollView>
    </View>
  );
}

function CompanyDocumentsPanel({
  view,
  offline,
  onAdd,
  onRemove,
}: {
  view: Extract<CompanyDocumentsView, { status: 'ready' }>;
  offline: boolean;
  onAdd: (type: CompanyDocumentType) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useTranslation();
  const adding = !view.closed;
  const first = adding ? firstToAdd(view.slots) : null;
  const optional = optionalOf(view.documents);
  const kindFor = (type: RequiredType) => (first === type ? 'primary' : 'secondary');
  return (
    <>
      {/* Where verification stands opens the screen: it's what the owner comes to check (/design-review, FINDING-001). */}
      <Text testID="company-documents-verification">{t(`employer.documents.verification.${view.verification}`)}</Text>
      {view.closed ? <Banner message={t('documents.closed')} testID="company-documents-closed-banner" /> : null}
      {view.error ? <FormError message={view.error} testID="company-documents-error" /> : null}
      <Section title={t('employer.documents.requiredHeading')} testID="company-documents-required">
        <Text color="ink-secondary">{t('employer.documents.requiredHint')}</Text>
        {view.slots.map((slot) => {
          const shown = slotView(slot, view.documents);
          const addable = adding && canAddRequired(slot);
          const add = () => onAdd(slot.type);
          if (shown.kind === 'shown') {
            return (
              <DocumentRow
                key={slot.type}
                document={shown.document}
                removing={view.removingId === shown.document.id}
                closed={view.closed}
                offline={offline}
                onRemove={onRemove}
                onAddAgain={addable ? add : undefined}
                addAgainKind={kindFor(slot.type)}
                addAgainTestID={`company-documents-add-${slot.type}`}
              />
            );
          }
          if (shown.kind === 'hidden') {
            return <HiddenRow key={slot.type} type={slot.type} status={shown.status} onAddAgain={addable ? add : undefined} addAgainKind={kindFor(slot.type)} offline={offline} />;
          }
          return addable ? (
            <Button key={slot.type} kind={kindFor(slot.type)} label={t(`employer.documents.add.${slot.type}`)} onPress={add} disabled={offline} testID={`company-documents-add-${slot.type}`} />
          ) : null;
        })}
      </Section>
      <Section title={t('employer.documents.optionalHeading')} testID="company-documents-optional">
        <Text color="ink-secondary">{t(optional.length === 0 ? 'employer.documents.optionalNone' : 'employer.documents.optionalHint')}</Text>
        {optional.map((document) => (
          <DocumentRow key={document.id} document={document} removing={view.removingId === document.id} closed={view.closed} offline={offline} onRemove={onRemove} />
        ))}
        {adding
          ? optionalTypes.map((type) =>
              canAddOptional(view.documents, type) ? (
                <Button key={type} kind="secondary" label={t(`employer.documents.add.${type}`)} onPress={() => onAdd(type)} disabled={offline} testID={`company-documents-add-${type}`} />
              ) : null,
            )
          : null}
      </Section>
      <Text variant="caption" color="ink-secondary" testID="company-documents-retention">
        {t('employer.documents.retention')}
      </Text>
    </>
  );
}

/** A director's ID someone else on the team added: its status, and adding another once it wasn't accepted. */
function HiddenRow({
  type,
  status,
  onAddAgain,
  addAgainKind,
  offline,
}: {
  type: RequiredType;
  status: DocumentStatus;
  onAddAgain?: () => void;
  addAgainKind: 'primary' | 'secondary';
  offline: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Block testID={`company-documents-hidden-${type}`}>
      <View style={styles.row}>
        <Text variant="label">{t(`documents.type.${type}`)}</Text>
        <StatusPill {...statusPill[status]} label={t(`documents.status.${status}`)} testID={`company-documents-status-${type}`} />
        <Text color="ink-secondary">{t('employer.documents.someoneElse')}</Text>
        {onAddAgain ? (
          <Button kind={addAgainKind} size="small" label={t('documents.addAgain')} onPress={onAddAgain} disabled={offline} testID={`company-documents-add-${type}`} />
        ) : null}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  row: { gap: spacing.sm },
});
