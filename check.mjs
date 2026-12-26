import assert from "node:assert/strict"
import { apply } from "./index.js"

const defs = new Map(), cleanup = [], events = []
apply({
  agentPresets: { composedPreset: ctx => ctx.id },
  tools: { register(def) {
    assert(!defs.has(def.name))
    defs.set(def.name, def)
    return () => defs.delete(def.name)
  } },
  get: () => undefined,
  effect: fn => cleanup.push(fn()),
  on(name, fn) { events.push([name, fn]); return () => {} }
}, { toolset: "full", approvalMode: "strict" })

try {
  assert.equal(defs.size, 44)
  assert(defs.has("ig5_open"))
  const agent = { ctx: { id: "ig5" }, id: "test" }
  await assert.rejects(async () => defs.get("ig5_fingerprint").execute(
    { target: "__missing__" }, { agent }), /worker|ig5_open/)
  for (const id of ["standard", "ptc", "chat", "minimal", "cordis", "custom", undefined]) {
    agent.ctx.id = id
    for (const def of defs.values()) {
      assert.throws(() => def.execute({}, { agent }), /requires the ig5 preset/)
      assert.throws(() => def.execute({}), /requires the ig5 preset/)
    }
    for (const [event, fn] of events) {
      if (event === "agent/created") await fn({ agent })
      if (event === "agent/pre-step") assert.equal(await fn({ agent }, () => 42), 42)
    }
  }
} finally {
  for (const dispose of cleanup.reverse()) await dispose?.()
}
assert.equal(defs.size, 0)
console.log("44 tools, preset isolation and cleanup passed")
