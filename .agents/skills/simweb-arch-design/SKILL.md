---
name: simweb-arch-design
description: >-
  SimWeb 架构方案与数据契约设计 SOP。用于动代码前的新能力架构设计、模块边界拆分、AI 问答与
  内容管线演进、新增 API/依赖评估及架构债重构。不用于纯 UI 视觉减法（用 simweb-ui-design）、
  常规 PR 审查（用 simweb-pr-review）或仅做既有方案评审（用 simweb-arch-review）。
---

# SimWeb 架构方案设计 SOP

仅输出轻量可执行的方案与契约，动代码前先对齐；严禁在设计任务中越权改代码、建分支或开 PR。已有目录边界与 ADR 见 `docs/frontend-architecture.md` 与 `docs/adr/`，不在此复述。

## SimWeb 架构硬红线（机器锁不住的约束）

- **Hobby 与零重度依赖**：默认不引入 Redis、数据库、向量库、APM 或付费服务；不因“旧测试锁着旧实现”而保留腐烂架构债（先定正确边界，再同步更新测试）。
- **AI 问答链路**：保持无状态单轮、第一人称、全部经 Vercel AI Gateway 调 DeepSeek；禁止前置决策层、工具循环、多步调用与 402/503 静默回退直连；`system + knowledge` 必须保持稳定前缀以保 Prompt Cache，动态字段仅进 `prompt`；仅注入 `ai_index: true` 元数据/摘要，不注入正文；首页四卡密度 `0/5/3/4`，Topic 随 `Accept-Language` 切中英文。
- **静态页 Bundle 隔离**：`layout.tsx`、`conversation-provider.tsx` 与非首页路由严禁静态导入 `ai`、`@ai-sdk/*`、`zod` 或 `lib/answer/schema.ts`（走零依赖 `contract.ts` + 懒加载）；Turnstile 仅在 `403 verificationRequired` 按需挂载。
- **公网 API 与脱敏**：Vercel Hobby 全项目仅 1 条共享 WAF 规则，新增公网 API 必须明确归入限流与同源/域名校验（协同运维）；日志严禁含 prompt、问答、Cookie、Token、IP、位置或原始 `APICallError`。
- **内容单源契约**：`content/` 与 `public/pagefind/` 仅由脚本生成，严禁手改；目录、搜索索引与服务端快照共用 `catalog.ts` + `taxonomy.ts`（Notes 允许无 `category`/`tags`）；交互式 HTML 讲解（规划态）须以 `.md` 为文章与元数据唯一主体。

## 动代码前必交 4 项对齐物

1. **方案与取舍**：首选极简方案 + 最多 1 个备选及淘汰理由（含新增依赖/成本影响）。
2. **契约与边界**：入口校验 Schema、跨模块单向依赖、静态页 Bundle 与状态归属（无跨刷新持久化）。
3. **门禁下沉点**：明确哪些不变量同步锁进 `eslint.config.mjs`、类型、`node:test` 或 CI（注意 `scripts/**` 未入 `tsconfig.json`）。
4. **风险与验证计划**：回滚路径、受影响测试/CI 范围（改动 Bot/Mermaid/阅读排版需补本地 `test:e2e`）。

## SOP 编排路由

| 场景 | 下游 Skill |
| --- | --- |
| React / Next.js RSC、Bundle 与数据流边界 | `vercel-react-best-practices` |
| 方案定稿前的对抗压测与盲区核查 | `simweb-arch-review` |
| 新架构不变量固化为 Lint / 类型 / CI 门禁 | `simweb-bug-to-gate` |
| 设计结束后沉淀长期架构教训 | `reflect` |

## 停止条件

- 只解决本次指定架构问题，不做整站重写或过度抽象；方案与红线取舍未确认前不进入代码实现。
