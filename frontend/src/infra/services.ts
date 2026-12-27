import AsyncStorage from '@react-native-async-storage/async-storage';
import { type ApiClient, ApiError, AuthError, createApiClient, NotMemberError } from '@/infra/api-client';
import { getIdToken } from '@/infra/auth';
import { AccountChangedError, createServiceCore, type RemovableStorage, type SyncResult } from '@/infra/services/core';
import { createProfileServices } from '@/infra/services/profile';
import { createSocialServices } from '@/infra/services/social';
import { createWorkoutServices } from '@/infra/services/workouts';

export type { RemovableStorage, SyncResult };
export { AccountChangedError, ApiError, AuthError, NotMemberError };

// Everything the screens use, on top of an API client.
export function createServices(api: ApiClient, storage: RemovableStorage = AsyncStorage) {
  const core = createServiceCore(api, storage);
  return {
    api,
    outboxFor: core.outboxFor,
    savedFeedFor: core.savedFeedFor,
    ...createWorkoutServices(api, core),
    ...createSocialServices(api, core),
    ...createProfileServices(api, core),
  };
}

export type Services = ReturnType<typeof createServices>;

const API_URL = process.env.EXPO_PUBLIC_ROKU_API_URL ?? '';

export const services = createServices(createApiClient({ url: API_URL, getIdToken }));
