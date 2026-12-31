# 采用 Vercel AI Gateway、共享 WAF 限流与异常触发 Turnstile

## 背景

个人站首页提供公开 AI 问答（`POST /api/answer`）与无模型调用的天气技能（`POST /api/weather`），运行在 Vercel Hobby 计划上。需要在不引入 Redis、KV、数据库或外部 APM 的前提下，控制模型花费、防止匿名刷量、保障真实访客体验并具备基本可观测性。

## 决策

1. **统一经 Vercel AI Gateway 调用模型并使用项目 OIDC**：服务端通过 AI SDK `gateway("deepseek/deepseek-v4.1-flash")` 发起单次 `streamText + Output.object` 结构化流式生成，锁定 `gateway.only: ["deepseek"]`、关闭 thinking（`deepseek.thinking.type: "disabled"`）、`maxRetries: 0`、输出上限 2,048 tokens、总超时 30 秒，并用 `createUIMessageStream` 的固定 ID `data-answer` 增量更新界面，不自写 SSE/JSON 解析器，也不引入向量库或工具循环。生产环境依赖平台自动注入的项目 OIDC，不配置静态 API key；失败或 402 时禁止静默回退到直连提供方，以免绕过预算控制。
2. **用单条共享 Vercel WAF 规则覆盖全部公开 API**：Vercel Hobby 每项目仅允许 1 条 Rate Limiting 自定义规则（Fixed Window，10 秒至 10 分钟，按区域与 IP 计数，跨区域不合并，每月 1,000,000 次 Allowed requests 且无 Pro 按量超额）。因此以单条规则匹配 `POST /api/answer` 与 `POST /api/weather`（排除 `/api/answer/access`），固定窗口 600 秒、每 IP 合计 50 次、动作返回 `429`（API 禁用 HTML Challenge）。未来新增模型类接口直接并入同一规则。不引入每分钟/每小时/按 IP 每日配额或应用层内存计数（无跨实例一致性）。
3. **`www.simi.host` 采用 Cloudflare DNS-only 直连 Vercel**：Vercel 所有计划自动启用的 Verified Proxy Lite 仅用于识别反代、避免 DDoS 误杀，不会为 Vercel WAF 或 `x-vercel-ip-*` 地理头恢复真实访客 IP（Verified Proxy Advanced 仅限 Enterprise）；同时 Cloudflare Free 限流周期上限仅 10 秒，无法覆盖 10 分钟窗口或直连 `sim-web.vercel.app`。改为 DNS-only 直连后，Vercel WAF 可直接按真实访客 IP 限流，`/api/weather` 也可读取可信平台地理头；应用层严禁信任外来转发头。
4. **Turnstile 仅由服务端异常触发并签发 6 小时 HttpOnly Cookie（T1b）**：首访强制验证或前端短窗计数都会在连续点击首页四卡时制造无必要延迟。正常同源浏览器首访与连续提问直接进入 `/api/answer`；仅当服务端 `assessRisk` 检测到损坏/过期/错域 Cookie 或缺失 `Sec-Fetch-Site` 且无有效 Cookie 返回 `403 verificationRequired: true` 时，前端才按需加载 `interaction-only` widget 并向 `POST /api/answer/access` 换取 6 小时、hostname 绑定、固定到期的 HttpOnly HMAC Cookie（单次提交至多握手一次）。`assessRisk` 预留服务端风控钩子，后续如遇配额内脚本刷量可接入 BotID 等能力。
5. **项目日预算软熔断与轻量脱敏观测**：AI Gateway 设置 Project daily budget `$1/天`（UTC 零点重置，50%/75%/100% 邮件告警），超额返回 `402`（在途请求仍可能完成；严格美元硬上限留待引入持久化计数器时再议）。应用在 `POST /api/answer` 每请求同步写入一条不含内容和敏感字段的 `ai_request` JSON 事件，关联 `gatewayGenerationId` 与 AI Gateway 30 天 Request Logs / 36 天 Observability（弥补 Hobby Runtime Logs 仅保留 1 小时且无 Log Drains 的限制）。观测异常绝不阻断回答。

## 安全与运维边界

在“首访免验 + 无状态函数”前提下，防止刷量的硬边界是 **Vercel WAF（50 次/10 分钟/IP/区域）+ AI Gateway `$1/天` 项目预算 + 16 KiB / 300 字符 / 2,048 tokens / 30 秒超时**；Turnstile 作为零存储的异常摩擦层与 6 小时复用凭据层，不承担身份或配额扣减职责。具体配置、验收与回滚步骤见 [AI 与天气设置](../ai-answer-setup.md)。
