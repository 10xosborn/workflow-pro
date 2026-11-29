import { useNetworkState } from 'expo-network';

// Whether the phone has a connection, for the offline banners (DESIGN.md, States). Until the
// phone has answered, assume it's online, so nothing blocks for no reason; a request that fails
// for want of signal still says so.
export function useOnline(): boolean {
  const { isConnected, isInternetReachable } = useNetworkState();
  return isConnected !== false && isInternetReachable !== false;
}
