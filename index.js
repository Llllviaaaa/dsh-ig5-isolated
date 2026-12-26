import * as ig5 from "./vendor/ig5/index.js"
import { randomUUID, createHash } from "node:crypto"
import { join } from "node:path"
import { homedir } from "node:os"
export const name = "dsh-ig5-isolated"
export const inject = ["tools", "agentPresets"]

// Keep upstream HTTP handlers private. Each live agent owns its manager and caches.
function instance(ctx, config, agent) {
  const stats = { calls:0, errors:0, running:null, last:null }
  const definitions = new Map(), routes = new Map(), listeners = [], effects = []
  const key = createHash("sha256").update(agent?.id || "catalog").digest("hex")
  const home = join(process.env.IG5_HOME || join(homedir(), ".dsh", "ig5"), "sessions", key)
  const agents = { get: id => agent?.id === id ? agent : undefined, roots: () => agent ? [agent] : [] }
  const webServer = { register(route) {
    if (["/ig5-data", "/ig5-jobs"].includes(route.path)) routes.set(route.path, route.handler)
    return () => routes.delete(route.path)
  } }
  ig5.apply({
    tools: { register(def) { definitions.set(def.name, def); return () => definitions.delete(def.name) } },
    effect(fn) { effects.push(fn()) },
    inject(keys, fn) {
      const dispose = agent && keys.includes("webServer") ? fn({webServer}) : undefined
      return { dispose() { dispose?.() } }
    },
    get(key) {
      if (key === "agents") return agents
      if (key !== "sessionProjections") return ctx.get(key)
    },
    on(event, fn) { listeners.push([event, fn]); return () => {} }
  }, { ...config, home, projectRoot: join(home, "projects"), approvalMode: "strict" })
  return { stats, definitions, routes, listeners, async dispose() {
    for (const dispose of effects.splice(0).reverse()) await dispose?.()
  } }
}

export function apply(ctx, config) {
  // Only the preset mount owns tools and HTTP routes. The loader needs a root UI entry.
  if (config?.uiOnly) return
  const owns = agent => !!agent?.ctx && ctx.agentPresets.composedPreset(agent.ctx) === "ig5"
  const sessions = new Map()
  function runtime(agent) {
    if (!owns(agent)) throw new Error("IG5 requires the ig5 preset")
    if (!sessions.has(agent)) sessions.set(agent, instance(ctx, config, agent))
    return sessions.get(agent)
  }
  const catalog = instance(ctx, config)
  for (const def of catalog.definitions.values()) {
    ctx.effect(() => ctx.tools.register({ ...def, execute(args, execution) {
      const {definitions, stats} = runtime(execution?.agent)
      stats.calls++
      stats.running = def.name
      return Promise.resolve().then(() => {
        if (!owns(execution.agent)) throw new Error("预设已切换")
        return definitions.get(def.name).execute(args, execution)
      }).catch(error => { stats.errors++; throw error }).finally(() => {
        stats.last = def.name
        stats.running = null
      })
    } }))
  }
  catalog.listeners.forEach(([event], index) => {
    ctx.on(event, (info, ...rest) => {
      const agent = event === "session/event" ? ctx.get("agents")?.get(info.id) : info?.agent ?? info?.parent
      if (owns(agent)) return runtime(agent).listeners[index][1](info, ...rest)
      const next = rest.at(-1)
      if (typeof next === "function") return next()
    })
  })
  ctx.on("agent/disposed", ({agent}) => {
    const old = sessions.get(agent)
    sessions.delete(agent)
    return old?.dispose()
  })
  ctx.effect(() => async () => {
    await Promise.all([catalog, ...sessions.values()].map(item => item.dispose()))
    sessions.clear()
  })
  ctx.inject?.(["webServer", "agents"], scope => scope.webServer.register({
    kind: "prefix", path: "/ig5-session", auth: "required",
    handler: async (req, res) => {
      const send = (status, body) => {
        if (res.writableEnded) return
        res.writeHead(status, { "content-type":"application/json", "cache-control":"no-store" })
        res.end(JSON.stringify(body))
      }
      try {
        const id = req.headers["x-ig5-session"]
        const url = new URL(req.url, "http://local")
        const path = url.pathname.slice("/ig5-session".length)
        if (typeof id !== "string" || !id || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return send(403, {error:"仅限当前会话"})
        const agent = scope.agents.get(id)
        const valid = () => owns(agent) && scope.agents.get(id) === agent
        const deny = () => send(403, { error:"请在已启动的 IG5 会话内打开工作台" })
        if (!valid()) return deny()
        const state = runtime(agent)
        const current = () => valid() && sessions.get(agent) === state
        if (req.method === "GET" && state.routes.has(path)) {
          let code = 200
          return state.routes.get(path)({method:"GET", url:path + url.search}, {
            writeHead(status) { code = status },
            end(text) {
              if (!current()) return deny()
              const value = JSON.parse(text)
              if (path === "/ig5-jobs") value.dash = state.stats
              send(code, value)
            }
          })
        }
        if (req.method !== "POST" || path !== "/ig5-action") return send(404, {error:"未知请求"})
        const buffers = []
        let size = 0
        for await (const chunk of req) {
          if ((size += chunk.length) > 262144) return send(413, {error:"请求过大"})
          buffers.push(chunk)
        }
        const {tool, args} = JSON.parse(Buffer.concat(buffers).toString())
        if (!actions.has(tool) && !(tool === "ig5_profile" && JSON.stringify(args) === JSON.stringify({collaboration:{action:"clear"}}))) return send(403, {error:"此操作未开放"})
        if (!current()) return deny()
        const batch = await agent.ctx.tools.execute({agent, signal:AbortSignal.timeout(120000),
          calls:[{type:"tool_call", id:randomUUID(), name:tool, arguments:JSON.stringify(args ?? {})}]})
        if (!current()) return deny()
        const {result} = batch.results[0]
        if (result.isError) return send(400, {error:result.error?.message || "操作未获批准或执行失败"})
        send(200, {ok:true, result:result.value})
      } catch (error) { send(400, {error:error.message}) }
    }
  }))
}

const actions = new Set(["ig5_open", "ig5_close", "ig5_funcs", "ig5_decompile",
  "ig5_scan", "ig5_fingerprint", "ig5_cfg", "ig5_rename", "ig5_comment", "ig5_struct", "ig5_undo"])
