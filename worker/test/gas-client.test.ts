import { describe, expect, it, vi } from 'vitest';
import { createGasClient, GasApiError, GasAuthError, GasConfigError, GasNotMemberError } from '../src/gas-client.js';

const GAS_URL = 'https://script.google.com/macros/s/test-deployment/exec';

describe('createGasClient', () => {
  it('sends POST with text/plain, redirect follow, and JSON body { action, idToken, ...payload }', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(JSON.stringify({ displayName: 'Yuta' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const client = createGasClient({ url: GAS_URL, fetchFn });
    const result = await client.call<{ displayName: string }>('whoami', 'tok-123', { extra: 42 });

    expect(result).toEqual({ displayName: 'Yuta' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(GAS_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'whoami', idToken: 'tok-123', extra: 42 }),
    });
  });

  it('throws GasConfigError when url is missing or blank', async () => {
    const client = createGasClient({ url: '  ', fetchFn: vi.fn() });
    await expect(client.call('whoami', 'tok-123')).rejects.toBeInstanceOf(GasConfigError);
  });

  it('throws GasAuthError when idToken is empty', async () => {
    const client = createGasClient({ url: GAS_URL, fetchFn: vi.fn() });
    await expect(client.call('whoami', '')).rejects.toBeInstanceOf(GasAuthError);
  });

  it('maps unauthenticated error to GasAuthError', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ error: 'unauthenticated' }), { status: 200 }));
    const client = createGasClient({ url: GAS_URL, fetchFn });
    await expect(client.call('whoami', 'tok-bad')).rejects.toBeInstanceOf(GasAuthError);
  });

  it('maps not_member error to GasNotMemberError', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ error: 'not_member' }), { status: 200 }));
    const client = createGasClient({ url: GAS_URL, fetchFn });
    await expect(client.call('history', 'tok-123')).rejects.toBeInstanceOf(GasNotMemberError);
  });

  it('maps other error codes to GasApiError with code', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ error: 'bad_request' }), { status: 200 }));
    const client = createGasClient({ url: GAS_URL, fetchFn });
    await expect(client.call('saveWorkout', 'tok-123')).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'bad_request',
    });
  });

  it('preserves detail and issues on GasApiError for bad_request responses', async () => {
    const detail = 'sets[1].exercise_id references unknown exercise "ex-missing"';
    const issues = [
      {
        field: 'sets[1].exercise_id',
        reason: 'unknown_exercise_id',
        detail: 'Unknown exercise_id: ex-missing',
      },
    ];
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify({ error: 'bad_request', detail, issues }), { status: 200 }),
    );
    const client = createGasClient({ url: GAS_URL, fetchFn });
    await expect(client.call('saveWorkout', 'tok-123')).rejects.toMatchObject({
      name: 'GasApiError',
      code: 'bad_request',
      detail,
      issues,
    });
  });

  it('throws GasApiError on non-2xx HTTP status or invalid JSON', async () => {
    const httpErr = createGasClient({
      url: GAS_URL,
      fetchFn: vi.fn(async () => new Response('Server error', { status: 502 })),
    });
    await expect(httpErr.call('whoami', 'tok-123')).rejects.toBeInstanceOf(GasApiError);

    const badJson = createGasClient({
      url: GAS_URL,
      fetchFn: vi.fn(async () => new Response('not-json', { status: 200 })),
    });
    await expect(badJson.call('whoami', 'tok-123')).rejects.toMatchObject({ code: 'bad_response' });
  });
});
