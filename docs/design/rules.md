# 个人站设计规则

本文件是 UI 规则 ID 的唯一登记处。色板、圆角、字号、时长与缓动以 [globals.css](../../src/app/globals.css) 和 [motion.ts](../../src/lib/motion.ts) 为准；行为以 [frontend-refactor-spec.md](../frontend-refactor-spec.md) 为准；结构以 [frontend-architecture.md](../frontend-architecture.md) 为准。

- 新增或修改 UI 必须引用规则 ID；CI 失败信息引用 ID；偏离规则优先改代码，确需例外则在“关键决策”记录理由。
- 执行方式：`令牌` / `check:design` / `test:ui` / `test:guidance` / `e2e` / `局部 axe` / `评审`。

## 一、规则登记表

### 视觉与排版

| ID      | 规则                                                                                                                                                                                                                                                                    | 执行                         | 决定                                                                                          |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------- |
| VIS-01  | 亮色下画布与卡片同用 `#faf9f6` 并以 1px 边框分隔，暗色分 3 级暖炭灰表面（`#181716` / `#1e1c19` / `#24211e`）；卡片扁平无阴影，阴影仅限浮层与 `.field-shell` 聚焦                                                                                                        | 令牌 + 评审                  | 采用本站暖色板                                                                                |
| VIS-02  | 默认 1px 低对比边框，同一容器不套第二层边框                                                                                                                                                                                                                             | 令牌 + 评审                  | 采用（无高分屏发丝线）                                                                        |
| VIS-03  | 单一强调色（亮 `#c2431f` / 暗 `#ed9478`，文字用 `--accent-ink`），只用于交互、焦点与关键提示                                                                                                                                                                            | 令牌                         | 采用                                                                                          |
| VIS-04  | 圆角按控件尺寸分级，嵌套圆角 = 外圆角 − 内边距；现行阶梯为 `2 / 4 / 6 / 8 / 10 / 12 / 18 / 20 / 9999px`（见 `globals.css`）                                                                                                                                             | 令牌 + `check:design` + 评审 | 采用；无消费方的 `16 / 24px` 已移除                                                           |
| VIS-05  | 焦点可见：1x 屏 2px、2x+ 屏 1.5px 强调色环 + 柔光；Composer 与 Notes 搜索框改用 `.field-shell` 表面焦点                                                                                                                                                                 | `test:ui` + `局部 axe`       | 采用，见 §二                                                                                  |
| VIS-06  | 可点击卡片悬停与键盘焦点均上浮 `scaleY(1.015) scaleX(1.005)`，无光晕、无 3D；仅在不减动态且 `hover: hover` + `pointer: fine` 设备悬停生效，键盘态用 `.card-lift:has([data-card-link]:focus-visible)`                                                                    | 评审                         | 采用纯上浮                                                                                    |
| VIS-07  | 筛选活动项使用共享 `layoutId` 滑动胶囊（`200ms`，减动态时长 0）                                                                                                                                                                                                         | 评审                         | 仅用于 Notes 桌面 Categories / Tags 短列表（可见项 ≤12，>10 折叠为前 8 项，>12 回退静态底色） |
| TYPE-01 | 7 阶字号 + `text-card-title` 例外（`globals.css` `@theme`）；CJK 行高覆盖为 `text-body` 14/24、`text-prose` 16/28、`text-card-title` 16/24；`/projects` 目录卡片标题用 `text-title`（20/24），`SiteHeader` 不用 `text-title`；正文用 Geist Sans，meta/代码用 Geist Mono | 令牌 + `test:ui`             | 采用，见 §二                                                                                  |

### 动效与状态

| ID       | 规则                                                                                                                                                                          | 执行                         | 决定                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------- |
| MOT-01   | 时长按角色分级：`snap 120ms` / `base 200ms` / `sheet 300ms` / `settle 450ms`（Bot 布局过渡 `LAYOUT_TRANSITION` `560ms`）；循环态骨架 `1600ms` / 等待 `1900ms` / 光标 `1400ms` | 令牌 + `check:design` + 评审 | 采用                 |
| MOT-02   | 仅使用 3 条缓动曲线：`--ease-cds-enter` / `--ease-cds-out` / `--ease-cds-pulse`（JS 镜像见 `src/lib/motion.ts`），禁止手写新曲线                                              | 令牌 + `check:design`        | 采用                 |
| MOT-04   | 减动态下保留内容与状态含义、停止装饰运动；每个无限动画（等待点、流式光标、骨架扫光）须提供静态可见回退                                                                        | `test:ui`                    | 采用                 |
| STATE-01 | 空 / 加载 / 流式 / 错 / 完成五态成套，各有文案、视觉与 ARIA 语义                                                                                                              | `test:ui` + `e2e`            | 已全覆盖（含空会话） |
| STATE-02 | 等待态安静、非进度型：三点 `1.9s` 循环（延迟 `150ms` / `300ms`），不显示百分比或进度环                                                                                        | `test:ui` + 评审             | 采用                 |
| STATE-03 | 骨架屏 `105°` 扫光 `1.6s` 循环，减动态隐藏扫光保留静态占位块；用于 Notes 搜索骨架与 `WeatherSkeleton`                                                                         | 评审                         | 采用单模扫光         |

### 输入、滚动与可访问性

| ID      | 规则                                                                                                                                                             | 执行                   | 决定                                                                               |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------- |
| INT-01  | 输入法守卫：`isComposing` / `keyCode 229` / `compositionend` 后 `500ms` 假回车拦截；`composer.tsx` 为单行 `<Input>`，Enter 提交或补全，不支持 `Shift+Enter` 换行 | `test:guidance` + 单测 | 采用                                                                               |
| INT-02  | 会话自动跟随采用 `48px` 底部容差；用户上滚脱离底部即停止自动跟随，不抢视口                                                                                       | 单测 + `e2e`           | 采用                                                                               |
| INT-03  | 可滚动方向 `28px`、7 档非线性背景渐隐叠层并附带三角提示，不可滚动时不显示                                                                                        | `test:ui` + 评审       | 采用叠层而非 `mask`                                                                |
| INT-04  | 正文 / 代码 / 表格各自内部滚动；`320px` 无整页横向滚动；长链接、行内代码与未知筛选值可换行                                                                       | `test:ui` + `e2e`      | 已全覆盖                                                                           |
| INT-06  | Notes 搜索框使用站内 `X` 图标按钮清空搜索词并回焦输入框，隐藏浏览器原生 cancel 按钮（仅 Notes，Thoughts 无搜索）                                                 | `test:ui`              | 采用                                                                               |
| A11Y-01 | 所有交互元素具备可访问名称与可见焦点；图标按钮必须带 `aria-label`；键盘顺序与视觉顺序一致                                                                        | `局部 axe` + `e2e`     | 采用                                                                               |
| A11Y-02 | 正文对比度 ≥4.5:1、大字与图形 ≥3:1；暗色不用纯黑/纯白；颜色不是唯一信息载体                                                                                      | `局部 axe` + 评审      | `a11y.spec.ts` 白名单未含 `color-contrast`，`weather` / `topic-capsule` 跑全量 axe |

### 工程

| ID     | 规则                                                                                                | 执行                    | 决定                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| ENG-01 | 颜色、圆角、时长与缓动只能来自 `globals.css` / `src/lib/motion.ts` 语义令牌；CI 失败信息引用规则 ID | `check:design` + ESLint | 颜色、未定义变量、任意圆角与裸时长/缓动已自动化；间距以 Tailwind 刻度为主，按需提升跨组件令牌 |

## 二、关键交互与实现约定

### 焦点环与输入表面焦点（VIS-05）

全局焦点环必须写在 cascade layer 外并用 `box-shadow` spread 绘制（而非 `outline`）：Chromium 会将 `outline-width: 1.5px` 舍入为 1 CSS px，且未分层才能压过组件的 `shadow-*` / `ring-*` utility；`outline` 仅保留为 `forced-colors` 回退。

- Composer（`:focus-within`）与 Notes 搜索框（`:focus`）均标记 `data-focus-ring="none"`，复用 `.field-shell` 表面焦点（1px 50% 前景边框 + 表面提亮 + 软阴影，`200ms` 过渡，配 `--accent` 光标）；发送按钮与常规控件保留全局 `:focus-visible` 环。
- `SelectItem` 标记 `data-focus-ring="none"` 并以 `data-highlighted` 表现键盘高亮；需要保留自身阴影的浮层须将焦点环追加到原 `box-shadow`。

### CJK 行高与展示型例外（TYPE-01）

7 阶字号与 `text-card-title` 均通过 `@theme` 的 `--text-*` 注册，并已扩展 `tailwind-merge`，直接写语义类而非手拼 `text-sm leading-*`。本站不启用桌面宿主的 `16/17` 光学缩放，CJK 行高固定放宽为 `text-body`（14/24）、`text-prose`（16/28）、`text-card-title`（16/24）；`/projects` 卡片标题用 `text-title`（20/24，由 `tests/ui/typography.spec.ts` 锁定）。

- 展示型例外不进入 7 阶：页面 H1（36/40）、文章 H1（30/36，`sm+` 36/40）、首页自我介绍 H1（`clamp`）、Thoughts 月份标题（24/30，`sm+` 26/32）、About 统计数字（36/40）。
- `SiteHeader` 不用 `text-title`：`<380px` 10/16、`min-[380px]` 用 `text-caption`（11/16）、`sm+` 用 `text-body`（14/24），保证 `320px` 下五项导航与右侧图标同排不溢出。

### Composer 命令菜单与主题 / 天气左轨

- **命令菜单（INT-01/04、VIS-05、A11Y-01/02）**：遵循 [WAI-ARIA combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) 保持输入框焦点；方向键导航，有高亮候选时 Enter、无修饰 Tab 或点击仅补全并保留焦点；有效无参技能渲染为输入框内暖强调柔底轻胶囊（去 `/`），Backspace 移除，继续输入参数自动还原纯文本；未知或带多余参数命令保持静默且无胶囊装饰；Esc 收起，关闭后 Tab 正常离开。见 `tests/e2e/weather.spec.ts`。
- **左轨记录（VIS-02/03/04/05、TYPE-01、INT-02/04、STATE-01/02/03、A11Y-01/02）**：斜杠技能与首页四张主题卡片共用左对齐 `font-mono text-code` 胶囊头（`Skill [CloudSun weather]` / `Topic [Icon Label]`，暖强调柔底 `rounded-lg` + `text-accent-ink`）与 1px 细竖线轨道，与右侧自由提问气泡分层；点击主题卡片保留输入框未发送草稿。天气卡片按 Tool UI 比例呈现（地名、展示型温度、高低温与状态、11×11 点阵天象、底部无边框五日预报条、卡外 Open-Meteo 与 CC BY 4.0 署名），加载态用同构 `WeatherSkeleton` 扫光，错误态落于同一左轨。见 `tests/ui/weather.spec.ts` 与 `tests/ui/topic-capsule.spec.ts`。

### 交互层组件映射

| 规则     | 实现                                                             | 覆盖范围                                                    |
| -------- | ---------------------------------------------------------------- | ----------------------------------------------------------- |
| VIS-05   | `.field-shell` + `data-focus-ring="none"`                        | Composer、Notes 搜索框；`tests/ui/focus.spec.ts`            |
| VIS-06   | `.card-lift`（`.card-lift:has([data-card-link]:focus-visible)`） | `ArticleCard`、`ProjectCard`（纯上浮，无光晕）              |
| VIS-07   | `FilterActivePill`（共享 `layoutId`，>12 项回退 `bg-muted`）     | Notes 桌面 Categories / Tags（>10 项折叠为前 8 项）         |
| INT-03   | `.scroll-fade` 上下背景叠层 + `ResizeObserver` / `scroll`        | 会话滚动区；`tests/ui/scroll-fade.spec.ts`                  |
| STATE-02 | `.waiting-dots` / `.waiting-dot` / `.stream-caret`               | 等待态与流式光标；`tests/ui/states.spec.ts`                 |
| STATE-03 | `.skeleton-sweep`                                                | `ArticleDirectorySkeleton`（Notes 搜索）、`WeatherSkeleton` |
| INT-06   | `DirectorySearch` 自定义清除按钮                                 | Notes 搜索；`tests/ui/focus.spec.ts`                        |

## 三、自动化守卫

完整本地与 CI 验证命令约定以 [AGENTS.md](../../AGENTS.md) 为准：

- `npm run check:design`：扫描 `src` 裸色值与未定义 CSS 变量（`ENG-01`），以及任意圆角（`VIS-04`）、任意/裸时长（`MOT-01`）与任意/裸缓动（`MOT-02`）；令牌定义、减动态归零值、注释与 `vendor/` 放行。
- `npm run test:ui`：无头 Playwright（desktop / mobile），覆盖 `A11Y-01`、`INT-03/04/06`、`MOT-04`、`STATE-01/02`、`VIS-05`、`TYPE-01` 及天气/主题左轨（`weather.spec.ts`、`topic-capsule.spec.ts`）。
- `npm run test:guidance`：覆盖文章焦点路由、IME Enter 守卫、导航非颜色当前态、首屏 `color-scheme` 与 `/weather` 命令语义。
- `npm run test:ci`：单次 `next start` 合并执行 `tests/ui`、`test:guidance` 与核心 E2E（`answer-stream`、`directory`），由 `.github/workflows/ui.yml` 的 `Design checks` 与 `UI tests` 双 job 执行。
- 仍需外部配置或后续迭代：GitHub 分支保护 required checks（同步核验 `sync-writing` 自动合并链路）、视觉回归与多浏览器矩阵。

## 四、关键决策

| 决策                                                    | 取舍与理由                                                                                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 输入框采用表面焦点（VIS-05）                            | Composer 与 Notes 搜索框是持续输入容器，点击即触发焦点，套硬环会与卡片悬停语言冲突；改用 `.field-shell` 1px 50% 前景边框 + 表面提亮 + 软阴影与 `--accent` 光标，其余控件保留全局环 |
| 滚动渐隐改用背景叠层（INT-03）                          | CSS `mask` 会裁掉滚动区边缘控件的 `box-shadow` 焦点环，因此使用 28px 7 档背景叠层并叠加高对比三角提示                                                                              |
| 已选筛选条去计数、留分段 Token（VIS-02/04/05、TYPE-01） | Notes 去掉列表顶部计数/排序说明与底部分页 `1–10 of N` 范围文案，仅以 `Key \| Value \| ×` 分段 Token 展示激活条件（多条件附无下划线 Ghost `Clear`），读屏状态保留于 `sr-only`       |
| CJK 行高覆盖与禁用 `16/17` 缩放（TYPE-01）              | 不套用桌面宿主 `16/17` 光学缩放，并将中文会话/正文/卡片标题行高放宽至 `14/24`、`16/28`、`16/24`，避免中文阅读拥挤                                                                  |
