import {
  DEFAULT_MCP_URL,
  MAX_TOKEN_LABEL_CHARS,
  buildMcpConfigSnippet,
  validateTokenLabel,
} from '@/domain/mcp-tokens';

describe('mcp-tokens domain', () => {
  test('exposes expected default MCP URL and max label length', () => {
    expect(DEFAULT_MCP_URL).toBe('https://roku-pack-relay.ytkwmr18.workers.dev/mcp');
    expect(MAX_TOKEN_LABEL_CHARS).toBe(40);
  });

  test('validateTokenLabel trims and validates length 1..40', () => {
    expect(validateTokenLabel('  Claude Desktop  ')).toEqual({ ok: true, label: 'Claude Desktop' });
    expect(validateTokenLabel('   ')).toEqual({ ok: false, error: 'empty' });
    expect(validateTokenLabel('')).toEqual({ ok: false, error: 'empty' });
    expect(validateTokenLabel('a'.repeat(40))).toEqual({ ok: true, label: 'a'.repeat(40) });
    expect(validateTokenLabel('a'.repeat(41))).toEqual({ ok: false, error: 'too_long' });
  });

  test('buildMcpConfigSnippet formats Streamable HTTP MCP client JSON', () => {
    const snippet = buildMcpConfigSnippet(DEFAULT_MCP_URL, 'rpmcp_secret123');
    expect(JSON.parse(snippet)).toEqual({
      mcpServers: {
        'roku-pack': {
          url: DEFAULT_MCP_URL,
          headers: {
            Authorization: 'Bearer rpmcp_secret123',
          },
        },
      },
    });
  });
});
