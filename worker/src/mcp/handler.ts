import type { Env } from '../env.js';
import { createGasClient, GasAuthError, type GasClient, GasConfigError, GasNotMemberError } from '../gas-client.js';
import { executeTool, MCP_TOOLS } from './tools.js';

const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

type JsonRpcRequest = {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
};

function rpcResponse(
  id: string | number | null,
  body: { result?: unknown; error?: { code: number; message: string } },
  protocolVersion: string,
  status = 200,
): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      ...body,
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'MCP-Protocol-Version': protocolVersion,
      },
    },
  );
}

export type McpHandlerDeps = {
  gasClient?: GasClient;
};

export async function handleMcpRequest(
  request: Request,
  env: Env,
  idToken: string,
  deps: McpHandlerDeps = {},
): Promise<Response> {
  const protocolVersion = request.headers.get('MCP-Protocol-Version')?.trim() || DEFAULT_PROTOCOL_VERSION;

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return rpcResponse(null, { error: { code: -32700, message: 'Parse error' } }, protocolVersion, 400);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return rpcResponse(null, { error: { code: -32600, message: 'Invalid Request' } }, protocolVersion, 400);
  }

  const req = parsed as Partial<JsonRpcRequest>;
  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return rpcResponse(
      req.id !== undefined ? req.id : null,
      { error: { code: -32600, message: 'Invalid Request' } },
      protocolVersion,
      400,
    );
  }

  const id = req.id !== undefined ? req.id : null;

  if (req.method.startsWith('notifications/')) {
    return new Response(null, {
      status: 202,
      headers: {
        'Cache-Control': 'no-store',
        'MCP-Protocol-Version': protocolVersion,
      },
    });
  }

  if (req.method === 'initialize') {
    return rpcResponse(
      id,
      {
        result: {
          protocolVersion: DEFAULT_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'roku-pack', version: '0.1.0' },
        },
      },
      protocolVersion,
    );
  }

  if (req.method === 'ping') {
    return rpcResponse(id, { result: {} }, protocolVersion);
  }

  if (req.method === 'tools/list') {
    return rpcResponse(id, { result: { tools: MCP_TOOLS } }, protocolVersion);
  }

  if (req.method === 'tools/call') {
    const params = req.params;
    const toolName = params && typeof params === 'object' && typeof params.name === 'string' ? params.name : '';
    if (!toolName) {
      return rpcResponse(
        id,
        { error: { code: -32602, message: 'Invalid params: tool name is required' } },
        protocolVersion,
        400,
      );
    }

    const gas = deps.gasClient ?? createGasClient({ url: env.ROKU_GAS_URL });
    try {
      const result = await executeTool(toolName, params?.arguments, { gas, idToken });
      return rpcResponse(id, { result }, protocolVersion);
    } catch (err) {
      if (err instanceof GasAuthError) {
        return new Response(JSON.stringify({ ok: false, error: 'unauthenticated' }), {
          status: 401,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'MCP-Protocol-Version': protocolVersion,
            'WWW-Authenticate': 'Bearer realm="roku-pack-mcp"',
          },
        });
      }
      if (err instanceof GasNotMemberError) {
        return new Response(JSON.stringify({ ok: false, error: 'not_member' }), {
          status: 403,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'MCP-Protocol-Version': protocolVersion,
          },
        });
      }
      if (err instanceof GasConfigError) {
        return new Response(JSON.stringify({ ok: false, error: 'not_configured' }), {
          status: 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'MCP-Protocol-Version': protocolVersion,
          },
        });
      }
      throw err;
    }
  }

  return rpcResponse(id, { error: { code: -32601, message: `Method not found: ${req.method}` } }, protocolVersion);
}
