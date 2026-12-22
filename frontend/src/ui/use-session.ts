import { useEffect, useRef } from 'react';

import { onSessionChange } from '@/infra/auth';

// Runs `onChange` on every sign-in, sign-out or invalidation, so a screen clears its private views at once.
export function useSessionChange(onChange: () => void) {
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => onSessionChange(() => latest.current()), []);
}
