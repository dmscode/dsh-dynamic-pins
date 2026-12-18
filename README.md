# dsh-dynamic-pins

<img src="assets/cover-1600x900.png" alt="dsh-dynamic-pins：把常用对话钉在侧边栏顶上" width="100%">

把常用对话固定在 DeepSeek Harness 侧边栏「工作区」标题下方，随时一键切回。列表按工作区分组，可折叠，并显示每条对话的实时状态。

> English summary at the bottom.

## 功能

- **置顶常用对话**：打开过的对话会自动进入列表，最多 8 条；新条目追加在末尾，顺序不会因为你切换对话而改变。
- **手动排序**：拖动行即可调整顺序，结果写入 localStorage，刷新后保持。
- **按工作区分组**：同一工作区的对话连续排列，并使用该工作区的固定配色，一眼分辨归属。
- **折叠**：点击行内的工作区标签即可折叠该工作区——折叠后显示一条通栏的工作区行（含该组各状态的数量与对话数）；点击通栏行展开。
- **保留当前对话**：即使工作区被折叠，当前正在查看的对话仍会显示在工作区行下方，不会被一起收进去。
- **状态标签**：有状态时在行尾显示带图标和文字的状态标签，与工作区标签采用同样的无描边圆角块，同时给整行加淡色底，空闲时不占位。折叠的工作区用同色小徽标汇总各状态的数量。

  | 图标 | 含义 | 颜色 |
  | --- | --- | --- |
  | `?` | 等你回答 | 琥珀 |
  | `!` | 等待批准 | 紫 |
  | `☰` | 待确认计划 | 青 |
  | `●` | 工作中（脉冲外圈，跟随系统的减少动态效果设置） | 蓝 |
  | `✓` | 已完成，未查看 | 绿 |
  | `✕` | 上次运行出错 | 红 |

- **移除**：悬停某一行，右侧出现 `✕`，点击把它从列表移除（不会删除对话）。
- **跟随当前对话**：在侧边栏、搜索或列表里切换到某个对话，对应行会描边高亮，不需要额外记录「最近打开」。

## 安装

在 DSH 的 profile 里安装并启用：

```bash
dsh plugin add dsh-dynamic-pins
```

或在 profile 的 `package.json` 中声明：

```json
{
  "dependencies": {
    "dsh-dynamic-pins": "^1.0.0"
  }
}
```

启用后侧边栏会多出这块列表，插件挂在 `shell.overlay` 插槽上，由宿主统一渲染。

## 数据存放

列表顺序与折叠状态存放在浏览器 `localStorage` 的 `dsh-dynamic-pins:pins` 键下：

```json
{ "ids": ["ses_...", "ses_..."], "collapsed": ["F:\\work\\a"] }
```

清除该键即可还原为初始状态。

## 兼容性

- DSH `^0.3.0-rc.1`
- Node `^24.22.3 || >=26.13.1`
- 浏览器端需要 `@deepseek-ai/dsh-client-ui-primitives` 等平台模块，宿主已内置

## 开发

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run bundle      # 产出 lib/index.js（宿主半）与 lib/client.js（浏览器半）
npm run watch       # 监听构建
```

构建产物由 `tsdown` 生成：宿主半是空壳（插件加载器要求 Node 入口），浏览器半是 `__ModuleLoader__` 注册的 closure factory，CSS Modules 由 lightningcss 编译后随 factory 注入 `<style>`。

## 许可

MIT

---

**English summary** — Pin your most-used conversations under the sidebar workspace heading. Sessions are grouped by workspace with stable per-workspace colors, groups fold into a single full-width row, the currently open conversation always stays visible, and each row carries a colored status capsule with text and a row-level tint (waiting for answer/approval/plan confirmation, running, unseen completion, failure). Drag to reorder; pinned order never changes on its own. Requires DSH `^0.3.0-rc.1`.
