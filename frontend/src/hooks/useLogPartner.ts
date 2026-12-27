import { useCallback, useEffect, useMemo, useState } from 'react';

import { computeBadgesAndCollection, type PersistedBadgeUnlocks } from '@/domain/badges';
import { computePetState, type PetProfile, type PetSpecies } from '@/domain/pet/pet';
import {
  activeSkinForSpecies,
  type PartnerProgressMap,
  type PartnerSkinId,
  partnerXpForSpecies,
} from '@/domain/pet/skins';
import type { WorkoutCard } from '@/infra/api-client';
import { getSession } from '@/infra/auth';
import { AccountChangedError, services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';

export function useLogPartner(workouts: WorkoutCard[]) {
  const { t } = useI18n();
  const [pet, setPet] = useState<PetProfile | null | undefined>(undefined);
  const [partnerProgress, setPartnerProgress] = useState<PartnerProgressMap>({});
  const [skinSaving, setSkinSaving] = useState(false);
  const [petLoading, setPetLoading] = useState(false);
  const [petPickerOpen, setPetPickerOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [badgeUnlocks, setBadgeUnlocks] = useState<PersistedBadgeUnlocks>({ badges: {}, companions: {} });
  const [petSaving, setPetSaving] = useState(false);
  const [petError, setPetError] = useState<string | null>(null);

  const petState = useMemo(() => computePetState(workouts), [workouts]);

  const badgesSummary = useMemo(
    () => computeBadgesAndCollection(workouts, new Date(), badgeUnlocks),
    [workouts, badgeUnlocks],
  );

  const activePartnerSkin = useMemo<PartnerSkinId | undefined>(
    () =>
      pet ? (partnerProgress[pet.species] ? activeSkinForSpecies(partnerProgress, pet.species) : pet.skin) : undefined,
    [pet, partnerProgress],
  );

  const activePartnerXp = useMemo<number | undefined>(
    () => (pet ? partnerXpForSpecies(partnerProgress, pet.species, petState.xp) : undefined),
    [pet, partnerProgress, petState.xp],
  );

  const unlockedSpecies = useMemo(
    () =>
      new Set<PetSpecies>([
        'shiba',
        'bear',
        'cat',
        ...badgesSummary.collection
          .filter((c) => c.unlocked && (c.id === 'fox' || c.id === 'otter' || c.id === 'owl'))
          .map((c) => c.id as PetSpecies),
      ]),
    [badgesSummary.collection],
  );

  const unlockHints = useMemo(
    () =>
      Object.fromEntries(badgesSummary.collection.map((c) => [c.id, c.unlockHint])) as Partial<
        Record<PetSpecies, string>
      >,
    [badgesSummary.collection],
  );

  const guidePartner = useMemo<PetProfile | null>(
    () => (pet ? { ...pet, skin: activePartnerSkin } : null),
    [pet, activePartnerSkin],
  );

  useEffect(() => {
    services.getCachedBadgeUnlocks().then(setBadgeUnlocks);
  }, []);

  useEffect(() => {
    if (!badgesOpen) return;
    const unlockedBadges = badgesSummary.badges.filter((b) => b.unlocked).map((b) => b.id);
    const unlockedCompanions = badgesSummary.collection.filter((c) => c.unlocked).map((c) => c.id);
    services
      .syncBadgeUnlocks({ badges: unlockedBadges, companions: unlockedCompanions })
      .then((res) => {
        setBadgeUnlocks(res.unlocks);
      })
      .catch(() => {});
  }, [badgesOpen]);

  const hydratePartnerCache = useCallback(() => {
    const generation = getSession()?.generation;
    services.getCachedPet().then((cached) => {
      if (getSession()?.generation === generation && cached !== null) {
        setPet(cached);
      }
    });
    services.getCachedPartnerProgress().then((cached) => {
      if (getSession()?.generation === generation && Object.keys(cached).length > 0) {
        setPartnerProgress(cached);
      }
    });
  }, []);

  const refreshPet = useCallback(async () => {
    const generation = getSession()?.generation;
    setPetLoading(true);
    try {
      const [loaded, progLoaded] = await Promise.all([services.loadPet(), services.loadPartnerProgress()]);
      if (getSession()?.generation !== generation) return;
      if (loaded.result === 'done' || loaded.pet !== null) {
        setPet(loaded.pet);
      }
      if (progLoaded.result === 'done' || Object.keys(progLoaded.progress).length > 0) {
        setPartnerProgress(progLoaded.progress);
      }
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setPetLoading(false);
    }
  }, []);

  const handleSavePet = useCallback(
    async (nextPet: PetProfile) => {
      setPetSaving(true);
      setPetError(null);
      try {
        const res = await services.savePet(nextPet);
        if (res.pet) {
          setPet(res.pet);
          setPetPickerOpen(false);
        } else {
          setPetError(t('couldNotSavePartner'));
        }
      } catch {
        setPetError(t('couldNotSavePartner'));
      } finally {
        setPetSaving(false);
      }
    },
    [t],
  );

  const handleSelectSkin = useCallback(
    async (species: PetSpecies, skin: PartnerSkinId) => {
      setSkinSaving(true);
      setPetError(null);
      try {
        const res = await services.setPartnerSkin(species, skin);
        if (res.result === 'done' && res.progress) {
          setPartnerProgress(res.progress);
          setPet((prev) => (prev && prev.species === species ? { ...prev, skin } : prev));
        } else {
          setPetError(t('skinSaveError'));
        }
      } catch {
        setPetError(t('skinSaveError'));
      } finally {
        setSkinSaving(false);
      }
    },
    [t],
  );

  const openPetPicker = useCallback(() => {
    setPetError(null);
    setPetPickerOpen(true);
  }, []);

  const closePetPicker = useCallback(() => setPetPickerOpen(false), []);
  const openBadges = useCallback(() => setBadgesOpen(true), []);
  const closeBadges = useCallback(() => setBadgesOpen(false), []);

  const resetPartner = useCallback(() => {
    setPet(undefined);
    setPartnerProgress({});
  }, []);

  return {
    pet,
    partnerProgress,
    petLoading,
    petSaving,
    skinSaving,
    petError,
    petPickerOpen,
    badgesOpen,
    petState,
    badgesSummary,
    activePartnerSkin,
    activePartnerXp,
    unlockedSpecies,
    unlockHints,
    guidePartner,
    hydratePartnerCache,
    refreshPet,
    handleSavePet,
    handleSelectSkin,
    openPetPicker,
    closePetPicker,
    openBadges,
    closeBadges,
    resetPartner,
  };
}
