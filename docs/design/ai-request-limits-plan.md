# SimWeb AI 请求限流与轻量可观测性方案

状态为定稿。Owner 已确认第 7 节决策。issue #15 独立实现问答代码，平台配置和生产验收由 Owner 执行。PR #18 合并后再核验天气路径与共享 WAF 计数。

## 0. 设计时的基线与前提

设计审阅基线为 `a6648c5`。`POST /api/answer` 在 `src/app/api/answer/route.ts` 中完成启用开关、JSON 检查、同源检查、16 KiB 流式请求体上限、Zod 契约和六小时 HMAC access Cookie 校验，随后立即通过 `createUIMessageStreamResponse` 返回 HTTP 200 SSE 流并调用 `src/lib/answer/service.server.ts`。需要特别注意三个源码事实：

- `route.ts` 与 `access/route.ts` 当前仅在 `Origin` 头存在时校验同源（`if (origin && origin !== url.origin)`），缺失 `Origin` 头会被放行，现阶段依赖强制 Cookie 兜底；
- 上游模型错误在流建立后于 `service.server.ts` 的 `safeError` 内映射为 SSE 错误事件，而非路由层 HTTP 状态码，目前仅识别 `APICallError` 的 429 与 503；
- 设计审阅时 `src/config/ai.server.ts` 仍以 DeepSeek 静态 key 判定启用。实现改为 AI Gateway OIDC 或本地 key，模型固定为 `deepseek/deepseek-v4.1-flash`，关闭 thinking，`maxRetries` 为 0，上游总超时 30 秒（路由 `maxDuration = 35`），并读取 usage 与 Gateway metadata。`POST /api/answer/access` 单独完成 Turnstile Siteverify 和 Cookie 签发，不含模型调用。

当前 `main` 没有 `src/app/api/weather/route.ts`。PR #18 分支包含模型外的 `POST /api/weather`：严格要求 `Origin === url.origin`、无 query string 与请求体、`WEATHER_VERIFIED_HOSTS` 默认为空，并读取 Vercel 生成的 `x-vercel-ip-{latitude,longitude,city}`。其 `docs/frontend-architecture.md` 写明“无法独立限流须保持关闭、不复用问答额度”；因 Owner 已拍板用 Hobby 唯一 WAF 限流规则由问答与天气共享 50 次额度，PR #18 合并后须同步核对并修订该文档与 `.env.example` 注释，并重新核对实际天气入口与部署状态。

Vercel 官方文档确认 Hobby 每项目最多 3 条 WAF 自定义规则，其中最多 1 条 Rate Limiting 规则（计入 3 条自定义规则上限）；限流算法仅支持 Fixed Window，窗口范围 10 秒至 10 分钟，计数键可用 IP 或 JA4 Digest，计数器按区域追踪、跨区域不合并。10 分钟共享 50 次符合 Hobby 上限。Hobby 每月包含 1,000,000 次 Allowed requests，无 Pro 按量超额购买机制（超限面临配额暂停风险；被 WAF 拦截的流量不计入 CDN Requests 与 Fast Data Transfer），因此不把 Pro 的约 $0.50/百万单价当作 Hobby 超额依据。

依据：[当前 main 的回答架构](../frontend-architecture.md)、[AI 问答设置](../ai-answer-setup.md)、[Vercel WAF Rate Limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)、[Vercel WAF Usage & Pricing](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing)、[Vercel Hobby 限制](https://vercel.com/docs/plans/hobby)。

## 1. 目标、非目标与 issue #15 的调整

### 目标

- 用一条 Vercel WAF 规则把 `POST /api/answer` 与 `POST /api/weather` 放入同一个按访客 IP 计数的额度：固定窗口 10 分钟、允许 50 次、动作返回 429。优先使用单条件组 `Method == POST` 且 `Request Path is any of ["/api/answer", "/api/weather"]`（若控制台该字段不支持集合操作，则拆成两个 OR 条件组），共享同一个按区域追踪的 IP 计数器。未来新增模型类接口直接并入同一路径列表/OR 分支，不新增第二条规则。`/api/answer/access` 精确排除，不消耗模型额度。
- 将 Turnstile 调整为“仅异常触发”，普通首访客不再强制等待首次验证，同时复用 issue #1 的六小时 HMAC Cookie 与 `/api/answer/access` 握手边界；让 `/api/answer` 在到达模型前严格校验启用开关、同源、请求契约与异常拦截，取消信号继续贯穿应用流与上游模型。
- 用每请求一条不含内容的轻量 JSON 事件与平台日志回答请求量、TTFT、tokens、缓存命中、费用、错误、限流和验证决策问题；观测失败绝不阻断回答。
- 迁移 AI Gateway，复用其保留 30 天的路由明细、项目每日预算软熔断和 OIDC，避免自建跨实例计数器与外置日志库。

### 与原 Scope 对齐

| issue #15 原要求 | 本方案处理                                                                                              | 边界                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 每分钟限流       | 不做应用层计数。WAF 最小窗口是 10 秒，Owner 固定采用 10 分钟 50 次                                      | 一条 Hobby 规则无法再拆出独立每分钟配额                                                                                                            |
| 每小时限流       | 不做                                                                                                    | Hobby 没有第二条限流规则，且不引入外部持久化存储                                                                                                   |
| 每日访客或请求数 | 不做 per-IP 日计数                                                                                      | WAF 只覆盖 10 分钟固定窗口；AI Gateway 速率限制按模型，不按访客 IP                                                                                 |
| 每日全局费用预算 | 使用 AI Gateway Project daily budget（$1/天）                                                           | 按花费而非请求数控费；达上限返回 402，跨过阈值的在途请求仍可能完成                                                                                 |
| 全局每日熔断     | AI Gateway 在每次请求前检查项目日预算                                                                   | 严格不超额需原子持久化计数器，当前不引入                                                                                                           |
| 共享计数器       | 一条 WAF 规则共享 `/api/answer`、`/api/weather` 与未来模型接口的 IP 计数                                | 仅在同一 Vercel 区域内计数，跨区域不合并                                                                                                           |
| 可信客户端 IP    | 由 Vercel WAF 边缘按直连 IP 计数，应用层不自建 IP 计数器                                                | Cloudflare 橙云（Verified Proxy Lite）不会向 Vercel WAF 或 `x-vercel-ip-*` 恢复真实访客 IP；Cloudflare Free 限流周期仅 10 秒，无法复刻 10 分钟窗口 |
| 明确 Retry 信息  | 前端对 429 保持清晰限流提示、对 Gateway 402 映射独立不可重试提示；WAF 429 是否带 `Retry-After` 上线核验 | Vercel WAF 控制台规则默认 429 通常不附带动态 `Retry-After`，不虚报精确倒计时，也不为此引入代码限流或 Redis                                         |
| 轻量事件         | 自有日志每请求一条同步 JSON；按 generation ID 关联 Gateway Request Logs                                 | Vercel Hobby Runtime Logs 仅保留 1 小时且无 Log Drains；严禁记录 prompt、回答、上下文、Cookie、原始 IP 或原始错误体                                |

不引入 Redis、KV、数据库、APM、异常检测模型或新的全站状态库。函数本地内存不具备跨实例一致性，不能作为任何配额依据。

依据：[Vercel AI Gateway Rate Limits](https://vercel.com/docs/ai-gateway/rate-limits)、[AI Gateway Budgets](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets)、[WAF Rate Limiting 限制](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting#limits)。

## 2. 请求链路、可信 IP、失败与绕过

### /api/answer

1. 普通首次同源访客直接发送 `POST /api/answer`，不再前置 `GET /api/answer/access` 往返或强制加载 Turnstile。只有命中客户端连发提示、或服务端判定需要验证并返回 `403` + `verificationRequired: true` 时，浏览器才按需加载 Turnstile、向 `POST /api/answer/access` 换取六小时 HMAC Cookie，再继续本次问答（单次提交最多握手 1 次）。
2. Vercel WAF 在函数之前匹配 `Method = POST` 与 `Request Path`（覆盖 `/api/answer`、`/api/weather` 及未来模型路径，排除 `/api/answer/access`）。同一访客 IP 在同一区域 10 分钟固定窗口共享 50 次额度；超额直接返回 429，函数不执行。WAF 动作必须选 `Too Many Requests (429)`，**禁止对 API 路由使用 `Challenge` 动作**（HTML 质询页会破坏 JSON/SSE `fetch`）。
3. 应用路由依次检查启用开关、JSON `Content-Type`、**严格同源（必须存在 `Origin` 且等于 `new URL(request.url).origin`）**、16 KiB 流式上限、Zod 契约，以及异常/资格评估（第 3 节）。任一步失败均在建立流之前返回对应 4xx/503，零模型调用。
4. `createAnswerStream` 建立一次结构化 `streamText`，将浏览器取消、路由生命周期和 30 秒总超时传入上游，保持 `maxRetries = 0`。流建立后产生的上游 429、Gateway 402/503、超时、取消或结构/引用校验失败，均在 `service.server.ts` 内映射为安全的 SSE 错误事件，绝不发出完成事件。
5. 应用通过 AI SDK `gateway("deepseek/deepseek-v4.1-flash")` 调用模型，生产环境使用 Vercel OIDC（运行期自动注入，且移除部署环境中的静态 `AI_GATEWAY_API_KEY`），本地开发使用 `vercel env pull`（12 小时有效 `VERCEL_OIDC_TOKEN`）或个人本地 `AI_GATEWAY_API_KEY`；`src/config/ai.server.ts` 通过 `getVercelOidcTokenSync()` 识别运行期请求上下文或本地环境中的 OIDC 凭据，部署环境配置静态 Gateway key 时关闭问答，避免覆盖项目身份。

### /api/weather

天气请求纳入同一条 WAF 规则，不访问 AI Gateway，不消耗模型预算。该路由保持 PR #18 的严格同源、无 query string/请求体、生产 HTTPS、`WEATHER_VERIFIED_HOSTS` 白名单、平台地理头与 3 秒上游超时校验。PR #18 合并后须同步更新其 `docs/frontend-architecture.md` 与 `.env.example` 中的“独立限流 / 不复用问答额度”表述，改为引用本方案的共享 WAF 规则。

### IP 的可信边界与绕过面

Vercel 文档定义 `x-forwarded-for`、`x-vercel-forwarded-for` 和 `x-real-ip` 为平台生成的客户端 IP 头，且 Vercel 会覆盖外部传入的 `X-Forwarded-For` 以防伪造。应用严禁把客户端可自行发送的 `X-Forwarded-For`、`X-Real-IP` 或 `CF-Connecting-IP` 当作可信输入。

`www.simi.host` 的 Cloudflare 代理边界是上线前首要决策。Vercel 所有计划自动启用的 **Verified Proxy Lite** 仅用于识别代理流量、避免 DDoS 误杀，**不会**为 Vercel WAF 限流或 `x-vercel-ip-*` 地理头恢复真实访客 IP；能保留真实端用户 IP 与地理信息的 **Verified Proxy Advanced 仅限 Enterprise**。因此若 `www.simi.host` 维持 Cloudflare 橙云代理，会同时引发两个问题：

1. Vercel WAF 将按 Cloudflare 出口 IP 计数，多名访客共享 50 次额度；
2. PR #18 的 `/api/weather` 读取到的 `x-vercel-ip-{latitude,longitude,city}` 将是 Cloudflare 机房位置而非访客位置，导致 `www.simi.host` 无法通过天气地理归属核验。

同时，Cloudflare Free 计划仅提供 1 条 Rate Limiting 规则且计数周期受限于 10 秒，无法在 Cloudflare 免费层复刻“10 分钟 50 次”窗口，且无法覆盖直连 Vercel 的入口。因此**Owner 已决定将 `www.simi.host` 改为 Cloudflare DNS-only（灰云）直连 Vercel**，并下线旧的 Cloudflare 10 秒/1 次规则。应用层不得用未经认证的转发头确定限流键。

其余绕过面须在上线前逐项核验：

- **生产别名与 Preview 部署**：Vercel WAF 规则按项目生效，覆盖自定义域与 `sim-web.vercel.app`，两入口均须实测；Preview 部署须开启 Vercel Deployment Protection 且仅在 Production 设置 `DEEPSEEK_PUBLIC_ENABLED=true`，防止公开 Preview URL 绕过或消耗模型额度。
- **路径变体与尾斜杠**：当前 `next.config.ts` 采用默认 `trailingSlash: false`，Next.js 会对 `POST /api/answer/` 与 `POST /api/weather/` 返回 `308 Permanent Redirect`（不执行 Handler），但上线前仍须实测尾斜杠、大小写与带 query string 请求（WAF `Request Path` 不含 query string，`/api/answer?x=1` 仍应命中规则）。
- **`/api/answer/access` 暴露面**：精确排除出 50 次/10 分钟规则仅意味着握手不占用模型额度；该路由无模型调用，靠严格同源 + token 长度检查 + 4 秒 Siteverify 超时 + Vercel 内置 DDoS 防护兜底。若后续出现针对握手路由的恶意刷量，可使用 Hobby 剩余 2 条 WAF Custom Rules 之一拦截异常来源或临时开启 Attack Challenge Mode。

失败策略保持失败关闭：跨源/缺 Origin、契约非法、异常未通过验证、Gateway 402、上游 429、超时和取消均不产生成功卡片或自动重试。WAF 规则未发布、路径变体异常或入口未核验时，停止上线，不用应用层头部推断计数。

依据：[Vercel Request Headers](https://vercel.com/docs/headers/request-headers)、[Vercel Reverse Proxy](https://vercel.com/docs/security/reverse-proxy)、[Vercel Trusted IP Access 的代理 IP 行为](https://vercel.com/docs/vercel-firewall/vercel-waf/trusted-ip-access#check-which-ip-address-vercel-firewall-evaluates)、[Cloudflare Rate Limiting 计划限制](https://developers.cloudflare.com/waf/rate-limiting-rules/)、[Next.js trailingSlash](https://nextjs.org/docs/app/api-reference/config/next-config-js/trailingSlash)。

## 3. Turnstile 的异常触发策略与 issue #1 关系

### 对 issue #1 资格模型的明确修订

Owner 已明确要求：**Turnstile 只在检测到异常时触发，不要每个访客首次都验证**（避免首次 3.6–5.7 秒挑战延迟）。为此本方案对 issue #1 作明确、有限的语义修订：

- **完全复用**：`src/lib/answer/access-pass.server.ts` 的六小时、hostname 绑定、不滑动续期 HMAC Cookie，`POST /api/answer/access` 独立握手路由与 Turnstile Siteverify 校验（300 秒单次 token、校验 `success` / `hostname` / `answer` action，`remoteip` 保持可选），以及客户端按需加载 `interaction-only` widget。
- **修订语义**：不再要求“缺失 Cookie 一律 403”。正常首次同源请求直接进入 `/api/answer`；只有当请求携带无效/过期 Cookie 或命中异常信号时，服务端才拒绝进入模型并要求完成一次 Turnstile 握手。原 issue #1 中“缺失凭据模型调用为 0”的验收条目相应收窄为“**需要验证但未通过、或凭据无效/过期时模型调用为 0**”，相关单测与 E2E fixture 在 issue #15 PR 中同步更新。

### 分层触发规则与诚实的安全边界

在不引入 Redis/KV 且 Hobby 无 `x-vercel-waf-source` 的前提下，无状态函数无法统计单个无 Cookie IP 的历史调用次数，因此不能把客户端计数或普通请求头伪装成强配额。本方案将触发信号清晰分层，并诚实声明每层边界：

| 信号类别                             | 条件与来源                                                                                                                                                                                                              | 处理与安全边界                                                                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 硬拒边界（不挑战）                   | 缺失 `Origin`、跨源 `Origin !== url.origin`，或 `Sec-Fetch-Site` 存在且不为 `same-origin`                                                                                                                               | 服务端直接返回 403（`verificationRequired` 为 `false`），零模型调用，不提供 Turnstile 绕过机会                                                      |
| 强服务端异常信号（触发验证）         | 携带了 `simweb_answer_access` Cookie，但签名、版本、hostname 无效（伪造/轮换后失效）或已过期                                                                                                                            | 服务端拒绝进入模型，返回 `403` 与 `{ error, verificationRequired: true }`；浏览器收到后仅执行 1 次握手并重放本次提交（刷新 Cookie 后 6 小时内复用） |
| 服务端弱异常信号（触发验证）         | 无有效 Cookie 且缺失 `Sec-Fetch-Site` 头（现代浏览器同源 `fetch POST` 均自动携带 `same-origin`；无头/简单脚本常省略，老旧浏览器则优雅降级为验证一次）                                                                   | 同上，返回 `403` + `verificationRequired: true`，零模型调用；脚本虽可伪造该头，但可低成本拦住简单直连脚本而不伤正常首访客                           |
| 客户端连发节流信号（体验摩擦）       | 无已知有效 Cookie 时，同标签页 60 秒内发起第 3 次及以上 AI 请求                                                                                                                                                         | 前端在发送 `/api/answer` 前主动走一次 `GET /api/answer/access` → 按需 Turnstile 握手；**仅作摩擦层，服务端不信任客户端计数**                        |
| 预留服务端风控钩子（最小 PR 不启用） | `assessRisk(request)` 预留接入点：后续可接入 Hobby 免费的 **Vercel BotID Basic Checks**（`checkBotId()` 返回 `isBot`，但需引入 `botid` 依赖与客户端初始化且受反代影响）或升级 Pro/Priority 后接入 `x-vercel-waf-source` | 最小 PR 为遵守“尽量少写代码、零新增依赖”暂不引入；若上线后出现脚本在 50 次/IP 内持续刷量，可零重构挂入该钩子                                        |
| WAF 429                              | 发生在函数之前，应用不可见                                                                                                                                                                                              | 保持 429 限流提示，绝不触发 Turnstile 重试来绕过 WAF                                                                                                |

客户端协议约束：仅当 `POST /api/answer` 在建立流之前返回 `403` 且响应体显式包含 `verificationRequired: true` 时，`DefaultChatTransport.fetch` 才在同一次提交内执行**最多 1 次** Turnstile 握手并重发该请求（严格遵守 `AbortSignal`，取消即中止）；对 429、402、503、普通 403、流内错误或网络错误永不自动重试。

**安全边界结论**：在“首访免验 + 无状态架构”下，防止脚本持续消耗模型额度的**真正硬边界是 Vercel WAF（10 分钟 50 次/IP）+ AI Gateway 项目日预算软熔断+ 16 KiB/300 字/2048 tokens/30 秒超时约束**；Turnstile 作为零额外存储的异常摩擦层与 6 小时复用凭据层，而非强配额计数器。

依据：[issue #1](https://github.com/Similarityoung/SimWeb/issues/1)、[Cloudflare Turnstile 服务端校验](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)、[Turnstile interaction-only](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)、[Vercel BotID 文档](https://vercel.com/docs/botid)。

## 4. 观测事件与隐私

### 平台日志优先与留存边界

Vercel Hobby 的 Runtime Logs **仅保留 1 小时且不支持 Log Drains**；WAF Traffic 可按规则、路径、IP、动作和区域查看（Firewall 429 不进入函数日志）。

AI Gateway 提供 Request Logs（保留 **30 天**路由明细）与 Observability（最多回看 **36 天**），开箱查看模型、provider、状态、时延、TTFT、输入/输出/缓存 token、费用与 generation ID；Gateway 在请求完成后自动删除 prompt 和 response（但上游 provider 仍按各自政策处理，不可把 Gateway 行为等同于上游零留存）。

### 自有事件

每次进入 `POST /api/answer` 只写一条单行 JSON 事件（100% 记录，低流量阶段不增加无用的采样开关逻辑），字段如下：

| 字段                                       | 内容                                                                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| event                                      | 固定为 `ai_request`                                                                                                                |
| requestId                                  | 应用生成的 UUID，另可附 `vercelRequestId`（来自 `x-vercel-id`）作平台日志关联                                                      |
| endpoint                                   | `answer`，未来模型接口使用稳定白名单名称                                                                                           |
| model                                      | 实际模型 ID（不拼入密钥或 URL）                                                                                                    |
| gatewayGenerationId                        | 仅接受官方 `gen_<ULID>` 格式的 Gateway generation ID，未生成或格式不符时为空                                                     |
| region                                     | `process.env.VERCEL_REGION`，本地或缺失时为空                                                                                      |
| verificationDecision                       | `reused`、`challenged`（需验证并已拦截要求握手）、`skipped`（无风险放行）、`denied`（硬拒）                                        |
| rateLimitDecision                          | `passed`、`app_rejected`、`upstream_429`、`gateway_402`（WAF 429 由 WAF Traffic 承担）                                             |
| outcome                                    | `success`、`model_error`、`rate_limited`、`budget_exceeded`、`timeout`、`aborted`、`invalid`、`verification_denied`、`unavailable` |
| ttftMs                                     | 从路由开始到 `partialOutputStream` 首次出现非空 `partial.text` 的毫秒数，失败或无文本时为空                                        |
| durationMs                                 | 路由总耗时（毫秒）                                                                                                                 |
| inputTokens、outputTokens、cacheReadTokens | 从 AI SDK 7 的 `usage` 与 `usage.inputTokenDetails?.cacheReadTokens` 读取（v7 已移除旧 `cachedInputTokens`），缺失时不猜 0         |
| costUsd                                    | 从 `(await result.providerMetadata)?.gateway` 读取 `gatewayCost ?? cost`，缺失时为空                                               |

**隐私与安全红线**：事件明确不包含 prompt、回答、检索文章、引用内容、请求体、access Cookie、Turnstile token、API Key、原始 IP、地理位置、完整 User-Agent。服务端关闭 AI SDK 默认 warning logger，Gateway `stream-start.warnings` 不会经 `process.emitWarning` 输出。**严禁将原始异常对象直接传入 `console.error`**（AI SDK 的 `APICallError` 包含 `requestBodyValues` 与 `responseBody`，会泄露系统提示词、文章摘录和用户问题），只记录白名单错误类别与 HTTP 状态码。默认不记录 IP 摘要；若日后确需关联同一访客失败，须另行决定带轮换密钥的 HMAC 摘要。

**非阻断写入与 Serverless 生命周期**：日志输出采用同步 `try { console.info(JSON.stringify(event)); } catch {}`，不引入悬空异步 Promise（防止 Serverless 响应关闭后任务被冻结丢失；若未来改为异步外发，必须使用 `next/server` 的 `after()` 并仍吞掉观测异常）。`usage` 与 `providerMetadata` 通过 `streamText` 的 `onEnd`（AI SDK 7 中 `onFinish` 的现行名称）回调采集，只从 `usage` 和 `finalStep.providerMetadata.gateway` 提取白名单字段；请求取消、超时或上游报错时不阻塞等待未就绪 Promise，确保观测逻辑绝不影响回答流关闭或改变业务结果。

问答 Route Handler 在 `vercel.json` 的 `functions["src/app/api/answer/route.ts"]` 中启用 `supportsCancellation`。本地测试验证取消 `request.signal` 时，受控 Gateway 请求同步收到取消信号。真实断连后的平台执行与计费需按第 6 节线上核验，平台直接终止函数时可能缺少最后一条 `aborted` 事件。

依据：[AI Gateway Observability](https://vercel.com/docs/ai-gateway/observability-and-spend/observability)、[AI Gateway Request Logs](https://vercel.com/docs/ai-gateway/observability-and-spend/logs)、[AI Gateway Response Metadata](https://vercel.com/docs/ai-gateway/observability-and-spend/response-metadata)、[Gateway 生成 ID](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway)、[ULID 取值范围](https://github.com/ulid/spec#overflow-errors-when-parsing-base32-strings)、[AI SDK 7 Usage](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)、[流内错误](https://ai-sdk.dev/docs/reference/ai-sdk-errors/ai-stream-provider-error)、[Vercel Runtime Logs](https://vercel.com/docs/logs/runtime)、[Vercel Function cancellation](https://vercel.com/docs/functions/functions-api-reference#cancel-requests)。

## 5. 成本、额度与每日熔断

### WAF

Hobby 每项目仅允许 1 条 Rate Limiting 规则（计入 3 条自定义规则上限），包含每月 1,000,000 次 Allowed requests，无 Pro 的按量超额购买通道。被 WAF 拦截的流量不计入 CDN Requests 与 Fast Data Transfer。若放行量接近月上限，须在上线前决定升级或接受 Hobby 配额暂停风险，并在 Vercel Usage 页面核对实际计量。

### AI Gateway：复用价值与真实代价

- **核心价值**：在 Hobby 免费获得 30 天 Request Logs、36 天 Observability、Project daily budget（402 软熔断 + 邮件提醒）与 OIDC 无静态密钥认证；平台按 provider 原价零加价透传。
- **计费核对**：AI Gateway 免费层每团队每月含 $5，仅适用于符合条件的模型，速率限制较低。实现时 `deepseek/deepseek-v4.1-flash` 的官方模型页将其列入免费额度适用范围，调用仍按 token 计费。公开启用前核对项目账户、指定 DeepSeek 路由的可用性与实时计价。购买 AI Gateway Credits 后团队转入付费层，月度免费额度停止。
- **Provider 锁定要求**：固定 `providerOptions: { gateway: { only: ["deepseek"] } }`，上线前验证 `deepseek.thinking = { type: "disabled" }` 与 `Output.object` 在目标模型上实际生效。**禁止在 Gateway 失败或 402 时静默 fallback 到直连 DeepSeek**，否则会绕过预算。

### 项目每日预算与软熔断

Owner 选择 **Project daily budget $1/天**，仅作用于本站项目，按 UTC 每日零点重置，开启 50%、75%、100% 邮件提醒。Gateway 在请求前检查预算，达上限后对后续请求返回 `402`（`quota_for_entity_exceeded`，账户余额耗尽则为 `insufficient_funds`），跨过阈值的在途请求仍可能完成。严格美元硬上限需带原子扣减的外部持久化计数器，当前不引入。

依据：[AI Gateway Pricing](https://vercel.com/docs/ai-gateway/pricing)、[AI Gateway Models](https://vercel.com/ai-gateway/models/deepseek/deepseek-v4.1-flash)、[AI Gateway Budgets](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets)、[DeepSeek 当前价格](https://api-docs.deepseek.com/quick_start/pricing)。

## 6. 上线与验证清单

以下由 Owner 在上线阶段执行。首次部署前核对各环境的旧 `DEEPSEEK_PUBLIC_ENABLED` 值。保留 `true` 时新版本取得 OIDC 就可启用问答，即使旧 `DEEPSEEK_API_KEY` 已删除。先关闭公开开关、提前启用项目 OIDC，并核对回滚版本的开关与旧直连凭据，避免恢复部署时意外开放直连。

1. **前置核对 PR #18 与环境隔离**：合并 PR #18 后，确认生产路由包含 `POST /api/weather`、握手路由仍为 `POST /api/answer/access`；确认 Preview 部署已启用 Vercel Deployment Protection 且仅 Production 开启 `DEEPSEEK_PUBLIC_ENABLED=true`。实测 `POST /api/answer/`、`POST /api/weather/` 返回 308（不进 Handler），缺失 `Origin` 头返回 403，带 query string 的 `/api/answer?x=1` 仍命中规则。
2. **确认入口与 DNS 边界**：按 Owner 决策将 `www.simi.host` 切为 Cloudflare DNS-only（灰云）直连 Vercel 并下线旧的 Cloudflare 10 秒/1 次规则；同时核验 `www.simi.host` 与 `sim-web.vercel.app` 的 `x-vercel-ip-*` 地理归属，再按 PR #18 要求更新 `WEATHER_VERIFIED_HOSTS`。
3. **配置唯一 WAF 规则**：在 Vercel Firewall 创建 1 条 Rate Limiting 规则：优先单条件组 `Method == POST` 且 `Request Path is any of ["/api/answer", "/api/weather"]`（不支持集合时改用两个 OR 条件组），参数设为 Fixed Window、600 秒、50 次、IP key、动作 `Too Many Requests (429)`（**绝不选 `Challenge`**），严格排除 `/api/answer/access`。
4. **先观察再启用并留存回滚基线**：先以 `Log` 动作在 Firewall Traffic 确认命中无误，再切为 429 并 Publish；在 Firewall `... → View Audit Log` 确认上一可用版本可一键 `Restore Configuration`。
5. **核验 OIDC、模型与预算**：确认项目 OIDC 生效、移除生产静态 `AI_GATEWAY_API_KEY`；现场核对目标模型页计费/Free Credit 标注，单次真实冒烟验证 `only: ["deepseek"]`、关闭 thinking、结构化引用输出、`usage.inputTokenDetails.cacheReadTokens` 与 `providerMetadata.gateway` 字段完整；设置项目 $1/天 daily budget 与 50/75/100% 告警。
6. **限流边界实测**：同一出口 IP 在同一区域交替调用 `POST /api/answer` 与 `POST /api/weather`，确认合计第 50 次通过、第 51 次返回 429（共享计数器而非各自 50 次）；在另一区域重复确认按区域独立计数；验证 `/api/answer/access` 不消耗该计数。
7. **429 与等待提示核验**：检查 WAF 429 实际响应头是否含 `Retry-After`，确认前端展示现有不可重试限流提示、不虚报精确倒计时；等待固定窗口重置后恢复正常。
8. **异常触发 Turnstile 核验**：验证普通现代浏览器首访客无 Cookie 直接问答成功（零 Turnstile、零握手请求）；验证过期/伪造 Cookie 或缺失 `Sec-Fetch-Site` 且无有效资格时返回 `403` + `verificationRequired: true`（零模型调用），浏览器仅握手一次并在 6 小时内同域跨标签复用，两个入口的 Cookie 各自隔离；验证缺失/跨源 `Origin` 直接 403 不触发挑战；验证同标签 60 秒第 3 次无资格时触发前端握手；验证错误 hostname/action、重复 token 与 Siteverify 不可用时零模型调用。
9. **预算与 402 核验**：用受控低预算或非生产项目演练触发 `402 quota_for_entity_exceeded`，确认前端收到明确不可重试额度提示、零自动重试、不回退直连 DeepSeek，且自有事件记录 `rateLimitDecision: "gateway_402"` 与 `outcome: "budget_exceeded"`。
10. **观测隐私、取消与非阻断核验**：抽查 Runtime Logs 单条 `ai_request` JSON 与 AI Gateway Request Logs，确认无 prompt、回答、文章摘录、Cookie、token、原始 IP、原始上游警告或 `APICallError.requestBodyValues`；验证观测写入抛错时问答流仍正常完成。部署后用真实浏览器中断流，结合两端记录核对上游连接、执行时长、用量与费用。
11. **回滚步骤**：先在 Vercel Firewall `View Audit Log` 执行 `Restore Configuration` 恢复上一 WAF 版本，再回滚应用部署或关闭 `DEEPSEEK_PUBLIC_ENABLED`（若涉及 DNS 变更，同步恢复 Cloudflare 代理记录）；严禁临时切回直连 DeepSeek 作为自动 fallback。

## 7. 实现拆分与 Owner 拍板

### 纯平台控制台配置

- Vercel Firewall：1 条 Hobby WAF Rate Limiting 规则（含 `/api/answer` 与 `/api/weather`，600 秒 50 次、IP key、429 动作）、`Log` 观察、Publish 与 Audit Log 回滚点；核验 Preview Deployment Protection。
- Cloudflare DNS（按决策 1）：将 `www.simi.host` 切为 DNS-only 直连 Vercel 并下线旧 10 秒/1 次限流规则。
- AI Gateway（按决策 2、3）：启用项目 OIDC、配置 $1/天 Project daily budget 与 50/75/100% 邮件告警。

### 最小代码 PR（issue #15 独立实施，天气在 PR #18 合并后核验）

| 任务                          | 主要文件                                                                                                                                                                                                           | 预估范围与关键点                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 异常触发 Turnstile 与同源收紧 | `src/app/api/answer/route.ts`、`src/app/api/answer/access/route.ts`、`src/lib/answer/access-pass.server.ts`、`src/app/_home/conversation.ts`                                                                       | 约 40–80 行。`POST` 强制要求 `Origin === url.origin`；新增 `assessRisk(request)` 钩子（损坏/过期 Cookie、缺失 `Sec-Fetch-Site` 触发 `403` + `verificationRequired: true`）；前端首访直发 `/api/answer`，仅对 `verificationRequired: true` 或同标签 60s 第 3 次执行至多 1 次握手      |
| 一请求一事件                  | 新增 `src/lib/answer/telemetry.server.ts`，修改 `src/app/api/answer/route.ts`、`src/lib/answer/service.server.ts`                                                                                                  | 约 40–70 行。同步 `try/catch` 输出单行 JSON，不打印原始错误体；经 `onEnd`/安全路径读取 `ttftMs`、AI SDK 7 `inputTokenDetails.cacheReadTokens` 与 Gateway metadata；无采样开关                                                                                                        |
| AI Gateway 迁移与 402 映射    | `src/lib/answer/service.server.ts`、`src/config/ai.server.ts`、`src/lib/answer/contract.ts`                                                                                                                        | 约 30–60 行。`service.server.ts` 切换 Gateway model + `only: ["deepseek"]` 并在 `safeError` 内映射 `GatewayError`/`APICallError` 的 402 为 `contract.ts` 新增的不可重试额度文案（`conversation.ts` 白名单自动承接）；`ai.server.ts` 适配 OIDC 启用判定；保留单测注入 `LanguageModel` |
| 单测与 E2E 同步               | `src/app/api/answer/route.test.ts`、`src/app/api/answer/access/route.test.ts`、`src/lib/answer/service.test.ts`、`src/app/_home/conversation.client.test.ts`、新增 `telemetry.test.ts`、受影响的 `tests/e2e/` 断言 | 覆盖首访免验、异常触发单次握手、缺 Origin 硬拒、429/402 流内映射、usage 缺失、TTFT、零敏感字段与观测抛错非阻断                                                                                                                                                                       |
| 文档同步                      | `docs/ai-answer-setup.md`、`docs/frontend-architecture.md`、`.env.example`                                                                                                                                         | 更新新 WAF 规则、异常触发 Turnstile 契约、修订 PR #18“独立限流/不复用问答额度”表述、补充 Gateway/OIDC 配置                                                                                                                                                                           |

issue #15 PR 不修改 `/api/weather` 业务实现。未来每新增一个模型类接口，均按同一标准流程同步更新：WAF 规则路径列表/OR 分支、观测 `endpoint` 白名单与上线验收表。

### 相邻 PR 交接

- PR #13 合并时保留其稳定的知识前缀、索引范围和上下文契约；按最终上下文形状适配 Gateway fixtures，不能用限流 PR 的受控响应覆盖知识前缀。
- PR #18 合并后再核验 `/api/weather` 的实际路由、地理头和白名单，确认同一区域同一 IP 的 `POST /api/answer` 与 `POST /api/weather` 共享 600 秒 50 次额度，第 51 次返回 429，`/api/answer/access` 握手不计数，并删除任何“天气独立限流”旧措辞。

### Owner 已确认的决策

1. 由 Owner 将 `www.simi.host` 切换到 Cloudflare DNS-only，确保 Vercel 直接接收访客流量。
2. 使用 Vercel AI Gateway、项目 OIDC 和 `only: ["deepseek"]`，禁止自动切换提供方或直连回退。
3. AI Gateway 项目日预算为 $1，按 UTC 每日零点重置，开启 50%、75%、100% 邮件提醒。
4. Turnstile 仅在第 3 节规定的异常信号触发时按需加载。
5. Vercel WAF 使用一条规则，`POST /api/answer` 与 `POST /api/weather` 在同区域按 IP 共享 50 次/10 分钟，排除 `/api/answer/access`。后续模型接口并入同一规则。

## 8. 结论

应用负责严格同源、有界输入输出、单次异常握手和每请求一条脱敏事件。边缘负责共享 IP 限流，项目预算控制模型花费。每分钟、每小时、per-IP 日配额与精确硬熔断留待确有必要引入持久化存储时再议。
