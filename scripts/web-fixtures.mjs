// Opens the app's screens in the browser with demo data: no accounts, no Docker, no phone.
//   npm run web:fixtures
// It starts the Expo web build of apps/mobile in fixtures mode (PLAN.md, section 2), which opens on
// /__states: every screen in each of its states (README, Tier 0). Stop it with Ctrl+C.
import { runExpo } from './lib/expo-cli.mjs';

const child = runExpo(['start', '--web'], { ...process.env, EXPO_PUBLIC_APP_ENV: 'fixtures', EXPO_NO_TELEMETRY: '1' });
child.on('exit', (code) => process.exit(code ?? 1));
