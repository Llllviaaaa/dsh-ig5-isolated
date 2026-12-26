# IG5 隔离预设 · DSH

给 DeepSeek Harness 增加「IG5 逆向」预设。由 Llllviaaaa 维护的非官方适配层，随包附带 [Minglink 的 IG5 1.7.0](https://github.com/Minglink/dsh-infinite-gen-5/tree/64781e0dc650fc6c754c11a8322d0199f3c34a75)。无需另装全局 IG5。

## 安装

1. 使用 DSH 0.3.0-rc.3 或满足 `^0.3.0-rc.3` 的兼容版本。若已启用原版全局 IG5 或同名 `ig5` 预设，请先停用，避免重复注册。
2. 在插件管理中添加插件，使用下方 GitHub 安装源。也可以下载 Release 的源码压缩包，解压后添加包含 package.json 的目录。v1.0.1 不含 URL 子依赖，兼容 pnpm 的 blockExoticSubdeps 默认设置。

```text
github:Llllviaaaa/dsh-ig5-isolated#v1.0.1
```

3. 新建会话，选择「IG5 逆向」，确认工具列表包含 `ig5_open`。再开一个普通预设会话，确认没有 `ig5_` 工具。若仍能看到，检查是否同时启用了其他 IG5 来源。

## 行为和边界

- 只向预设作用域注册工具。每次执行重新查询 `agentPresets.composedPreset`，没有匹配身份时拒绝调用。过滤代理事件，不挂载共享 Web 路由、侧栏、命令及技能。
- 使用上游 `strict` 审批模式。需要审批的操作在没有审批服务时会被拒绝。预设不额外引入 Bash。
- 仅隔离 DSH 工具注册和调用。不会撤销其他插件、终端、文件系统的权限，也不隔离同一预设内不同用户的数据。运行引擎的支持范围取决于上游和本机环境。
- 卸载时在插件管理中停用或移除此包。已有会话可切换到普通预设。

## 验证和许可

`npm ci --ignore-scripts && npm test` 使用真实上游插件与模拟宿主，检查注册、预设切换、拒绝调用及清理。不测试真实分析引擎或 DSH 图形界面。

上游作者 Minglink。原版发行文件保存在 vendor/ig5，保留上游许可与第三方声明。新增预设声明、作用域适配和测试。适配层与上游采用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)，使用和再分发请遵守署名、非商业及相同方式共享要求。详见 [LICENSE](LICENSE)。
