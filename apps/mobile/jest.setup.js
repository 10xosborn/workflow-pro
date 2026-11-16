// Gesture Handler 3 binds itself to the worklets UI runtime at start-up. Under Jest, worklets runs
// its web build, which refuses that call, so it answers "no runtime" here instead, as on web.
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual('react-native-worklets'),
  getUIRuntimeHolder: () => undefined,
}));

// Reanimated's own test setup: animations run on fake timers and animated styles can be read.
require('react-native-reanimated').setUpTests();

// Gesture Handler's own mocks for its native module and components.
require('react-native-gesture-handler/jestSetup');

// Safe-area insets read as zero, with or without a provider around the screen.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// The app's strings, as the root layout loads them.
require('./src/i18n');
