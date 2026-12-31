// Native connectivity adapter backed by @react-native-community/netinfo (issue 191).
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

let cachedOnline = true;
let listeningToNetInfo = false;

function stateIsOnline(state: NetInfoState): boolean {
  if (state.isConnected === false || state.isInternetReachable === false) return false;
  return true;
}

function ensureNetInfoSubscription(): void {
  if (listeningToNetInfo) return;
  listeningToNetInfo = true;
  NetInfo.fetch()
    .then((state) => {
      cachedOnline = stateIsOnline(state);
    })
    .catch(() => {});
  NetInfo.addEventListener((state) => {
    cachedOnline = stateIsOnline(state);
  });
}

export function isOnline(): boolean {
  ensureNetInfoSubscription();
  return cachedOnline;
}

export function onOnline(listener: () => void): () => void {
  let prevOnline = cachedOnline;
  const unsubscribe = NetInfo.addEventListener((state) => {
    const nextOnline = stateIsOnline(state);
    cachedOnline = nextOnline;
    if (!prevOnline && nextOnline) listener();
    prevOnline = nextOnline;
  });
  return () => {
    unsubscribe();
  };
}
