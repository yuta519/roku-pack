import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';

const baseUrl = 'https://roku-pack-relay.example.workers.dev';
const gasUrl = 'https://script.google.com/macros/s/test/exec';

function mcpRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer rp1.user-session-token',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MCP /mcp endpoint', () => {
  describe('HTTP transport & CORS', () => {
    it('handles OPTIONS /mcp with 204 and CORS headers', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/mcp`, { method: 'OPTIONS' }), {});
      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('MCP-Protocol-Version');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('returns 405 with Allow: POST, OPTIONS on GET /mcp', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/mcp`, { method: 'GET' }), {});
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('POST, OPTIONS');
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });

    it('returns 401 with WWW-Authenticate when Authorization header is missing or malformed', async () => {
      const noHeader = await worker.fetch(new Request(`${baseUrl}/mcp`, { method: 'POST', body: '{}' }), {
        ROKU_GAS_URL: gasUrl,
      });
      expect(noHeader.status).toBe(401);
      expect(noHeader.headers.get('WWW-Authenticate')).toBe('Bearer realm="roku-pack-mcp"');
      expect(noHeader.headers.get('Access-Control-Allow-Origin')).toBe('*');

      const basic = await worker.fetch(
        new Request(`${baseUrl}/mcp`, {
          method: 'POST',
          headers: { Authorization: 'Basic abc' },
          body: '{}',
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(basic.status).toBe(401);
      expect(basic.headers.get('WWW-Authenticate')).toBe('Bearer realm="roku-pack-mcp"');
    });
  });

  describe('JSON-RPC lifecycle', () => {
    it('handles initialize and echoes MCP-Protocol-Version', async () => {
      const res = await worker.fetch(
        mcpRequest(
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
          { 'MCP-Protocol-Version': '2025-03-26' },
        ),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('MCP-Protocol-Version')).toBe('2025-03-26');
      expect(await res.json()).toEqual({
        jsonrpc: '2.0',
        id: 1,
        result: {
          protocolVersion: '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'roku-pack', version: '0.1.0' },
        },
      });
    });

    it('handles notifications/initialized with 202 Accepted', async () => {
      const res = await worker.fetch(mcpRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }), {
        ROKU_GAS_URL: gasUrl,
      });
      expect(res.status).toBe(202);
      expect(res.headers.get('MCP-Protocol-Version')).toBe('2025-06-18');
    });

    it('handles ping with empty result', async () => {
      const res = await worker.fetch(mcpRequest({ jsonrpc: '2.0', id: 'p1', method: 'ping' }), {
        ROKU_GAS_URL: gasUrl,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 'p1', result: {} });
    });

    it('lists all 12 tools with schemas and annotations', async () => {
      const res = await worker.fetch(mcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), {
        ROKU_GAS_URL: gasUrl,
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        result: { tools: Array<{ name: string; inputSchema: unknown; annotations: Record<string, boolean> }> };
      };
      expect(data.result.tools.map((t) => t.name)).toEqual([
        'whoami',
        'list_exercises',
        'get_history',
        'get_feed',
        'add_exercise',
        'save_workout',
        'update_workout_sets',
        'list_training_plans',
        'create_training_plan',
        'update_training_plan',
        'delete_training_plan',
        'get_strength_summary',
      ]);
      const byName = Object.fromEntries(data.result.tools.map((t) => [t.name, t]));
      expect(byName.whoami.annotations.readOnlyHint).toBe(true);
      expect(byName.add_exercise.annotations.idempotentHint).toBe(true);
      expect(byName.save_workout.annotations.readOnlyHint).toBe(false);
      expect(byName.update_workout_sets.annotations.readOnlyHint).toBe(false);
      expect(byName.update_workout_sets.annotations.idempotentHint).toBe(true);
      expect(byName.list_training_plans.annotations.readOnlyHint).toBe(true);
      expect(byName.create_training_plan.annotations.readOnlyHint).toBe(false);
      expect(byName.update_training_plan.annotations.idempotentHint).toBe(true);
      expect(byName.delete_training_plan.annotations.destructiveHint).toBe(true);
      expect(byName.get_strength_summary.annotations.readOnlyHint).toBe(true);
    });
  });

  describe('tools/call', () => {
    it('whoami strips sessionToken and sessionExpiresAt from output', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                ok: true,
                displayName: 'Yuta',
                sessionToken: 'rp1.secret.sig',
                sessionExpiresAt: 9999999999,
              }),
              { status: 200 },
            ),
        ),
      );

      const res = await worker.fetch(
        mcpRequest({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'whoami', arguments: {} } }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { content: Array<{ text: string }> } };
      const parsed = JSON.parse(body.result.content[0].text);
      expect(parsed).toEqual({ displayName: 'Yuta' });
      expect(JSON.stringify(body)).not.toContain('rp1.secret.sig');
    });

    it('list_exercises filters by category and query', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                ok: true,
                exercises: [
                  { id: '1', category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' },
                  { id: '2', category: 'legs', name: 'Squat', name_ja: 'スクワット' },
                  { id: '3', category: 'chest', name: 'Incline press' },
                ],
              }),
              { status: 200 },
            ),
        ),
      );

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'list_exercises', arguments: { category: 'chest', query: 'ベンチ' } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { content: Array<{ text: string }> } };
      expect(JSON.parse(body.result.content[0].text)).toEqual({
        exercises: [{ id: '1', category: 'chest', name: 'Bench press', name_ja: 'ベンチプレス' }],
      });
    });

    it('get_history slices to limit (default 10) and validates bounds', async () => {
      const workouts = Array.from({ length: 15 }, (_, i) => ({ id: `w${i}` }));
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify({ ok: true, workouts }), { status: 200 })),
      );

      const resDefault = await worker.fetch(
        mcpRequest({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_history', arguments: {} } }),
        { ROKU_GAS_URL: gasUrl },
      );
      const defaultParsed = JSON.parse(
        ((await resDefault.json()) as { result: { content: Array<{ text: string }> } }).result.content[0].text,
      );
      expect(defaultParsed.workouts).toHaveLength(10);

      const resCustom = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'get_history', arguments: { limit: 3 } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      const customParsed = JSON.parse(
        ((await resCustom.json()) as { result: { content: Array<{ text: string }> } }).result.content[0].text,
      );
      expect(customParsed.workouts).toHaveLength(3);

      const resInvalid = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: { name: 'get_history', arguments: { limit: 99 } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      const invalidBody = (await resInvalid.json()) as { result: { isError: boolean } };
      expect(invalidBody.result.isError).toBe(true);
    });

    it('get_feed forwards cursor and returns items + nextCursor', async () => {
      const fetchMock = vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true, items: [{ id: 'f1' }], nextCursor: 'c2' }), { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 8,
          method: 'tools/call',
          params: { name: 'get_feed', arguments: { cursor: 'c1' } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent).toEqual({ action: 'feed', idToken: 'rp1.user-session-token', cursor: 'c1' });
    });

    it('add_exercise generates UUID and validates inputs', async () => {
      const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
        const payload = JSON.parse(init.body as string);
        return new Response(JSON.stringify({ ok: true, exercise: payload.exercise }), { status: 200 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: { name: 'add_exercise', arguments: { category: 'back', name: 'Pull-up', name_ja: '懸垂' } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const parsed = JSON.parse(
        ((await res.json()) as { result: { content: Array<{ text: string }> } }).result.content[0].text,
      );
      expect(parsed.exercise.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(parsed.exercise.category).toBe('back');
      expect(parsed.exercise.name).toBe('Pull-up');
      expect(parsed.exercise.name_ja).toBe('懸垂');

      const bad = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: { name: 'add_exercise', arguments: { category: 'invalid', name: 'Test' } },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(((await bad.json()) as { result: { isError: boolean } }).result.isError).toBe(true);
    });

    it('save_workout auto-assigns position 1..N, generates UUID, and validates sets', async () => {
      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, saved: true }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'save_workout',
            arguments: {
              date: '2026-12-24',
              started_at: '2026-12-24T10:00:00Z',
              finished_at: '2026-12-24T11:00:00Z',
              sets: [
                { exercise_id: 'ex-1', reps: 10, weight_kg: 60 },
                { exercise_id: 'ex-2', reps: 8, weight_kg: 100 },
              ],
              voice_notes: [{ text: 'Felt strong' }],
            },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent.action).toBe('saveWorkout');
      expect(sent.workout.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(sent.workout.sets).toEqual([
        { exercise_id: 'ex-1', position: 1, reps: 10, weight_kg: 60 },
        { exercise_id: 'ex-2', position: 2, reps: 8, weight_kg: 100 },
      ]);
      expect(sent.workout.voice_notes).toEqual([{ text: 'Felt strong', created_at: '2026-12-24T10:00:00Z' }]);

      const badSets = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 12,
          method: 'tools/call',
          params: {
            name: 'save_workout',
            arguments: {
              date: '2026-12-24',
              started_at: '2026-12-24T10:00:00Z',
              finished_at: '2026-12-24T11:00:00Z',
              sets: [],
            },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(((await badSets.json()) as { result: { isError: boolean } }).result.isError).toBe(true);
    });

    it('update_workout_sets forwards updateWorkoutSets with 1-based positions and validates inputs', async () => {
      const workoutId = '11111111-2222-4333-8444-555555555555';
      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, updated: true }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 110,
          method: 'tools/call',
          params: {
            name: 'update_workout_sets',
            arguments: {
              workout_id: workoutId,
              sets: [
                { exercise_id: 'ex-1', reps: 10, weight_kg: 65 },
                { exercise_id: 'ex-2', reps: 6, weight_kg: 105 },
              ],
            },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent).toEqual({
        action: 'updateWorkoutSets',
        idToken: 'rp1.user-session-token',
        workoutId,
        sets: [
          { exercise_id: 'ex-1', position: 1, reps: 10, weight_kg: 65 },
          { exercise_id: 'ex-2', position: 2, reps: 6, weight_kg: 105 },
        ],
      });
      const parsed = JSON.parse(
        ((await res.json()) as { result: { content: Array<{ text: string }> } }).result.content[0].text,
      );
      expect(parsed).toEqual({ workout_id: workoutId, updated: true, set_count: 2 });

      const badId = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 111,
          method: 'tools/call',
          params: {
            name: 'update_workout_sets',
            arguments: { workout_id: 'not-a-uuid', sets: [{ exercise_id: 'ex-1', reps: 5, weight_kg: 50 }] },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      const badIdBody = (await badId.json()) as { result: { isError: boolean; content: Array<{ text: string }> } };
      expect(badIdBody.result.isError).toBe(true);
      expect(badIdBody.result.content[0].text).toBe('workout_id must be a valid UUID.');

      const badReps = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 112,
          method: 'tools/call',
          params: {
            name: 'update_workout_sets',
            arguments: { workout_id: workoutId, sets: [{ exercise_id: 'ex-1', reps: 0, weight_kg: 50 }] },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(((await badReps.json()) as { result: { isError: boolean } }).result.isError).toBe(true);

      const badWeight = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 113,
          method: 'tools/call',
          params: {
            name: 'update_workout_sets',
            arguments: { workout_id: workoutId, sets: [{ exercise_id: 'ex-1', reps: 5, weight_kg: -1 }] },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(((await badWeight.json()) as { result: { isError: boolean } }).result.isError).toBe(true);
    });

    it('maps static MCP_AUTH_TOKEN to ROKU_SESSION_TOKEN when both are configured', async () => {
      const fetchMock = vi.fn(
        async () => new Response(JSON.stringify({ ok: true, displayName: 'Static User' }), { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const env: Env = {
        ROKU_GAS_URL: gasUrl,
        MCP_AUTH_TOKEN: 'my-static-mcp-token',
        ROKU_SESSION_TOKEN: 'rp1.mapped-session-token',
      };

      const res = await worker.fetch(
        mcpRequest(
          { jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'whoami', arguments: {} } },
          { Authorization: 'Bearer my-static-mcp-token' },
        ),
        env,
      );
      expect(res.status).toBe(200);
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent.idToken).toBe('rp1.mapped-session-token');
    });

    it('maps GAS unauthenticated -> 401, not_member -> 403, missing ROKU_GAS_URL -> 503', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'unauthenticated' }), { status: 200 })),
      );
      const r401 = await worker.fetch(
        mcpRequest({ jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'whoami', arguments: {} } }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(r401.status).toBe(401);
      expect(r401.headers.get('WWW-Authenticate')).toBe('Bearer realm="roku-pack-mcp"');

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'not_member' }), { status: 200 })),
      );
      const r403 = await worker.fetch(
        mcpRequest({ jsonrpc: '2.0', id: 15, method: 'tools/call', params: { name: 'whoami', arguments: {} } }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(r403.status).toBe(403);

      const r503 = await worker.fetch(
        mcpRequest({ jsonrpc: '2.0', id: 16, method: 'tools/call', params: { name: 'whoami', arguments: {} } }),
        {},
      );
      expect(r503.status).toBe(503);
    });

    it('forwards training plan tools to GAS actions cleanly', async () => {
      const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(init.body as string);
        if (body.action === 'listTrainingPlans') {
          return new Response(JSON.stringify({ ok: true, plans: [{ id: 'p1', title: 'Push' }] }), { status: 200 });
        }
        if (body.action === 'createTrainingPlan') {
          return new Response(
            JSON.stringify({ ok: true, plan: { id: 'p2', title: body.title, source: body.source } }),
            { status: 200 },
          );
        }
        if (body.action === 'updateTrainingPlan') {
          return new Response(JSON.stringify({ ok: true, plan: { id: body.planId, title: body.title } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ ok: true, deleted: true }), { status: 200 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const listRes = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 20,
          method: 'tools/call',
          params: { name: 'list_training_plans', arguments: {} },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(listRes.status).toBe(200);
      expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({
        action: 'listTrainingPlans',
        idToken: 'rp1.user-session-token',
      });

      const createRes = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 21,
          method: 'tools/call',
          params: {
            name: 'create_training_plan',
            arguments: {
              title: 'AI Push',
              notes: 'Rest 2 min',
              exercises: [{ exercise: 'Bench Press', target_sets: 4, target_reps: 8, target_weight_kg: 70 }],
            },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(createRes.status).toBe(200);
      const createSent = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
      expect(createSent).toEqual({
        action: 'createTrainingPlan',
        idToken: 'rp1.user-session-token',
        title: 'AI Push',
        notes: 'Rest 2 min',
        exercises: [{ exercise: 'Bench Press', target_sets: 4, target_reps: 8, target_weight_kg: 70 }],
        source: 'ai',
      });

      const updateRes = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 22,
          method: 'tools/call',
          params: {
            name: 'update_training_plan',
            arguments: { plan_id: 'p2', title: 'AI Push v2' },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(updateRes.status).toBe(200);
      expect(JSON.parse((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body as string)).toEqual({
        action: 'updateTrainingPlan',
        idToken: 'rp1.user-session-token',
        planId: 'p2',
        title: 'AI Push v2',
      });

      const deleteRes = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 23,
          method: 'tools/call',
          params: {
            name: 'delete_training_plan',
            arguments: { plan_id: 'p2' },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(deleteRes.status).toBe(200);
      expect(JSON.parse((fetchMock.mock.calls[3] as unknown as [string, RequestInit])[1].body as string)).toEqual({
        action: 'deleteTrainingPlan',
        idToken: 'rp1.user-session-token',
        planId: 'p2',
      });
    });

    it('get_strength_summary computes BIG3, DOTS, tier, and overview via @roku-pack/domain', async () => {
      const workouts = [
        {
          id: 'w1',
          date: '2026-12-20',
          started_at: '2026-12-20T10:00:00Z',
          finished_at: '2026-12-20T11:00:00Z',
          sets: [
            { exercise_id: 'ex-b', exercise: 'Bench Press', category: 'chest', position: 1, reps: 1, weight_kg: 100 },
            { exercise_id: 'ex-s', exercise: 'Squat', category: 'legs', position: 2, reps: 1, weight_kg: 140 },
            { exercise_id: 'ex-d', exercise: 'Deadlift', category: 'back', position: 3, reps: 1, weight_kg: 180 },
          ],
          voice_notes: [],
        },
      ];
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify({ ok: true, workouts }), { status: 200 })),
      );

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 24,
          method: 'tools/call',
          params: {
            name: 'get_strength_summary',
            arguments: { range: 'all', body_weight_kg: 75 },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const parsed = JSON.parse(
        ((await res.json()) as { result: { content: Array<{ text: string }> } }).result.content[0].text,
      );
      expect(parsed.range).toBe('all');
      expect(parsed.body_weight_kg).toBe(75);
      expect(parsed.big3.total_max_weight_kg).toBe(420);
      expect(parsed.big3.total_est_1rm_kg).toBe(420);
      expect(parsed.big3.dots_score).toBeGreaterThan(250);
      expect(parsed.big3.overall_tier).toBe('intermediate');
      expect(parsed.big3.lifts.map((l: { key: string; max_weight_kg: number }) => [l.key, l.max_weight_kg])).toEqual([
        ['bench', 100],
        ['squat', 140],
        ['deadlift', 180],
      ]);
      expect(parsed.overview.workoutCount).toBe(1);
      expect(parsed.overview.totalSets).toBe(3);
      expect(parsed.overview.totalVolumeKg).toBe(420);
    });

    it('forwards backend validation detail and issues verbatim when GAS returns bad_request', async () => {
      const detail = 'sets[1].exercise_id references unknown exercise "ex-missing"';
      const issues = [
        {
          field: 'sets[1].exercise_id',
          reason: 'unknown_exercise_id',
          detail: 'Unknown exercise_id: ex-missing',
        },
      ];
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify({ error: 'bad_request', detail, issues }), { status: 200 })),
      );

      const res = await worker.fetch(
        mcpRequest({
          jsonrpc: '2.0',
          id: 25,
          method: 'tools/call',
          params: {
            name: 'save_workout',
            arguments: {
              date: '2026-12-20',
              started_at: '2026-12-20T10:00:00Z',
              finished_at: '2026-12-20T11:00:00Z',
              sets: [{ exercise_id: 'ex-missing', reps: 10, weight_kg: 50 }],
            },
          },
        }),
        { ROKU_GAS_URL: gasUrl },
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } };
      expect(body.result.isError).toBe(true);
      const text = body.result.content[0].text;
      expect(text).toContain(`GAS API error: bad_request — ${detail}`);
      expect(text).toContain(JSON.stringify({ error: 'bad_request', detail, issues }));
    });
  });
});
