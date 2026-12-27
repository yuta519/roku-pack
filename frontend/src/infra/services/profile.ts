import type { PersistedBadgeUnlocks } from '@/domain/badges';
import { type EditableMemberProfile, sanitizeEditableProfile } from '@/domain/editable-profile';
import type { CreatedMcpToken, McpScope, McpTokenRecord } from '@/domain/mcp-tokens';
import type { PetProfile, PetSpecies } from '@/domain/pet/pet';
import type { PartnerProgressMap, PartnerSkinId } from '@/domain/pet/skins';
import type { ApiClient } from '@/infra/api-client';
import { getSession } from '@/infra/auth';
import { isOnline } from '@/infra/connectivity';
import { loadEditableProfile, saveEditableProfile } from '@/infra/editable-profile-storage';
import { captureFresh, type ServiceCore, type SyncResult } from '@/infra/services/core';

export function createProfileServices(api: ApiClient, core: ServiceCore) {
  const { storage, readJson, handleError, runOnlineMutation } = core;

  async function getCachedPet(): Promise<PetProfile | null> {
    const sub = getSession()?.sub;
    if (!sub) return null;
    return readJson<PetProfile | null>(`roku-pack.pet.${sub}`, null);
  }

  async function getCachedPartnerProgress(): Promise<PartnerProgressMap> {
    const sub = getSession()?.sub;
    if (!sub) return {};
    return readJson<PartnerProgressMap>(`roku-pack.partnerProgress.${sub}`, {});
  }

  async function getCachedBadgeUnlocks(): Promise<PersistedBadgeUnlocks> {
    const sub = getSession()?.sub;
    if (!sub) return { badges: {}, companions: {} };
    return readJson<PersistedBadgeUnlocks>(`roku-pack.badgeUnlocks.${sub}`, { badges: {}, companions: {} });
  }

  return {
    getCachedPet,

    async loadPet(): Promise<{ result: SyncResult; pet: PetProfile | null }> {
      const cached = await getCachedPet();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', pet: cached };
      if (!isOnline()) return { result: 'offline', pet: cached };
      try {
        const pet = await api.getPet(ctx.token);
        ctx.check();
        if (pet) {
          await storage.setItem(`roku-pack.pet.${ctx.sub}`, JSON.stringify(pet));
        } else {
          await storage.removeItem(`roku-pack.pet.${ctx.sub}`);
        }
        return { result: 'done', pet };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, pet: cached };
      }
    },

    async savePet(pet: PetProfile): Promise<{ result: SyncResult; pet?: PetProfile }> {
      const sub = getSession()?.sub;
      if (sub) {
        await storage.setItem(`roku-pack.pet.${sub}`, JSON.stringify(pet));
      }
      const res = await runOnlineMutation((ctx) => api.savePet(pet, ctx.token));
      if (res.result === 'done' && res.value && sub) {
        await storage.setItem(`roku-pack.pet.${sub}`, JSON.stringify(res.value));
      }
      return { result: res.result, pet: res.value ?? (res.result === 'offline' ? pet : undefined) };
    },

    getCachedPartnerProgress,

    async loadPartnerProgress(): Promise<{ result: SyncResult; progress: PartnerProgressMap }> {
      const cached = await getCachedPartnerProgress();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', progress: cached };
      if (!isOnline()) return { result: 'offline', progress: cached };
      try {
        const progress = await api.getPartnerProgress(ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.partnerProgress.${ctx.sub}`, JSON.stringify(progress));
        return { result: 'done', progress };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, progress: cached };
      }
    },

    async setPartnerSkin(
      species: PetSpecies,
      skin: PartnerSkinId,
    ): Promise<{ result: SyncResult; progress?: PartnerProgressMap }> {
      const cached = await getCachedPartnerProgress();
      const res = await runOnlineMutation((ctx) => api.setPartnerSkin(species, skin, ctx.token));
      if (res.result === 'done' && res.value) {
        const next: PartnerProgressMap = {
          ...cached,
          [species]: {
            species: res.value.species,
            xp: res.value.xp,
            activeSkin: res.value.activeSkin,
          },
        };
        const sub = getSession()?.sub;
        if (sub) {
          await storage.setItem(`roku-pack.partnerProgress.${sub}`, JSON.stringify(next));
        }
        return { result: 'done', progress: next };
      }
      return { result: res.result };
    },

    async createMcpToken(label: string, scopes: McpScope): Promise<{ result: SyncResult; created?: CreatedMcpToken }> {
      const res = await runOnlineMutation((ctx) => api.createMcpToken(label, scopes, ctx.token));
      return { result: res.result, created: res.value };
    },

    async listMcpTokens(): Promise<{ result: SyncResult; tokens?: McpTokenRecord[] }> {
      const res = await runOnlineMutation((ctx) => api.listMcpTokens(ctx.token));
      return { result: res.result, tokens: res.value };
    },

    async revokeMcpToken(tokenId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.revokeMcpToken(tokenId, ctx.token));
      return res.result;
    },

    getCachedBadgeUnlocks,

    async loadBadgeUnlocks(): Promise<{ result: SyncResult; unlocks: PersistedBadgeUnlocks }> {
      const cached = await getCachedBadgeUnlocks();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', unlocks: cached };
      if (!isOnline()) return { result: 'offline', unlocks: cached };
      try {
        const unlocks = await api.getBadgeUnlocks(ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.badgeUnlocks.${ctx.sub}`, JSON.stringify(unlocks));
        return { result: 'done', unlocks };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, unlocks: cached };
      }
    },

    async syncBadgeUnlocks(input: {
      badges: string[];
      companions: string[];
    }): Promise<{ result: SyncResult; unlocks: PersistedBadgeUnlocks }> {
      const cached = await getCachedBadgeUnlocks();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', unlocks: cached };
      if (!isOnline()) return { result: 'offline', unlocks: cached };
      try {
        const unlocks = await api.syncBadgeUnlocks(input, ctx.token);
        ctx.check();
        await storage.setItem(`roku-pack.badgeUnlocks.${ctx.sub}`, JSON.stringify(unlocks));
        return { result: 'done', unlocks };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, unlocks: cached };
      }
    },

    async loadMyProfile(): Promise<{ result: SyncResult; profile: EditableMemberProfile; displayName?: string }> {
      const cached = await loadEditableProfile();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', profile: cached };
      if (!isOnline()) return { result: 'offline', profile: cached };
      try {
        const res = await api.getMemberProfile(undefined, ctx.token);
        ctx.check();
        if (res.isSelf) {
          const clean = await saveEditableProfile(
            sanitizeEditableProfile(res.profile as unknown as Record<string, unknown>),
          );
          return {
            result: 'done',
            profile: clean,
            ...(typeof res.displayName === 'string' ? { displayName: res.displayName } : {}),
          };
        }
        return { result: 'done', profile: cached };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, profile: cached };
      }
    },

    async saveMyProfile(
      profile: EditableMemberProfile,
      displayName?: string,
    ): Promise<{ result: SyncResult; profile: EditableMemberProfile; displayName?: string }> {
      const localSaved = await saveEditableProfile(profile);
      const res = await runOnlineMutation((ctx) => api.updateMyProfile(localSaved, ctx.token, displayName));
      if (res.result === 'done' && res.value) {
        const synced = await saveEditableProfile(res.value);
        return { result: 'done', profile: synced, ...(displayName !== undefined ? { displayName } : {}) };
      }
      return { result: res.result, profile: localSaved };
    },
  };
}
