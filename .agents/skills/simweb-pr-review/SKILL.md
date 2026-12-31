---
name: simweb-pr-review
description: >-
  SimWeb 低噪 PR 白名单专项审查 SOP。在审查 SimWeb 的 PR、diff 或合并前改动时触发，
  尤其涉及高风险路径或核心红线。不用于代码风格微调、泛化架构重构、把 bug 沉淀为测试/CI
  门禁、构建验证地图或清理文档。
---

# SimWeb PR 低噪审查 SOP

严格只读、以证据驱动审查；核心实证审计动作统一路由至 `interrogate`。

## 高风险白名单审查区

优先审查以下路径，低风险文案/样式微调不阻塞 PR：

- **AI 问答与 `ai_index`**：`src/app/api/answer/**`、`src/lib/answer/**`、`src/config/ai.server.ts`、`src/app/_home/{conversation*,use-conversation}.ts*`、`src/app/_home/components/composer.tsx`
- **`/weather` 零模型路径**：`src/app/api/weather/**`、`src/app/_home/{commands,use-skills,weather}.ts`
- **Pagefind 搜索与 Notes 目录**：`scripts/index-writing.ts`、`src/lib/writing/{search.*,directory,taxonomy,catalog,wiki-links}.ts`、`src/app/_writing/directory.client.tsx`
- **Turnstile、限流与观测**：`src/lib/answer/{access-pass,turnstile,telemetry}.server.ts`、`src/app/api/answer/access/route.ts`、`src/app/_home/{turnstile,use-turnstile}.ts*`、`vercel.json`
- **Obsidian 同步、边界与 CI**：`scripts/sync-writing.ts`、`eslint.config.mjs`、`scripts/check-design.ts`、`.github/workflows/{ui,sync-writing}.yml`

## 低噪硬门槛

1. **先核基线**：基于最新 `origin/main` 核对 diff，避免用过期本地分支误判。
2. **有证据才报**：每条发现必须附 `file:line` 与复现路径或命令输出（`npm test`、`npm run typecheck` 或对应 Playwright spec）。
3. **先去重**：对照仓库开放 Issue/PR，不重复报已登记问题；不针对仓库外控制台配置（Vercel WAF/Gateway/Cloudflare）下无代码证据的结论。
4. **严格限额**：单 PR 最多输出 **3～5 条**高价值发现（红线破坏、功能回归、隐私/密钥风险、CI 耗时劣化）。

## 明确禁止项

- **严禁挑无关风格刺**：格式、Lint、设计令牌交由 `format:check`、`lint`、`check:design` 兜底。
- **严禁借 PR 提泛化架构重构**：架构异味最多留 1 句非阻塞线索，不阻断合并。
- **不要求 Safari / iOS 输入法真机手测**：IME 交互以 Playwright Chromium 用例为准。
- **拦截产物与隐私污染**：禁止手改生成物 `content/`、`public/pagefind/`，严禁泄露 `.env*`、Token 或私有笔记。

## SOP 编排路由

| 场景                                 | 下游 Skill / 动作    |
| ------------------------------------ | -------------------- |
| 实证对抗审查（只保留运行证明的缺陷） | `interrogate`        |
| 发现重复缺陷或红线缺口需锁进 CI      | `simweb-bug-to-gate` |
| 审查后沉淀长期有效的规则微调         | `reflect`            |
