---
name: simweb-bug-to-gate
description: >-
  SimWeb 重复 bug 与 AI 错误沉淀为确定性门禁 SOP。在确认线上/PR 回归、AI 违反红线或
  同一错误重复出现时触发，将教训下沉为架构/类型/Lint/CI/测试约束。不用于日常 PR 审查、
  探索性功能开发或全站文档清理。
---

# SimWeb 失败转门禁 SOP

把确认的 bug 与 AI 错误转化为零人工记忆依赖的自动化门禁；沉淀流程统一路由至 `correct`。

## 固定下沉流程

1. **最小复现**：用最小输入/fixture 稳定复现失败（优先 `node:test` + `tests/answer-upstream.ts` 模拟 SSE，零真实 LLM 费用）。
2. **提炼不变量**：用一句话定义不可破坏的契约（入口校验、内部信任契约，不写掩盖不变量的防御分支）。
3. **按确定性逐级锁死**（由高到低选最靠前的一层）：
   - **架构 / 导入边界**：`eslint.config.mjs` 跨领域禁令（如禁 `src/app/api/weather` 导入 `ai`/`src/lib/answer`）。
   - **类型 / Schema / 静态扫描**：`zod` `strictObject`、`tsc --noEmit`、`scripts/check-design.ts`。
   - **自动化测试与 CI 阻断**：毫秒级 `node:test`（`npm test`）优先；涉及浏览器交互再补 Playwright spec 并核对是否进入 `.github/workflows/ui.yml`（控制免费 CI 耗时）。
4. **清理冗余文字**：门禁落地并跑绿后，删掉已被硬检查替代的口头/文档规则，保持 `docs/README.md` 单源权威；绝不手改 `content/`、`public/pagefind/`。

## SOP 编排路由

| 场景                                       | 下游 Skill |
| ------------------------------------------ | ---------- |
| 将重复错误按最高确定性层级锁死并自证能失败 | `correct`  |
| 门禁落地后顺手微调相关 Skill 或触发描述    | `reflect`  |

## SimWeb 核心不变量 ↔ 当前强制手段

| 核心不变量               | 状态    | 当前强制手段                                                                                                                                         | 明确缺口                                     |
| ------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 无状态单轮               | ✅ 已守 | `schema.ts` `z.strictObject({ question })` + `context.test.ts` / `service.test.ts` + CI `tests/e2e/answer-stream.spec.ts`                            | 无                                           |
| 第一人称                 | ✅ 已守 | `service.server.ts` 第一人称与主题语言提示词 + `service.test.ts` 契约断言（含 `language.test.ts` 的 `Accept-Language` 锁）                           | 无（模型生成语气仍依赖提示词约束）           |
| 仅 `ai_index` 白名单引用 | ✅ 已守 | `catalog.ts` / `context.server.ts` `ai_index` 布尔白名单与 0/5/3/4 主题卡锁 + `context.test.ts` / `service.test.ts`                                  | 无                                           |
| `/weather` 不调模型      | ✅ 已守 | `eslint.config.mjs` `no-restricted-imports` + `commands`/`weather/route` 单测 + CI `tests/e2e/weather.spec.ts`                                       | 无                                           |
| 无 E-min 决策层          | ✅ 已守 | ADR-0003 文档 + 单测断言单次 `streamText`（`maxRetries: 0`）                                                                                         | 无 Lint 阻止未来引入多步工具循环或决策路由层 |
| Turnstile 异常触发+限流  | ⚠️ 部分 | 服务端/客户端单测 + `402`/`429` 不重试 + CI `tests/e2e/answer-stream.spec.ts`                                                                        | WAF 与日预算在外部控制台                     |
| Notes 可无 category/tag  | ✅ 已守 | `taxonomy`/`content`/`directory` 单测 + 每日 `sync-writing` 构建 + CI `tests/e2e/directory.spec.ts`（含无分类/标签 UI 回归）                         | 无                                           |
| CI 性能与免费精简        | ✅ 已守 | `ui.yml` 并发取消/npm 缓存/精确版本 Chromium headless-shell 缓存/单次 `test:ci` 合并执行（无重复 `scroll-fade`，含核心 E2E）/timeout；零付费后端依赖 | 无（Bot 动画、`mermaid.spec.ts`、`reading-layout.spec.ts` 仅本地 `test:e2e` 按需运行） |
