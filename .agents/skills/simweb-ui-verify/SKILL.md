---
name: simweb-ui-verify
description: SimWeb 实景渲染与体验验收 SOP。用于前端改动后、PR 预览或线上页面（simi.host）的桌面与移动端真实截图取证、删减清单核验与交互态验收。不用于改代码前的结构设计与原型对齐（用 simweb-ui-design）、后端/CI 排查或无故重评整站。
---

# SimWeb UI Verify SOP

只验收本次指定的页面、流程或 PR 影响面，不无故重评整站；无真实截图或命令输出不宣称通过。设计令牌以 `docs/design/rules.md` 为准，不在此复述。

## 必交实景证据（prove-it-works）

1. **双端实景截图**：真实打开本地构建、PR 预览或 `https://simi.host` 目标页，截取桌面端（`1280×800`）与移动端（`390×844`，并核对 `320px` 无横向溢出）；涉及色板或表面改动时同时核对 Light 与 Dark。
2. **删减清单核验**：对照本次设计/PR 的明确删减项与 `simweb-ui-design` 中的 SimWeb 减法红线逐项验收。
3. **关键交互态实测**：浏览器内核对空态（含无 category/tag 的 Notes）、加载态、错误态、键盘 `:focus-visible` 焦点环与 `prefers-reduced-motion`。
4. **验收边界**：桌面与移动端 Chromium 实景核验即达标，**不要求真实 Safari/iOS 输入法手测**；截图与报告严禁包含密钥或隐私信息。

## 自动化核验与 SOP 编排路由

- 必跑检查：`npm run check` 与 `npm run test:ci`（完整验证命令约定见 `AGENTS.md`）。

| 场景                            | 下游 Skill           |
| ------------------------------- | -------------------- |
| 合并前低噪代码与红线实证审查    | `simweb-pr-review`   |
| 发现重复 UI 回归并锁进测试/Lint | `simweb-bug-to-gate` |
| 验收后把新教训微调回现有 Skill  | `reflect`            |

## 产出与停止条件

- 验收产出固定包含：**双端实景截图**、**删减项核对结果**、**关键交互态结果**与**逐条可核对的通过/阻断清单**。
- 只审指定范围，范围外发现仅单行备注不顺手重评整站；所有门禁通过且无阻断项即停止。
