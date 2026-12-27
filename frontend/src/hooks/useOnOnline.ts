import { useEffect } from 'react';
import { onOnline } from '@/infra/platform';

// Subscribes to the platform's online event for the lifetime of the component.
export function useOnOnline(listener: () => void) {
  useEffect(() => {
    return onOnline(listener);
  }, [listener]);
}
