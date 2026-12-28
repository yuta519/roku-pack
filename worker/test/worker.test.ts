import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.js';
import worker from '../src/index.js';

const baseUrl = 'https://roku-pack-relay.example.workers.dev';

describe('roku-pack-relay worker', () => {
  describe('GET /health', () => {
    it('returns 200 with configured flags when env is empty', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/health`, { method: 'GET' }), {});
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({
        ok: true,
        service: 'roku-pack-relay',
        configured: { gasUrl: false, relaySecret: false, pushSecret: false, vapid: false },
      });
    });

    it('returns configured: true when secrets are present', async () => {
      const env: Env = {
        ROKU_GAS_URL: 'https://script.google.com/macros/s/abc/exec',
        RELAY_SHARED_SECRET: 'super-secret',
      };
      const res = await worker.fetch(new Request(`${baseUrl}/health`, { method: 'GET' }), env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ok: true,
        service: 'roku-pack-relay',
        configured: { gasUrl: true, relaySecret: true, pushSecret: false, vapid: false },
      });
    });

    it('returns 405 on wrong method for /health', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/health`, { method: 'POST' }), {});
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('GET');
    });
  });

  describe('POST /relay/ping', () => {
    it('returns 503 when RELAY_SHARED_SECRET is missing or blank', async () => {
      const missing = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Bearer anything' },
        }),
        {},
      );
      expect(missing.status).toBe(503);
      expect(missing.headers.get('Cache-Control')).toBe('no-store');

      const blank = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Bearer anything' },
        }),
        { RELAY_SHARED_SECRET: '   ' },
      );
      expect(blank.status).toBe(503);
    });

    it('returns 401 when Authorization header is missing, malformed, or wrong', async () => {
      const env: Env = { RELAY_SHARED_SECRET: 'correct-secret' };

      const noHeader = await worker.fetch(new Request(`${baseUrl}/relay/ping`, { method: 'POST' }), env);
      expect(noHeader.status).toBe(401);

      const basicScheme = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Basic dXNlcjpwYXNz' },
        }),
        env,
      );
      expect(basicScheme.status).toBe(401);

      const wrongToken = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Bearer wrong-secret' },
        }),
        env,
      );
      expect(wrongToken.status).toBe(401);

      const differentLength = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Bearer short' },
        }),
        env,
      );
      expect(differentLength.status).toBe(401);
    });

    it('returns 200 when Bearer token matches RELAY_SHARED_SECRET', async () => {
      const env: Env = { RELAY_SHARED_SECRET: 'correct-secret' };
      const res = await worker.fetch(
        new Request(`${baseUrl}/relay/ping`, {
          method: 'POST',
          headers: { Authorization: 'Bearer correct-secret' },
        }),
        env,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ ok: true, relay: 'authenticated' });
    });

    it('returns 405 on wrong method for /relay/ping', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/relay/ping`, { method: 'GET' }), {
        RELAY_SHARED_SECRET: 'correct-secret',
      });
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('POST');
    });
  });

  describe('unknown routes', () => {
    it('returns 404 with no-store', async () => {
      const res = await worker.fetch(new Request(`${baseUrl}/nope`, { method: 'GET' }), {});
      expect(res.status).toBe(404);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });
  });

  describe('scheduled partner nudges', () => {
    it('no-ops when ROKU_GAS_URL or PUSH_DISPATCH_SECRET is missing', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      try {
        await worker.scheduled({ cron: '0 15 * * *', scheduledTime: Date.now() }, {});
        await worker.scheduled(
          { cron: '0 15 * * *', scheduledTime: Date.now() },
          { ROKU_GAS_URL: 'https://script.google.com/macros/s/abc/exec' },
        );
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('calls dispatchPartnerNudges on GAS when configured', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify({ ok: true, nudged: 1 }), { status: 200 }));
      try {
        await worker.scheduled(
          { cron: '0 15 * * *', scheduledTime: Date.now() },
          {
            ROKU_GAS_URL: 'https://script.google.com/macros/s/abc/exec',
            PUSH_DISPATCH_SECRET: 'push-secret-123',
          },
        );
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe('https://script.google.com/macros/s/abc/exec');
        expect(init?.method).toBe('POST');
        expect(JSON.parse(String(init?.body))).toEqual({
          action: 'dispatchPartnerNudges',
          secret: 'push-secret-123',
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});
