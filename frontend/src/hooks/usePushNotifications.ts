import { useCallback, useEffect, useState } from 'react';
import { getVapidPublicKey, isWebPushSupported, subscribeToWebPush, unsubscribeFromWebPush } from '@/infra/platform';
import { services } from '@/infra/services';

export function usePushNotifications(visible: boolean, messages: { enableError: string; saveError: string }) {
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void services.getPushSubscriptionStatus().then((res) => {
      if (active && res.result === 'done') setPushSubscribed(res.status.subscribed);
    });
    return () => {
      active = false;
    };
  }, [visible]);

  const togglePush = useCallback(
    async (next: boolean) => {
      if (pushBusy) return;
      setPushBusy(true);
      setPushNote(null);
      try {
        if (next) {
          const sub = await subscribeToWebPush();
          if (!sub) {
            setPushSubscribed(false);
            setPushNote(messages.enableError);
            return;
          }
          const saved = await services.savePushSubscription(sub);
          if (saved.result !== 'done') {
            setPushSubscribed(false);
            setPushNote(messages.saveError);
            return;
          }
          setPushSubscribed(saved.subscribed);
        } else {
          const endpoint = await unsubscribeFromWebPush();
          const removed = await services.removePushSubscription(endpoint ?? undefined);
          setPushSubscribed(removed.result === 'done' ? removed.subscribed : false);
        }
      } finally {
        setPushBusy(false);
      }
    },
    [pushBusy, messages.enableError, messages.saveError],
  );

  return {
    supported: isWebPushSupported(),
    vapidConfigured: Boolean(getVapidPublicKey()),
    pushSubscribed,
    pushBusy,
    pushNote,
    togglePush,
  };
}
