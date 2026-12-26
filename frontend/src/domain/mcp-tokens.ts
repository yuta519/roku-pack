export type McpScope = 'read' | 'read_write';

export type McpTokenRecord = {
  id: string;
  label: string;
  scopes: McpScope;
  created_at: string;
  expires_at: string;
  last_used_at?: string | null;
};

export type CreatedMcpToken = {
  token: string;
  record: McpTokenRecord;
};

export const DEFAULT_MCP_URL = 'https://roku-pack-relay.ytkwmr18.workers.dev/mcp';
export const MAX_TOKEN_LABEL_CHARS = 40;

export function validateTokenLabel(
  raw: string,
): { ok: true; label: string } | { ok: false; error: 'empty' | 'too_long' } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'empty' };
  if (trimmed.length > MAX_TOKEN_LABEL_CHARS) return { ok: false, error: 'too_long' };
  return { ok: true, label: trimmed };
}

export function buildMcpConfigSnippet(url: string, token: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        'roku-pack': {
          url,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2,
  );
}
