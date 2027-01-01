---
name: simweb-ops-deploy
description: >-
  SimWeb 发布前/后运维核验、CI 性能评估、控制台回滚与临时部署清理 SOP。用于涉及部署、
  Vercel/Cloudflare/AI Gateway/Turnstile 配置变更、.github/workflows/ 调整或 PR 合并后清理。
  不用于线上故障排查（用 simweb-ops-incident）、常规 PR 代码审查或 UI 实景验收。
---

# SimWeb Ops Deploy SOP

只做发布、配置、CI 变更与回滚/清理核验；不复述参数全表，唯一配置真源见 `docs/ai-answer-setup.md` 与 `docs/adr/0003-ai-gateway-waf-and-anomaly-turnstile.md`。

## 机器锁不住的 SimWeb 运维红线

- **环境与凭据隔离**：`AI_ANSWER_ENABLED=true` 仅限 Production；严禁在 Vercel Production/Preview 设置静态 `AI_GATEWAY_API_KEY`（检测即禁用问答且绕过 OIDC）；`WEATHER_VERIFIED_HOSTS` 仅收已核验平台 Geo 头且受共享 WAF 覆盖的域名。
- **Hobby 单规则与灰云边界**：`www.simi.host` 保持 Cloudflare 灰云（DNS-only）直连 Vercel；Vercel Hobby 仅 1 条 Rate Limiting 规则，必须共享覆盖 `POST /api/answer` 与 `POST /api/weather`、精确排除 `/api/answer/access`、动作仅用 `429`（禁 HTML Challenge），改动先 `Log` 观察再切 `429`。
- **预算与无回退**：AI Gateway 失败或 `402` 严禁回退直连模型提供方；轮换 `TURNSTILE_SECRET_KEY` 会立即失效所有 6h 访问 Cookie。
- **CI 成本与临时部署清理**：评估 `.github/workflows/` 改动必核并发取消、npm/Chromium 缓存命中与单次耗时，守住免费额度；PR 合并后必须清理临时验收用 Vercel 项目与生产部署。

## 只读核验与回滚顺序

1. **发布/配置核验**：核对 Production 环境变量名（无静态 Gateway key）、`www.simi.host` 与 `sim-web.vercel.app` 入口与 `/api/answer/` `308` 行为、T1b 首访零 Turnstile 与异常挑战、以及 `vercel.json` 的 `supportsCancellation`。
2. **固定回滚顺序**：先在 Vercel Firewall `View Audit Log` 执行 `Restore Configuration` 恢复 WAF → 再回滚部署或将 `AI_ANSWER_ENABLED` 设为 `false`（涉 DNS 变更同步恢复）→ 严禁改直连提供方。

## SOP 编排路由

| 场景 | 下游 Skill |
| --- | --- |
| 变更上线前对抗验证或找盲区 | `interrogate` |
| 运维/CI 回归沉淀为自动化门禁 | `simweb-bug-to-gate` |
| 发布复盘微调本 SOP 或触发条件 | `reflect` |

## 审批与安全边界

- 生产密钥、环境变量、WAF、DNS、预算、定时工作流变更与回滚/清理操作，均须先经 Owner 确认，不私自改动或自动合并。
- 报告与公开仓库严禁包含 `.env*` 值、Token、Cookie、原始 IP 或本机绝对路径。
