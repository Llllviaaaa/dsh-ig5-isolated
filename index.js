import * as ig5 from './vendor/ig5/index.js'
export const name = 'dsh-ig5-isolated'
export const inject = ['tools', 'agentPresets']

export function apply(ctx, config) {
  const owns = agent => !!agent?.ctx && ctx.agentPresets.composedPreset(agent.ctx) === 'ig5'
  // Expose only the preset registry. IG5 otherwise registers extensions on every agent.
  const tools = {
    register(definition) {
      return ctx.tools.register({ ...definition, execute(args, execution) {
        if (!owns(execution?.agent)) throw new Error('IG5 requires the ig5 preset')
        return definition.execute(args, execution)
      } })
    }
  }
  const agents = {
    get(id) {
      const agent = ctx.get('agents')?.get(id)
      return owns(agent) ? agent : undefined
    },
    roots: () => Array.from(ctx.get('agents')?.roots() ?? []).filter(owns)
  }
  return ig5.apply({
    tools,
    effect: (...args) => ctx.effect(...args),
    // No shared web endpoints, projections, commands or agent enumeration.
    inject: () => ({ dispose() {} }),
    get(key) {
      if (key === 'agents') return agents
      if (key === 'sessionProjections') return undefined
      return ctx.get(key)
    },
    on(event, listener) {
      return ctx.on(event, (info, ...rest) => {
        const agent = event === 'session/event' ? agents.get(info.id) : info?.agent ?? info?.parent
        if (owns(agent)) return listener(info, ...rest)
        const next = rest.at(-1)
        if (typeof next === 'function') return next()
      })
    }
  }, config)
}
