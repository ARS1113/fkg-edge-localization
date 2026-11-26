# FLOWER KNIGHT GIRL Edge 汉化插件重构方案（v0.5.0 架构蓝图）

> **目标目录**：`E:\Codex\fkg-edge-localization-new`  
> **插件基线**为 `E:\Codex\artifacts\fkg-edge-localization` 的 v0.4.80 工作区，含未提交代码和未跟踪的词典、剧情。Git HEAD `5089538` 对应 v0.4.68。Phase 0 按实际文件取样，`localize.js` 共 3,769 行。  
> **游戏源码基线**为 `C:\Users\ARS\Downloads\js\index.js`，共 24,896,138 字节、24,723,935 个字符。下文 `@数字` 为字符偏移。SHA-256 为 `b2dfb2c77ac51c07c429bd95a0e9be9eb4d3b06057f1f0e43104e3b2eca59eba`。本次审计统计到 292 个业务场景、238 个弹窗场景、84 张 Master 主表、861 条 `root.TEXT` 静态串和 39 个动态文本函数。

---

## 1. 重构目标与设计原则

1. **功能完全等价且向前兼容**：保留全部既有本地汉化功能、字体度量代理、排版防溢出、原文保护（团长名/队名/排行榜/未汉化皮肤/付费与限时抽卡池）与剧情 `.bin` 替换能力；**移除端侧本机机翻兜底，全面切换为纯本地精翻词典模式**。
2. **目录结构与使用方式不变**：继续采用 Edge MV3“加载解压缩的扩展”零构建部署方案；保留 `locales/zh-CN/` 下五大目录（`ui and others/`、`skills/`、`characters/`、`character story/`、`main and event story/`）与既有 JSON/BIN 格式，支持用户直接增删文件、刷新即生效；同时兼容 **DMM R18 版与全年龄版**入口。
3. **坚持“图片无需汉化”边界**：不引入任何图片贴图汉化逻辑，**彻底移除**旧版残留的 `createSaleTexture` Canvas 擦图改字代码。
4. **文本精翻与代码彻底解耦**：所有译文严格对照日文原文与 Wiki 精翻，清除散落在 JS 源码中的硬编码中文/正则补丁，将其收归到 `locales/zh-CN/` 词典中集中维护。
5. **消除冗余、修复静默失效 Bug、补齐漏译接口**：基于对旧版代码与 `index.js` 的全量静态审计，根治底层 Hook 冲突与性能隐患，补齐所有已发现的漏译入口，并按唯一所有权原则清理历史词典冲突。
6. **严守排版、字体与防跳变底线**：所有汉化文本须严格核对位置与字号（尽量参考原版排版并做必要微调），杜绝文字溢出、削底（裁切）与动态更新时的位置跳变，统一使用指定中文字体 `"Noto Sans SC"`（不再混用 `"Microsoft YaHei"` 等回退字体）。
7. **未译实体原文保护原则**：角色名、角色技能/能力、专属装备、皮肤及相关道具/礼包等实体内容，**仅对已收录并完成精翻的条目启用汉化**，其余一律严格保持游戏日文原文，防止误翻、半截翻译或破坏原版命名一致性。

---

## 2. 旧版插件（v0.4.80）深度审计：缺陷与冗余清单

### 2.1 致命缺陷：共享 `patched` WeakSet 导致的静默失效 Bug

旧版 `localize.js`（L27, L1394-1400）使用同一个 `const patched = new WeakSet()` 以 **`prototype` 或对象本身** 为键判重，而非按 `(target, methodName, patchId)` 判重。这直接导致两项已实现的功能在运行时**完全静默失效**：

| 编号 | 冲突对象 | 先执行的安装器 | 被静默跳过的安装器 | 实际后果 |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-1** | `SceneDialogMessage.prototype` | `installShopConfirmations`（L2601，在 L3711 调用）将 `SceneDialogMessage.prototype` 加入 `patched` | `installClaimText`（L2998，在 L3719 调用）调用 `patchMethod(SceneDialogMessage, "onLayouterComplete")` 时命中 `patched.has(prototype)` 直接返回 | **GOGO 轮盘中奖弹窗、任务完成领取结果弹窗、角色任务通关奖励弹窗、战友上限增加弹窗的专用拦截完全未挂载！** |
| **BUG-2** | `game.util.PixiTextUtil` | `installItemTextLayout`（L1488/L1625，在 L3704 调用）将 `PixiTextUtil` 加入 `patched` | `installPresetNames`（L990，在 L3755 调用）检查 `!patched.has(textUtil)` 永远为 `false` | **编队预设排序按钮中“のコピー → 复制 …”的汉化与队名原文保护 100% 成为死代码！** |

同类架构隐患（靠“绕开 `patched` 或新开 WeakSet”勉强拼凑）：
- **`Layouter.prototype.getText` 被叠加包装 3 层**：`installItemTextLayout`（L1544，守卫误绑在 `PixiTextUtil`）、`installWhaleTextLayout`（L1847，另开 `patchedWhaleLayout`）、`installPlayerText`（L898，守卫绑在 `Layouter.prototype`）。三层包装对每次 `getText` 重复查表，且极度依赖启动调用顺序。
- **`StringUtil.convertHtml` / `makeHTMLTextColor` 被多层重复包装**：`installWhaleTextLayout`（L1887）、`installBattleSkillText`（L1751/L1757，另开 `patchedBattleSkillRows`）与 `installRichItemMessages`（L1931，绑在 `patched`）互相叠加；`WhaleCruiserOrganizeListItem.onLayoutLoadComplete` 被 L1894 和 L1772 包装两次。
- **`CommonMiniPopup` 存在 3 套割裂的 Hook 方式**：`installMissionText` 改原型 `CommonMiniPopup.prototype.setContent`（L3110）、`installWorldSearchPopups` 拦截工厂 `CommonMiniPopup.create` 并覆写实例方法（L3171）、`installLeaderCard` 直接覆写局部实例 `this._commonMiniPopup.setContent`（L1099）。

### 2.2 架构与性能隐患

| 问题 | 旧版位置 | 问题描述与风险 | 重构方案 |
| :--- | :--- | :--- | :--- |
| **剧情重定向规则配额** | `background.js` L88–111 | 当前 241 个 BIN 各用一条动态正则规则，正则限额为 1,000 条。 | 已知完整路径改用 `urlFilter`。动态 `redirect` 共用 5,000 条非安全动态规则配额，按实际生成的规则数预算，匹配边界与超额处理见 §5.4。 |
| **安装完成后每 250 ms 重跑安装器** | `localize.js` L3693–3767 | 游戏运行期间每秒执行四轮安装检查。 | 分阶段安装 Hook。主数据按各保护域依赖的表判断就绪，后到或重登时重建相应索引，完成后停止安装轮询（§5.6）。 |
| **24 个零散状态容器** | `localize.js` L16-50 | 为文本节点维护了 16 个独立 `WeakMap`/`WeakSet`（`literalText`、`fitting`、`fittedText`、`bookProfileText`、`graphicPreviewFields`、`detailWrapWidths`、`descriptionWrapWidths`、`wrapLocalizedAbility`、`texturePadding`、`storyText`、`characterStatTitles`、`localizedPopupText`、`textFitBounds`、`scopedText`、`battleSkillFields`、`whaleTextBounds`、`gardenItemText`、`skinShopText`、`dialogText`），`updateText` 每次渲染反复查询。 | 合并为单一 `WeakMap<PIXI.Text, TextMeta>` 结构化元数据对象，单次查询获取所有渲染属性。 |
| **`correctCurrency` 与端侧机翻整套链路** | `translate-on-device.js`、`background.js` L122-125、`load-catalog.js` L43-49、`localize.js` L23-26/L54-55/L236-264/L483-484/L1298-1322 | 旧版为 Edge 本机机翻维护了独立内容脚本、跨帧消息转发、`requested`/`waiting`/`translated` 缓存、`currentDialog`/`dialogText`/`installDialog`、`interfaceText` 与 `correctCurrency` 全量热路径正则修补。 | **已确认改为纯本地词典，整套端侧机翻链路彻底移除**（仅保留 `SUPPORT_BY_HELP_USER` 格式化防护，显著减少运行时开销与代码体积）。 |

### 2.3 死代码、冲突边界、硬编码与贴图残留

1. **未使用的死变量**：`const equipmentFontSizes = new WeakMap()`（`localize.js` L35）声明后从未引用。
2. **重复且数值打架的布局边界表**：
   - `knight_detail_ref` / `knight_skill_mouse_over` 在 `boundsByLayout`（L1505-1507）与 `skillFieldsByLayout`（L1532-1533）重复声明（`SkillsName`: `[150, 20]` vs `[148, 24]`、`[150, 25]` vs `[150, 24]`）。
   - `whale_cruiser_organize_list_item` 的 `skillName` / `skillDescription` 在 3 处声明且彼此覆盖：`skillFieldsByLayout`（L1535：`[110, 21]` / `[212, 24]`）、`installWhaleTextLayout`（L1839：`[105, 21]` / `[211, 21]`）、`installBattleSkillText`（L1769：`[212, 26]`）。
3. **12 处硬编码在 `localize.js` 中的日译中文案**（违反代码与数据分离，难以统一精翻与校订）：
   - `translateCapacityText`（L266-289）：角色/装备容量扩充确认文案；
   - `translateEventCountdown`（L468-476）：活动横幅/关卡倒计时；
   - `の報酬獲得上限`（L537-546）：世界探索奖励上限扩充；
   - `条件：` / `花言葉：` / `入団日・所属国家・品種`（L566-599）；
   - `installPlayerText`（L960）：`正在编成助战队` / `正在编成「…」`；
   - `installPresetNames`（L996）：`复制 …`；
   - `installLeaderCard`（L1032-1135）：称号积分、获得条件、完成进度、下一档奖励、登录天数、较上次、尚未获得；
   - `translateGardenConfirmation`（L1955-1973）：庭园购买确认富文本；
   - `installExchangeConfirmations`（L2356-2400）：月度累计签到补签弹窗；
   - `installUtilityScreens`（L2444-2559）：DMM 华灵石商店卡片、付费石有效期、探索跳过结果、突袭点数恢复弹窗；
   - `translateClaimMessage` / `translateRewardLine` / `translateHeaderBoost`（L2919-2972）：首页倍率、GOGO 轮盘、任务领取与角色任务通关奖励；
   - `installMissionText` & `installWorldSearchPopups`（L3095-3189）：任务奖励悬浮提示、周任务重置时间、探索力与国家加成。
4. **排序和筛选的枚举名并不总相同**。旧版 `localize.js` L3743–3745、L3753 已为花之记忆和机关角色显式传入筛选类型。两项排序在游戏中均有 builder，迁移时按 §3.2 接口 7 保留两组映射。
5. **旧版 Canvas 贴图擦除代码（已确认移除）**：`createSaleTexture` / `localizeSaleStatTitles`（L3296-3366）通过像素插值擦除 `CharSale` 贴图（`5e0feca7fb973f6b0f2f0f6a2a186688.png`）上的日文属性名并覆盖中文。**已确认在新版中直接移除**，严格贯彻“图片无需汉化”边界（保留常规纯文本属性标题对齐逻辑 `alignCharacterStatTitles`）。
6. **旧版端侧机翻专属代码（已确认移除）**：整文件移除 `translate-on-device.js`，同步移除 `background.js` / `load-catalog.js` 中的 `translate` 消息转发、`localize.js` 中的 `requestTranslation` / `requested` / `waiting` / `translated` / `nextId` / `correctCurrency` / `interfaceText` / `currentDialog` / `dialogText` / `installDialog`。

### 2.4 现有词典文件（`locales/zh-CN/`）冗余与冲突统计

通过脚本全量扫描 `locales/zh-CN/` 下全部 87 个 JSON（28 个 UI + 4 个技能 + 55 个角色），发现以下数据债：

| 词典字段 | 唯一键数 | 同值重复 | 跨文件冲突 | 关键说明与影响 |
| :--- | :---: | :---: | :---: | :--- |
| `entries` | 4,231 | 150 | **244** | 按 UI 与技能目录的不同原文键去重。与 `interface.json` 异译的键中，`general-menus.json` 占 120 个，`character-voice-ui.json` 占 40 个。同一个键可涉及多个文件，文件对的计数不能直接相加。 |
| `normalizedEntries`（运行时生成） | — | — | **24 组碰撞** | `localize.js` L3600 遇到归一化碰撞会将其**静默置为 `undefined`**，导致如 `回復`、`レベルUPチャンス!`、`レベル上限突破!`、`ゴールド:`、`獲得ポイント:` 等高频词条在归一化路径上直接失效！ |
| `richEntries` | 62 | 3 | **5** | `interface.json` 与 `skills/stella-keyword-help.json`、`skills/character-ability-keywords.json` 重复定义同一关键词帮助且译文不一致（如连击、HP护盾、暴击、毅力、超量治疗）。 |
| `materialEntries` | 6,717 | 22 | **1** | 分散在 9 个文件中；`workroom-items.json` 与 `world-search.json` 存在 1 条冲突（`対象のアビリティがバランス良く出現します`）。 |
| `patterns` | — | 1 | 0 | `^あと\s*([\d,]+)\s*回$` 同时出现在 `item-exchanges.json` 与 `world-search.json`。 |
| `skills/*.json` 拆分冗余 | — | — | — | `stella-keyword-help.json`（41 entries + 21 richEntries）与 `character-ability-keywords.json`（40 entries + 20 richEntries）同属能力关键词说明，无键重叠，可合并为单一文件 `ability-keywords.json`。 |
| `characters/*.json`（55 文件） | 1,368 entries / 302 abilities | — | **0** | 全部 55 份角色文件均含 `masterCharacterIds`，无任何跨角色冲突，结构健康，完整保留。 |

---

## 3. 对照游戏源码（`index.js`）的汉化接口全量排查与漏译发现

### 3.1 底层文本渲染原语核验

对 `C:\Users\ARS\Downloads\js\index.js` 中全部文本渲染链路完成源码级核查：

| 游戏底层类 / 机制 | `index.js` 确认结果 | 旧版覆盖情况 | 重构处理 |
| :--- | :--- | :--- | :--- |
| `PIXI.Text` | 全游戏常规文本核心基类 | 已 Hook `updateText` | 保留并重构为元数据驱动 |
| `fgui.UITextField` / `GTextField` / `GRichTextField` | 源码证实 `UITextField` 直接 `$jscomp.inherits(..., PIXI.Text)` | 仅补了 `internalUpdateFrame` Padding | 保持继承链拦截 + Padding 修复 |
| `MultiStyleText` | 全游戏富文本核心类（78 处引用，几乎全部经由 `StringUtil.convertHtml` 构造） | 已 Hook `updateText`，但上游 `convertHtml` 覆盖极窄 | **核心补齐对象**（见 §3.2 #1） |
| `AutoCenteringText`（含 `createPopup`） | 31 处引用；含 6 处 `createPopup()` 悬浮提示与 `PresentListParameter` 礼物箱条目 | 已 Hook `autoFitFontSize` | 保持并统一接入元数据与词典 |
| `PIXI.extras.BitmapText` | 仅 PIXI 引擎内部自带代码，无任何游戏业务逻辑调用 | 未 Hook | **无需 Hook** |
| `EventScriptManager` / `EventScriptLoader` | 剧情 `.bin` 经 Zlib 解压 UTF-8 CSV 播放 | 已完整覆盖（解析/对话框/LOG/选项） | 保留逻辑，升级 DNR 为 `urlFilter` |
| DOM 输入提示 | `placeholder` 出现 23 次，含属性定义、读取、清空、暂存输入和设置提示语 | DOM 提示语绕过 PIXI 渲染 | 按提示语来源覆盖 `InputTextBox` 与原生 `input`、`textarea` 两条路径（见 §3.2 接口 6） |

### 3.2 排查出的漏译 / 半覆盖汉化接口清单（核心价值点）

#### 接口 1：`StringUtil.convertHtml` 全局富文本入口（67 处调用，当前覆盖率极低）
- **根因**：`StringUtil.convertHtml(html, style)` 会将 `<font color='#ff0000'>...</font>`、`<FONT SIZE="20">...</FONT>`、`<TEXTFORMAT>`、`<br>` 编译为 `<style_0>...</style_0>`。一旦进入 `MultiStyleText.updateText`，原始 HTML 标签与属性已经丢失。旧版 `installRichItemMessages` 仅用 `itemRichPatterns`（21 条）和 `translateGardenConfirmation` 尝试拦截 `convertHtml`，导致绝大多数 HTML 富文本弹窗与日志绕过汉化！
- **量化佐证**：对 `root.TEXT`（861 条静态串 + 39 个函数）的自动比对显示：746 条日文静态串中有 **98 条含 HTML 标签，其中 79 条未覆盖**；39 个文本函数绝大多数直接拼接 `<font>` / `<TEXTFORMAT>` 返回。
- **源码级定位到的主要漏译调用点**：
  1. **消耗确认弹窗 `dialog_item_use`**（`@17950733` / `@17953218` / `@17956511` / `@17956785`）：`スタミナ X -> Y`、`探索回数 X -> Y`、`スキップチケット X -> Y`；
  2. **体力与机关城恢复前后富文本**：`STAMINA_RECOVER_AFTER`（`@18328133` / `@18333777`）、`KARAKURI_HP_RECOVER_AFTER`（`@17868362`）；
  3. **装备附魔消耗前后富文本**：`SceneEquipmentEnchant`（`@12029148` 金币消耗）、`dialog_equipment_enchant_lot_confirm`（`@9809376` 素材数量消耗）；
  4. **关卡地图探索日志 `SceneStage`**（`@8449629`、`@8460189` 及 `STAGE_LOG_ADD_ULTRA` / `ADD_GPOINT` / `ADD_GOLD`）；
  5. **巨型害虫讨伐日志与进度**（`@1954149` / `@1954359`：`GIGANTIC_PEST_LOG_*`、`GIGANTIC_PEST_NEXT_REWARD_*`）；
  6. **执务室用语集与公告详情**：`SceneWorkRoomGlossary`（`@22392569` 经 `replaceColorCode` + `convertHtml`）、`SceneInformationArticle`（`@18133992` / `@19731172`）；
  7. **剧情梗概与全跳过提示**：`SceneDialogScenarioSynopsises`（`@23933777`）、`EVENT_FULL_SKIP_MESSAGE`（`@22730530` / `@22733237`）；
  8. **活动与常驻玩法富文本弹窗**：`SceneSwanBoat`（`@10058716` / `@18367691` / `@21808968`）、`dialog_high_and_low_*`（`@17902981` / `@17905594` / `@18091276` / `@18091775` / `@21373920`）、`dialog_event_abandoned_*`（`@17695008` / `@17708784`）、`dialog_stage_panel_action`（`@18304670`）、`MIZWOLUM_MISSION_CHALLENGE_AGAIN_OR_FAILED`（`@18042358`）、`NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_CAUTION_MESSAGE`（`@18087939`）、`ACCOUNT_DELETE_RECONFIRM`（`@17483966`）、`BREED_COSTUME_LIST_DIALOG_TEXT`（`@17532534`）；
  9. **列表项富文本副栏**：`BasicListParameter` 的 `textSubB`（`@23853273`）。
- **重构方案**：将 `StringUtil.convertHtml` 升级为通用富文本翻译入口（`src/engine/rich-html.js`），支持：
  - 先识别受保护的字段和模板参数，再在可翻译部分依次匹配作用域回调、`htmlEntries`、`htmlPatterns` 和分段规则。保护范围不明的混合文本保留原文（见 §5.5）。
  - 自动对生成的 `rich.styles` 全量应用中文字体与 `preserveRichTagMetrics`。

#### 接口 2：编队详情能力栏 `KnightPartyDetailAbilityListItemBase`（`makeHTMLTextColor` 漏 Hook）
- **源码定位**：全游戏共 **4 处**调用 `StringUtil.makeHTMLTextColor`：
  1. `WhaleCruiserOrganizeListItem`（`@2225534`，已 Hook 但被双包）；
  2. `KnightPartyDetailSkillEquipListItem`（`@12344281`，已 Hook）；
  3. **`KnightPartyDetailAbilityListItemBase` 及其子类**（`@12326524`、`@12327419`，布局 `knight_party_detail_ability_item`，涵盖 `KnightPartyDetailAbilityListItem`、`KnightPartyDetailEquipSetEffectListItem`、`KnightPartyDetailFMAbilityListItem`）——**完全未 Hook！**
- **后果**：编队详情页展示角色能力、装备套装效果、花之记忆能力时，游戏先执行日文字符数断行 `calcWordWrap`，再按日文正则 `this.PATTERN` 包裹 `<font>` 颜色，再转 `MultiStyleText`，导致译文匹配率下降、高亮错位及中文换行不自然。
- **重构方案**：在 `rich-html.js` + `scenes-knight.js` 中统一封装 `makeHTMLTextColor` 作用域上下文，一并接管上述全部 4 处调用，并消除鲸鱼艇与战斗技能的两套重复实现。

#### 接口 3：`CommonMiniPopup` 全场景统一调度（27 处调用，旧版仅覆盖 3 处）
- **源码定位**：`index.js` 中 `CommonMiniPopup` 共有 **27 处**创建点，旧版仅零散覆盖了任务奖励（`MissionListItem`）、轮盘奖励（`RouletteRewardPlate`）、团长卡称号（`CustomTrophysContainer`）和世界探索（`world_search_*`）。
- **未覆盖高频悬浮提示**：
  - **礼物箱 `ScenePresentBox._itemPopup`**（`@21151767`，显示 `strName + "\n" + Description`）；
  - **道具礼包详情 `SceneDialogItempackDetails.itemPopup`**（`@17959924`）；
  - **装备附魔提示 `_equipmentEnchantPopup`**（`@12607190`）；
  - **角色/装备强化/进化/开花/升华/花之记忆的 `_changeHelpPopup` / `_changeEquipmentHelpPopup`**（`@12020068` / `@19286549` / `@19332662` / `@20019760` / `@20131098` / `@20242110` / `@20431977` / `@20545997`）；
  - **推荐战力说明 `recommendPowerHelpPopup`**（`@22635383`）；
  - **世界探索复兴槽 `_gaugeBarPopup`**（`@16548254`）；
  - **投票/活动帮助 `_helpPopup`**（`@18579456` / `@18670099`）。
- **重构方案**：废除 3 套割裂补丁，在 `src/hooks/popups.js` 中统一 Hook `CommonMiniPopup.prototype.setContent` 与 `CommonMiniPopup.create`：
  - 支持注册场景专属译者（任务/轮盘/称号/世界探索/礼物箱）；
  - 通用帮助弹窗按 §5.5 先判断原文保护，再翻译允许处理的帮助文案。用译文和中文字体测量所需宽高，保留游戏的定位锚点。

#### 接口 4：道具批量领取弹窗 `SceneDialogItemGetAll`（`OneLineMessageListParameter`）
- **源码定位**：旧版仅 Hook 了 `SceneDialogMissionGetALL.setMessageText`（L3370），而通用批量领取弹窗 `SceneDialogItemGetAll` 通过 `messageLenDivisinList` 拆分多行并构造 `OneLineMessageListParameter` → `OneLineMessage` 渲染，未接入 `translateRewardLine` + `translateGameRewardName`。
- **重构方案**：在 `src/hooks/dialogs.js` 中为 `SceneDialogItemGetAll` / `OneLineMessage` 接入与 `SceneDialogMissionGetALL` 共用的奖励行翻译与单行自适应缩放逻辑。

#### 接口 5：`root.TEXT` 静态模板与函数（50 条 `{n}` 模板 + 13 条纯文本 + 39 个函数未覆盖）
- **源码审计结果**：
  - 未覆盖的 `{n}` 模板（50 条）涵盖大量高频核心系统：登录奖励与跑马灯（`DAILY_LOGIN_BONUS_CONFIRM`、`NEXT_LOGIN_BONUS_TELOP`、`MONTHLY_LOGIN_BONUS_SUM`、`LOMITATION_LOGIN_BONUS*`）、维护警告与高难/限时关卡（`WORLD_MAINTENANCE_WARNING`、`WORLD_DUNGEON_CHALLENGESTAGE_*`、`RELEASE_STAGE_*`、`WORLD_SUMMON_DUNGEON_COMPLETE`）、角色/专武详情（`CHARA_DETAIL_EXPLANATION_CHARA`、`EQUIPMENT_DETAIL_CHARA_PRIVATE_EQUIP`）、自动编队/批量出售/付费石到期提示（`KNIGHT_PARTY_AUTO_EDIT_MESSAGE`、`KNIGHT_CHARA_SELL_DIALOG_MESSAGE_PICKUP`、`PAYMENT_EXPIRATION`）、投票弹窗（`ELECTION_VOTE_SELECT_COUNT`、`ELECTION_HELP_POPUP_MESSAGE_2026`）等；
  - 未覆盖纯文本（13 条）包括 `SKIN_SHOP_UNOWNED_SKIN_EXCHANGE_MESSAGE`（游戏将它传给弹窗，旧插件用原值识别该弹窗）、`MIZWOLUM_PARTY_CONFIRM_NOTES`、虫图鉴短词及法务说明。
  - 39 个 `root.TEXT` 函数（如 `RESULT_LVUP`、`ENCOUNT_RAID_BOSS`、`RAID_POINT_RECOVERY_MESSAGE`、`STAGE_LOG_*`、`FRIEND_REQUEST_ERROR_REQUESTED`、`EVENT_NAME`、`CRYSTAL_MAGNIFICATION` 等）。
- **重构方案**：
  - 移除用于端侧机翻的 `watchInterfaceTemplates` 全量收集。在 `SUPPORT_BY_HELP_USER` 的显示模板内为玩家名参数添加引号，按 §5.5 原样回填姓名。
  - 新增 `locales/zh-CN/ui and others/text-templates.json`，按 `root.TEXT` 的键或完整模板集中维护译文。保留游戏传参、分支和旧插件识别弹窗所需的原始常量，在显示时应用译文。

#### 接口 6：DOM 输入提示与用户输入保护

- `InputTextBox` 包装 `_domTextInput.inputText`。在创建控件或设置已知 UI 提示的位置，对 `ここに入力してください`、`団長名を入力してください` 等静态提示做精确查询。仅对提示使用中文字体，保留用户输入的样式与内容。
- `SceneTextInputForm` 自行创建原生 `input` 或 `textarea`（`@15749956`）。在该表单设置提示时应用同一查询，保留 `defaultText` 和实际 `value`。
- `IdSearchInputFrame.enabled`（`@10978332`）在禁用和启用时把用户输入在 `text` 与 `placeholder` 之间搬运。禁止对任意 setter 写入按字符串全局替换。验收覆盖空提示、单行、多行，以及“用户输入恰好等于已收录提示语”时禁用再启用后逐字取回原值。

#### 接口 7：排序 / 筛选对话框核验与收口
- **筛选与排序分别注册。** `FilterDialogFactory` 的 30 项沿用既有 `filterTitles`、`filterLabels`、`filterTextures`。统一注册表显式记录 `sortType` 与 `filterType`，两列分别查对应工厂。下列拼写与游戏枚举一致。

  | 场景 | `sortType` | `filterType` |
  | --- | --- | --- |
  | 花之记忆 | `KINIGHT_FLOWER_MEMORY` | `KNIGHT_FLOWER_MEMORY` |
  | 机关角色 | `KARAKURI_CHARACTER` | `CHARACTER` |

  在两个场景分别打开排序和筛选，共验收四个弹窗。检查中文按钮标签，并实际切换一个选项核对列表结果。

- **`SortDialogFactory`（26 项枚举，实际注册 24 个 builder）**：`REFINE` 与 `WORK_ROOM_GLOSSARY` 在 `index.js` 中未注册 builder，其余 24 个 builder 全部核验覆盖；将旧版分散在 `character-menu.json`、`equipment-menu.json`、`additional-menus.json`、`general-menus.json` 及 `localize.js` 硬编码调用里的注册表收口为统一驱动表。
- **`ScenePresentSortDialog`（礼物箱排序弹窗）**：使用独立贴图按钮，按“图片无需汉化”原则保持原版贴图不变（沿用 v0.4.58 策略）。

---

## 4. 新版插件目录与模块化架构设计

在 `MAIN` world 内按 `content_scripts[].js` 数组依次加载普通脚本，清单逐一列出文件路径。`namespace.js` 先创建 `window.__FKG_L10N__`，每个文件用立即执行函数隔离局部变量，再将模块接口挂到该对象上。`main.js` 最后装配并启动。模块和延迟回调都持有本地引用后，才可清理窗口属性。开发期 `.mjs` 工具独立用 Node 运行。

### 4.1 目录结构

```text
E:\Codex\fkg-edge-localization-new\
├── manifest.json                         # MV3 清单：按依赖顺序逐项列出普通脚本，游戏 iframe 范围见 §5.4
├── README.md                             # 安装、词典规范、字体来源与维护说明
├── background.js                         # 词典聚合及剧情重定向，按 5,000 条动态 redirect 预算
├── catalog-reader.html                   # 扩展包目录读取页（保持不变）
├── catalog-reader.js                     # 扫描 locales/zh-CN/ + 校验与冲突统计日志
├── load-catalog.js                       # ISOLATED 桥接层（纯目录加载 + 错误重试，移除机翻转发）
│
├── src/
│   ├── core/
│   │   ├── namespace.js                  # 创建隔离运行时容器 ns（模块注册、常量、工具函数）
│   │   ├── patcher.js                    # 按 (target, method, patchId) 幂等 Hook 管理器
│   │   ├── state.js                      # 单一 TextMeta WeakMap + 全局修订号/作用域状态
│   │   ├── catalog.js                    # 词典编译、归一化索引、查询 API（含冲突安全策略）
│   │   └── bootstrap.js                  # 分阶段就绪调度器（就绪后自动停表，无 250ms 永久空转）
│   │
│   ├── engine/
│   │   ├── text-pipeline.js              # 统一纯本地文本翻译决策链（优先级明确、守卫数值与标签）
│   │   ├── rich-html.js                  # 统一 convertHtml / makeHTMLTextColor / RichEntry 引擎
│   │   ├── font-layout.js                # 中文字体样式、FontMetrics 代理、fitTextInBounds、中文断行、fgui Padding
│   │   └── confirmation-layout.js        # 确认弹窗几何排版（纸张边界、按钮避让、数字宽度预留）
│   │
│   ├── hooks/
│   │   ├── pixi-text.js                  # PIXI.Text / MultiStyleText / AutoCenteringText / fgui.UITextField / InputTextBox
│   │   ├── layouter.js                   # 唯一 Layouter.getText / getAutoCenteringText 分发器 + 声明式布局表
│   │   ├── menus.js                      # SortDialogFactory / FilterDialogFactory / 自动编成 / 战友排序
│   │   ├── popups.js                     # 统一 CommonMiniPopup（27 处全适配）+ NavigationBalloon
│   │   ├── dialogs.js                    # 兑换/商店/容量扩充/礼包/MissionGetALL + ItemGetAll / 通用消息弹窗
│   │   ├── scenes-knight.js              # 角色详情/能力弹窗/编队详情(技能+能力+套装+FM)/装备面板/素材库/角色类型（无 CharSale 擦图）
│   │   ├── scenes-mission.js             # 任务列表/奖励弹窗/首页倍率/GOGO轮盘/领奖提示（修复 BUG-1！）
│   │   ├── scenes-whale.js               # 鲸鱼艇专属布局与词典（去重后的精简版）
│   │   ├── scenes-leader.js              # 团长卡/称号/履历/爱之计量条
│   │   ├── scenes-workroom.js            # 图鉴档案/花之记忆/世界探索/用语集/皮肤商店/画面设置预览
│   │   ├── player-protect.js             # 玩家名/队名/预设（修复 BUG-2！）/留言/排行榜原文保护
│   │   ├── story.js                      # EventScriptManager 剧情 BIN 识别/说话人映射/选项居中
│   │   └── masterdata.js                 # MasterData 角色/技能/未汉化皮肤采集 + SUPPORT_BY_HELP_USER 保护
│   │
│   └── main.js                           # 装配所有模块并启动 bootstrap（启动后清理全局引用）
│
├── fonts/                                # 随包提供 Noto Sans SC 字体文件及其许可
├── locales/
│   └── zh-CN/                            # 保持原有 5 大目录结构不变
│       ├── ui and others/                # 清理 244 条冲突 + 24 组归一化碰撞 + 新增 system-templates.json & text-templates.json
│       ├── skills/                       # 合并 stella-keyword-help 与 character-ability-keywords 为 ability-keywords.json
│       ├── characters/                   # 原样迁移 55 个角色 JSON
│       ├── character story/              # 原样迁移 237 个剧情 BIN
│       └── main and event story/         # 原样迁移 4 个主线/活动 BIN
│
└── tools/                                # 离线维护脚本（不写入 manifest.json，不参与浏览器运行）
    ├── lint-locales.mjs                  # 一键检测重复/冲突/归一化碰撞/正则合法性/数值标签一致性
    └── audit-game-js.mjs                 # 每次游戏更新 index.js 后自动输出新增接口与漏译报告
```

### 4.2 数据流与模块调用关系

```mermaid
flowchart TD
  A["catalog-reader.js<br/>扫描 locales/zh-CN/"] --> B["background.js<br/>聚合词典 + DNR urlFilter 重定向"]
  B --> C["load-catalog.js (ISOLATED)<br/>postMessage 目录桥接"]
  C --> D["src/core/catalog.js (MAIN)<br/>编译词典/正则/归一化索引"]

  D --> F["src/engine/text-pipeline.js<br/>纯本地文本翻译管线"]
  D --> G["src/engine/rich-html.js<br/>convertHtml / makeHTMLTextColor"]

  H["src/hooks/layouter.js<br/>声明式 LAYOUT_FIELD_SPECS"] --> I["src/core/state.js<br/>单一 WeakMap TextMeta"]
  J["src/hooks/scenes-*.js / dialogs.js / popups.js"] --> I
  I --> K["src/hooks/pixi-text.js<br/>PIXI.Text / MultiStyleText / AutoCenteringText / InputTextBox"]
  K --> F
  K --> L["src/engine/font-layout.js<br/>字体/度量代理/自适应/换行/Padding"]
```

---

## 5. 关键模块技术设计细节

### 5.1 幂等 Hook 管理器（`src/core/patcher.js`）——根治 BUG-1 与 BUG-2

以下为 `patcher.js` 中的方法包装示例，`namespace.js` 已先创建命名空间。

```js
(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const registry = new WeakMap();

  function patchMethod(target, prop, patchId, wrap) {
    if (!target || typeof target[prop] !== "function") return false;
    let methods = registry.get(target);
    if (!methods) registry.set(target, (methods = new Map()));
    let ids = methods.get(prop);
    if (!ids) methods.set(prop, (ids = new Set()));
    if (ids.has(patchId)) return false;

    target[prop] = wrap(target[prop]);
    ids.add(patchId);
    return true;
  }

  function patchProto(ctor, prop, patchId, wrap) {
    return patchMethod(ctor?.prototype, prop, patchId, wrap);
  }

  ns.patcher = { patchMethod, patchProto };
})();
```

访问器另提供 `patchSetter` 给 `SkillNamePanel.skillName` 等字段，同样按目标、属性、补丁 ID 判重，保留原 getter 与属性描述符。输入提示的挂载点按 §3.2 接口 6 选取。

- `SceneDialogMessage.prototype.onLayouterComplete` 可分别以 `"shop-confirmation"` 与 `"claim-message"` 两个 `patchId` 安全叠加；
- `PixiTextUtil` 可分别以 `"calcWordWrap:item-layout"` 与 `"getMysetSortButtonText:preset-names"` 互不干扰。

### 5.2 单一 `TextMeta` 元数据模型（`src/core/state.js`）

将旧版 16+ 个离散 `WeakMap`/`WeakSet` 收敛为单个结构：

```js
/**
 * @typedef {Object} TextMeta
 * @property {boolean}  [literal]          // 原文保护（玩家名/队名/自定义文字）
 * @property {boolean}  [bookProfile]      // 图鉴档案上下文
 * @property {boolean}  [garden]           // 庭园道具上下文
 * @property {boolean}  [localizedPopup]   // 已在外部完成译文写入，需强制应用中文字体
 * @property {boolean}  [statTitle]        // 角色属性栏标题
 * @property {boolean|undefined} [story]   // 剧情文本标记（true=已汉化BIN, false=原版BIN）
 * @property {string}   [graphicPreview]   // 画面设置预览字段名 ("chara_name" | "text")
 * @property {string}   [domain]           // 领域标记："whale" | "mission" | "skin" | "battleSkill" | ...
 * @property {[number, number, boolean?]} [bounds] // [width, height, singleLine]
 * @property {number}   [minFontSize]      // 最小字号下限（默认 12，鲸鱼艇/技能行可为 8）
 * @property {number}   [fontSize]         // 强制基础字号
 * @property {number}   [wrapWidth]        // 强制自动换行宽度（同时取代 detailWrapWidths / descriptionWrapWidths）
 * @property {boolean}  [isSkillDesc]      // 战斗技能描述标志
 * @property {(source: string, ctx: object) => string|undefined} [translator] // 作用域专用译者
 * @property {string}   [translatorSource] // 仅当当前原文匹配时生效（如 skinShopText）
 * @property {{ owner: object, source: string, output?: string, revision: number }} [fitted]
 * @property {{ total?: number, extra?: number, overhang?: number, rich?: number }} [padding]
 */
```

- `updateText` 单次 `const meta = getMeta(this)` 即可获得完整配置，逻辑线性清晰、调试时直接在控制台可一眼查看任意节点的所有元信息。

### 5.3 唯一声明式 `Layouter` 分发器（`src/hooks/layouter.js`）

合并旧版 3 处 `Layouter.prototype.getText` 包装，所有布局规则声明在单一静态表 `LAYOUT_FIELD_SPECS` 中：

```js
// 示例结构（实际按 layout 名映射）
const LAYOUT_FIELD_SPECS = {
  // 玩家名与队名原文保护
  leader_card_profile: { userName: { literal: true }, comment: { literal: true } },
  header: { textPlayerName: { literal: true } },
  // 倒计时防溢出
  raid_boss_confirmation: { EscapeTimeText: { bounds: [115, 38, true] } },
  // 道具与装备面板
  workroom_item_list: { item_name: { bounds: [250, 54] }, comment: { bounds: [279, 144] } },
  // 战斗技能（统一唯一权威尺寸，消除旧版冲突！）
  knight_detail_ref: {
    Name: { bounds: [240, 25, true] },
    DressName: { bounds: [240, 25, true] },
    SkillsName: { domain: "battleSkill", bounds: [150, 24, true] },
    SkillsRate: { bounds: [140, 20, true] },
    SkillsDescription: { domain: "battleSkill", isSkillDesc: true, bounds: [526, 57] },
  },
  // 鲸鱼艇（唯一权威尺寸，消除 3 处打架！）
  whale_cruiser_organize_list_item: {
    skillName: { domain: "whale", bounds: [108, 21, true], minFontSize: 8 },
    skillRate: { domain: "whale", bounds: [62, 20, true], minFontSize: 8 },
    skillDescription: { domain: "whale", isSkillDesc: true, bounds: [212, 24], minFontSize: 8 },
    abilityDescription: { domain: "whale", bounds: [438, 33], minFontSize: 8 },
  },
  // 庭园道具
  garden_makeover_menu: {
    ItemNameLabel: { garden: true, bounds: [246, 31, true] },
    ItemDescriptionLabel: { garden: true, bounds: [256, 103] },
  },
};
```

- 启动时通过 `game.consts.layouts` 与 `game.consts.components` 一次性预编译为 `Map<layoutId, Map<fieldId, Spec>>`，运行期 `getText` / `getAutoCenteringText` 仅需 $O(1)$ 查表写入 `TextMeta`。

### 5.4 DNR 剧情重定向升级（`background.js`）

先在 Edge 分别从全年龄版和 R18 入口记录游戏 iframe 的 origin、产品目录、角色与主线剧情各一条实际请求。旧版已配置的产品目录是 `dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/`。两个入口共用同一路径时去重，使用不同路径时分别登记。扩展的注入匹配、目录读取页回传的目标 origin、可访问资源和 DNR 采用同一份已核实范围。完成实测后再标记入口通过。

对已确认的完整资源路径生成两条 `urlFilter`。第一条锚定路径结尾，第二条要求文件名后紧跟查询起始符。示例中的 `assetUrl` 已含具体协议、主机、产品、目录和文件名，未带查询串。

```js
function storyUrlConditions(assetUrl) {
  return [`|${assetUrl}|`, `|${assetUrl}?`].map((urlFilter) => ({
    urlFilter,
    isUrlFilterCaseSensitive: true,
    resourceTypes: ["xmlhttprequest", "other"],
  }));
}
```

- 新增 BIN 继续只需放入原有剧情目录并刷新。游戏的 `EventScriptManager.toHashUrl` 保留来源目录，仅凭哈希文件名无法推导完整路径。对于目录尚未确定的文件，沿用旧版按**已核实产品**生成的锚定正则，限定 `assets/event/`、完整文件名及可选查询串。以运行时目录扫描结果为准，无需用户维护路径清单。
- 已知路径的每条变体和每条回退正则都消耗一条动态 `redirect` 配额。同一扩展最多 5,000 条非安全动态规则，其中动态正则另受 1,000 条限制。当前 241 个 BIN 若各有一个已知 URL，裸路径和查询串共需 482 条。按最终去重的规则数和扩展已有规则预检，生成差异后一次调用 `updateDynamicRules`。超额或注册失败时保留上一组有效规则，报告实际数量、上限和失败原因。[Chromium DNR 配额与更新语义](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#dynamic-rules)
- 每个已核实的产品都测试：事件根目录和嵌套目录的完整 BIN、带查询串、刷新后新增或删除 BIN。反例包括其他产品、其他主机、文件名前多字符、`.bin.bak`，以及仅查询参数含目标文件名。再播放一段本地剧情和一段原版剧情，分别核对最终响应来源、台词、LOG 和选项。

### 5.5 统一富文本与弹窗管线（`rich-html.js` & `popups.js`）

1. **纯文本、富文本和弹窗共用原文保护判定**，判定先于词典、正则和 HTML 分段。
   1. 原文抽卡场景、原版剧情、玩家自定义字段直接沿用原文。实体字段按身份、收录状态及 §5.6 的索引就绪状态判断。
   2. 含玩家名或未译实体名的混合模板，从调用方传入参数边界；仅替换固定文案，按原值回填受保护参数。若无法划定边界，保留整段。普通 UI 上与名字同字的词仍可按自身上下文翻译。
   3. 对允许翻译的部分，依次应用 `activeRichContext`、本地抽卡词典、`catalog.ui.htmlEntries`、`catalog.ui.compiledHtmlPatterns`。最后仅对确定属于界面文案的纯文本片段调用 `transform`。
   4. 对输出校验受保护参数逐字相同，并校验标签及数值。发生翻译时对 `rich.styles` 应用指定字体并执行 `preserveRichTagMetrics`。

2. **`CommonMiniPopup` 统一调度**：
   - 在 `CommonMiniPopup.create` 中记录宿主布局名 `ownerLayout = parent?._layoutName` 到实例元数据；
   - 在 `CommonMiniPopup.prototype.setContent` 中统一按优先级选取译者：
     1. 临时上下文译者（`activePopupTranslator`，覆盖任务奖励/轮盘奖励等调用栈）；
     2. 实例绑定译者（团长卡称号、世界探索、礼物箱、礼包详情）；
     3. 默认帮助气泡仅对通过原文保护判定的部分调用 `transform`，保留换行与数字；
   - 译文生效时自动应用中文字体、设置 `localizedPopup = true`，并在调用原 `setContent` 后按实际测量尺寸安全扩展 `this.window.width / height`。

### 5.6 分阶段引导器（`src/core/bootstrap.js`）

| 阶段 | 就绪条件与动作 |
| --- | --- |
| A · 渲染 | PIXI、MultiStyleText、fgui 对应原型可用时分别挂钩。在游戏 iframe 加载随包字体；首次中文排版等待所需字重就绪。 |
| B · 游戏接口 | 按实际构造器和方法就绪安装场景、弹窗、Layouter、StringUtil、输入提示和模板 Hook。 |
| C · 词典 | 目录消息和所需游戏接口就绪后，安装菜单、皮肤、团长卡、任务等依赖词典的模块。 |
| D · 实体索引 | 依据游戏的表加载完成信号按域建立保护索引。角色和技能依赖角色、文本及技能表；皮肤和礼包还依赖皮肤、道具、礼包内容、付费及奖励表。区分合法空表和仍在加载的表。 |

- 表未齐时，该域的实体字段先显示原文，普通 UI 可照常汉化。依赖齐备后一次发布对应索引，递增 `revision` 并刷新受影响的可见文字。
- 在停止安装轮询前挂好主数据加载、替换和重登回调。后到的表只触发相应域重采；切换账号时先失效旧索引，再使用新实例建索引。验收模拟角色表先到、皮肤或礼包表后到，核对首次打开、表补齐、重登三个时点。

### 5.7 词典治理与硬编码剥离规范

1. **剥离硬编码文案至 `locales/zh-CN/ui and others/system-templates.json`**：
   - 承载所有原硬编码在 `localize.js` 中的系统模板（容量扩充、活动倒计时、庭园购买、月度补签、DMM 商店、探索跳过、突袭点数恢复、首页倍率、GOGO 轮盘、任务领奖、团长卡格式化标签、编队提示等），代码只负责结构化替换与排版，不再出现任何写死的中文句式。
2. **新增 `locales/zh-CN/ui and others/text-templates.json`**：
   - 针对 §3.2 排查出的 `root.TEXT` 79 条未覆盖 HTML、50 条 `{n}` 模板、13 条纯文本及 39 个函数，按游戏原文与日文 Wiki 逐批精翻并纳入。
3. **Phase 0 建立冲突清单，Phase 5 完成裁定**。
   - `tools/lint-locales.mjs` 按实际参与加载的文件和旧版 `background.js::buildCatalog` 顺序重放合并。按“字段、原文键”列出所有来源文件、候选译文、旧版实际生效译文、拟采用译文、作用域与理由，写入 `conflict-resolution-report.md`。Phase 0 允许标记待裁定。
   - 244 个 `entries` 异译键是 UI 和技能目录的总数。逐键保留一个全局默认值。同义异译以专项文件、`general-menus.json`、`interface.json`、`layout.json` 的顺序作为裁定起点，并与旧版显示对照。
   - 同词异义保留显式上下文。例如先核对 `無効化` 在一般 UI 的“禁用”和在技能说明的“伤害免疫”。编译器与查询方按“作用域、原文”建索引，已识别的上下文优先查本域，再查全局。单行和多行排版变体同样记录使用位置。已有 JSON 继续作为默认词条载入。
   - 按作用域裁定 24 组归一化碰撞，保留精确原文匹配。异义条目禁止生成含糊的全局归一化别名。
   - 合并 `skills/stella-keyword-help.json` 与 `skills/character-ability-keywords.json` 为 `skills/ability-keywords.json`，并同步消除与 `interface.json` 冲突的 **5 条** `richEntries`；
   - 清理 `materialEntries` 的 **22 条**跨文件重复与 **1 条**冲突，删除 `item-exchanges.json` / `world-search.json` 的 1 条重复正则。
4. **开发期质量门禁（`tools/lint-locales.mjs`）**：
   - 检查 JSON、同一作用域的重复键及归一化碰撞、正则、数值、占位参数和 HTML 标签。Phase 0 保存旧版问题数量；Phase 5 要求同域未裁定冲突为零，显式跨域差异能查到对应的调用位置与样例。

---

## 6. 分阶段实施路线图与验收标准

Phase 0 保存旧版画面与输入样例。各阶段沿用相同的视口、游戏缩放和场景复测，注明入口及字体状态。新增能力另记预期结果。

| 阶段 | 核心任务 | 通过条件 |
| --- | --- | --- |
| **Phase 0 · 可复现基线与真实装配** | 对 v0.4.80 工作区实际迁移的脚本、清单、全部 JSON/BIN 记录相对路径、大小和 SHA-256，纳入未跟踪文件。记录游戏源码哈希。建立 `lint-locales.mjs`、`audit-game-js.mjs`，生成首版冲突清单。 | 文件清单可复核 87 个 JSON 和 241 个 BIN。保存排序/筛选、名字保护、奖励弹窗、数量变化及两类剧情的旧版输入、输出与代表截图。在 Edge 加载列出真实脚本的清单，验证 `namespace.js → patcher.js → main.js` 顺序、接口可调用和重复安装幂等。 |
| **Phase 1 · 基础设施、双入口与剧情** | 接入 state、catalog、bootstrap 和目录桥接，移除端侧机翻。按 §5.4 核实两个入口并迁移 DNR。 | 两个补丁 ID 在同一方法上均生效且各执行一次。全年龄版和 R18 分别验证注入、目录加载、剧情正反例与增删 BIN；注册失败后上一组规则仍工作。安装轮询可停，主表后到或重登仍触发 §5.6 的更新。 |
| **Phase 2 · 渲染、原文保护与排版** | 迁移纯文本、富文本、字体及弹窗布局，将旧版 12 处硬编码文案迁入系统词典；交付字体资源。 | 在未预装 Noto Sans SC 的 Windows 环境冷启动，核对首个中文帧、长文本、FairyGUI 裁切和数量从 9 到 10 时的锚点，确认长译文与按钮互不遮挡。纯文本和含标签模板中，玩家名、未译装备名与词典键重合时均逐字保留，固定 UI 文案可正常翻译。 |
| **Phase 3 · 场景迁移与旧版对照** | 迁移各场景 Hook、唯一的 Layouter 分发器、排序与筛选表、MasterData 保护和剧情识别。场景模块沿用单文件 100–350 行的拆分目标。 | 对照 Phase 0 样例逐项回归。在花之记忆和机关角色中分别操作排序与筛选，核对中文和实际结果。复测领奖弹窗、预设队名复制、原版/本地剧情，以及皮肤与礼包表后到和重登。 |
| **Phase 4 · 新增入口与精翻** | 补齐全局富文本、编队能力栏、悬浮气泡、批量领取、两条 DOM 输入提示路径和 `root.TEXT` 模板，对照日文原文与 Wiki 校对。 | 验收礼物箱、道具使用、恢复、编队、批量领取、关卡日志和登录跑马灯。按 §3.2 接口 6 测试单行、多行提示和禁用再启用，核对用户输入原值；按 §7 核对位置与字号。 |
| **Phase 5 · 词典裁定与终验** | 完成 244 个异译键、24 组归一化碰撞和 5 条富文本冲突的裁定，合并技能关键词文件，并更新 README 与 Phase 0 的差异清单。 | `node tools/lint-locales.mjs` 无错误、同域未裁定冲突为零。抽查全局/技能两种语境及单行/多行变体，旧版与最终结果均可追溯。差异清单和两个入口的 Edge 实机结果交由用户确认。 |

---

## 7. 已确认决策与执行约束（Locked Decisions）

以下 6 项均已由用户拍板确认，作为本次重构与后续迭代的刚性执行约束（尤其是第 5、6 项为历史开发高频踩坑点，所有新增与迁移代码均须逐条对照自检）：

1. **移除旧版 `CharSale` 贴图擦除补丁**：彻底删除 `createSaleTexture` / `localizeSaleStatTitles`（旧版 L3296-3366），严格遵守“图片无需汉化”边界；常规纯文本属性标题对齐逻辑 `alignCharacterStatTitles` 正常保留。
2. **改为纯本地词典模式**：彻底移除 `translate-on-device.js` 以及 `background.js` / `load-catalog.js` / `localize.js` 中所有端侧机翻相关代码（`requestTranslation`、`requested` / `waiting` / `translated`、`correctCurrency`、`currentDialog` / `dialogText` / `installDialog`、`interfaceText` 收集），所有译文完全来自本地精翻词典。
3. **兼容 DMM 全年龄版与 R18 版。** 分别从 `play.games.dmm.com/game/flower*` 和 `play.games.dmm.co.jp/game/flower-x*` 启动，按 §5.4 实测 iframe、具体产品和剧情请求。两个入口分别验收。
4. **词典冲突清理与合并策略**：
   - 同一原文在全局仅保留一个默认译文。技能、UI 及有单行/多行约束的场景需要不同译法时，在对应作用域保留唯一显式译文。
   - 244 个异译键逐项依据 §5.7 裁定并与 v0.4.80 的实际生效值比较。
   - 在对应作用域处理 24 组归一化碰撞，确保精确匹配及已确认的归一化匹配可复测。
   - 将 `skills/stella-keyword-help.json` 与 `skills/character-ability-keywords.json` 合并为 `skills/ability-keywords.json`，并清理 `interface.json` 中重复冲突的 5 条 `richEntries`；
   - 从 Phase 0 起维护 `conflict-resolution-report.md`，Phase 5 补齐最终决定及示例，含 `迎撃`、`無効化` 和单行/多行排版差异，供人工抽查。
5. **文字排版、字体与防跳变强约束（高频易错项重点防护）**：
   - **核对位置与字号**：每一处新增或迁移的文本槽位都须对照游戏原版布局 JSON 坐标/宽高与字号（`Layouter._layoutJSON` / 原样式），优先贴合原版排版再做必要微调，严禁随意拍脑袋写死偏移或过大/过小字号；
   - **杜绝溢出与削底**：保持并完善 `FontMetrics` 原版字高代理、`fitTextInBounds` 边界测量、`padding` / `trim = false` 与 FairyGUI `internalUpdateFrame` 防裁切补偿、`MultiStyleText` `getDropShadowPadding` 补偿、`textBaseline = "alphabetic"` 基线修正，确保长文本不越框、汉字底部（如 `g`/下沉笔画/引号/括号）不被削底；
   - **杜绝文字位置跳变**：
     - 动态数值刷新场景（如数量加减确认弹窗、余额变化、倒计时、进度条文字）必须采用“打开时按最大数字位数预留槽位与锚点（`planConfirmationRows` / `reserveConfirmationText`）”策略，禁止随数字位数变化反复重算整体坐标导致文字左右/上下抖动；
     - 居中/右对齐元素改字后须保持原 `anchor` 或基于原容器中心基准重新对齐，防止首帧错位、次帧跳回；
     - `AutoCenteringText`、`CommonMiniPopup` 等由游戏二次测宽定位的组件，须在测量阶段即以中文字体与译文参与计算，避免先按日文定位再切中文引起跳变；
   - **字体随扩展离线交付。** 在 `fonts/` 中附上 Noto Sans SC 字体及许可，覆盖汉化使用的字形与常规、粗体字重。将字体资源开放给已核实的游戏 iframe，在该文档中通过 `FontFace` 加载并注册到 `document.fonts`。PIXI、富文本子样式、剧情、提示气泡和 DOM 占位符共用该字族。所需字重就绪后再进行首次中文测量、换行和定位；加载期间沿用游戏原文。字体加载失败时保留可读原文并报告资源错误。
6. **角色、装备等已译实体白名单原则（高频易错项重点防护）**：
   - 角色名称、角色图鉴/语音标签、角色战斗技能与个人能力、角色专属装备、角色皮肤及其专属礼包，**仅对 `locales/zh-CN/` 中已明确收录精翻的条目启用汉化**；
   - 尚未收录译档的角色、装备、皮肤、技能等实体，通过 `MasterData` 采集生成的 `otherEntityText`、`battleSkillDescriptions`、`untranslatedSkinIds` / `untranslatedSkinText` 以及 `rewardNeedsExplicitName` 严格保护，**保持游戏日文原文**，禁止被通用 `entries` / `patterns` 或分段替换误伤（例如禁止把未译角色名/装备名中的部分汉字或词汇拆开乱翻成半中半日）。
