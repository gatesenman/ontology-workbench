# 第 4 轮：在线模型同意默认值收紧

## 问题
`ai.start` 协议已要求 `consent: true`，且必须先预览计划。但 `configStatusSchema` / `planSchema` 把缺失的 `mode` 默认成 `online`。一旦有调用漏写 mode，校验会把它当成在线。

## 改动
- 两个 schema 的默认 mode 改为 `local`。
- 保留“无 consent 不能 start、配置变更后预览失效”的既有引擎逻辑。

## 验证
- 缺少 `consent` 的 `ai.start` 无法通过 `commandSchema`。
- 省略 `mode` 的计划/状态解析结果为 `local`，不是 `online`。
- 原有 consent / 过期计划测试仍通过。
