"use client"

//
// Settings → Models when the stack uses llms_server: every llms_server machine
// on the tailnet with its chat models. Ticked models appear in the model pickers.
//

import { useEffect, useMemo, useState } from "react"
import { Check, ChevronDown, ChevronRight, RefreshCw, Save, Server, X } from "lucide-react"
import { getLlmsServerSelection, saveLlmsServerSelection, selectionKey } from "@/lib/llms-server-selection"

interface Model {
  id: string
  loaded: boolean
  maxCtx: number | null
  sizeBytes: number | null
}

interface Machine {
  name: string
  baseUrl: string
  isLocal: boolean
  reachable: boolean
  error?: string
  models: Model[]
}

function formatSize(bytes: number | null): string {
  if (!bytes) return ""
  return `${(bytes / 1e9).toFixed(1)} GB`
}

function formatCtx(ctx: number | null): string {
  if (!ctx) return ""
  return ctx >= 1024 ? `${Math.round(ctx / 1024)}k ctx` : `${ctx} ctx`
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl
  }
}

export function LlmsServerFleetPanel() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [defaultModel, setDefaultModel] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const load = async (refresh = false) => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/llms-server/machines${refresh ? "?refresh=1" : ""}`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      const list: Machine[] = data.machines || []
      setMachines(list)
      setDefaultModel(data.defaultModel)
      if (!dirty) {
        const saved = getLlmsServerSelection()
        setSelected(new Set(
          saved ?? list.filter((m) => m.isLocal).flatMap((m) => m.models.map((x) => selectionKey(m.baseUrl, x.id)))
        ))
      }
      setExpanded((prev) => (prev.size ? prev : new Set(list.filter((m) => m.isLocal).map((m) => m.baseUrl))))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
    setDirty(true)
  }

  const setMachine = (machine: Machine, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      machine.models.forEach((m) => {
        const key = selectionKey(machine.baseUrl, m.id)
        on ? next.add(key) : next.delete(key)
      })
      return next
    })
    setDirty(true)
  }

  const toggleExpanded = (baseUrl: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(baseUrl) ? next.delete(baseUrl) : next.add(baseUrl)
      return next
    })
  }

  const save = () => {
    saveLlmsServerSelection(Array.from(selected))
    setDirty(false)
    setSavedAt(Date.now())
  }

  const totals = useMemo(() => {
    const reachable = machines.filter((m) => m.reachable).length
    const models = machines.reduce((n, m) => n + m.models.length, 0)
    return { reachable, models }
  }, [machines])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <label className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Server className="h-4 w-4 text-nvidia-green" />
            llms_server Machines &amp; Models
          </label>
          <p className="text-xs text-muted-foreground">
            {machines.length
              ? `${totals.reachable} of ${machines.length} machines reachable • ${totals.models} models • ${selected.size} shown in the model picker`
              : "Tick the models to show in the model picker"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-1.5 text-xs bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-md transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
          <div className="flex items-center gap-2 text-destructive text-xs">
            <X className="h-3 w-3 shrink-0" />
            <span className="font-medium">Could not reach llms_server</span>
          </div>
          <p className="text-xs text-destructive/90 mt-1">{error}</p>
        </div>
      )}

      <div className="space-y-2 max-h-[26rem] overflow-y-auto pr-1">
        {machines.map((machine) => {
          const keys = machine.models.map((m) => selectionKey(machine.baseUrl, m.id))
          const count = keys.filter((k) => selected.has(k)).length
          const isOpen = expanded.has(machine.baseUrl)
          return (
            <div key={machine.baseUrl} className="border border-border/50 rounded-lg bg-background/50">
              <div className="flex items-center gap-2 p-2.5">
                <button
                  type="button"
                  onClick={() => toggleExpanded(machine.baseUrl)}
                  disabled={!machine.reachable || machine.models.length === 0}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left disabled:cursor-default"
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${machine.reachable ? "bg-green-500" : "bg-muted-foreground/40"}`}
                    title={machine.reachable ? "Reachable" : machine.error || "Unreachable"}
                  />
                  <span className="text-sm font-medium text-foreground truncate">{machine.name}</span>
                  {machine.isLocal && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">this machine</span>
                  )}
                  <span className="text-xs text-muted-foreground truncate">{hostOf(machine.baseUrl)}</span>
                </button>
                <span className="text-xs text-muted-foreground shrink-0">
                  {machine.reachable ? `${count}/${machine.models.length}` : "unreachable"}
                </span>
                {machine.reachable && machine.models.length > 0 && (
                  <div className="flex gap-2 text-xs shrink-0">
                    <button type="button" onClick={() => setMachine(machine, true)} className="text-primary hover:text-primary/80 font-medium">
                      All
                    </button>
                    <button type="button" onClick={() => setMachine(machine, false)} className="text-muted-foreground hover:text-foreground font-medium">
                      None
                    </button>
                  </div>
                )}
              </div>

              {isOpen && machine.reachable && (
                <div className="border-t border-border/40 p-1.5 grid gap-0.5">
                  {machine.models.map((model) => {
                    const key = selectionKey(machine.baseUrl, model.id)
                    return (
                      <label
                        key={key}
                        className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted/50 cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={selected.has(key)}
                          onChange={() => toggle(key)}
                          className="h-3 w-3 rounded border-input text-primary focus:ring-1 focus:ring-primary/50"
                        />
                        <span className="text-xs font-medium text-foreground truncate flex-1" title={model.id}>
                          {model.id}
                        </span>
                        {machine.isLocal && model.id === defaultModel && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-secondary-foreground shrink-0">default</span>
                        )}
                        {model.loaded && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/15 text-green-700 dark:text-green-400 shrink-0">loaded</span>
                        )}
                        <span className="text-[10px] text-muted-foreground shrink-0 w-28 text-right">
                          {[formatSize(model.sizeBytes), formatCtx(model.maxCtx)].filter(Boolean).join(" • ")}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}

        {!loading && !error && machines.length === 0 && (
          <div className="text-center py-8 bg-muted/20 rounded-lg border border-border/30">
            <Server className="h-8 w-8 mx-auto text-muted-foreground/50 mb-2" />
            <p className="text-xs text-muted-foreground">No llms_server machines found</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-border/30">
        <p className="text-xs text-muted-foreground">
          Models on other machines load there on first use.
        </p>
        <div className="flex items-center gap-3">
          {savedAt && !dirty && (
            <span className="flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
              <Check className="h-3 w-3" /> Saved
            </span>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!dirty}
            className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground transition-colors text-xs font-medium shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="h-3 w-3" />
            Save Selection
          </button>
        </div>
      </div>
    </div>
  )
}
