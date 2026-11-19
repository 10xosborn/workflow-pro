import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { projectStates, type ProjectState, type ProjectStateName } from '@/dev/fixtures/projects';
import type { ProjectFormValues } from '@/features/projects/project-form';
import { ProjectFormScreen } from '@/features/projects/ProjectFormScreen';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { ProjectsScreen } from '@/features/projects/ProjectsScreen';

const isState = (value: unknown): value is ProjectStateName => typeof value === 'string' && Object.hasOwn(projectStates, value);

// P2's project screens in one state, at /__states/projects?state=<id>. The form's fields change as
// they would; its other controls move the demo to another state, so nothing on the page is dead.
export default function ProjectsPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: ProjectStateName = isState(asked) ? asked : 'form-new';
  const state: ProjectState = projectStates[name];
  const go = (next: ProjectStateName) => () => router.setParams({ state: next });
  const tabs: TabItem[] = [
    { key: 'projects', label: t('tabs.projects'), icon: 'house', active: true, onPress: go('list-several') },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', onPress: () => router.push('/__states') },
  ];

  const [values, setValues] = useState<ProjectFormValues | null>(null);
  useEffect(() => setValues(null), [name]);

  if (state.screen === 'form') {
    return (
      <ProjectFormScreen
        view={{ ...state.view, values: values ?? state.view.values }}
        offline={state.offline}
        onChange={setValues}
        onPlaceQuery={(query) => router.setParams({ state: query.trim().length >= 2 ? 'form-area-results' : 'form-new' })}
        onSave={go(state.view.mode === 'edit' ? 'setup-mixed' : 'setup-setting-up')}
        onBack={() => router.push('/__states')}
      />
    );
  }
  if (state.screen === 'setup') {
    return <ProjectSetupScreen view={state.view} tabs={tabs} offline={state.offline} onRetry={go('setup-mixed')} onChangeDetails={go('form-edit')} />;
  }
  return <ProjectsScreen view={state.view} tabs={tabs} offline={state.offline} onRetry={go('list-several')} onOpen={go('setup-mixed')} onMake={go('form-new')} />;
}
