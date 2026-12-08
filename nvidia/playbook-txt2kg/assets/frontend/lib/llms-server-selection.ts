//
// Which llms_server models appear in the model pickers (browser side).
//
// Settings → Models saves the ticked models; the pickers read them. With no
// saved choice, every model on the local machine is shown.
//

export const LLMS_SERVER_SELECTION_KEY = "selected_llms_server_models"
export const LLMS_SERVER_SELECTION_EVENT = "llms-server-models-updated"

export interface FleetModel {
  id: string
  machine: string
  isLocal: boolean
  baseUrl: string
  loaded?: boolean
}

export function selectionKey(baseUrl: string, modelId: string): string {
  return `${baseUrl}|${modelId}`
}

/** The saved selection, or null when the user never saved one. */
export function getLlmsServerSelection(): string[] | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(LLMS_SERVER_SELECTION_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveLlmsServerSelection(keys: string[]): void {
  localStorage.setItem(LLMS_SERVER_SELECTION_KEY, JSON.stringify(keys))
  window.dispatchEvent(new CustomEvent(LLMS_SERVER_SELECTION_EVENT))
}

/** Fetch every llms_server model and keep the ones the user picked. */
export async function fetchSelectedFleetModels(): Promise<{ models: FleetModel[]; defaultModel?: string }> {
  const response = await fetch("/api/vllm/models", { signal: AbortSignal.timeout(20000) })
  if (!response.ok) return { models: [] }
  const data = await response.json()
  const all: FleetModel[] = Array.isArray(data.models)
    ? data.models.map((m: any) => ({
        id: m.id,
        machine: m.machine || "vLLM",
        isLocal: m.isLocal !== false,
        baseUrl: m.baseUrl,
        loaded: m.loaded,
      }))
    : []
  const selection = getLlmsServerSelection()
  const models = selection
    ? all.filter((m) => selection.includes(selectionKey(m.baseUrl, m.id)))
    : all.filter((m) => m.isLocal)
  // Local machine first, then by machine name.
  models.sort((a, b) => Number(b.isLocal) - Number(a.isLocal) || a.machine.localeCompare(b.machine))
  return { models, defaultModel: data.defaultModel }
}

export function shortModelName(id: string): string {
  // "lmstudio-community/gemma-4-26B-A4B-it-GGUF/Q4_K_M" -> "gemma-4-26B-A4B-it-GGUF/Q4_K_M"
  const parts = id.split("/")
  return parts.length > 2 ? parts.slice(-2).join("/") : parts[parts.length - 1]
}
