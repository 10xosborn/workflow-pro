// The admin panel's words, in en-GB (CLAUDE.md: every string through one place). The panel is for
// WorkFlow Pro's own team, so it has English only.
export const messages = {
  title: "WorkFlow Pro admin",
  signIn: {
    heading: "Sign in",
    intro: "For WorkFlow Pro's team only. You'll need your password and your authenticator app.",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    failed: "That email and password don't match.",
    unavailable: "Sign-in isn't working right now. Try again in a minute.",
  },
  secondFactor: {
    heading: "Your authenticator code",
    intro: "Enter the 6-digit code your authenticator app shows for WorkFlow Pro.",
    code: "Code",
    submit: "Confirm code",
    wrong: "That code doesn't match. Codes change every 30 seconds: use the one showing now.",
    setUpHeading: "Set up your authenticator app",
    setUpIntro:
      "Admins sign in with a code from an authenticator app as well as a password. Scan this with the app, or type the key into it, then enter the code it shows.",
    setUpKey: "Key",
    setUpStart: "Set up the app",
    setUpQr: "QR code for the authenticator app",
    backupNote:
      "There are no recovery codes. Set up a second authenticator on another device too, so losing one phone doesn't lock you out.",
    failed: "That didn't work. Try again.",
  },
  dashboard: {
    heading: "Ops issues",
    intro: "Problems a job, function or trigger met without failing its caller. Each needs a look.",
    none: "No open issues.",
    loadFailed: "The issues couldn't load. Refresh the page to try again.",
    columns: { when: "When", source: "Source", code: "Code", detail: "Detail", ref: "Ref" },
    notAdmin: "This account isn't a WorkFlow Pro admin. Sign out and use an admin account.",
  },
  signOut: "Sign out",
  idle: "You were signed out after 30 minutes without activity.",
} as const;
