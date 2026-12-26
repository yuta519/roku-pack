import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { getSession, getSignedInUser } from '@/infra/auth';
import { services } from '@/infra/services';
import { useSessionChange } from '@/ui/use-session';

type NotificationsContextValue = {
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  refreshUnread: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsContextValue>({
  unreadCount: 0,
  setUnreadCount: () => {},
  refreshUnread: async () => {},
});

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!getSignedInUser()) {
      setUnreadCount(0);
      return;
    }
    const generation = getSession()?.generation;
    try {
      const res = await services.loadNotifications();
      if (getSession()?.generation !== generation) return;
      if (res.result === 'done' && res.page) {
        setUnreadCount(res.page.unread_count);
      }
    } catch {
      // Fail silently so tab bar and account menu never break.
    }
  }, []);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  useSessionChange(() => {
    setUnreadCount(0);
    refreshUnread();
  });

  return (
    <NotificationsContext.Provider value={{ unreadCount, setUnreadCount, refreshUnread }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
