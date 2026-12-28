import { useCallback, useState } from 'react';

import type { CreateTrainingPlanInput, TrainingPlan, UpdateTrainingPlanInput } from '@/domain/training-plans';
import { getSession } from '@/infra/auth';
import { services } from '@/infra/services';

export function useLogPlans(forThisSession: <T>(work: () => Promise<T>, apply: (value: T) => void) => Promise<void>) {
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [plansModalOpen, setPlansModalOpen] = useState(false);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const refreshTrainingPlans = useCallback(
    () => forThisSession(services.loadTrainingPlans, (loaded) => setTrainingPlans(loaded.plans)),
    [forThisSession],
  );

  const handleCreatePlan = useCallback(async (input: CreateTrainingPlanInput): Promise<boolean> => {
    const generation = getSession()?.generation;
    const res = await services.createTrainingPlan(input);
    if (getSession()?.generation !== generation) return false;
    if (res.result === 'done' && res.plan) {
      const saved = res.plan;
      setTrainingPlans((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      return true;
    }
    return false;
  }, []);

  const handleUpdatePlan = useCallback(async (input: UpdateTrainingPlanInput): Promise<boolean> => {
    const generation = getSession()?.generation;
    const res = await services.updateTrainingPlan(input);
    if (getSession()?.generation !== generation) return false;
    if (res.result === 'done' && res.plan) {
      const saved = res.plan;
      setTrainingPlans((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      return true;
    }
    return false;
  }, []);

  const handleDeletePlan = useCallback(async (planId: string): Promise<boolean> => {
    const generation = getSession()?.generation;
    const res = await services.deleteTrainingPlan(planId);
    if (getSession()?.generation !== generation) return false;
    if (res === 'done') {
      setTrainingPlans((prev) => prev.filter((p) => p.id !== planId));
      return true;
    }
    return false;
  }, []);

  const openPlansModal = useCallback(() => {
    setPlansModalOpen(true);
    void refreshTrainingPlans();
  }, [refreshTrainingPlans]);
  const closePlansModal = useCallback(() => setPlansModalOpen(false), []);

  const selectPlanToStart = useCallback((planId: string) => {
    setPlansModalOpen(false);
    setActivePlanId(planId);
  }, []);

  const resetActivePlan = useCallback(() => setActivePlanId(null), []);

  const resetPlans = useCallback(() => {
    setTrainingPlans([]);
    setPlansModalOpen(false);
    setActivePlanId(null);
  }, []);

  return {
    trainingPlans,
    plansModalOpen,
    activePlanId,
    refreshTrainingPlans,
    handleCreatePlan,
    handleUpdatePlan,
    handleDeletePlan,
    openPlansModal,
    closePlansModal,
    selectPlanToStart,
    resetActivePlan,
    resetPlans,
  };
}
