import { BackToStart } from '@/lib/dev-route';

// /__states/components, in dev builds only. A release build folds `__DEV__` to false and keeps just
// the redirect, so the page and its sample copy (src/dev) never ship: `npm run release:check`.
export default __DEV__ ? require('@/dev/pages/ComponentsPage').default : BackToStart;
