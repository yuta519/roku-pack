// Core workout, feed, kudos, and comment domain types.
import type { PetSpecies } from '../pet/pet';
import type { PartnerSkinId } from '../pet/skins';

export type AuthorPet = {
  species: PetSpecies;
  name: string;
  level: number;
  skin?: PartnerSkinId;
};

export type WorkoutSet = { exercise_id: string; position: number; reps: number; weight_kg: number };
export type VoiceNote = { text: string; created_at: string };

// A finished Workout, as sent with saveWorkout.
export type Workout = {
  id: string;
  date: string;
  started_at: string;
  finished_at: string;
  sets: WorkoutSet[];
  voice_notes: VoiceNote[];
};

export type ReactionEmoji = '🔥' | '💪' | '👏' | '🎉';

export type Kudos = {
  emoji: ReactionEmoji;
  author: string;
  isYou: boolean;
  created_at: string;
};

export type WorkoutComment = {
  id: string;
  workout_id: string;
  author: string;
  isYou: boolean;
  body: string;
  created_at: string;
};

// A Workout as History and Activity show it: each set with its exercise's name and category.
export type CardSet = WorkoutSet & { exercise: string; exercise_ja?: string; category: string };
export type WorkoutCard = Omit<Workout, 'sets'> & {
  sets: CardSet[];
  kudos?: Kudos[];
  comments?: WorkoutComment[];
};
export type FeedItem = WorkoutCard & {
  author: string;
  isYou: boolean;
  authorPet?: AuthorPet;
  userLevel?: number;
  userXp?: number;
};
