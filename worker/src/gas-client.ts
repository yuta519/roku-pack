export class GasConfigError extends Error {
  constructor(message = 'ROKU_GAS_URL is not configured') {
    super(message);
    this.name = 'GasConfigError';
  }
}

export class GasAuthError extends Error {
  constructor(message = 'unauthenticated') {
    super(message);
    this.name = 'GasAuthError';
  }
}

export class GasNotMemberError extends Error {
  constructor(message = 'not_member') {
    super(message);
    this.name = 'GasNotMemberError';
  }
}

export interface GasValidationIssue {
  field: string;
  reason: string;
  detail: string;
}

export class GasApiError extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
    readonly issues?: GasValidationIssue[],
  ) {
    super(code);
    this.name = 'GasApiError';
  }
}

export type GasClientOptions = {
  url: string | undefined;
  fetchFn?: typeof fetch;
};

export type GasClient = {
  call<T = unknown>(action: string, idToken: string, payload?: Record<string, unknown>): Promise<T>;
};

export function createGasClient(options: GasClientOptions): GasClient {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  return {
    async call<T = unknown>(action: string, idToken: string, payload: Record<string, unknown> = {}): Promise<T> {
      const url = options.url?.trim();
      if (!url) {
        throw new GasConfigError();
      }
      if (!idToken) {
        throw new GasAuthError('missing_id_token');
      }

      const res = await fetchFn(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, idToken, ...payload }),
      });

      if (!res.ok) {
        throw new GasApiError(`http_${res.status}`);
      }

      let data: unknown;
      try {
        data = await res.json();
      } catch {
        throw new GasApiError('bad_response');
      }

      if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
        const record = data as { error: unknown; detail?: unknown; issues?: unknown };
        const code = String(record.error);
        if (code === 'unauthenticated') throw new GasAuthError(code);
        if (code === 'not_member') throw new GasNotMemberError(code);
        const detail = typeof record.detail === 'string' && record.detail ? record.detail : undefined;
        const issues = Array.isArray(record.issues) ? (record.issues as GasValidationIssue[]) : undefined;
        throw new GasApiError(code, detail, issues);
      }

      return data as T;
    },
  };
}
