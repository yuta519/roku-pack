import { CATEGORIES as DOMAIN_CATEGORIES } from '@roku-pack/domain/categories';
import { computeStrengthDashboard, computeTrainingOverview } from '@roku-pack/domain/strength-analytics';
import type { WorkoutCard } from '@roku-pack/domain/workout/types';

import { GasApiError, type GasClient } from '../gas-client.js';

export const CATEGORIES = DOMAIN_CATEGORIES.map((c) => c.id);

export type McpToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
};

export type McpToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: McpToolAnnotations;
};

export type McpToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'whoami',
    description: 'Return the signed-in Roku Pack member display name.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'list_exercises',
    description: 'List exercises from the Roku Pack catalog with optional category and search query filters.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: [...CATEGORIES] },
        query: { type: 'string', description: 'Case-insensitive substring filter on English or Japanese name.' },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'get_history',
    description: "Get the signed-in member's recent workouts (newest first).",
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'get_feed',
    description: "Get the friends' Activity feed page (newest first).",
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string', description: 'Opaque pagination cursor from a previous get_feed call.' },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'add_exercise',
    description: 'Add a new exercise to the shared catalog (or return an existing matching one in the same category).',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: [...CATEGORIES] },
        name: { type: 'string', minLength: 1, maxLength: 60 },
        name_ja: { type: 'string', minLength: 1, maxLength: 60 },
      },
      required: ['category', 'name'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'save_workout',
    description: 'Save a completed workout with sets and/or voice notes.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Workout date (YYYY-MM-DD).' },
        started_at: { type: 'string', description: 'ISO-8601 start timestamp.' },
        finished_at: { type: 'string', description: 'ISO-8601 finish timestamp.' },
        sets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              exercise_id: { type: 'string' },
              reps: { type: 'integer', minimum: 1, maximum: 1000 },
              weight_kg: { type: 'number', minimum: 0, maximum: 1000 },
            },
            required: ['exercise_id', 'reps', 'weight_kg'],
            additionalProperties: false,
          },
        },
        voice_notes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string', minLength: 1, maxLength: 2000 },
              created_at: { type: 'string' },
            },
            required: ['text'],
            additionalProperties: false,
          },
        },
      },
      required: ['date', 'started_at', 'finished_at', 'sets'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
  {
    name: 'update_workout_sets',
    description:
      'Replace all sets of an existing completed workout belonging to the signed-in member. Call get_history first to obtain the workout_id and current sets, then pass the full updated sets array.',
    inputSchema: {
      type: 'object',
      properties: {
        workout_id: {
          type: 'string',
          description: 'UUID of the existing workout to update (from get_history).',
        },
        sets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              exercise_id: { type: 'string' },
              reps: { type: 'integer', minimum: 1, maximum: 1000 },
              weight_kg: { type: 'number', minimum: 0, maximum: 1000 },
            },
            required: ['exercise_id', 'reps', 'weight_kg'],
            additionalProperties: false,
          },
        },
      },
      required: ['workout_id', 'sets'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'list_training_plans',
    description: "List the signed-in member's saved training plans (most recently updated first).",
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'create_training_plan',
    description: 'Create a new AI-generated or custom training plan with target exercises, sets, reps, and weights.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 80 },
        notes: { type: 'string', maxLength: 500 },
        exercises: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            properties: {
              exercise_id: { type: 'string' },
              exercise: { type: 'string', description: 'Exercise name (EN or JA) matched against the catalog.' },
              target_sets: { type: 'integer', minimum: 1, maximum: 20 },
              target_reps: { type: 'integer', minimum: 1, maximum: 200 },
              target_weight_kg: { type: 'number', minimum: 0, maximum: 1000 },
              notes: { type: 'string', maxLength: 160 },
            },
            required: ['target_sets', 'target_reps'],
            additionalProperties: false,
          },
        },
      },
      required: ['title', 'exercises'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
  {
    name: 'update_training_plan',
    description: 'Update an existing training plan (title, notes, and/or exercises).',
    inputSchema: {
      type: 'object',
      properties: {
        plan_id: { type: 'string', description: 'UUID of the training plan to update.' },
        title: { type: 'string', minLength: 1, maxLength: 80 },
        notes: { type: 'string', maxLength: 500 },
        exercises: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            properties: {
              exercise_id: { type: 'string' },
              exercise: { type: 'string', description: 'Exercise name (EN or JA) matched against the catalog.' },
              target_sets: { type: 'integer', minimum: 1, maximum: 20 },
              target_reps: { type: 'integer', minimum: 1, maximum: 200 },
              target_weight_kg: { type: 'number', minimum: 0, maximum: 1000 },
              notes: { type: 'string', maxLength: 160 },
            },
            required: ['target_sets', 'target_reps'],
            additionalProperties: false,
          },
        },
      },
      required: ['plan_id'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: 'delete_training_plan',
    description: 'Delete a saved training plan by ID.',
    inputSchema: {
      type: 'object',
      properties: {
        plan_id: { type: 'string', description: 'UUID of the training plan to delete.' },
      },
      required: ['plan_id'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
    },
  },
  {
    name: 'get_strength_summary',
    description:
      'Compute BIG3 totals, DOTS score, strength tier, per-lift metrics, and training overview from workout history.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['30d', 'all'], default: '30d' },
        body_weight_kg: { type: 'number', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
];

function okResult(payload: unknown): McpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

function errorResult(message: string): McpToolResult {
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  };
}

function isWhole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ParsedWorkoutSet = { exercise_id: string; position: number; reps: number; weight_kg: number };

function parseSetsInput(rawSets: unknown): ParsedWorkoutSet[] | string {
  if (!Array.isArray(rawSets) || rawSets.length > 100) {
    return 'sets must be an array of at most 100 items.';
  }
  const sets: ParsedWorkoutSet[] = [];
  for (let i = 0; i < rawSets.length; i += 1) {
    const raw = rawSets[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return `sets[${i}] must be an object.`;
    }
    const s = raw as Record<string, unknown>;
    if (typeof s.exercise_id !== 'string' || !s.exercise_id.trim()) {
      return `sets[${i}].exercise_id is required.`;
    }
    if (!isWhole(s.reps, 1, 1000)) {
      return `sets[${i}].reps must be an integer between 1 and 1000.`;
    }
    if (typeof s.weight_kg !== 'number' || !Number.isFinite(s.weight_kg) || s.weight_kg < 0 || s.weight_kg > 1000) {
      return `sets[${i}].weight_kg must be a number between 0 and 1000.`;
    }
    sets.push({
      exercise_id: s.exercise_id,
      position: i + 1,
      reps: s.reps,
      weight_kg: s.weight_kg,
    });
  }
  return sets;
}

export async function executeTool(
  name: string,
  rawArgs: unknown,
  ctx: { gas: GasClient; idToken: string },
): Promise<McpToolResult> {
  const args = rawArgs === undefined ? {} : rawArgs;
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return errorResult('Tool arguments must be a JSON object.');
  }
  const input = args as Record<string, unknown>;

  try {
    switch (name) {
      case 'whoami': {
        const res = await ctx.gas.call<{ displayName?: string }>('whoami', ctx.idToken);
        return okResult({ displayName: res.displayName ?? '' });
      }

      case 'list_exercises': {
        const category = input.category;
        if (
          category !== undefined &&
          (typeof category !== 'string' || !(CATEGORIES as readonly string[]).includes(category))
        ) {
          return errorResult('Invalid category.');
        }
        const query = input.query;
        if (query !== undefined && typeof query !== 'string') {
          return errorResult('Invalid query.');
        }
        const res = await ctx.gas.call<{
          exercises?: Array<{ id: string; category: string; name: string; name_ja?: string }>;
        }>('exercises', ctx.idToken);
        let exercises = res.exercises ?? [];
        if (category) {
          exercises = exercises.filter((e) => e.category === category);
        }
        const q = query?.trim().toLowerCase();
        if (q) {
          exercises = exercises.filter(
            (e) => e.name.toLowerCase().includes(q) || (e.name_ja ? e.name_ja.toLowerCase().includes(q) : false),
          );
        }
        return okResult({ exercises });
      }

      case 'get_history': {
        const limit = input.limit === undefined ? 10 : input.limit;
        if (!isWhole(limit, 1, 50)) {
          return errorResult('limit must be an integer between 1 and 50.');
        }
        const res = await ctx.gas.call<{ workouts?: unknown[] }>('history', ctx.idToken);
        return okResult({ workouts: (res.workouts ?? []).slice(0, limit) });
      }

      case 'get_feed': {
        const cursor = input.cursor;
        if (cursor !== undefined && typeof cursor !== 'string') {
          return errorResult('cursor must be a string.');
        }
        const res = await ctx.gas.call<{ items?: unknown[]; nextCursor?: string | null }>(
          'feed',
          ctx.idToken,
          cursor ? { cursor } : {},
        );
        return okResult({ items: res.items ?? [], nextCursor: res.nextCursor ?? null });
      }

      case 'add_exercise': {
        const category = input.category;
        if (typeof category !== 'string' || !(CATEGORIES as readonly string[]).includes(category)) {
          return errorResult('category must be one of: ' + CATEGORIES.join(', '));
        }
        if (typeof input.name !== 'string') {
          return errorResult('name is required.');
        }
        const trimmedName = input.name.trim().replace(/\s+/g, ' ');
        if (trimmedName.length < 1 || trimmedName.length > 60) {
          return errorResult('name must be 1..60 characters.');
        }
        let trimmedJa: string | undefined;
        if (input.name_ja !== undefined) {
          if (typeof input.name_ja !== 'string') {
            return errorResult('name_ja must be a string.');
          }
          const ja = input.name_ja.trim().replace(/\s+/g, ' ');
          if (ja.length < 1 || ja.length > 60) {
            return errorResult('name_ja must be 1..60 characters when provided.');
          }
          trimmedJa = ja;
        }
        const exercise = {
          id: crypto.randomUUID(),
          category,
          name: trimmedName,
          ...(trimmedJa ? { name_ja: trimmedJa } : {}),
        };
        const res = await ctx.gas.call<{ exercise?: unknown }>('addExercise', ctx.idToken, { exercise });
        return okResult({ exercise: res.exercise ?? exercise });
      }

      case 'save_workout': {
        if (typeof input.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
          return errorResult('date must be YYYY-MM-DD.');
        }
        if (typeof input.started_at !== 'string' || !Number.isFinite(Date.parse(input.started_at))) {
          return errorResult('started_at must be a valid ISO-8601 timestamp.');
        }
        if (typeof input.finished_at !== 'string' || !Number.isFinite(Date.parse(input.finished_at))) {
          return errorResult('finished_at must be a valid ISO-8601 timestamp.');
        }
        const sets = parseSetsInput(input.sets);
        if (typeof sets === 'string') {
          return errorResult(sets);
        }

        const voiceNotes: Array<{ text: string; created_at: string }> = [];
        if (input.voice_notes !== undefined) {
          if (!Array.isArray(input.voice_notes) || input.voice_notes.length > 20) {
            return errorResult('voice_notes must be an array of at most 20 items.');
          }
          for (let i = 0; i < input.voice_notes.length; i += 1) {
            const raw = input.voice_notes[i];
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
              return errorResult(`voice_notes[${i}] must be an object.`);
            }
            const vn = raw as Record<string, unknown>;
            if (typeof vn.text !== 'string' || !vn.text.trim() || vn.text.length > 2000) {
              return errorResult(`voice_notes[${i}].text must be 1..2000 characters.`);
            }
            const createdAt = typeof vn.created_at === 'string' && vn.created_at ? vn.created_at : input.started_at;
            if (!Number.isFinite(Date.parse(createdAt))) {
              return errorResult(`voice_notes[${i}].created_at must be a valid timestamp.`);
            }
            voiceNotes.push({ text: vn.text, created_at: createdAt });
          }
        }

        if (sets.length + voiceNotes.length === 0) {
          return errorResult('Workout must include at least one set or voice note.');
        }

        const workout = {
          id: crypto.randomUUID(),
          date: input.date,
          started_at: input.started_at,
          finished_at: input.finished_at,
          sets,
          voice_notes: voiceNotes,
        };
        const res = await ctx.gas.call<{ saved?: boolean }>('saveWorkout', ctx.idToken, { workout });
        return okResult({ id: workout.id, saved: res.saved ?? true });
      }

      case 'update_workout_sets': {
        if (typeof input.workout_id !== 'string' || !UUID_REGEX.test(input.workout_id)) {
          return errorResult('workout_id must be a valid UUID.');
        }
        const sets = parseSetsInput(input.sets);
        if (typeof sets === 'string') {
          return errorResult(sets);
        }
        const res = await ctx.gas.call<{ updated?: boolean }>('updateWorkoutSets', ctx.idToken, {
          workoutId: input.workout_id,
          sets,
        });
        return okResult({ workout_id: input.workout_id, updated: res.updated ?? true, set_count: sets.length });
      }

      case 'list_training_plans': {
        const res = await ctx.gas.call<{ plans?: unknown[] }>('listTrainingPlans', ctx.idToken);
        return okResult({ plans: res.plans ?? [] });
      }

      case 'create_training_plan': {
        if (typeof input.title !== 'string') {
          return errorResult('title is required.');
        }
        const title = input.title.trim();
        if (title.length < 1 || title.length > 80) {
          return errorResult('title must be 1..80 characters.');
        }
        let notes = '';
        if (input.notes !== undefined) {
          if (typeof input.notes !== 'string' || input.notes.trim().length > 500) {
            return errorResult('notes must be a string up to 500 characters.');
          }
          notes = input.notes.trim();
        }
        if (!Array.isArray(input.exercises) || input.exercises.length < 1 || input.exercises.length > 20) {
          return errorResult('exercises must be an array of 1..20 items.');
        }
        const res = await ctx.gas.call<{ plan?: unknown }>('createTrainingPlan', ctx.idToken, {
          title,
          notes,
          exercises: input.exercises,
          source: 'ai',
        });
        return okResult({ plan: res.plan });
      }

      case 'update_training_plan': {
        if (typeof input.plan_id !== 'string' || !input.plan_id.trim()) {
          return errorResult('plan_id is required.');
        }
        const payload: Record<string, unknown> = { planId: input.plan_id.trim() };
        if (input.title !== undefined) {
          if (typeof input.title !== 'string' || input.title.trim().length < 1 || input.title.trim().length > 80) {
            return errorResult('title must be 1..80 characters.');
          }
          payload.title = input.title.trim();
        }
        if (input.notes !== undefined) {
          if (typeof input.notes !== 'string' || input.notes.trim().length > 500) {
            return errorResult('notes must be a string up to 500 characters.');
          }
          payload.notes = input.notes.trim();
        }
        if (input.exercises !== undefined) {
          if (!Array.isArray(input.exercises) || input.exercises.length < 1 || input.exercises.length > 20) {
            return errorResult('exercises must be an array of 1..20 items.');
          }
          payload.exercises = input.exercises;
        }
        const res = await ctx.gas.call<{ plan?: unknown }>('updateTrainingPlan', ctx.idToken, payload);
        return okResult({ plan: res.plan });
      }

      case 'delete_training_plan': {
        if (typeof input.plan_id !== 'string' || !input.plan_id.trim()) {
          return errorResult('plan_id is required.');
        }
        const res = await ctx.gas.call<{ deleted?: boolean }>('deleteTrainingPlan', ctx.idToken, {
          planId: input.plan_id.trim(),
        });
        return okResult({ deleted: res.deleted ?? true });
      }

      case 'get_strength_summary': {
        const range = input.range === undefined ? '30d' : input.range;
        if (range !== '30d' && range !== 'all') {
          return errorResult('range must be "30d" or "all".');
        }
        let bodyWeightKg: number | null = null;
        if (input.body_weight_kg !== undefined) {
          if (
            typeof input.body_weight_kg !== 'number' ||
            !Number.isFinite(input.body_weight_kg) ||
            input.body_weight_kg <= 0 ||
            input.body_weight_kg > 500
          ) {
            return errorResult('body_weight_kg must be a number between 1 and 500.');
          }
          bodyWeightKg = input.body_weight_kg;
        }
        const historyRes = await ctx.gas.call<{ workouts?: WorkoutCard[] }>('history', ctx.idToken);
        const workouts = historyRes.workouts ?? [];
        if (bodyWeightKg === null) {
          try {
            const profileRes = await ctx.gas.call<{ profile?: { weightKg?: number | null } }>(
              'getMemberProfile',
              ctx.idToken,
            );
            const profileBw = profileRes.profile?.weightKg;
            if (typeof profileBw === 'number' && Number.isFinite(profileBw) && profileBw > 0) {
              bodyWeightKg = profileBw;
            }
          } catch {
            // Optional fallback when caller token lacks profile scope.
          }
        }
        const dashboard = computeStrengthDashboard(workouts, { bodyWeightKg });
        const overview = computeTrainingOverview(workouts, { range });
        return okResult({
          range,
          body_weight_kg: bodyWeightKg,
          big3: {
            total_max_weight_kg: dashboard.totalMaxWeightKg,
            total_est_1rm_kg: dashboard.totalEst1rmKg,
            dots_score: dashboard.dotsScore,
            overall_tier: dashboard.overallTier,
            total_bw_ratio: dashboard.totalBwRatio,
            lifts: dashboard.lifts.map((l) => ({
              key: l.spec.key,
              name: l.matchedName,
              name_ja: l.matchedNameJa ?? l.spec.nameJa,
              max_weight_kg: l.maxWeightKg,
              best_est_1rm_kg: l.bestEst1rmKg,
              session_count: l.sessionCount,
              bw_ratio: l.bwRatio,
              tier: l.tier,
            })),
          },
          overview,
        });
      }

      default:
        return errorResult(`Unknown tool: ${name}`);
    }
  } catch (err) {
    if (err instanceof GasApiError) {
      const message = err.detail ? `GAS API error: ${err.code} — ${err.detail}` : `GAS API error: ${err.code}`;
      if (err.issues && err.issues.length > 0) {
        return errorResult(
          `${message}\n${JSON.stringify({ error: err.code, detail: err.detail, issues: err.issues })}`,
        );
      }
      return errorResult(message);
    }
    throw err;
  }
}
