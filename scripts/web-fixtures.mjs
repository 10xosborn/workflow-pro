// Opens the app's screens in the browser with demo data: no accounts, no Docker, no phone.
//   npm run web:fixtures
// It starts the Expo web build of apps/mobile in fixtures mode (PLAN.md, section 2), which opens on
// /__states: every screen in each of its states (README, Tier 0). Stop it with Ctrl+C.
import { runExpo } from './lib/expo-cli.mjs';

// --localhost: only this PC can open the dev server. Expo's default serves it, and with it the
// app's source, to everyone on the same Wi-Fi.
const child = runExpo(['start', '--web', '--localhost'], { ...process.env, EXPO_PUBLIC_APP_ENV: 'fixtures', EXPO_NO_TELEMETRY: '1' });
child.on('exit', (code) => process.exit(code ?? 1));
