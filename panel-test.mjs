import assert from "node:assert/strict"
import { apply } from "./index.js"
assert.doesNotThrow(() => apply({}, {uiOnly:true}))
const cleanup = [], agents = new Map()
let route, calls = 0
apply({
  agentPresets:{composedPreset: ctx => ctx.id},
  tools:{register: () => () => {}}, get: () => undefined,
  on: () => () => {}, effect: f => cleanup.push(f()),
  inject(keys, f) { f({agents, webServer:{register(r){ route = r }}}) }
}, {toolset:"full"})
assert.equal(route.path, "/ig5-session")
assert.equal(route.auth, "required")
const request = async (id, tool, site="same-origin") => {
  let status, data
  await route.handler({ url:route.path + (tool ? "/ig5-action" : "/ig5-jobs"),
    headers:{"x-ig5-session":id,"sec-fetch-site":site},method: tool ? "POST" : "GET",
    async *[Symbol.asyncIterator]() {yield Buffer.from(JSON.stringify({tool,args:{}}))}
  }, {writeHead(code){status=code}, end(text){data=JSON.parse(text)}})
  return {status,data}
}
try {
  const agent = {id:"a",ctx:{id:"standard",tools:{async execute(input){
    calls++; assert.equal(input.agent,agent)
    return {results:[{result:{isError:true,error:{message:"rejected"}}}]}
  }}}}
  agents.set("a",agent)
  assert.equal((await request("a")).status,403)
  assert.equal((await request("missing")).status,403)
  agent.ctx.id="ig5"
  assert.equal((await request("a",null,"cross-site")).status,403)
  const jobs = await request("a")
  assert.equal(jobs.status,200,JSON.stringify(jobs.data))
  assert.equal(jobs.data.dash.calls,0)
  assert.equal((await request("a","bash")).status,403)
  assert.equal((await request("a","ig5_comment")).data.error,"rejected")
  agent.ctx.id="chat"
  assert.equal((await request("a","ig5_comment")).status,403)
  assert.equal(calls,1)
} finally { for (const dispose of cleanup.reverse()) await dispose?.() }
let slot, render
globalThis.window = {__ModuleLoader__:{load({factory}){
  const react = {createElement:(fn,props,...children)=>({fn,props,children}),useState:()=>[false,()=>{}],useEffect(){} }
  factory(()=>react).apply({slots:{inject:(s,f)=>f(),register:(s,f)=>{slot=s;render=f}}})
}}}
await import("./client.js")
assert.equal(slot.name,"conversation.input.left")
function header(agentPreset){
 const node=render({sessionId:"a",useSessions:f=>f({byId:{a:{projectionValues:{agentPreset}}}})})
 return node.fn(node.props)
}
assert.equal(header("standard"),null)
assert.equal(header(undefined),null)
assert.equal(header("ig5").children[0].children[0],"IG5 工作台")
console.log("session composer, jobs, policy denial and preset switch passed")
