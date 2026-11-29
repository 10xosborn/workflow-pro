import { Redirect } from 'expo-router';

// What a dev-only route shows in a release build, where the bundler has left its page out: anyone
// who opens the address lands on the first screen instead.
export function BackToStart() {
  return <Redirect href="/" />;
}
