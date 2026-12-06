---
globs: "src/**"
paths:
  - "src/**"
---

# HGF-Web Monetization Rules

广告与内购的发奖口径。适用于 HGF-Web 所有形态。

- **广告奖励走 `RewardGate.claim()`**，不许拿 `outcome === 'completed'` 直接发奖（拿回调结果直接发奖会漏掉多次回调/状态校验，且绕过发奖幂等）。
- **内购发货走 `deliverOnce()`**，只看 `resultCode`（0/8/9/10）；
  非内购渠道必须放开付费锁（`isUnlocked` 已处理），不要在手写逻辑里再拦一次。
- 发奖必须是幂等的：同一笔广告/订单重复回调只能发一次货。
