---
name: simweb-ops-incident
description: >-
  SimWeb 线上故障与异常只读定位 SOP。用于生产可用性异常、/api/answer 或 /api/weather 的
  402/403/429/5xx、AI Gateway 费用异常、Turnstile/WAF 误拦截，以及 Sync writing 定时同步
  漏跑/延迟/失败排查。不用于发布核验与回滚操作（用 simweb-ops-deploy）或代码修复实现。
---

# SimWeb Ops Incident SOP

只做只读取证、根因定位与影响界定，不直接改代码或线上配置；字段与错误映射真源见 `docs/ai-answer-setup.md`。

## 关键观测盲区与定位清单

- **Vercel Hobby 1 小时日志窗口**：Runtime Logs 仅保留 1 小时且无 Log Drains；超窗或核对费用/取消边界时，必须用 `ai_request` 事件中的 `gatewayGenerationId`（`gen_<ULID>`）关联 AI Gateway Request Logs（30 天）与 Observability（36 天）。函数被平台直接取消时，末尾 `aborted` 事件可能缺失，属预期现象。
- **限流与报错分层定位**：边缘 WAF `429` 在函数前终止，查 Vercel Firewall Traffic；函数内 `ai_request` 按 `verificationDecision` / `rateLimitDecision` / `outcome` 区分 `upstream_429`、`gateway_402`（`budget_exceeded`，日预算 `$1/天` 或月软预算 `$5/月`）、`verification_denied`（缺 `Origin` 或非 `same-origin` 硬拒不触发 Turnstile）与 `unavailable`（开关关闭、缺 OIDC 或误配静态 `AI_GATEWAY_API_KEY`）。
- **`Sync writing` 调度可靠性**：`.github/workflows/sync-writing.yml`（`cron "17 2 * * *"` UTC）未按点触发属于可靠性缺陷，严禁以“晚点再跑”结案；须逐项排查 GitHub Actions cron 延迟/丢弃、60 天无提交停用、`concurrency` 排队、GitHub App token 权限、`main` 分支 ruleset 必需检查缺失或上游文章仓变更校验失败。
- **不跨界猜控制台状态**：无法从仓库或只读命令证实的 Vercel/Cloudflare 控制台项，单独列为 Owner 控制台核验入口，不下无证据结论。

## 汇报产出与路由

固定输出 4 项：**现象与影响面**、**命令/日志证据**、**根因与排除项**、**需 Owner 确认的控制台入口或下一步动作**。

| 场景 | 下游 Skill |
| --- | --- |
| 需要止血、回滚或清理临时部署 | `simweb-ops-deploy` |
| 重复线上/CI 故障沉淀为硬门禁 | `simweb-bug-to-gate` |
| 复盘后微调运维检查项或触发词 | `reflect` |

## 脱敏与只读边界

- 严禁在日志摘录或汇报中输出 prompt、回答内容、文章摘录、Cookie、Turnstile token、密钥、原始 IP、地理位置、原始 `APICallError` 或本机绝对路径。
- 定位阶段仅只读查询，未经 Owner 确认不触发 `workflow_dispatch`、不改生产开关、不动 WAF/DNS/预算。
