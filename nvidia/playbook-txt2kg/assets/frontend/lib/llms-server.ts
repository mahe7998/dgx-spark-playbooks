//
// llms_server fleet discovery.
//
// VLLM_BASE_URL points at the llms_server on this host. It knows the other
// llms_server machines on the tailnet (GET /admin/peers); each of them serves
// its own OpenAI-compatible /v1/models. This module lists every machine and its
// chat models, and validates the base URL a client asks to use, so a request
// can only be sent to a machine llms_server itself reported.
//

export interface LlmsServerModel {
  id: string;
  loaded: boolean;
  maxCtx: number | null;
  sizeBytes: number | null;
}

export interface LlmsServerMachine {
  name: string;
  baseUrl: string; // e.g. http://100.x.y.z:8085/v1
  isLocal: boolean;
  reachable: boolean;
  error?: string;
  models: LlmsServerModel[];
}

const CACHE_MS = 30_000;
let cache: { at: number; machines: LlmsServerMachine[] } | null = null;
let inflight: Promise<LlmsServerMachine[]> | null = null;
let localNameCache: string | null = null;

/** The configured local llms_server, or null when the stack does not use one. */
export function localBaseUrl(): string | null {
  const url = process.env.VLLM_BASE_URL;
  if (!url || !process.env.VLLM_MODEL || process.env.VLLM_MODEL === 'disabled') return null;
  return url.replace(/\/+$/, '');
}

function rootOf(baseUrl: string): string {
  return baseUrl.replace(/\/v1$/, '');
}

async function getJson(url: string, timeoutMs: number): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function listModels(baseUrl: string): Promise<LlmsServerModel[]> {
  const data = await getJson(`${baseUrl}/models`, 6000);
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  return rows
    // Keep chat models: llms_server also lists embedding and ComfyUI ones.
    .filter((m) => m && typeof m.id === 'string' && !m.embedding && !m.comfy_kind)
    .map((m) => ({
      id: m.id,
      loaded: Boolean(m.loaded),
      maxCtx: typeof m.max_ctx === 'number' ? m.max_ctx : null,
      sizeBytes: typeof m.size_bytes === 'number' ? m.size_bytes : null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

async function probe(machine: Omit<LlmsServerMachine, 'reachable' | 'models'>): Promise<LlmsServerMachine> {
  try {
    return { ...machine, reachable: true, models: await listModels(machine.baseUrl) };
  } catch (error) {
    return {
      ...machine,
      reachable: false,
      models: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function discover(): Promise<LlmsServerMachine[]> {
  const local = localBaseUrl();
  if (!local) return [];
  const root = rootOf(local);

  // /admin/state takes ~5 s (it gathers telemetry), so ask for the name in
  // parallel with the peers, allow it longer, and remember it once known.
  const namePromise: Promise<string> = localNameCache
    ? Promise.resolve(localNameCache)
    : getJson(`${root}/admin/state`, 15000)
        .then((state) => {
          const name = state?.node?.tailscale_name;
          if (name) localNameCache = name;
          return name || 'this machine';
        })
        .catch(() => 'this machine'); // Name is cosmetic

  const candidates: Array<Omit<LlmsServerMachine, 'reachable' | 'models'>> = [
    { name: 'this machine', baseUrl: local, isLocal: true },
  ];
  try {
    const data = await getJson(`${root}/admin/peers`, 8000);
    for (const peer of Array.isArray(data?.peers) ? data.peers : []) {
      if (!peer?.host) continue;
      const port = peer.port || data.port || 8085;
      candidates.push({ name: peer.name || peer.host, baseUrl: `http://${peer.host}:${port}/v1`, isLocal: false });
    }
  } catch (error) {
    console.warn('llms_server: could not list peers:', error instanceof Error ? error.message : error);
  }

  const [machines, localName] = await Promise.all([Promise.all(candidates.map(probe)), namePromise]);
  machines[0].name = localName;
  return machines;
}

/** Every llms_server machine with its chat models, local machine first. Cached for 30s. */
export async function getLlmsServerMachines(refresh = false): Promise<LlmsServerMachine[]> {
  if (!refresh && cache && Date.now() - cache.at < CACHE_MS) return cache.machines;
  if (!inflight) {
    inflight = discover()
      .then((machines) => {
        cache = { at: Date.now(), machines };
        return machines;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/**
 * The base URL to send a vLLM-provider request to: the requested one when it
 * names a known llms_server machine, otherwise the configured local one. The
 * browser may send URLs such as http://localhost:8001/v1 that mean nothing
 * inside this container, so anything unknown falls back.
 */
export async function resolveVllmBaseUrl(requested?: string | null): Promise<string | undefined> {
  const fallback = process.env.VLLM_BASE_URL || undefined;
  if (!requested) return fallback;
  const wanted = requested.replace(/\/+$/, '');
  if (wanted === localBaseUrl()) return wanted;
  let machines = await getLlmsServerMachines();
  if (!machines.some((m) => m.baseUrl === wanted)) {
    machines = await getLlmsServerMachines(true);
  }
  return machines.some((m) => m.baseUrl === wanted) ? wanted : fallback;
}
