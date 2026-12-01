import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { kofiProfile, profileStates } from '@/dev/fixtures/profile';

import { AboutStepScreen, type AboutStepView } from '../AboutStepScreen';
import { AvailabilityStepScreen, type AvailabilityStepView } from '../AvailabilityStepScreen';
import { ProfileScreen, type ProfileView } from '../ProfileScreen';
import { ReviewStepScreen, type ReviewStepView } from '../ReviewStepScreen';
import { TradeStepScreen, type TradeStepView } from '../TradeStepScreen';

const back = { label: 'Back to the step before', onPress: () => {} };
const tabs: TabItem[] = [
  { key: 'my-work', label: 'My work', icon: 'hard-hat', onPress: () => {} },
  { key: 'profile', label: 'Profile', icon: 'user-circle', active: true, onPress: () => {} },
];
const needsSignal = "Needs signal. Try again when you're online.";

function showAbout(view: AboutStepView, offline = false) {
  const handlers = {
    onChange: jest.fn(),
    onPlaceQuery: jest.fn(),
    onTakePortrait: jest.fn(),
    onChoosePortrait: jest.fn(),
    onRemovePortrait: jest.fn(),
    onCodeChange: jest.fn(),
    onConfirmEmail: jest.fn(),
    onSkipEmail: jest.fn(),
    onSave: jest.fn(),
  };
  return { handlers, rendered: render(<AboutStepScreen view={view} offline={offline} back={back} {...handlers} />) };
}

function showTrade(view: TradeStepView) {
  const handlers = {
    onChange: jest.fn(),
    onCustomOpen: jest.fn(),
    onCustomName: jest.fn(),
    onAddCustom: jest.fn(),
    onHistoryOpen: jest.fn(),
    onHistoryChange: jest.fn(),
    onAddHistory: jest.fn(),
    onHistoryCancel: jest.fn(),
    onRemoveHistory: jest.fn(),
    onSave: jest.fn(),
  };
  return { handlers, rendered: render(<TradeStepScreen view={view} offline={false} back={back} {...handlers} />) };
}

function showAvailability(view: AvailabilityStepView) {
  const handlers = { onChange: jest.fn(), onSave: jest.fn() };
  return { handlers, rendered: render(<AvailabilityStepScreen view={view} offline={false} back={back} {...handlers} />) };
}

function showReview(view: ReviewStepView) {
  const handlers = { onPublish: jest.fn(), onAdd: jest.fn(), onFinishLater: jest.fn() };
  return { handlers, rendered: render(<ReviewStepScreen view={view} offline={false} back={back} {...handlers} />) };
}

function showProfile(view: ProfileView, offline = false) {
  const handlers = {
    onBuild: jest.fn(),
    onEdit: jest.fn(),
    onPublish: jest.fn(),
    onUnpublish: jest.fn(),
    onAvailableNow: jest.fn(),
    onBusyOpen: jest.fn(),
    onBusyDay: jest.fn(),
    onBusySave: jest.fn(),
    onBusyCancel: jest.fn(),
    onAccount: jest.fn(),
    onRetry: jest.fn(),
  };
  return {
    handlers,
    rendered: render(<ProfileScreen view={view} tabs={tabs} offline={offline} savedAt={offline ? '2026-11-30T07:40:00Z' : undefined} {...handlers} />),
  };
}

describe('step 1, About you', () => {
  it('counts the step, shows the verified number, and asks for the name, an optional email, the area and a portrait', async () => {
    await showAbout(profileStates['about-start'].view).rendered;
    for (const words of ['Step 1 of 4', 'About you', '024 123 4567', 'Verified', 'Your name', 'Email (optional)', 'Town or area you work from', 'Portrait (optional)']) {
      expect(screen.getByText(words)).toBeOnTheScreen();
    }
    expect(screen.getByText("We'll send a code to confirm it. Employers never see it.")).toBeOnTheScreen();
  });

  it('names each problem under its field', async () => {
    await showAbout(profileStates['about-problems'].view).rendered;
    expect(screen.getByText('Add your name, as employers will know you.')).toBeOnTheScreen();
    expect(screen.getByText('Check the email address, such as ama@example.com.')).toBeOnTheScreen();
    expect(screen.getByText('Choose your town or area.')).toBeOnTheScreen();
  });

  // Regression: FINDING-012, an empty name gave the portrait "NN", the initials of "No name yet"
  // Found by /design-review on 2026-12-01
  it('shows no made-up initials while the name is empty', async () => {
    await showAbout(profileStates['about-problems'].view).rendered;
    expect(screen.queryByText('NN', { includeHiddenElements: true })).toBeNull();
  });

  it('searches the places list and chooses one', async () => {
    const { handlers, rendered } = showAbout(profileStates['about-searching'].view);
    await rendered;
    await fireEvent.changeText(screen.getByLabelText('Town or area you work from'), 'Kaso');
    expect(handlers.onPlaceQuery).toHaveBeenCalledWith('Kaso');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Kasoa, Awutu Senya East, Central' }));
    expect(handlers.onChange).toHaveBeenCalledWith(expect.objectContaining({ place: expect.objectContaining({ id: 'place-kasoa' }) }));
  });

  it('takes a portrait from the camera or the photos, and says when the camera is not allowed', async () => {
    const { handlers, rendered } = showAbout(profileStates['about-camera-denied'].view);
    await rendered;
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Take a photo' }));
    await user.press(screen.getByRole('button', { name: 'Choose a photo' }));
    expect(handlers.onTakePortrait).toHaveBeenCalledTimes(1);
    expect(handlers.onChoosePortrait).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The camera isn't allowed. Allow it in your phone's settings, or choose a photo.")).toBeOnTheScreen();
  });

  // Regression: FINDING-010, a refused camera said "allow it in your phone's settings" with no way there
  // Found by /design-review on 2026-12-01
  it('opens the phone settings when the camera is not allowed', async () => {
    const onOpenSettings = jest.fn();
    await render(
      <AboutStepScreen
        view={profileStates['about-camera-denied'].view as AboutStepView}
        offline={false}
        back={back}
        onChange={jest.fn()}
        onPlaceQuery={jest.fn()}
        onTakePortrait={jest.fn()}
        onChoosePortrait={jest.fn()}
        onRemovePortrait={jest.fn()}
        onOpenSettings={onOpenSettings}
        onCodeChange={jest.fn()}
        onConfirmEmail={jest.fn()}
        onSkipEmail={jest.fn()}
        onSave={jest.fn()}
      />,
    );
    await userEvent.setup().press(screen.getByRole('link', { name: 'Open phone settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('saves and goes on from the slab', async () => {
    const { handlers, rendered } = showAbout(profileStates['about-filled'].view);
    await rendered;
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save and go on' }));
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
  });

  it('asks for the code sent to a new email, and lets it wait', async () => {
    const { handlers, rendered } = showAbout(profileStates['about-email-code'].view);
    await rendered;
    expect(screen.getByText('We sent a code to kofi@example.com. Enter it to confirm your email.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm your email' })).toBeDisabled();
    await userEvent.setup().press(screen.getByRole('link', { name: 'Skip, and confirm it later' }));
    expect(handlers.onSkipEmail).toHaveBeenCalledTimes(1);
  });

  it('offline, says it needs signal and keeps what was typed', async () => {
    const { handlers, rendered } = showAbout(profileStates['about-offline'].view, true);
    await rendered;
    // The banner says it needs signal once; the button keeps its words, switched off (FINDING-007).
    expect(screen.getAllByText(needsSignal)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save and go on' })).toBeDisabled();
    expect(screen.getByDisplayValue('Kofi Mensah')).toBeOnTheScreen();
    expect(handlers.onSave).not.toHaveBeenCalled();
  });
});

describe('step 2, Trade and skills', () => {
  it('chooses the main trade, moving it out of the others', async () => {
    const { handlers, rendered } = showTrade(profileStates['trade-chosen'].view);
    await rendered;
    expect(screen.getByText('Step 2 of 4')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getAllByRole('checkbox', { name: 'Tiler' })[0]);
    expect(handlers.onChange).toHaveBeenCalledWith(expect.objectContaining({ primary: 'trade-tiler', others: [] }));
  });

  // Regression: QA-002, Other trades repeated all 11 chips before a main trade was chosen
  // Found by /qa on 2026-11-29
  // Report: .gstack/qa-reports/run-20261129T201301Z/qa-report-127.0.0.1-2026-11-29.md
  it('shows Other trades only once a main trade is chosen', async () => {
    await showTrade(profileStates['trade-start'].view).rendered;
    expect(screen.queryByText('Other trades (up to 2)')).toBeNull();
    expect(screen.getAllByRole('checkbox', { name: 'Mason' })).toHaveLength(1);
    await showTrade(profileStates['trade-chosen'].view).rendered;
    expect(screen.getByText('Other trades (up to 2)')).toBeOnTheScreen();
  });

  it('takes at most two other trades', async () => {
    await showTrade(profileStates['trade-full-others'].view).rendered;
    expect(screen.getByTestId('profile-other-plumber')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Carpenter', checked: true })).not.toBeDisabled();
  });

  it("lists each chosen trade's skills, and marks the worker's own as waiting for review", async () => {
    await showTrade(profileStates['trade-chosen'].view).rendered;
    expect(screen.getByText('Mason skills')).toBeOnTheScreen();
    expect(screen.getByText('Tiler skills')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Block laying', checked: true })).toBeOnTheScreen();
    expect(screen.getByText('Waiting for review')).toBeOnTheScreen();
    // One skill is "it" (FINDING-006: the line used to say "they" for one).
    expect(screen.getByText("Kerb laying: shown on your card once it's been checked.")).toBeOnTheScreen();
  });

  // Regression: FINDING-006, the waiting line joined names with commas and said "they" for one
  // Found by /design-review on 2026-12-01
  it('names two waiting skills in one sentence with "and"', async () => {
    const view = profileStates['trade-chosen'].view;
    const kerb = view.skills.find((skill) => skill.waiting)!;
    const stone = { ...kerb, id: 'skill-kofi-stone', customName: 'Stone carving' };
    await showTrade({ ...view, skills: [...view.skills, stone], values: { ...view.values, skills: [...view.values.skills, stone.id] } }).rendered;
    expect(screen.getByText("Kerb laying and Stone carving: shown on your card once they've been checked.")).toBeOnTheScreen();
  });

  it('shows the work history, a job at a time, each with a way to remove it', async () => {
    const { handlers, rendered } = showTrade(profileStates['trade-chosen'].view);
    await rendered;
    expect(screen.getByText('Mason · Kasoa market stalls')).toBeOnTheScreen();
    expect(screen.getByText('3 years · Kasoa')).toBeOnTheScreen();
    expect(screen.getByText('2 years')).toBeOnTheScreen();
    // Removing asks once first (FINDING-004).
    const user = userEvent.setup();
    await user.press(screen.getByTestId('profile-job-remove-job-1'));
    await user.press(screen.getByTestId('profile-job-remove-yes-job-1'));
    expect(handlers.onRemoveHistory).toHaveBeenCalledWith('job-1');
  });

  it("names the problems with a custom skill and a job before they're added", async () => {
    await showTrade(profileStates['trade-adding'].view).rendered;
    expect(screen.getByText('Give the skill a short name, from 2 to 60 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Add the company or project.')).toBeOnTheScreen();
    expect(screen.getByText('Give whole years, from 0 to 60.')).toBeOnTheScreen();
  });

  it('needs the main trade before it saves', async () => {
    await showTrade(profileStates['trade-problems'].view).rendered;
    expect(screen.getByText('Choose your main trade.')).toBeOnTheScreen();
  });

  // Regression: FINDING-004, Remove deleted a work-history job on one tap
  // Found by /design-review on 2026-12-01
  it('asks once before removing a job, and keeps it when told to', async () => {
    const view = profileStates['trade-chosen'].view;
    const job = view.history[0]!.id;
    const { handlers, rendered } = showTrade(view);
    await rendered;
    const user = userEvent.setup();
    await user.press(screen.getByTestId(`profile-job-remove-${job}`));
    expect(handlers.onRemoveHistory).not.toHaveBeenCalled();
    expect(screen.getByText('Remove this job?')).toBeOnTheScreen();
    await user.press(screen.getByRole('link', { name: 'Keep it' }));
    expect(screen.queryByText('Remove this job?')).toBeNull();
    expect(handlers.onRemoveHistory).not.toHaveBeenCalled();
    await user.press(screen.getByTestId(`profile-job-remove-${job}`));
    await user.press(screen.getByTestId(`profile-job-remove-yes-${job}`));
    expect(handlers.onRemoveHistory).toHaveBeenCalledWith(job);
  });
});

describe('step 3, Availability', () => {
  it('names what matching needs when it is missing or wrong', async () => {
    await showAvailability(profileStates['availability-problems'].view).rendered;
    expect(screen.getByText('Step 3 of 4')).toBeOnTheScreen();
    expect(screen.getByText('Choose at least one day.')).toBeOnTheScreen();
    expect(screen.getByText('Give an amount in cedis, such as 150 or 150.50.')).toBeOnTheScreen();
    expect(screen.getByText('Give whole kilometres, from 1 to 200.')).toBeOnTheScreen();
  });

  it('keeps the working days in week order, and says the daily rate is not on the card', async () => {
    const { handlers, rendered } = showAvailability({ ...profileStates['availability-start'].view, values: { ...profileStates['availability-start'].view.values, days: ['fri'] } });
    await rendered;
    await userEvent.setup().press(screen.getByRole('checkbox', { name: 'Monday' }));
    expect(handlers.onChange).toHaveBeenCalledWith(expect.objectContaining({ days: ['mon', 'fri'] }));
    expect(screen.getByText("What you'd expect for a day's work. It isn't shown on your card.")).toBeOnTheScreen();
  });

  it('chooses the start day from today on, and saves', async () => {
    const { handlers, rendered } = showAvailability(profileStates['availability-filled'].view);
    await rendered;
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Wed 2 Dec' }));
    expect(handlers.onChange).toHaveBeenCalledWith(expect.objectContaining({ availableFrom: '2026-12-02' }));
    // A month back, the days before today can't be chosen.
    await user.press(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('button', { name: 'Sun 29 Nov' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mon 30 Nov' })).not.toBeDisabled();
    await user.press(screen.getByRole('button', { name: 'Save and go on' }));
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
  });
});

describe('step 4, Review and publish', () => {
  it("names what publishing needs, and opens the step to add it", async () => {
    const { handlers, rendered } = showReview(profileStates['review-needs'].view);
    await rendered;
    // Said once, as a row per field (FINDING-005), not a banner and a link for each as well.
    expect(screen.getByText('Before you publish')).toBeOnTheScreen();
    for (const row of ['Add your main trade', 'Add your working days', "Add how far you'll travel", 'Add your daily rate']) {
      expect(screen.getByRole('button', { name: row })).toBeOnTheScreen();
    }
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: "Add what's missing" }));
    expect(handlers.onAdd).toHaveBeenCalledWith('primary_trade');
    await user.press(screen.getByRole('button', { name: 'Add your daily rate' }));
    expect(handlers.onAdd).toHaveBeenLastCalledWith('daily_rate');
  });

  it('shows the card as employers will see it, with nothing that is not on the card, and publishes', async () => {
    const { handlers, rendered } = showReview(profileStates['review-ready'].view);
    await rendered;
    for (const words of ['Kofi Mensah', 'Kasoa, Central', 'New on Kraphtsmen', 'Mason', 'Block laying, Plastering, Floor tiles', '8 years', 'Twi, English, Ga', '12 of 13 filled', 'Add a portrait.']) {
      expect(screen.getByText(words)).toBeOnTheScreen();
    }
    // No phone, no expected rate on the card.
    expect(screen.queryByText('024 123 4567')).toBeNull();
    expect(screen.queryByText(/GHS/)).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Publish your profile' }));
    expect(handlers.onPublish).toHaveBeenCalledTimes(1);
  });

  it('when publishing is refused, names the fields it needs, once', async () => {
    await showReview(profileStates['review-refused'].view).rendered;
    expect(screen.getByText('Before you publish')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add your daily rate' })).toBeOnTheScreen();
    expect(screen.queryByText('Some details are still missing. Add them, then publish.')).toBeNull();
  });

  it('once published, says so and goes back to the profile', async () => {
    const { handlers, rendered } = showReview(profileStates['review-published'].view);
    await rendered;
    // FINDING-001 (/design-review): publishing used to change only the button's words.
    expect(screen.getByText('Published')).toBeOnTheScreen();
    expect(screen.getByText('Verified employers can see your card.')).toBeOnTheScreen();
    expect(screen.getByText('Employers can see your profile')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Finish later' })).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Back to your profile' }));
    expect(handlers.onFinishLater).toHaveBeenCalled();
  });
});

describe('the Profile tab', () => {
  it('loads, fails with a way to try again, and starts a profile not yet begun', async () => {
    const loading = showProfile(profileStates['tab-loading'].view);
    await loading.rendered;
    expect(screen.getByLabelText('Loading your profile')).toBeOnTheScreen();

    const failed = showProfile(profileStates['tab-error'].view);
    await failed.rendered;
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(failed.handlers.onRetry).toHaveBeenCalledTimes(1);

    const empty = showProfile(profileStates['tab-empty'].view);
    await empty.rendered;
    expect(screen.getByText("Employers can't see your profile yet")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Build your profile' }));
    expect(empty.handlers.onBuild).toHaveBeenCalledTimes(1);
  });

  it('says a published profile is seen, and unpublishes it', async () => {
    const { handlers, rendered } = showProfile(profileStates['tab-published'].view);
    await rendered;
    expect(screen.getByText('Published')).toBeOnTheScreen();
    expect(screen.getByText('Employers can see your profile')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Publish your profile' })).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Hide my profile' }));
    expect(handlers.onUnpublish).toHaveBeenCalledTimes(1);
  });

  it('publishes again from the slab', async () => {
    const { handlers, rendered } = showProfile(profileStates['tab-ready-to-publish'].view);
    await rendered;
    expect(screen.getByText('Not published')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Publish your profile' }));
    expect(handlers.onPublish).toHaveBeenCalledTimes(1);
  });

  it('says a published card is hidden while a field publishing needs is missing, and opens the steps', async () => {
    const { handlers, rendered } = showProfile(profileStates['tab-held'].view);
    await rendered;
    expect(screen.getByText('Hidden for now')).toBeOnTheScreen();
    // FINDING-008: a card that's already hidden doesn't offer "Hide my profile".
    expect(screen.queryByRole('button', { name: 'Hide my profile' })).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Finish your profile' }));
    expect(handlers.onBuild).toHaveBeenCalledTimes(1);
  });

  it('moves the availability between "Available now" and "Busy until"', async () => {
    const available = showProfile(profileStates['tab-published'].view);
    await available.rendered;
    expect(screen.getByText('Available now')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Set busy until a day' }));
    expect(available.handlers.onBusyOpen).toHaveBeenCalledTimes(1);

    const choosing = showProfile(profileStates['tab-choosing-day'].view);
    await choosing.rendered;
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Thu 10 Dec' }));
    expect(choosing.handlers.onBusyDay).toHaveBeenCalledWith('2026-12-10');
    await user.press(screen.getByRole('button', { name: 'Save the day' }));
    expect(choosing.handlers.onBusySave).toHaveBeenCalledTimes(1);

    const busy = showProfile(profileStates['tab-busy'].view);
    await busy.rendered;
    expect(screen.getByText('Busy until Tue 8 Dec')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: "I'm available now" }));
    expect(busy.handlers.onAvailableNow).toHaveBeenCalledTimes(1);
  });

  it('shows each section with its way to edit', async () => {
    const { handlers, rendered } = showProfile(profileStates['tab-published'].view);
    await rendered;
    expect(screen.getByLabelText('GHS 150 a day')).toBeOnTheScreen();
    expect(screen.getByText('20 km')).toBeOnTheScreen();
    expect(screen.getByText('Tue 1 Dec')).toBeOnTheScreen();
    expect(screen.getByText(/Kerb laying \(waiting for review\)/)).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByTestId('profile-edit-about'));
    await user.press(screen.getByTestId('profile-edit-trade'));
    await user.press(screen.getByTestId('profile-edit-availability'));
    expect(handlers.onEdit.mock.calls).toEqual([['about'], ['trade'], ['availability']]);
    await user.press(screen.getByRole('button', { name: 'Account and settings' }));
    expect(handlers.onAccount).toHaveBeenCalledTimes(1);
  });

  // Regression: FINDING-009, three buttons a screen reader heard as just "Edit"
  // Found by /design-review on 2026-12-01
  it('names what each Edit button acts on, for a screen reader', async () => {
    await showProfile(profileStates['tab-published'].view).rendered;
    for (const name of ['Edit about you', 'Edit your trade and skills', 'Edit when and where you work']) {
      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    }
  });

  it('names the job each Remove button acts on, for a screen reader', async () => {
    await showTrade(profileStates['trade-chosen'].view).rendered;
    expect(screen.getByRole('button', { name: 'Remove Mason · Kasoa market stalls' })).toBeOnTheScreen();
  });

  it('offline, shows what was saved and holds the changes', async () => {
    const { handlers, rendered } = showProfile(profileStates['tab-offline'].view, true);
    await rendered;
    expect(screen.getByText(/You're offline\. Showing what was saved at/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Hide my profile' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Set busy until a day' })).toBeDisabled();
    expect(handlers.onUnpublish).not.toHaveBeenCalled();
  });

  it("names the worker's card from the profile", async () => {
    await showProfile({ ...(profileStates['tab-published'].view as Extract<ProfileView, { status: 'ready' }>), profile: kofiProfile }).rendered;
    expect(screen.getAllByText('Kofi Mensah').length).toBeGreaterThan(0);
  });
});
