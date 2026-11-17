import type { ReactElement } from 'react';

import { AccountScreen } from '@/features/account/AccountScreen';
import { CodeScreen } from '@/features/account/CodeScreen';
import { LegalScreen } from '@/features/account/LegalScreen';
import { PhoneScreen } from '@/features/account/PhoneScreen';
import { SetupScreen } from '@/features/account/SetupScreen';
import { WelcomeScreen } from '@/features/account/WelcomeScreen';
import i18n from '@/i18n';

// The sign-in, setup and account screens (P1 sign-in, step 3) in each state, for the state pages.
// Each control moves the demo to the state it would lead to, so nothing on a page is dead.
type Go = (state: SignInState) => void;

const t = i18n.t.bind(i18n);
const phone = '024 123 4567';
const none = { adult: false, terms: false, privacy: false };
const all = { adult: true, terms: true, privacy: true };

const welcome = (role: 'worker' | 'employer' | null, offline = false) => (go: Go) => (
  <WelcomeScreen
    role={role}
    offline={offline}
    onChoose={(chosen) => go(chosen === 'worker' ? 'welcome-worker' : 'welcome-employer')}
    onContinue={() => go('phone-empty')}
    onSignIn={() => go('phone-empty')}
  />
);

const phoneScreen = (props: { phone: string; error?: string; sending?: boolean; offline?: boolean }) => (go: Go) => (
  <PhoneScreen
    phone={props.phone}
    onChangePhone={() => go('phone-typed')}
    error={props.error}
    sending={props.sending ?? false}
    offline={props.offline}
    onSend={() => go('code-empty')}
    onBack={() => go('welcome-none')}
  />
);

const codeScreen = (props: { code: string; error?: string; confirming?: boolean; resendIn?: number; resent?: boolean; offline?: boolean }) => (go: Go) => (
  <CodeScreen
    sentTo={phone}
    channel="sms"
    code={props.code}
    onChangeCode={() => go('code-partial')}
    onConfirm={() => go('setup-applying')}
    error={props.error}
    confirming={props.confirming ?? false}
    resendIn={props.resendIn ?? 0}
    resending={false}
    resent={props.resent}
    offline={props.offline}
    onResend={() => go('code-resent')}
    onBack={() => go('phone-typed')}
  />
);

const setup = (view: Parameters<typeof SetupScreen>[0]['view'], offline = false) => (go: Go) => (
  <SetupScreen
    view={view}
    offline={offline}
    onRetry={() => go('setup-role')}
    onChooseRole={() => go('setup-role-chosen')}
    onSaveRole={() => go('setup-agreements')}
    onTick={() => go('setup-agreements-ticked')}
    onAgree={() => go('account-worker')}
    onOpenDocument={(kind) => go(kind === 'terms' ? 'legal-terms' : 'legal-privacy')}
    onSignOut={() => go('welcome-none')}
  />
);

const account = (view: Parameters<typeof AccountScreen>[0]['view'], offline = false) => (go: Go) => (
  <AccountScreen
    view={view}
    offline={offline}
    onRetry={() => go('account-worker')}
    onSwitchRole={(role) => go(role === 'worker' ? 'account-worker' : 'account-employer')}
    onSignOut={() => go('welcome-none')}
    onOpenDocument={(kind) => go(kind === 'terms' ? 'legal-terms' : 'legal-privacy')}
  />
);

const ready = { status: 'ready' as const, signedInWith: phone, switching: false, signingOut: false };

export const signInStates = {
  'welcome-none': welcome(null),
  'welcome-worker': welcome('worker'),
  'welcome-employer': welcome('employer'),
  'welcome-offline': welcome(null, true),

  'phone-empty': phoneScreen({ phone: '' }),
  'phone-typed': phoneScreen({ phone }),
  'phone-invalid': phoneScreen({ phone: '024 123 45', error: t('phone.problem.wrongLength') }),
  'phone-sending': phoneScreen({ phone, sending: true }),
  'phone-too-many': phoneScreen({ phone, error: t('failure.tooManyCodes') }),
  'phone-offline': phoneScreen({ phone, offline: true }),

  'code-empty': codeScreen({ code: '', resendIn: 42 }),
  'code-partial': codeScreen({ code: '482', resendIn: 37 }),
  'code-confirming': codeScreen({ code: '482913', confirming: true, resendIn: 31 }),
  'code-wrong': codeScreen({ code: '', error: t('failure.codeWrong'), resendIn: 0 }),
  'code-resent': codeScreen({ code: '', resent: true, resendIn: 60 }),
  'code-offline': codeScreen({ code: '', offline: true, resendIn: 0 }),

  'setup-loading': setup({ status: 'loading' }),
  'setup-applying': setup({ status: 'applying' }),
  'setup-error': setup({ status: 'error', message: t('setup.loadFailed') }),
  'setup-role': setup({ status: 'role', role: null, saving: false }),
  'setup-role-chosen': setup({ status: 'role', role: 'employer', saving: false }),
  'setup-role-refused': setup({ status: 'role', role: 'worker', saving: false, error: t('refusal.phoneRequired') }),
  'setup-agreements': setup({ status: 'agreements', ticked: none, saving: false }),
  'setup-agreements-ticked': setup({ status: 'agreements', ticked: all, saving: false }),
  'setup-agreements-saving': setup({ status: 'agreements', ticked: all, saving: true }),
  'setup-agreements-offline': setup({ status: 'agreements', ticked: all, saving: false }, true),
  'setup-suspended': setup({ status: 'blocked', reason: 'suspended' }),
  'setup-deleted': setup({ status: 'blocked', reason: 'deleted' }),

  'account-worker': account({ ...ready, role: 'worker' }),
  'account-employer': account({ ...ready, role: 'employer', signedInWith: 'client.abroad@example.com' }),
  'account-switching': account({ ...ready, role: 'worker', switching: true }),
  'account-refused': account({ ...ready, role: 'employer', signedInWith: 'client.abroad@example.com', error: t('refusal.phoneRequired') }),
  'account-loading': account({ status: 'loading' }),
  'account-error': account({ status: 'error', message: t('account.loadFailed') }),
  'account-offline': account({ ...ready, role: 'worker' }, true),

  'legal-terms': (go: Go) => <LegalScreen kind="terms" onBack={() => go('setup-agreements')} />,
  'legal-privacy': (go: Go) => <LegalScreen kind="privacy" onBack={() => go('setup-agreements')} />,
} satisfies Record<string, (go: Go) => ReactElement>;

export type SignInState = keyof typeof signInStates;
