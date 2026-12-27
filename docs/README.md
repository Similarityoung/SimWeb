# 文档索引

每个主题只保留一份权威文档，所有现行说明均以 `main` 当前实现为准。

## 现行权威文档

| 主题             | 文档                                               | 说明                                                                                      |
| ---------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 产品与交互需求   | [frontend-refactor-spec.md](frontend-refactor-spec.md) | 导航、首页会话、`/weather` 技能、目录、正文阅读、Bot 行为与验收边界                       |
| 前端与服务端架构 | [frontend-architecture.md](frontend-architecture.md)   | 目录职责、模块依赖边界、内容同步与双链、问答/天气接口契约、Bot 引擎接口与测试组织         |
| AI 与天气运维配置 | [ai-answer-setup.md](ai-answer-setup.md)               | 环境变量、Vercel AI Gateway + OIDC、异常触发 Turnstile、共享 WAF 限流、预算、观测与验证   |
| UI 设计规则      | [design/rules.md](design/rules.md)                     | 视觉、排版、动效、状态、输入与无障碍规则 ID 登记表、令牌映射与 CI 守卫                    |
| 领域术语         | [CONTEXT.md](../CONTEXT.md)                            | 站点核心概念与命名约定                                                                    |
| 协作与开发约定   | [AGENTS.md](../AGENTS.md)                              | 日常开发命令、内容同步、验证门禁与变更边界                                                |
| Bot 引擎说明     | [vendor/README.md](../src/components/bot/vendor/README.md) | 原型 Bot 素材来源与本站引擎适配说明                                                   |

## 架构决策记录（ADR）

- [0001-rebuild-personal-site-v2.md](adr/0001-rebuild-personal-site-v2.md)：以整体重建定义个人站 2.0
- [0002-nextjs-for-content-pages.md](adr/0002-nextjs-for-content-pages.md)：使用 Next.js App Router 组织个人站与文章页面
- [0003-ai-gateway-waf-and-anomaly-turnstile.md](adr/0003-ai-gateway-waf-and-anomaly-turnstile.md)：AI Gateway、共享 WAF 限流、异常触发 Turnstile 与结构化流方案

## 历史研究与记录

以下文档保留前期调研与阶段性取舍依据，现行实现以上方权威文档为准：

- [research/frontend-architecture.md](research/frontend-architecture.md)：前期目录组织与边界研究（当时对比 `features` 方案）
- [research/personal-site-content-navigation.md](research/personal-site-content-navigation.md)：个人站内容目录与点击去向调研
- [research/ub-mode-refactor.md](research/ub-mode-refactor.md)：入口校验边界简化记录
