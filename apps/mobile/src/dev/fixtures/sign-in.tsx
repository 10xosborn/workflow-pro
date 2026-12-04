import type { ReactElement } from 'react';

import { AccountScreen } from '@/features/account/AccountScreen';
import { CodeScreen } from '@/features/account/CodeScreen';
import { ConsentsScreen, type ConsentsView } from '@/features/account/ConsentsScreen';
import { DeleteAccountScreen, type CompaniesView, type DeleteAccountView } from '@/features/account/DeleteAccountScreen';
import { EmailScreen, type EmailMode } from '@/features/account/EmailScreen';
import { LegalScreen } from '@/features/account/LegalScreen';
import { PhoneScreen } from '@/features/account/PhoneScreen';
import { ForgotPasswordScreen, ResetPasswordScreen } from '@/features/account/ResetPasswordScreen';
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
    onUseEmail={() => go('email-sign-in')}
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

const email = 'client.abroad@example.com';

const emailScreen =
  (mode: EmailMode, props: { email?: string; password?: string; emailError?: string; passwordError?: string; error?: string; working?: boolean; offline?: boolean } = {}) =>
  (go: Go) => (
    <EmailScreen
      mode={mode}
      email={props.email ?? ''}
      password={props.password ?? ''}
      onChangeEmail={() => {}}
      onChangePassword={() => {}}
      emailError={props.emailError}
      passwordError={props.passwordError}
      error={props.error}
      working={props.working ?? false}
      offline={props.offline}
      onSubmit={() => go(mode === 'sign-up' ? 'email-code' : 'setup-agreements')}
      onSwitchMode={() => go(mode === 'sign-up' ? 'email-sign-in' : 'email-sign-up')}
      onForgotPassword={() => go('forgot-password')}
      onBack={() => go('phone-empty')}
    />
  );

const resetScreen = (props: { code: string; password: string; codeError?: string; passwordError?: string; saving?: boolean; resendIn?: number }) => (go: Go) => (
  <ResetPasswordScreen
    sentTo={email}
    code={props.code}
    onChangeCode={() => {}}
    password={props.password}
    onChangePassword={() => {}}
    codeError={props.codeError}
    passwordError={props.passwordError}
    saving={props.saving ?? false}
    resendIn={props.resendIn ?? 0}
    resending={false}
    onSave={() => go('account-employer')}
    onResend={() => go('reset-password')}
    onBack={() => go('forgot-password')}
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

const account = (view: Parameters<typeof AccountScreen>[0]['view'], offline = false, sending = { waiting: 0, notAccepted: 0 }) => (go: Go) => (
  <AccountScreen
    view={view}
    offline={offline}
    sending={sending}
    onOpenSending={() => go('account-worker')}
    onRetry={() => go('account-worker')}
    onSwitchRole={(role) => go(role === 'worker' ? 'account-worker' : 'account-employer')}
    onSignOut={() => go('welcome-none')}
    onOpenDocument={(kind) => go(kind === 'terms' ? 'legal-terms' : 'legal-privacy')}
    onOpenConsents={() => go('consents-on')}
    onDeleteAccount={() => go('delete-confirm')}
  />
);

const consentsScreen = (view: ConsentsView, offline = false) => (go: Go) => (
  <ConsentsScreen
    view={view}
    offline={offline}
    onBack={() => go('account-worker')}
    onRetry={() => go('consents-on')}
    onTurnOn={() => go('consents-on')}
    onTurnOff={() => go('consents-location-off')}
    onOpenPrivacy={() => go('legal-privacy')}
  />
);

const consent = (on: boolean) => ({ on, given: true });

// An owner of three companies: one an admin takes over, one with a team but no admin, one alone.
const ownerCompanies: CompaniesView = {
  status: 'ready',
  companies: [
    { orgId: 'o-1', orgName: 'Darko Works Ltd', successor: { name: 'Kwame Nkansah' }, hasTeam: true },
    { orgId: 'o-2', orgName: 'Annor Builders Ltd', successor: null, hasTeam: true },
    { orgId: 'o-3', orgName: 'Asante Homes Ltd', successor: null, hasTeam: false },
  ],
};

const deleteScreen = (view: DeleteAccountView, offline = false, companies?: CompaniesView) => (go: Go) => (
  <DeleteAccountScreen
    view={view}
    companies={companies}
    offline={offline}
    onDelete={() => go('delete-code')}
    onChangeCode={() => {}}
    onConfirmCode={() => go('welcome-deleted')}
    onResendCode={() => go('delete-code-resent')}
    onChangePassword={() => {}}
    onConfirmPassword={() => go('welcome-deleted')}
    onBack={() => go('account-worker')}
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

  'email-sign-in': emailScreen('sign-in'),
  'email-sign-in-filled': emailScreen('sign-in', { email, password: 'site-diary-2026' }),
  'email-wrong-password': emailScreen('sign-in', { email, password: 'site-diary-2026', error: t('failure.wrongPassword') }),
  'email-signing-in': emailScreen('sign-in', { email, password: 'site-diary-2026', working: true }),
  'email-sign-up': emailScreen('sign-up'),
  'email-sign-up-weak': emailScreen('sign-up', { email, password: 'short', passwordError: t('password.problem.short') }),
  'email-bad-address': emailScreen('sign-up', { email: 'client.abroad@', emailError: t('email.problem.malformed') }),
  'email-offline': emailScreen('sign-in', { email, offline: true }),
  'email-code': (go: Go) => (
    <CodeScreen
      sentTo={email}
      channel="email"
      note={t('code.existingAccount')}
      code=""
      onChangeCode={() => {}}
      onConfirm={() => go('setup-agreements')}
      confirming={false}
      resendIn={48}
      resending={false}
      onResend={() => go('email-code')}
      onBack={() => go('email-sign-up')}
    />
  ),
  'forgot-password': (go: Go) => (
    <ForgotPasswordScreen email="" onChangeEmail={() => {}} sending={false} onSend={() => go('reset-password')} onBack={() => go('email-sign-in')} />
  ),
  'forgot-password-sending': (go: Go) => (
    <ForgotPasswordScreen email={email} onChangeEmail={() => {}} sending onSend={() => go('reset-password')} onBack={() => go('email-sign-in')} />
  ),
  'reset-password': resetScreen({ code: '', password: '', resendIn: 55 }),
  'reset-password-filled': resetScreen({ code: '730184', password: 'new-site-diary-2026' }),
  'reset-password-wrong-code': resetScreen({ code: '', password: 'new-site-diary-2026', codeError: t('failure.codeWrong') }),
  'reset-password-saving': resetScreen({ code: '730184', password: 'new-site-diary-2026', saving: true }),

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
  'account-sending': account({ ...ready, role: 'worker' }, false, { waiting: 3, notAccepted: 1 }),

  'consents-on': consentsScreen({ status: 'ready', consents: { location: consent(true), photos: consent(true) } }),
  'consents-location-off': consentsScreen({ status: 'ready', consents: { location: consent(false), photos: consent(true) } }),
  'consents-changing': consentsScreen({ status: 'ready', consents: { location: consent(true), photos: consent(false) }, changing: 'photos' }),
  'consents-failed': consentsScreen({
    status: 'ready',
    consents: { location: consent(true), photos: consent(false) },
    failed: { consent: 'photos', message: t('failure.needsSignal') },
  }),
  'consents-offline': consentsScreen({ status: 'ready', consents: { location: consent(true), photos: consent(true) } }, true),
  'consents-loading': consentsScreen({ status: 'loading' }),
  'consents-error': consentsScreen({ status: 'error' }),

  'delete-confirm': deleteScreen({ status: 'confirm', deleting: false }),
  'delete-deleting': deleteScreen({ status: 'confirm', deleting: true }),
  'delete-failed': deleteScreen({ status: 'confirm', deleting: false, error: t('deleteAccount.failed') }),
  'delete-code': deleteScreen({ status: 'code', sentTo: phone, code: '', working: false, resendIn: 42, resending: false }),
  'delete-code-resend': deleteScreen({ status: 'code', sentTo: phone, code: '4829', working: false, resendIn: 0, resending: false }),
  'delete-code-resent': deleteScreen({ status: 'code', sentTo: phone, code: '', working: false, resendIn: 60, resending: false, resent: true }),
  'delete-password': deleteScreen({ status: 'password', password: '', working: false }),
  'delete-offline': deleteScreen({ status: 'confirm', deleting: false }, true),
  'delete-owner': deleteScreen({ status: 'confirm', deleting: false }, false, ownerCompanies),
  'delete-owner-loading': deleteScreen({ status: 'confirm', deleting: false }, false, { status: 'loading' }),
  'delete-owner-failed': (go: Go) => deleteScreen({ status: 'confirm', deleting: false }, false, { status: 'failed', onRetry: () => go('delete-owner') })(go),
  'welcome-deleted': (go: Go) => (
    <WelcomeScreen role={null} accountDeleted onChoose={() => go('welcome-worker')} onContinue={() => go('phone-empty')} onSignIn={() => go('phone-empty')} />
  ),

  'legal-terms': (go: Go) => <LegalScreen kind="terms" onBack={() => go('setup-agreements')} />,
  'legal-privacy': (go: Go) => <LegalScreen kind="privacy" onBack={() => go('setup-agreements')} />,
} satisfies Record<string, (go: Go) => ReactElement>;

export type SignInState = keyof typeof signInStates;
