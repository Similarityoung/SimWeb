---
name: simweb-arch-review
description: >-
  SimWeb 架构方案与跨模块契约评审 SOP。用于评审技术方案、ADR、跨领域接口变更、新增 API 路由
  或核心依赖变动。不用于常规合并前代码审查（用 simweb-pr-review）、从零出方案（用 simweb-arch-design）
  或页面视觉验收（用 simweb-ui-verify）。
---

# SimWeb 架构评审 SOP

严格只读、以代码与契约事实为依据（先核 `origin/main` 基线）；核心实证压测路由至 `interrogate`，严禁在评审中越权改代码。

## 机器锁不住的 6 项必查契约

1. **成本与依赖红线**：是否偷渡 Redis/数据库/付费基础设施或非必要重依赖；是否因迁就旧测试保留腐烂结构。
2. **AI 链路与缓存前缀**：是否破坏单次 Gateway→DeepSeek 调用（多步循环/前置决策/静默回退）、把动态数据混入 `system` 击穿 Prompt Cache，或泄漏非 `ai_index` 正文/历史轮次。
3. **静态页 Bundle 污染**：`layout.tsx`、`conversation-provider.tsx` 或静态路由是否静态引入 `ai`/`@ai-sdk/*`/`zod`/`schema.ts`。
4. **公网入口与脱敏边界**：新增公开路由是否考虑 Vercel Hobby 单条共享 WAF 规则与同源/域名校验；日志是否零敏感字段与零原始 `APICallError`（保留 `AI_SDK_LOG_WARNINGS = false`）。
5. **内容与三端一致性**：构建期目录、Pagefind 索引与服务端快照是否仍共用 `catalog.ts`+`taxonomy.ts`；Markdown（`.md`）是否仍为文章与元数据唯一主体；是否手改 `content/`/`public/pagefind/`。
6. **门禁缺口与漂移**：能否把新约束下沉到 `eslint.config.mjs`/类型/测试（留意 `scripts/**` 未入 `tsconfig.json` 及 `test:ci` 未含 Bot/Mermaid/排版 E2E），并同步清理过时文档。

## 输出与停止条件

- 只输出 **结论（通过 / 需修订 / 阻断）+ 最多 5 条带证据（`file:line` 或契约条款）的架构发现 + 建议下沉的门禁落点**；格式/风格刺与非架构重构一律不报。
- 不对仓库外控制台现状下无证据结论（归入运维核对清单）；给出明确结论即停止。

## SOP 编排路由

| 场景 | 下游 Skill |
| --- | --- |
| 实证对抗审查（只留可验证缺陷） | `interrogate` |
| React / Next.js 渲染与 Bundle 边界核查 | `vercel-react-best-practices` |
| 将漏网架构约束锁进 Lint / 类型 / CI | `simweb-bug-to-gate` / `correct` |
| 评审后提炼长期架构红线微调 Skill | `reflect` |
