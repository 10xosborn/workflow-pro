import { BackToStart } from '@/lib/dev-route';

// /__states/worker-contract, in dev builds only. A release build folds `__DEV__` to false and keeps
// just the redirect, so the page and its fixtures (src/dev) never ship: `npm run release:check`.
export default __DEV__ ? require('@/dev/pages/WorkerContractPage').default : BackToStart;
