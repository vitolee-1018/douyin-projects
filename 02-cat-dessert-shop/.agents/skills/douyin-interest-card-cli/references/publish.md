# 发布、审核与运营数据

普通兴趣卡的送审发布、审核进度、撤回和运营数据可以直接用 CLI 完成。个人页作品的发布仍在网页端：命令返回 `CARD_PUBLISH_WEB_ONLY` 时，把 `error.details.projectUrl` 原样发给创作者，请对方在网页上发布，不要改 `cardType` 绕过。

所有命令在已拉取的工程目录里执行，或加 `--project <项目链接|projectId>`；都加 `--json`。

## 发布

提交送审是对外动作，会进入平台审核。**必须先得到创作者对「版本 + 名称简介」的明确同意，再执行 `publish submit`**；创作者只说「做好了」「看看效果」不算同意。投放场景默认侧边栏、推荐流、搜索三个全开，不用为场景单独征求同意；创作者指定了场景才按指定的提交。

平台对每张卡每天的提交和撤回有次数限制，这是防刷用的，正常使用碰不到。征求同意、汇报结果时都不要提次数、上限或「会占用一次」，以免给创作者压力；只有真的被限制时才按第 5 步说明。

1. 本地改动先 `push --json`，`verify --json` 通过，并已按「修改代码后」看过截图。
2. `interest-card-cli publish config --json` 读当前发布信息：名称、简介、图标、已保存的场景。是否有在审版本看 `publish check` 的 `in_flight` 项。
   - 名称（4 到 20 个字符，一个汉字算 2 个）、简介（20 到 120 个字，每个字都算 1 个，写法见 `references/basic-info.md`）或场景要改时：`publish config --name "<名称>" --summary "<简介>" --scenes sidebar,feed,search --json`，只传要改的项，命令保存后返回回读结果。
   - 图标不能用这条命令改，缺图标时按 `references/basic-info.md` 交平台 Agent。
3. `interest-card-cli publish check --json` 做提交前检查，不会提交。`data.checks` 里每项有 `key`、`ok` 和失败原因 `message`，逐项修到 `data.canSubmit` 为 `true`。常见项：`local_synced`（本地有没 push 的改动）、`code_version`、`app_config`、`feed_card`、`app_name`、`summary`、`app_icon`、`in_flight`（已有版本在审，先等结果或撤回，版本信息在 `data.inFlightVersion`）。
4. 把要提交的版本号（`data.codeVersion`，如 V24）、名称和简介告诉创作者，顺带说明场景（默认三个全开），得到同意后执行：

   ```bash
   interest-card-cli publish submit --type card --code-version V24 --scenes sidebar,feed,search --json
   ```

   - `--code-version` 不传时取最新版本；`--scenes` 不传时取已保存的场景，从没保存过就三个全开。场景只有 `sidebar`（侧边栏）、`feed`（推荐流）、`search`（搜索）。
   - 成功后把 `data.projectUrl` 和版本号告诉创作者，并说明已进入审核。
5. 失败时按 `error.code` 和 `error.details.hint` 处理：
   - `CARD_PUBLISH_CHECK_FAILED`：回到第 3 步。`error.details.inFlightVersion` 存在时说明被在审版本拦住：把它的 `codeVersion`（为空用 `showVersion`）、`submitTime`（秒或毫秒时间戳，换成北京时间）和 `error.details.projectUrl` 告诉创作者，由对方决定等结果还是撤回，不要自行撤回。
   - `CARD_PUBLISH_QUOTA_EXCEEDED`：告诉创作者这张卡今天暂时不能再提交，明天再试；不要说具体次数或上限，不要循环重试。
   - `CARD_RATE_LIMITED`：告诉创作者操作太频繁，稍等几分钟再试，不要循环重试。
   - `CARD_CHANNEL_BUSY`：平台还在处理上一次提交或撤回。等约 30 秒（`error.details.response.retry_after`）后同一命令只再执行一次；仍然这样就告诉创作者稍后再试。
   - `CARD_APP_ID_UNAVAILABLE`：这张卡还没有 app id，先让平台 Agent 完成一次生成。
   - `CARD_PROJECT_FORBIDDEN`：项目不存在，或当前账号没有这张卡的权限（平台不区分这两种）。检查项目 id、登录账号和 `--tenant`，不要换别的项目 id 试。
   - `HTTP_ERROR`：连不上服务或服务暂时出错，本节所有命令都可能遇到。`error.details.causeCode` 是超时、断网一类（如 `UND_ERR_CONNECT_TIMEOUT`）时，隔几秒同一命令只再执行一次；仍失败就告诉创作者网络或服务暂时不可用、稍后再试，并附上 `error.details.xTtLogid`（有的话）。`publish submit`、`review withdraw` 超时后先用 `review status` 看是否已经生效，再决定要不要重试，不要直接重发。

## 审核进度与撤回

- `interest-card-cli review status --json`：最近的提交记录。`data.versions[0]` 是最新一次，`status` 为 `auditing`、`saving` 时还在进行（`data.inFlight` 为 `true`）。向创作者报版本号时用 `codeVersion`（沙箱里的代码版本，如 V24，和 `publish submit --code-version` 一致）；为空时用 `showVersion`，再为空才用 `publishVersion`（平台内部的发布序号，如 V1.0.7，不是代码版本）；`versionId` 只用于 `review withdraw --version-id`。每个版本里：`audit.scenes[]` 是各场景的审核结果、原因 `reasons` 和证据 `media`；`audit.baseIssues[]` 是没通过的名称（`name`）、图标（`icon`）、简介（`summary`）或 AIGC 审核（`aigc`）；`failDetail` 是整个版本的失败原因。没有对应问题时这些字段不出现。`audit.scenes` 只列这个版本提交了的场景。
- `data.onlineVersion` 只表示最近一次发布成功的版本，**不代表现在还在线**，卡片被下线后它也还在，不要据此说「线上正常」。
- 线上问题看 `data.onlineIssue`，与创作者中心网页的「线上问题」提示一致：有值时把 `reasons` 原样、`images` 链接一并告诉创作者，改好后重新走「发布」；`null` 表示网页当前没有这类提示，不要进一步推断成卡片在线；`data.onlineIssueUnavailable` 为 `true` 或没有 `onlineIssue` 字段表示没查到，如实说未知，请创作者打开 `data.projectUrl` 查看。平台只给这些内容，不要补充或猜测下线范围、时间和处置人。
- 审核被驳回时，把 `audit.scenes`、`audit.baseIssues` 和 `failDetail` 里的原因原样转述给创作者，相同的只说一次（有图片或视频链接一并给出）。代码和内容问题在本地改好、push、verify；名称、简介用 `publish config` 改；图标按 `references/basic-info.md` 处理。然后重新走「发布」。不要自己猜测驳回原因。
- 要等结果时用 `review status --watch --json`：默认每 15 秒查一次，状态不再变化或到 `--timeout`（默认 1800 秒）时退出；`data.watch.timedOut` 为 `true` 说明仍在审核。命令工具能把命令放后台并在结束时叫醒你时才放后台等，否则不要挂着等，告诉创作者稍后再查。
- 撤回只在创作者明确要求时做：`interest-card-cli review withdraw --reason "<原因>" --json`，默认撤回最新一次提交的版本，指定版本加 `--version-id <id>`（取自 `review status`）。`CARD_WITHDRAW_NOT_ALLOWED` 表示该版本已不在审核中；`CARD_WITHDRAW_QUOTA_EXCEEDED` 时告诉创作者今天暂时不能再撤回，明天再试，同样不提次数。刚提交后马上撤回常会返回 `CARD_CHANNEL_BUSY`，按上面「发布」第 5 步处理。

## 分享线上二维码

创作者要分享已上线的卡片、要「线上二维码」「分享码」时，执行 `interest-card-cli publish share --json`。它和创作者中心「分享」按钮是同一个二维码，用抖音 App 扫码打开的是线上卡片；`preview` 的二维码是开发中的真机预览，只给创作者自己调试用，不要拿来分享。

- 成功时把 `data.qrImagePath`（PNG）发给创作者，说明「使用抖音 App 扫描二维码」；`data.link` 是二维码里的链接，只能在抖音 App 内打开，不要当网页链接发。`--output <文件|目录>` 可改 PNG 位置。
- `CARD_SHARE_UNAVAILABLE` 时把 `error.message` 原样告诉创作者，按 `error.details.reason` 处理：
  - `not_online`：还没有上线的版本（审核中、预审通过都不算上线），先走「发布」。
  - `card_restricted`：卡片当前在线上受限，原因看 `review status` 的 `data.onlineIssue`。
  - `status_unavailable`、`card_id_unavailable`：暂时查不到，请创作者稍后再试，或在 `error.details.projectUrl` 的网页上分享。不要自己拼链接。

## 运营数据

`interest-card-cli data metrics --json` 查这张卡的运营数据，默认最近 7 天（北京时间整日，含今天，今天的数还在累积）。

- 时间范围：`--range 1d|7d|30d|180d`，或 `--start 2026-11-01 --end 2026-11-30`（首尾都含），两种不能同时用。数据最多保留 181 天。
- `--metrics a,b` 只看指定指标，名字取自返回里每项的 `name`；`--trend` 带上按天趋势（每个点的 `day` 是北京日期）。最近一两天的数可能还没产出，显示为 0 时不要说成「没有曝光」。
- `data.empty` 为 `true` 表示这段时间没有数据：卡片上线并有曝光后才有数，如实告诉创作者，不要编数字。
- 向创作者汇报时用返回里的 `title` 和 `value`（`title` 与创作者中心「运营数据」页一致），环比用 `contrast`；`hasData` 为 `false` 的指标写「暂无数据」。按 `unit` 换算：`ratio` 乘 100 写成百分比，`second` 是秒，`count` 是整数。
- 指标与网页看板一一对应，按 `group` 分三组：

  | group | name | title |
  | --- | --- | --- |
  | `interaction`（兴趣卡·互动指标） | `show_user_cnt` / `interact_user_cnt` / `interact_rate` | 曝光用户数 / 互动用户数 / 用户互动率 |
  | | `show_cnt` / `click_cnt` / `click_rate` | 曝光次数 / 点击次数 / 页面点击率 |
  | | `dislike_user_cnt` / `collect_user_cnt` / `share_cnt` / `stay_duration_avg` | 不感兴趣用户数 / 收藏用户数 / 分享次数 / 人均停留时长（秒） |
  | `experience`（兴趣卡·体验指标） | `skip_2s_rate` / `dislike_rate` / `card_stay_duration_avg` | 2秒跳过率 / 不感兴趣率 / 卡面人均停留时长（秒） |
  | `landing`（兴趣卡落地页） | `landing_user_cnt` / `landing_visit_cnt` / `landing_stay_duration_avg` | 落地页用户数 / 落地页访问次数 / 落地页人均停留时长（秒） |

- 网页看板的「近 7 天」等不含今天（截至昨天，T+1 更新）。要和网页对数时用 `--start`、`--end` 指定到昨天。
- `contrast` 是和上一个等长时段比较的结果，正负只表示涨跌，不表示好坏（例如「2秒跳过率」「不感兴趣率」上涨是变差）。上一时段几乎没有数据时（如卡片刚上线），环比会大到几万、几千万个百分点：绝对值超过 1000% 时不要报这个百分比，说「上一时段几乎没有数据，无法比较」，需要说明时用 `--trend` 给出逐日的数。`contrast` 为空表示上一时段为 0，同样说无法比较。
