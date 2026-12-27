# 公开 AI 问答

首页四个快捷入口与自由问题统一经 Vercel AI Gateway 调用 `deepseek/deepseek-v4.1-flash`。每轮最多生成一次，`gateway.only: ["deepseek"]` 固定提供方，`deepseek.thinking.type: "disabled"` 关闭推理，`maxRetries: 0`。只有正常结束并通过结构与引用校验的结果才能显示卡片、进入后续历史。接口与上线边界见[前端架构](frontend-architecture.md)和[限流定稿](design/ai-request-limits-plan.md)。

## 本地配置

基础站点无需配置。按 [.env.example](../.env.example) 在未跟踪的 `.env.local` 设置 `DEEPSEEK_PUBLIC_ENABLED=true`，配置 Turnstile 站点与服务端密钥，再选择一种 Gateway 凭据，重启 `npm run dev`。

- 项目 OIDC 可用 `vercel env pull .env.local` 获取短期 `VERCEL_OIDC_TOKEN`，有效期 12 小时。部署环境由平台在请求上下文自动注入 OIDC。
- 本机开发也可设置个人 `AI_GATEWAY_API_KEY`。SDK 优先使用静态 key，Vercel 生产和预览环境设置该 key 会使本站问答关闭。仅公开 `NEXT_PUBLIC_TURNSTILE_SITE_KEY`，其他凭据只留在服务端。未启用或缺少 Gateway 凭据时 POST 返回 503。

本地访问使用 `http://localhost:3000/`，确保浏览器 Origin 与 Next 构造的 URL 一致。服务端限制请求体 16 KiB，当前与历史问题各 300 字符、历史及生成回答各 1,200 字符、最近卡片最多五条、正文最多三篇各 900 字符、输出最多 2,048 tokens、总生成时间 30 秒。真实输入用量包含 schema、公开资料和短历史。

参考 [Gateway OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc)、[Provider Options](https://vercel.com/docs/ai-gateway/models-and-providers/provider-options) 和 [SDK streamText](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)。

## Turnstile 与访问资格

- `POST /api/answer` 和 `POST /api/answer/access` 严格要求 `Origin === new URL(request.url).origin`。缺失、跨源或存在非 `same-origin` 的 `Sec-Fetch-Site` 时返回 403 与 `verificationRequired: false`。
- 现代同源浏览器首访直接发送问题。已带 Cookie 但凭据损坏、过期、版本或 hostname 不符，或缺少 `Sec-Fetch-Site` 且无有效 Cookie 时，问答路由在模型启动前返回 403 与 `verificationRequired: true`。仅此响应允许完成一次握手后重放原提交。
- 同一标签页 60 秒内第 3 次及以后提交，若没有已知有效资格，先 GET `/api/answer/access`。204 直接提问，401 才加载 Turnstile。浏览器只保留最近两次时间及握手后的到期提示。清空聊天会取消当前请求，保留这两个提示与 Cookie。此计数只用于交互，脚本可以绕开。
- 单次提交合计至多一次握手。浏览器按需加载 `interaction-only` widget，将 300 秒内有效的单次 token 仅通过握手 POST 的 `x-turnstile-token` 发送。服务端在 4 秒内向 Siteverify 核验成功、hostname 与 `answer` action。失败或缺密钥时终止，取消信号贯穿握手与模型流。普通 403、402、429、5xx、网络与流内异常均不自动重试。
- `TURNSTILE_SECRET_KEY` 同时用于 Siteverify 和 HMAC-SHA256 签名，轮换即使旧凭据失效。通过后签发 host-only、HttpOnly、SameSite=Lax、Path=/api 的 Cookie，HTTPS 加 Secure。凭据绑定版本、hostname 和固定六小时到期时间，不滑动续期。同域标签页共享，两个域名各自签发。浏览器到期删除 Cookie 后，按实际请求重新判断风险。凭据可被持有人复制，无法承担身份或扣减额度的职责。

参考 [客户端配置](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)与 [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)。

## 平台配置与验收

以下为 Owner 上线操作，代码合并仅提供应用侧行为。完整验收与回滚见[定稿第 6 节](design/ai-request-limits-plan.md#6-上线与验证清单)。

部署前逐环境核对旧开关 `DEEPSEEK_PUBLIC_ENABLED`。旧值为 `true` 时，新版本一旦取得项目 OIDC 就会启用问答，删除旧 `DEEPSEEK_API_KEY` 仍可生成。先在待部署版本关闭公开开关，提前启用并验证 OIDC，确认回滚版本的开关和旧密钥状态，防止回滚意外恢复直连。

1. 将 `www.simi.host` 切到 Cloudflare DNS-only 直连 Vercel，撤销旧 10 秒规则。核验该域与 `sim-web.vercel.app` 两个入口的真实访客归属。预览启用 Deployment Protection，仅 Production 设置公开开关。应用不读取转发头推断 IP。
2. Vercel Firewall 创建唯一一条 Rate Limiting 规则。匹配 `Method == POST` 且 `Request Path` 精确属于 `/api/answer`、`/api/weather`，也可在同一规则中用两组 OR 条件。排除 `/api/answer/access`，未来模型接口加入同一路径表。按 IP 在同一 Vercel 区域共享固定窗口 600 秒 50 次，先观察日志，再发布 Too Many Requests (429) 动作。API 禁用 HTML Challenge。边缘统计所有命中请求，包括被应用拒绝的问答和握手后重放的问答。跨区域单独计数。
3. 天气路径由 PR #18 提供，合并后再核对实际入口、地理头与白名单，修订冲突的独立限流说明。交替调用两个 POST，验证同区域同 IP 合计第 50 次放行，第 51 次 429，握手不计数。核对两个域名、路径大小写、尾斜杠、query、`Retry-After` 与窗口恢复。天气只计入 WAF。
4. 启用项目 OIDC，移除生产静态 Gateway key 与旧直连密钥，设置 **Project daily budget $1/天**，UTC 零点重置，开启 50%、75%、100% 邮件告警。预算按请求前花费判断，跨过阈值的在途请求仍可完成。核对团队额度、模型的 Free Credit 和指定提供方计价。真实冒烟需验证锁定 DeepSeek、关闭 thinking、结构化输出、usage 与费用。用受控环境演练预算 402。生产变更及真实付费请求由 Owner 执行。
5. 在受保护环境实测正常首访、异常时单次握手、同域多标签复用 Cookie 与跨域隔离。核对真实流取消、费用和日志脱敏后，再在 Production 公开启用。回滚可恢复 Firewall Audit Log 中上一版规则，关闭问答或回滚部署，并同步核对 DNS。Gateway 失败时禁止自动切回直连。

参考 [Vercel 反代](https://vercel.com/docs/security/reverse-proxy)、[WAF 限流](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)、[Gateway 预算](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets)、[模型与计价](https://vercel.com/ai-gateway/models/deepseek/deepseek-v4.1-flash)。

## 观测与故障排查

每次进入问答 POST 的请求同步写一条 `ai_request` JSON。关联 `requestId` 和可用的 `gatewayGenerationId`，查看模型、区域、验证与限流决策、结果、总时长、首个非空回答文本耗时、输入/输出/缓存读取 tokens 和美元成本。缺少指标时记为 null，费用优先读 `gatewayCost`，其次 `cost`。采集和写入异常不会影响回答。禁止输出提示词、问题、回答、引用、原始异常、IP、Cookie、token 与密钥。

- WAF 429 在函数前终止，查看 Firewall Traffic。上游错误发生在建流后，问答 HTTP 仍为 200。Gateway HTTP 错误与 SSE 内的 `error.statusCode` 共用映射。429 对应 `upstream_429`，402（预算或余额耗尽）对应 `gateway_402` 和 `budget_exceeded`，503 对应 `unavailable`。页面按 STATE-01 提示等待、额度耗尽或服务不可用。
- 服务端关闭 AI SDK 默认警告输出。元数据与异常中的生成 ID 仅接受 `gen_<ULID>`，其他值记为 null。
- Vercel Hobby 的 Runtime Logs 查询窗口短，长期核对使用 Gateway Request Logs 和 Observability。Gateway 保留 30 天路由明细。平台与提供方分别按其数据政策处理请求。

参考 [Gateway 日志](https://vercel.com/docs/ai-gateway/observability-and-spend/logs)与[响应元数据](https://vercel.com/docs/ai-gateway/observability-and-spend/response-metadata)。

## 本地验证

使用 Node.js 22+，运行 `npm ci` 和 `npx playwright install chromium`。以下构建只需官方测试站点密钥，所有验证与上游响应均由 fixture 控制。

```sh
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run check
npm run format:check
npm run test:ui
npm run test:guidance
npm run test:e2e
```

模块测试使用真实 Gateway SDK 解析受控 HTTP/SSE，浏览器 fixture 模拟资格查询、挑战、握手和模型流。官方测试响应的固定 hostname/action 只能用于测试，生产继续严格检查。参见 [Turnstile 测试密钥](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)。

问答函数在 `vercel.json` 显式启用 Vercel 的 `supportsCancellation`。本地 abort 测试只验证 Route Handler 将取消信号传到受控 Gateway 并结束流。部署后由 Owner 使用真实浏览器中断生成，结合 Runtime Logs 与 Gateway Request Logs 核对上游执行时长、用量和费用。平台可能在断连时直接终止函数，末尾的 `aborted` 事件也可能缺失，单条应用日志无法证明停算或停止计费。参考 [Vercel Function cancellation](https://vercel.com/docs/functions/functions-api-reference#cancel-requests)。

## 历史基线（迁移前的直连和首次强制验证）

2026-09-29 在 Next dev 和 production 模式以本地受控上游验证了正常 SSE 流及“浏览器中断 → route request.signal → 上游连接关闭”。随后按用户授权配置本地密钥，完成三次真实 DeepSeek 浏览器问答：Notes 渐进输出并显示五张卡片；“第二篇展开讲讲”正确定位《评估与观测》，内容与公开正文一致；天气问题被拒答且没有卡片。密钥文件已确认被 Git 忽略，权限为 0600。

此次 Notes 卡片选择正确，但引导文字偏向概括项目经历，尚未逐项介绍所选笔记；这属于后续提示词效果调整项。About、Projects、闲鱼职责、通用编码和提示词注入尚未做真实模型专项验收；未采集 API usage，不能据此报告精确 token 或费用。没有修改线上 WAF 或部署。

性能测量边界：分别记录用户点击、资格查询、必要时 challenge 完成、握手结束、问答请求发出、首个流数据到达和首字显示。首次请求的验证时间与之后的模型首段等待分开统计；本地受控 fixture 仅验证事件顺序和重复调用，不代表线上性能 SLA，也不能用于声称模型延迟改善。

2026-10-28 本地 production 构建浏览器验收：官方测试 widget 实际生成 token，Siteverify 与 DeepSeek 使用仓库外测试脚本注入的受控响应，真实路由负责签发和校验 Cookie。以下均为相对点击的毫秒数，每种场景仅一次样本；流首段是 SDK start 事件，首字需要等上游 JSON 解析到 text 字段。

| 阶段                 | 首次无资格 | 有效资格追问 |
| -------------------- | ---------: | -----------: |
| 资格查询完成         |         23 |           74 |
| Turnstile token 完成 |      3,651 |       不需要 |
| 握手完成             |      3,664 |       不需要 |
| 问答请求发出         |      3,664 |           74 |
| 首段流数据           |      3,694 |          140 |
| 首字显示             |      4,027 |          472 |

本地确认：首次只握手一次，追问不再触发 challenge/Siteverify；清空和刷新重置消息但保留资格，同域另一标签页可直接提问；320px 页面无整页横向滚动。模块测试覆盖固定到期、伪造、缺失及错误 hostname 凭据，客户端测试覆盖握手失败和取消时迟到 token。桌面/小屏 E2E 覆盖流中禁止重复提交、清空取消与导航保留请求。真实模型延迟、生产 WAF 命中和生产 HTTPS Cookie 仍需部署前验收，不能将这些本地结果视为线上全流程通过。
