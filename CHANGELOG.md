# 更新日志

## 1.2.1

- 修复 DSH `0.3.0-rc.3` 下置顶列表的实时状态徽标消失：按 Cordis 要求同时注入 `uiSession` 与 `uiSession.sessionStatus`，状态事件恢复订阅。

## 1.2.0

- 适配 DSH `0.3.0-rc.1`：`engines.dsh` 改为 `^0.3.0-rc.1`，`engines.node` 跟随 0.3 的运行时要求改为 `^24.22.3 || >=26.13.1`。
- 开发依赖升级到 React 19.3 与 `@deepseek-ai/*` 0.3.0-rc.1，类型检查与产物构建随之更新。
- 插件不手工构造 Slot props，也不依赖主题/响应式标准属性与 list 行根结构，因此 0.3 的相关破坏性变更无需改代码。

功能与 1.1.0 相同。

## 1.1.0

- 补充展示资源：图标、1600×900 封面，并导出 `meta.title` / `meta.description`（中英文），在插件详情页可作为标题与说明显示。
- 英文描述改到 `package.json` 的 `description`，中文说明保留在 README 与 `locale/zh.json`。
- 包内加入 `README.md`、`CHANGELOG.md`、`LICENSE`、`locale/`、`assets/`。

功能与 1.0.0 相同。

## 1.0.0

- 首个版本：置顶常用对话，按工作区分组、整组可折叠，当前对话始终保留在外，行内显示每条对话的实时状态；支持拖动排序与悬停移除。
