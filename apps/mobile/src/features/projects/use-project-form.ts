import { checkProject, type ProjectProblems, type ProjectValue } from '@workflow-pro/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { phoneTimeZone } from '@/lib/phone-zone';

import { endDateRange, problemsAfterChange, type PlaceResults, type ProjectFormValues, type ProjectFormView } from './project-form';
import { usePlaceSearch } from './queries';

/** How long typing pauses before the area search runs. */
export const placeSearchDelayMs = 300;

/**
 * The project form's state for making and changing a project (P2 build sheet, step 3): the values,
 * the area search (after a pause in typing), each field's problem from the shared rules, the line
 * for a save that failed, and the phone's time zone for the hours.
 */
export function useProjectForm({
  initial,
  mode,
  askName,
  saving,
  submit,
}: {
  initial: ProjectFormValues;
  mode: ProjectFormView['mode'];
  askName: boolean;
  saving: boolean;
  submit: (value: ProjectValue) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState(initial);
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchFor, setSearchFor] = useState('');
  const [problems, setProblems] = useState<ProjectProblems>({});
  const [error, setError] = useState<string>();

  useEffect(() => {
    const timer = setTimeout(() => setSearchFor(placeQuery), placeSearchDelayMs);
    return () => clearTimeout(timer);
  }, [placeQuery]);
  const search = usePlaceSearch(searchFor);

  let placeResults: PlaceResults = { status: 'idle' };
  if (placeQuery.trim().length >= 2) {
    if (search.isError) placeResults = { status: 'failed' };
    else if (search.data && searchFor === placeQuery) placeResults = { status: 'ready', places: search.data };
    else placeResults = { status: 'searching' };
  }

  const change = (next: ProjectFormValues) => {
    // A field's problem clears once the person changes that field; the rest wait for the next save.
    setProblems(problemsAfterChange(problems, values, next));
    setValues(next);
    setError(undefined);
  };

  const save = async () => {
    if (saving) return;
    const checked = checkProject({
      name: values.name,
      placeId: values.place?.id ?? null,
      address: values.address,
      ghanaPost: values.ghanaPost,
      days: values.days,
      start: values.start,
      end: values.end,
      yourName: askName ? values.yourName : null,
      endDate: values.endDate,
    });
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    setError(undefined);
    try {
      await submit(checked.value);
    } catch (failure) {
      setError(t(failureKey(failure)));
    }
  };

  // The range follows the end date the form opened with, so choosing a day doesn't move it.
  const endRange = endDateRange(new Date(), initial.endDate);
  const view: ProjectFormView = { mode, values, askName, placeQuery, placeResults, problems, saving, viewerZone: phoneTimeZone(), endRange, error };
  return { view, change, setPlaceQuery, save };
}
