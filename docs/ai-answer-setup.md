# 公开 AI 问答与天气配置指南

本文档是 AI 问答（`POST /api/answer`、`/api/answer/access`）与天气入口（`POST /api/weather`）在环境变量、Turnstile、共享 WAF 限流、预算、可观测性与验证方面的唯一运维与配置说明。模块接口契约见[前端架构](frontend-architecture.md)，技术选型与边界决策见 [ADR 0003](adr/0003-ai-gateway-waf-and-anomaly-turnstile.md)。

首页四个快捷入口与自由问题统一经 Vercel AI Gateway 调用 `deepseek/deepseek-v4.1-flash`，全部为无状态单轮、第一人称回答（不携带跨轮历史或先前卡片）。每轮最多生成一次，`gateway.only: ["deepseek"]` 固定提供方，`deepseek.thinking.type: "disabled"` 关闭推理，`maxRetries: 0`。只有正常结束（`finishReason === "stop"` 且无上游错误）并通过结构与引用校验的结果才能显示卡片。

## 环境变量

所有活跃变量均列在 [.env.example](../.env.example)。基础站点（静态目录与正文）无需任何环境变量。

| 变量名                           | 作用域                              | 用途与现行约定                                                                                                                            |
| -------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `AI_ANSWER_ENABLED`              | 服务端（仅 Production 设为 `true`） | 公开 AI 问答总开关，默认关闭（`false`）；仅值为 `true` 时启用，Preview 与未核验环境保持关闭。                                             |
| `VERCEL_OIDC_TOKEN`              | 服务端                              | Vercel AI Gateway 项目 OIDC 凭据。Vercel 部署环境在请求上下文自动注入；本地开发可用 `vercel env pull .env.local` 获取 12 小时短期 token。 |
| `AI_GATEWAY_API_KEY`             | 服务端（**仅本地可选**）            | 本地开发可选静态回退密钥，**不在 Production 或 Preview 设置**。SDK 优先使用静态 key；Vercel 非开发环境检测到该变量会自动关闭本站问答。    |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | 客户端公开                          | Cloudflare Turnstile 站点密钥，用于按需渲染 `interaction-only` widget。                                                                   |
| `TURNSTILE_SECRET_KEY`           | 服务端                              | 同时用于 Turnstile Siteverify 校验与 6 小时访问资格 Cookie 的 HMAC-SHA256 签名；轮换会使旧凭据立即失效。                                  |
| `WEATHER_VERIFIED_HOSTS`         | 服务端                              | 允许调用 `POST /api/weather` 的生产域名白名单（逗号分隔，无协议与空格），默认空即关闭。Production 为 `www.simi.host,sim-web.vercel.app`。 |

## 本地开发配置

按 [.env.example](../.env.example) 在未跟踪的 `.env.local` 中设置 `AI_ANSWER_ENABLED=true`，配置 Turnstile 站点与服务端密钥，再任选一种本地 Gateway 凭据，重启 `npm run dev`：

- 推荐使用项目 OIDC：执行 `vercel env pull .env.local` 拉取 12 小时有效的 `VERCEL_OIDC_TOKEN`。
- 或在本机设置个人 `AI_GATEWAY_API_KEY` 作为本地回退。仅 `NEXT_PUBLIC_TURNSTILE_SITE_KEY` 会暴露到浏览器，其余凭据只留在服务端。未启用或缺少可用 Gateway 凭据时，`POST /api/answer` 返回 `503`。

本地访问使用 `http://localhost:3000/`，确保浏览器 `Origin` 与 Next.js 构造的请求 URL 一致。服务端强制限制：请求体 16 KiB（按实际读取字节计量）、单轮问题上限 300 字符、生成回答上限 1,200 字符、单次最多 5 张卡片、文章只提供 `ai_index: true` 的公开元数据和摘要、输出最多 2,048 tokens、上游总超时 30 秒（路由 `maxDuration = 35`）。真实输入用量包含输出 schema 与稳定公开资料前缀。

参考：[Gateway OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc)、[Provider Options](https://vercel.com/docs/ai-gateway/models-and-providers/provider-options)、[SDK streamText](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)。

## Turnstile 与访问资格

| 信号类别                 | 触发条件                                                                                                          | 处理与边界                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 硬拒边界（不挑战）       | `POST /api/answer` 或 `POST /api/answer/access` 缺少 `Origin`、跨源，或 `Sec-Fetch-Site` 存在且不为 `same-origin` | 直接返回 `403` 与 `verificationRequired: false`，零模型调用，不提供 Turnstile 绕过。                         |
| 强服务端异常（触发验证） | 携带 `simweb_answer_access` Cookie，但签名、版本、hostname 无效或已过期                                           | 路由在模型启动前返回 `403` 与 `verificationRequired: true`，允许客户端握手 1 次并重放原提交。                |
| 弱服务端异常（触发验证） | 无有效 Cookie 且缺失 `Sec-Fetch-Site` 头                                                                          | 同上，返回 `403` + `verificationRequired: true`（现代同源浏览器首访与连续提问自带 `same-origin` 直接放行）。 |

- 浏览器不维护前端计数或主动挑战（T1b），仅在服务端明确返回 `403 verificationRequired: true` 时触发握手。单次提交至多执行 1 次握手：按需加载 `interaction-only` widget，将 300 秒内有效的单次 token 仅通过 `POST /api/answer/access` 的 `x-turnstile-token` 头提交。服务端在 4 秒内向 Siteverify 核验 `success`、`hostname` 与 `action === "answer"`；失败或缺密钥时终止，取消信号贯穿握手与模型流。普通 `403`、`402`、`429`、`5xx`、网络与流内异常均不自动重试。
- 验证通过后签发 host-only、`HttpOnly`、`SameSite=Lax`、`Path=/api` 的 Cookie（HTTPS 附加 `Secure`），绑定协议版本、hostname 与固定 6 小时到期时间（不滑动续期）。同域标签页共享，不同域名各自签发。清空聊天取消当前请求，但保留已签发的访问资格 Cookie。凭据可被持有人复制，不承担身份或配额扣减职责。

参考：[Turnstile 客户端配置](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)、[Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)。

## 平台配置、验收与回滚

以下配置由 Owner 在平台控制台维护，代码变更不触碰 Vercel 或 Cloudflare 设置。

1. **域名与环境隔离**：`www.simi.host` 使用 Cloudflare DNS-only（灰云）直连 Vercel，与 `sim-web.vercel.app` 两个生产入口均直接接收真实访客 IP 与平台 `x-vercel-ip-*` 地理头；应用不读取任何外来转发头推断 IP。Preview 部署启用 Vercel Deployment Protection，且仅 Production 设置 `AI_ANSWER_ENABLED=true`。
2. **唯一共享 Vercel WAF 限流规则**：在 Vercel Firewall 配置 1 条 Rate Limiting 规则，匹配 `Method == POST` 且 `Request Path` 精确为 `/api/answer` 或 `/api/weather`（单组 `is any of` 或两组 OR 条件），精确排除 `/api/answer/access`；未来新增模型接口加入同一路径列表。按 IP 在同一 Vercel 区域共享固定窗口 **600 秒 50 次**，动作设为 `Too Many Requests (429)`，**API 禁用 HTML `Challenge`**。边缘统计所有命中请求（含应用拒绝与握手重放），跨区域单独计数；新规则变更先以 `Log` 观察，再切回 `429` 并发布。
3. **天气入口白名单**：`POST /api/weather` 仅在 Vercel 生产 HTTPS、携带 `x-vercel-id` 且 `host` 位于 `WEATHER_VERIFIED_HOSTS` 时读取平台地理头并向 Open-Meteo 发起 3 秒超时请求（不经过 AI Gateway，不消耗模型预算）。Production 核验 `www.simi.host` 与 `sim-web.vercel.app` 的地理归属与共享 WAF 覆盖后，将 `WEATHER_VERIFIED_HOSTS` 设为 `www.simi.host,sim-web.vercel.app`。未核验或未被共享 WAF 覆盖的入口必须保持关闭。
4. **AI Gateway OIDC 与项目日预算**：Production 使用项目 OIDC（无静态 `AI_GATEWAY_API_KEY`），设置 **Project daily budget `$1/天`**（UTC 零点重置，开启 50%、75%、100% 邮件告警）。预算按请求前花费判断，超额返回 `402`（`quota_for_entity_exceeded` / `insufficient_funds`），跨过阈值的在途请求仍可能完成。Gateway 失败或 `402` 时禁止自动回退直连提供方。
5. **生产验收清单**：
   - **入口与路径变体**：验证 `www.simi.host` 与 `sim-web.vercel.app` 均受同一 WAF 规则保护；`POST /api/answer/` 与 `POST /api/weather/` 返回 `308` 不进入 Handler；缺 `Origin` 返回 `403`；带 query 的 `/api/answer?x=1` 仍命中 WAF。
   - **共享限流边界**：同区域同 IP 交替调用 `POST /api/answer` 与 `POST /api/weather`，确认合计第 50 次放行、第 51 次返回 `429`，`/api/answer/access` 不消耗计数；核对 `Retry-After` 与窗口恢复。
   - **异常触发 Turnstile（T1b）**：确认现代同源浏览器连续点击四张主题卡与自由提问均零 Turnstile / 零握手直接问答；伪造/过期 Cookie 或缺失 `Sec-Fetch-Site` 时返回 `403` + `verificationRequired: true`（零模型调用），握手一次后 6 小时内同域多标签复用且跨域隔离。
   - **Gateway 与预算**：单次真实冒烟确认锁定 DeepSeek、关闭 thinking、结构化引用、usage 与费用完整；在受控低预算环境演练 `402`（记录 `gateway_402` / `budget_exceeded`，零重试）；真实浏览器中断生成后，结合 Runtime Logs 与 Gateway Request Logs 核对上游取消、用量与费用。
6. **回滚步骤**：先在 Vercel Firewall `View Audit Log` 使用 `Restore Configuration` 恢复上一版 WAF 规则，再回滚部署或将 `AI_ANSWER_ENABLED` 设为 `false`（若涉及 DNS 变更则同步恢复记录）；禁止回退为直连提供方。

参考：[Vercel 反代](https://vercel.com/docs/security/reverse-proxy)、[WAF 限流](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)、[Gateway 预算](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets)、[模型与计价](https://vercel.com/ai-gateway/models/deepseek/deepseek-v4.1-flash)。

## 观测与故障排查

每次进入 `POST /api/answer` 同步写入一条单行 `ai_request` JSON 事件（`try { console.info(...); } catch {}`），采集或写入异常不会影响回答。

| 字段                                                           | 说明                                                                                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `event` / `endpoint` / `model`                                 | 固定 `ai_request`、`answer` 与当前模型 ID（`deepseek/deepseek-v4.1-flash`）                                                        |
| `requestId` / `gatewayGenerationId`                            | 应用生成的 UUID；`gatewayGenerationId` 仅接受官方 `gen_<ULID>` 格式，其他值记为 `null`                                             |
| `region`                                                       | `process.env.VERCEL_REGION ?? null`                                                                                                |
| `verificationDecision`                                         | `reused`、`challenged`、`skipped`、`denied`                                                                                        |
| `rateLimitDecision`                                            | `passed`、`app_rejected`、`upstream_429`、`gateway_402`（边缘 WAF 429 查看 Firewall Traffic）                                      |
| `outcome`                                                      | `success`、`model_error`、`rate_limited`、`budget_exceeded`、`timeout`、`aborted`、`invalid`、`verification_denied`、`unavailable` |
| `ttftMs` / `durationMs`                                        | 成功时首个非空 `partial.text` 耗时与总耗时（毫秒），缺失或失败时 `ttftMs` 为 `null`                                                |
| `inputTokens` / `outputTokens` / `cacheReadTokens` / `costUsd` | 经 `streamText` `onEnd` 读取（`usage.inputTokenDetails?.cacheReadTokens`，费用优先 `gatewayCost` 其次 `cost`），缺失记为 `null`    |

- **隐私红线**：禁止输出 prompt、问题、回答、文章摘录、引用、Cookie、Turnstile token、密钥、原始 IP、地理位置或原始异常对象（`APICallError` 含请求与响应体）。服务端已关闭 AI SDK 默认 warning logger（`AI_SDK_LOG_WARNINGS = false`）。
- **错误映射**：边缘 WAF `429` 在函数前终止，查看 Firewall Traffic。建流后的上游 HTTP 错误与 SSE `error.statusCode` 共用映射：`429` → `upstream_429`，`402` → `gateway_402` / `budget_exceeded`，`503` → `unavailable`，`408`/`504`/超时 → `timeout`。前端按 [STATE-01](design/rules.md) 展示对应提示，绝不自动重试。
- **日志留存**：Vercel Hobby Runtime Logs 仅保留 1 小时且无 Log Drains；长期核对使用 AI Gateway Request Logs（保留 30 天路由明细）与 Observability（36 天）。平台与提供方分别按各自数据政策处理请求。

参考：[Gateway 日志](https://vercel.com/docs/ai-gateway/observability-and-spend/logs)、[响应元数据](https://vercel.com/docs/ai-gateway/observability-and-spend/response-metadata)。

## 本地验证

使用 Node.js 22+，执行 `npm ci` 与 `npx playwright install chromium`。标准验证命令以 [AGENTS.md](../AGENTS.md) 为准；以下验证只需 Cloudflare 官方测试站点密钥，所有验证、资格查询与上游响应均由 fixture 控制，不需要真实 AI 密钥：

```sh
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run check
npm run format:check
npm run test:ci
# 可选：全量本地 E2E（含 Bot 动画套件）
npm run test:e2e
```

模块测试使用真实 AI Gateway SDK 解析受控 HTTP/SSE；浏览器 fixture 模拟首访直通、异常挑战、握手、模型流与 `/api/weather`。官方测试响应的固定 hostname/action 仅用于测试，生产继续严格校验。参见 [Turnstile 测试密钥](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)。

`vercel.json` 为 `src/app/api/answer/route.ts` 启用了 `supportsCancellation`。本地取消测试只验证 Route Handler 将 `request.signal` 传播到受控 Gateway 并关闭流；部署后的真实浏览器断连与计费停止边界需结合平台 Runtime Logs 与 Gateway Request Logs 核验（平台直接终止函数时末尾 `aborted` 事件可能缺失）。参考 [Vercel Function cancellation](https://vercel.com/docs/functions/functions-api-reference#cancel-requests)。
