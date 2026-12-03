import { formatGhanaTime } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenError } from '@/components/ScreenError';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { areaLine, type Area } from './area';

export type ProjectListItem = { id: string; name: string; area: Area | null };

export type ProjectsView =
  | { status: 'loading' }
  | { status: 'error' }
  /** `offlineSince` is when the saved copy was taken, while the phone has no signal. */
  | { status: 'ready'; projects: ProjectListItem[]; offlineSince?: string };

export type ProjectsScreenProps = {
  view: ProjectsView;
  tabs: TabItem[];
  offline?: boolean;
  onRetry?: () => void;
  onOpen?: (id: string) => void;
  onMake?: () => void;
};

/**
 * The employer's Projects tab (P2 build sheet, step 3): their projects, or, before the first one,
 * one sentence and the action to make it. Offline, the saved list stays readable and says when it
 * was saved (DESIGN.md, States); making a project waits for signal.
 */
export function ProjectsScreen({ view, tabs, offline = false, onRetry, onOpen, onMake }: ProjectsScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const savedAt = view.status === 'ready' ? view.offlineSince : undefined;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle title={t('projects.title')} inPaddedContent />
        {savedAt ? (
          <Banner message={t('state.offline', { time: formatGhanaTime(new Date(savedAt)) })} testID="projects-offline" />
        ) : offline ? (
          <Banner message={t('failure.needsSignal')} testID="projects-offline" />
        ) : null}
        {view.status === 'loading' ? <RowSkeleton rows={2} accessibilityLabel={t('projects.loading')} /> : null}
        {view.status === 'error' && onRetry ? <ScreenError onRetry={onRetry} /> : null}
        {/* A site supervisor makes no project, so their empty list doesn't tell them to (combined slice 1). */}
        {view.status === 'ready' && view.projects.length === 0 ? <EmptyState message={t(onMake ? 'projects.empty' : 'projects.emptyReadOnly')} testID="projects-empty" /> : null}
        {view.status === 'ready'
          ? view.projects.map((project) => (
              <Block key={project.id} onPress={onOpen && (() => onOpen(project.id))} accessibilityLabel={project.name} testID={`project-${project.id}`}>
                <View style={styles.row}>
                  <View style={styles.grow}>
                    <Text variant="body-strong">{project.name}</Text>
                    <Text variant="body" color="ink-secondary">
                      {project.area ? areaLine(t, project.area) : t('project.setup.noArea')}
                    </Text>
                  </View>
                  <Icon name="arrow-right" />
                </View>
              </Block>
            ))
          : null}
      </ScrollView>
      <Slab
        action={view.status === 'ready' && onMake ? { label: t('projects.make'), onPress: onMake, disabled: offline, testID: 'projects-make' } : undefined}
        tabs={tabs}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  grow: { flex: 1 },
});
