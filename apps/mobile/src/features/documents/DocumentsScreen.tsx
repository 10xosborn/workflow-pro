import { useState } from 'react';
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
import { StatusPill, type StatusPillProps } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { addableOf, certificatesOf, firstStepOf, idCheck, type AddKind, type DocumentStatus, type ShownDocument, type WorkerDocument } from './documents';

/** What the add flow adds: the ID (a Ghana Card or a passport), the selfie, or a certificate. */
export type { AddKind } from './documents';

export type DocumentsView =
  | { status: 'loading' }
  | { status: 'error' }
  /** Uploads aren't open on this project yet (the owner's answer of 1 Dec 2026). */
  | { status: 'closed' }
  /**
   * The worker's documents. `closed`: uploads were closed again after some were added, so they show
   * read-only, with nothing to add or take back (the /review of 2 Dec 2026).
   */
  | { status: 'ready'; documents: WorkerDocument[]; removingId: string | null; error?: string; closed?: boolean };

export type DocumentsScreenProps = {
  view: DocumentsView;
  offline: boolean;
  onAdd: (kind: AddKind) => void;
  onRemove: (id: string) => void;
  onRetry: () => void;
  onBack: () => void;
  /**
   * An individual employer's own ID check (combined slice 1): their ID and selfie verify them as an
   * employer, and certificates are a worker's, so they don't show.
   */
  forEmployer?: boolean;
};

/** Each status's pill: blue while it waits, red when it wasn't accepted. */
export const statusPill: Record<DocumentStatus, Pick<StatusPillProps, 'tone' | 'icon'>> = {
  pending: { tone: 'in-review', icon: 'hourglass' },
  approved: { tone: 'neutral', icon: 'check-circle' },
  rejected: { tone: 'error', icon: 'x-circle' },
  expired: { tone: 'neutral', icon: 'calendar' },
};

/** "Jun 2027" from a certificate's last valid day. */
function monthOf(day: string): string {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The worker's documents (slice 1.3, step 5; section 14's documents centre): their ID and selfie,
 * which together earn "ID verified", and their certificates, each with its status and, when it
 * wasn't accepted, the reason in plain words. A document still waiting can be taken back.
 */
export function DocumentsScreen({ view, offline, onAdd, onRemove, onRetry, onBack, forEmployer = false }: DocumentsScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const back = { label: t('nav.back'), onPress: onBack };

  if (view.status === 'error') return <ScreenError onRetry={onRetry} />;
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="documents-screen">
      {forEmployer ? (
        <ScreenTitle context={t('employer.profile.context')} title={t('employer.documents.title')} back={back} />
      ) : (
        <ScreenTitle title={t('documents.title')} back={back} />
      )}
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]}>
        {offline ? <Banner message={t('documents.offline')} testID="documents-offline" /> : null}
        {view.status === 'loading' ? <RowSkeleton rows={4} accessibilityLabel={t('documents.loading')} /> : null}
        {/* Closed is a notice, not content: DESIGN.md's Banner explains (/design-review, FINDING-005). */}
        {view.status === 'closed' ? <Banner message={t('documents.closed')} testID="documents-closed" /> : null}
        {view.status === 'ready' ? <DocumentsPanel view={view} offline={offline} onAdd={onAdd} onRemove={onRemove} forEmployer={forEmployer} /> : null}
      </ScrollView>
    </View>
  );
}

export function DocumentsPanel({
  view,
  offline,
  onAdd,
  onRemove,
  intro = true,
  firstStep = true,
  forEmployer = false,
}: {
  view: Extract<DocumentsView, { status: 'ready' }>;
  offline: boolean;
  onAdd: (kind: AddKind) => void;
  onRemove: (id: string) => void;
  /** The verify step says it in its own intro, so it shows one paragraph, not two (the /qa of 2 Dec 2026). */
  intro?: boolean;
  /**
   * The first thing left to add takes the screen's one orange button (/design-review, FINDING-001).
   * Off when the screen's slab already has its orange button.
   */
  firstStep?: boolean;
  /** An individual employer's ID check: employer wording, and no certificates. */
  forEmployer?: boolean;
}) {
  const { t } = useTranslation();
  const { id, selfie, verified } = idCheck(view.documents);
  const certificates = certificatesOf(view.documents);
  const adding = !view.closed;
  const addable = addableOf(view.documents);
  const addId = adding && addable.id;
  const addSelfie = adding && addable.selfie;
  const first = adding && firstStep ? firstStepOf(view.documents) : null;
  const kindFor = (kind: 'id' | 'selfie') => (first === kind ? 'primary' : 'secondary');
  return (
    <>
      {intro ? <Text color="ink-secondary">{t(forEmployer ? 'employer.documents.individualIntro' : 'documents.intro')}</Text> : null}
      {view.closed ? <Banner message={t('documents.closed')} testID="documents-closed-banner" /> : null}
      {view.error ? <FormError message={view.error} testID="documents-error" /> : null}
      <Section title={t('documents.idHeading')} testID="documents-id">
        <Text color="ink-secondary">
          {forEmployer ? t(verified ? 'employer.documents.individualVerified' : 'employer.documents.individualHint') : t(verified ? 'documents.verified' : 'documents.idHint')}
        </Text>
        {/* A document that wasn't accepted carries its own "Add it again", inside its block (/design-review, FINDING-003). */}
        {id ? (
          <DocumentRow document={id} removing={view.removingId === id.id} closed={view.closed} offline={offline} onRemove={onRemove} onAddAgain={addId ? () => onAdd('id') : undefined} addAgainKind={kindFor('id')} addAgainTestID="documents-add-id" />
        ) : null}
        {addId && !id ? <Button kind={kindFor('id')} label={t('documents.addId')} onPress={() => onAdd('id')} disabled={offline} testID="documents-add-id" /> : null}
        {selfie ? (
          <DocumentRow
            document={selfie}
            removing={view.removingId === selfie.id}
            closed={view.closed}
            offline={offline}
            onRemove={onRemove}
            onAddAgain={addSelfie ? () => onAdd('selfie') : undefined}
            addAgainKind={kindFor('selfie')}
            addAgainTestID="documents-add-selfie"
          />
        ) : null}
        {addSelfie && !selfie ? <Button kind={kindFor('selfie')} label={t('documents.takeSelfie')} onPress={() => onAdd('selfie')} disabled={offline} testID="documents-add-selfie" /> : null}
      </Section>
      {forEmployer ? null : (
        <Section title={t('documents.certificatesHeading')} testID="documents-certificates">
          {certificates.length === 0 ? <Text color="ink-secondary">{t('documents.noCertificates')}</Text> : null}
          {certificates.map((document) => (
            <DocumentRow key={document.id} document={document} removing={view.removingId === document.id} closed={view.closed} offline={offline} onRemove={onRemove} />
          ))}
          {adding ? (
            <Button kind="secondary" label={t('documents.addCertificate')} onPress={() => onAdd('certificate')} disabled={offline} testID="documents-add-certificate" />
          ) : null}
        </Section>
      )}
    </>
  );
}

/** One document with its status, why it wasn't accepted, its expiry, and taking it back while it waits. */
export function DocumentRow({
  document,
  removing,
  closed = false,
  canRemove = true,
  offline,
  onRemove,
  onAddAgain,
  addAgainKind = 'secondary',
  addAgainTestID,
}: {
  document: ShownDocument;
  /** Its take-back is in flight. */
  removing: boolean;
  /** Uploads were closed again: nothing to add or take back. */
  closed?: boolean;
  /** Whether this person may take it back. */
  canRemove?: boolean;
  offline: boolean;
  onRemove: (id: string) => void;
  /** Set when the document wasn't accepted (or has expired) and can be added again. */
  onAddAgain?: () => void;
  /** Orange when adding it again is the first thing left to add. */
  addAgainKind?: 'primary' | 'secondary';
  addAgainTestID?: string;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const name = document.type === 'other_cert' && document.label ? document.label : t(`documents.type.${document.type}`);
  // An "other" reason with the team's note shows the note alone: the pill already says it wasn't
  // accepted (/design-review, FINDING-004).
  const noteAlone = document.rejectCode === 'other' && document.rejectNote;
  const facts = [
    document.status === 'rejected' && document.rejectCode && !noteAlone ? t(`documents.reject.${document.rejectCode}`) : null,
    document.status === 'rejected' && document.rejectNote ? document.rejectNote : null,
    document.expiresOn && document.status !== 'rejected'
      ? t(document.status === 'expired' ? 'documents.wasValidTo' : 'documents.validTo', { month: monthOf(document.expiresOn) })
      : null,
    document.filesDeleted && document.status !== 'expired' ? t('documents.filesRemoved') : null,
  ].filter((fact): fact is string => fact !== null);
  // A take-back in flight keeps its row open with the spinner, and "Keep it" can't stop it.
  const open = confirming || removing;
  return (
    <Block testID={`documents-row-${document.id}`}>
      <View style={styles.row}>
        <Text variant="label">{name}</Text>
        <StatusPill {...statusPill[document.status]} label={t(`documents.status.${document.status}`)} testID={`documents-status-${document.id}`} />
        {facts.map((fact) => (
          <Text key={fact} color="ink-secondary">
            {fact}
          </Text>
        ))}
        {onAddAgain ? <Button kind={addAgainKind} size="small" label={t('documents.addAgain')} onPress={onAddAgain} disabled={offline} testID={addAgainTestID} /> : null}
        {document.status === 'pending' && !closed && canRemove && !open ? (
          <Button kind="secondary" size="small" label={t('documents.takeBack')} accessibilityLabel={t('documents.takeBackNamed', { document: name })} onPress={() => setConfirming(true)} disabled={offline} testID={`documents-take-back-${document.id}`} />
        ) : null}
        {document.status === 'pending' && !closed && canRemove && open ? (
          <View style={styles.confirm}>
            <Text>{t('documents.takeBackAsk')}</Text>
            <View style={styles.choices}>
              <Button
                kind="destructive"
                size="small"
                label={t('documents.takeBackConfirm')}
                onPress={() => onRemove(document.id)}
                loading={removing}
                disabled={offline}
                testID={`documents-take-back-confirm-${document.id}`}
              />
              <Button kind="secondary" size="small" label={t('documents.keep')} onPress={() => setConfirming(false)} disabled={removing} testID={`documents-keep-${document.id}`} />
            </View>
          </View>
        ) : null}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  row: { gap: spacing.sm },
  confirm: { gap: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
