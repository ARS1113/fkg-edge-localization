# Edge 中文词库维护索引

下表路径相对于 `locales/zh-CN/`。先按游戏系统查找，再按显示位置选择字段。新增前请在整个词库中检索日文原文；**法律条款与道具购买条款（如《资金结算法》《特定商取引法》、使用条款、隐私政策、不可退款条款及未成年人购买声明等）不收录、不汉化**。

| 游戏系统 | 文件与用途 |
|---|---|
| 历史相册标题 | `archive/album-events.json` 收录历史紧急任务与复刻活动标题，`archive/album-stories.json` 收录历史主线、支线、水影与特殊任务标题（均不进 `storyTitleKeys` 白名单） |
| 关卡与相册组合 | `stages/stage-main.json`、`stage-album.json`、`stage-event-and-limited.json`、`stage-substory.json`、`stage-whale.json` 收录实际关卡与话数标题（白名单）；`stage-story-titles.json` 维护共用标题、组合格式和原文别名 |
| 出击与副本 | `stages/stage-ui.json` 管理出击、副本、突袭、机关城与决战 UI，`world-map.json` 管理场景和地名，`stage-enemies.json` 管理敌名，`stage-permanent.json` / `stage-endgame.json` / `stage-nation-defense.json` / `stage-hints.json` 为对应副本专表 |
| 鲸鱼艇 | `stages/stage-whale.json` 管理关卡，`stages/whale-cruiser.json` 管理艇名与操作界面（固定文件名） |
| 图鉴与档案 | `archive/archive-glossary.json` 与 `archive-reports.json` 分别管理术语和报告的标题与正文，`archive-synopsis.json` 管理副本详情正文，`archive-ui.json` 管理图鉴、相册与鉴赏操作界面 |
| 卡片、短篇与音乐 | `archive/archive-cards.json` 与 `archive-christmas-cards.json` 管理卡片，`archive-dialogue-titles.json` 管理对白式标题，`archive-specials.json` 管理特别节目、倒计时、纪念活动、角色介绍与前传，`archive-bgm.json` 管理唱片曲名 |
| 花之记忆 | `flower-memory/flower-memory-cards.json` 管理卡名与详情，`flower-memory-abilities.json` 管理能力，`flower-memory-ui.json` 管理操作与相关道具 |
| 战斗与技能 | `skills/battle-ui.json` 管理战斗属性、伤害与效果文字，`skills/battle-status.json` 管理状态与解除，`ability-keywords.json` / `ability-shared.json` / `battle-skill-templates.json` 管理技能与能力专表 |
| 庭园 | `garden/garden-items.json` 管理道具名称与详情，`garden-archive.json` 管理害虫图鉴等专表，`garden-ui.json` 管理庭园操作、采集与害虫图鉴提示 |
| 道具与装备 | `items/item-ui.json` 与 `equipment/equipment-ui.json` 管理操作提示；物品、交换所、皮肤礼包与装备专表沿用各自原有文件 |
| 角色、设置与社交 | `ui and others/knight-ui.json` 管理角色、养成、编队、助战与礼物；`option-ui.json` 管理设置；`social-and-account-ui.json` 管理战友、黑名单、兑换码与账号联动 |
| 招募、付费与活动 | `ui and others/gacha-ui.json` 管理招募，`payment-ui.json` 管理商店与付费界面（不含法律条款），`minigame-activities.json` 管理小游戏、投票与限时活动；`leader-card.json`、`missions.json`、`world-search.json` 等保持固定文件名 |
| 共用界面与诊断 | `ui and others/interface.json` 保留跨系统通用界面与弹窗；`client-diagnostics.json` 仅收录客户端内部调试日志、资源加载诊断与开发提示（不放不明来源的历史 UI） |

## 匹配与检查

- 同一个日文原文可以在不同显示位置使用不同译法。迁移时保留 `entries`、`materialEntries` 和 `scopedEntries` 等字段及其作用域。菜单窄按钮的专用短译登记在 `locale-policies.json` 的 `menuInterfaceExceptions`。
- 加载器按文件名合并各目录，新文件名须在跨目录间保持唯一。移动含有匹配规则的文件时同时检查规则顺序。
- 相册「已读」条件只自动读取 `stages/` 下 `stage-album`、`stage-main`、`stage-event-and-limited`、`stage-substory`、`stage-whale` 五份 JSON 的 `entries`。`archive/album-*.json` 不自动扩大白名单，需要复用时在 `stage-story-titles.json` 中显式引用。
- 从仓库根目录运行 `node tools/lint-locales.mjs`、`node tools/verify.mjs`、`node tools/verify-locale-schema.mjs` 和 `node tools/verify-release.mjs`。发布前检查所有新增与删除文件都已纳入版本控制。
