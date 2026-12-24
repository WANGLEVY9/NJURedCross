/**
 * Every verbatim string on the warmth side of 内建广场, in one place so the two
 * branches and the skeleton cannot drift apart.
 *
 * Sources: portal/pages/warmth.js (loading), warmth-birthday.js, warmth-legacy.js,
 * portal/uno-card.js, portal/climate-card.js. Copy is frozen — do not paraphrase.
 */

export const PAGE_TITLE = '内建广场';

export const HERO_LABEL = 'NJU RED CROSS · 内建广场';
export const HERO_ARIA_LABEL = '内建广场精选';
export const HERO_MOTTO = '生日 · 问候 · 同伴';
export const HERO_ACTION_LABEL = '我的温暖连接';
export const HERO_ACTION_HREF = '/me?view=warmth';

/** warmth.js:15 / warmth-birthday.js — the comma is the branch fingerprint. */
export const BIRTHDAY_HERO_TITLE = '把温暖，留在彼此的日常';
export const BIRTHDAY_HERO_DESCRIPTION = '生日里的一封信，日常里的一声问候。\n在这里，让善意有来有往。';
/** warmth-legacy.js:228 — no comma. */
export const LEGACY_HERO_TITLE = '把温暖留给身边的同伴';
export const LEGACY_HERO_DESCRIPTION = '生日时收到一句祝福，忙碌的一周里互道早安。\n按自己的节奏，参与同伴的日常。';

/** warmth.js:36 — the only thing assistive tech hears during the skeleton. */
export const LOADING_STATUS_TEXT = '正在加载参与计划';

/** warmth-birthday.js:24 — fallback only; stats.limit is the single source. */
export const WARMTH_SUBMISSION_LIMIT = 3;

/** warmth-birthday.js:27 */
export const PRIVATE_BLESSING_RULE =
  '生日当天会按已审核的投稿数量匹配祝福；没有有效投稿时，会从祝福库抽取一条。祝福不足时可能无法送达，你可以先为同学写下祝福。';

export type ProgramId = 'birthday' | 'morning';

export interface ProgramCopy {
  id: ProgramId;
  name: string;
  iconName: string;
  /** `community-program__top` — the art cards only. */
  top: string;
  /** `community-program__copy > p` — keeps its newline (white-space: pre-line). */
  copy: string;
  description: string;
  summary: string;
  collects: readonly string[];
  never: readonly string[];
}

/** warmth-birthday.js:29-46 + :290-296. */
export const BIRTHDAY_PROGRAMS: readonly ProgramCopy[] = [
  {
    id: 'birthday',
    name: '生日祝福',
    iconName: 'sparkle',
    top: '一封祝福 · 一份惦念',
    copy: '把心意写进信里，\n为同学的生日添一份温暖。',
    description: '自愿加入，写下祝福。经审核后，由平台转达这份心意。',
    summary: '生日祝福计划让同学在站内写下祝福、经人工审核后由平台转达。投稿通过审核后入库，生日当天由平台启用的投递任务送达。',
    collects: ['生日历法、月和日（不需要年份）', '校区', '联系邮箱（来自账号，只读）'],
    never: ['不读取成员表中的已有生日', '不收集手机号、微信或 QQ', '不把你的邮箱交给投稿人'],
  },
  {
    id: 'morning',
    name: '早安晚安',
    iconName: 'handshake',
    top: '一声问候 · 一路同行',
    copy: '从一句早安开始，\n找到校园里与你同频的人。',
    description: '介绍自己，分享兴趣。名片审核通过后，可以认识同学并发起好友邀约。',
    summary: '用一张同行名片介绍自己。审核通过后，可以按兴趣认识同学并发起私密好友邀约。',
    collects: ['昵称、校区、兴趣标签和简介用于名片展示', '真实姓名、学号和性别用于审核核验'],
    never: ['不向其他成员公开真实姓名和账号资料', '联系方式不会展示在名片页，只有你在邮件中主动提供时对方才可见'],
  },
];

/** warmth-legacy.js:20-37 — different summary/collects/never, longer morning name. */
export const LEGACY_PROGRAMS: readonly ProgramCopy[] = [
  {
    id: 'birthday',
    name: '生日祝福',
    iconName: 'sparkle',
    top: '一封祝福 · 一份惦念',
    copy: '把心意写进信里，\n为同学的生日添一份温暖。',
    description: '自愿加入，写下祝福。经审核后，由平台转达这份心意。',
    summary: '在你的生日当天收到来自红会同学的手写祝福。祝福由其他同学投稿、经人工审核后转达，对你匿名、对管理员可追溯。',
    collects: ['显示昵称', '生日的月和日（不需要年份）', '联系邮箱', '希望接收的频率'],
    never: ['不读取成员表中的已有生日', '不收集手机号、微信或 QQ', '不把你的邮箱交给投稿人'],
  },
  {
    id: 'morning',
    name: '早安晚安 · 同行计划',
    iconName: 'handshake',
    top: '一声问候 · 一路同行',
    copy: '从一句早安开始，\n找到校园里与你同频的人。',
    description: '介绍自己，分享兴趣。名片审核通过后，可以认识同学并发起好友邀约。',
    summary: '以 7 天为一期的轻量同伴陪伴。系统按校区、时段与兴趣给出推荐，由管理员人工确认批次，问候统一由平台转达。',
    collects: ['显示昵称', '校区与可联系时段', '兴趣标签（可选）', '联系邮箱'],
    never: ['首版不交换微信、QQ 或手机号', '不使用不可解释的自动匹配', '不会在你退出后继续发送'],
  },
];

export const PRIVACY_SUMMARY = '参与方式与隐私说明';
export const COLLECTS_PREFIX = '会用到的信息：';

/** uno-card.js — static, no data dependency, identical in all three renders. */
export const UNO_CARD = {
  id: 'uno-entry',
  top: '3D 掷骰 · 双语报牌',
  name: '南小红UNO · 校园牌桌',
  copy: '休息时来一局。\n3D 掷骰定先手，中英双语报牌，支持人机练习与好友房联机。',
  description: '原创牌面与校园桌布，非官方、非商业的内部娱乐功能；联机房间数据仅在内存，服务器重启即清空。',
  status: '无需登录即可游玩',
  action: '去玩一局',
  href: '/games/uno-campus',
  detailsSummary: '玩法说明',
  detailsBody: '标准 108 张牌；变色与加四随时可出，+2/+4 被罚时可继续叠加，+4 仅当手里没有当前色牌才能出且可被下家质疑。',
  detailsItems: ['非官方、非商业的内部娱乐', '联机由服务端判定，看不到他人手牌', '房间数据仅在内存，重启清空'],
} as const;

/** 博爱之城 · 三献行动（替换原气候哨兵位）。 */
export const CLIMATE_LOGO = '/games/boai/assets/map.webp';
export const CLIMATE_CARD = {
  id: 'boai-entry',
  top: '微缩金陵 · 合作行动',
  name: '博爱之城 · 三献行动',
  copy: '在微缩金陵城里协作完成三献行动。\n3–7 人同屏轮流操作，或开联机房间一起行动。',
  description: '原创城市地图与事件牌，非官方、非商业的内部娱乐功能；联机房间数据仅在内存，服务器重启即清空。',
  status: '无需登录即可试玩',
  action: '进入城市',
  href: '/games/boai',
  detailsSummary: '玩法说明',
  detailsBody: '玩家轮流在金陵地图上行动，协作完成献血、献髓、献器官三献任务；事件牌带来突发状况，需共同决策。',
  detailsItems: ['非官方、非商业的内部娱乐', '同屏模式无需网络，适合现场活动', '联机由服务端判定，答案不下发'],
} as const;

/** 艾瓦隆行动 · 身份推理（新增位）。 */
export const AVALON_CARD = {
  id: 'avalon-entry',
  top: '5–10 人 · 身份推理',
  name: '艾瓦隆行动',
  copy: '隐藏身份、组队表决、最终指认。\n支持单人练习、围桌轮流看牌与投屏公共局面。',
  description: '离线可玩的身份推理桌游，非官方、非商业的内部娱乐功能；私密面板失焦或超时自动盖住。',
  status: '无需登录即可使用',
  action: '开始行动',
  href: '/games/avalon',
  detailsSummary: '玩法说明',
  detailsBody: '善良与邪恶两阵营，组队执行任务并表决；刺客可在最后指认梅林翻盘。主持人再次发牌前需重新输入口令。',
  detailsItems: ['非官方、非商业的内部娱乐', '投屏窗口只呈现公共局面', '私密面板失焦或超时自动遮盖'],
} as const;

/** warmth-birthday.js:319-328 — the private mail desk. */
export const MAILDESK_EYEBROW = '只属于你的信笺';
export const MAILDESK_TITLE = '我的生日祝福';
export const MAILDESK_RULES_SUMMARY = '了解祝福投递规则';
export const MAILDESK_ERROR = '祝福记录暂未完整读取，请重试后查看。';
export const MAILDESK_RETRY = '重新读取祝福';
export const maildeskQuota = (used: number, limit: number) =>
  `随机匹配与祝福仓库已占用 ${used} / ${limit} 条投稿名额。「写给挚友」不占额度。`;

/** warmth-birthday.js — care footer F, visible even when signed out. */
export const CARE_TITLE = '按自己的节奏，靠近彼此';
export const CARE_BODY =
  '参与是自愿的，你可以在会员中心调整或退出。收到不恰当的生日祝福，可在信件详情中举报；其他参与问题可向管理员反馈。';
export const CARE_ACTION = '前往会员中心';

/** warmth-birthday.js:330-408 — report banner. */
export const REPORT_TITLE = '我的举报受理状态';
export const REPORT_VIEW_RECEIVED = '查看我收到的祝福';
export const REPORT_ACKNOWLEDGE = '确认';
export const REPORT_ERROR_TITLE = '举报状态暂时无法读取';
export const REPORT_ERROR_BODY = '这不影响你已收到的祝福；重新读取后即可看到受理进度。';
export const reportStatusLabel = (status?: string) =>
  status === '已处理' ? '已受理' : status === '已驳回' ? '未予受理' : '处理中';
export const reportConcluded = (status?: string) => status === '已处理' || status === '已驳回';
export const reportDetailLabel = (label: string) => `查看被举报祝福详情（${label}）`;
export const reportAckLabel = (label: string) => `确认已阅这条举报的结果（${label}）`;
export const REPORT_ACK_DONE_TITLE = '已确认';
export const REPORT_ACK_DONE_BODY = '这条举报不再置顶显示，记录仍保留在「我收到的生日祝福」里。';

/** warmth-legacy.js:235-242 — rewritten per Owner round-4 feedback: explain the
    plaza's purpose and how to join each module, at a readable size. The old
    defensive warning banner is replaced by a calm support line. */
export const LEGACY_GUIDE_TITLE = '怎样开始参与';
export const LEGACY_GUIDE_LEAD =
  '内建广场把红会的日常善意，做成可以随手参与的小计划。选一种你喜欢的方式开始，审核与转达交给平台。';
export const LEGACY_STEPS = [
  { title: '生日祝福 · 写下一封信', description: '留下生日的月与日，写下祝福。经人工审核后，平台会在同学生日当天转达这份心意。', state: 'done', iconName: 'heart' },
  { title: '早安晚安 · 结一段同行', description: '提交一张同行名片介绍自己。审核通过后，按兴趣认识同学，发起私密的好友邀约。', state: 'active', iconName: 'handshake' },
  { title: '桌游小聚 · 打开即玩', description: '南小红UNO 与气候哨兵无需登录，打开即玩；联机房间数据仅在内存，重启即清空。', state: '', iconName: 'sparkle' },
] as const;
export const LEGACY_SUPPORT =
  '参与全程自愿，可随时在会员中心调整或退出；遇到不恰当的内容，可在信件详情或问题反馈中举报。';
export const LEGACY_PROGRAM_BADGE = '自愿加入';
export const LEGACY_DETAILS_SUMMARY = '参与信息说明';
export const LEGACY_FACTS_LABEL = '会用到的信息';
export const LEGACY_LOGIN_TITLE = '加入前请先登录';
export const LEGACY_LOGIN_BODY = '登录后这条登记会归属到你的账号，随时可以查看和退出。';

/** Shared join-drawer copy (warmth-birthday.js:48-208, warmth-legacy.js:39-165). */
export const JOIN_EYEBROW = '温暖连接';
export const JOIN_DESCRIPTION = '自愿加入 · 人工审核 · 随时退出';
export const JOIN_SUBMIT = '确认加入';
export const JOIN_CANCEL = '取消';
export const JOIN_DONE = '完成';
export const JOIN_CONSENT_LABEL = '我自愿加入，并了解可以随时退出';
export const JOIN_CONSENT_DESCRIPTION =
  '所有内容都会先经人工审核再转达。你可以随时在会员中心要求退出；退出后不会再进入任何匹配与发送队列。';
export const LEGACY_CONSENT_DESCRIPTION =
  '所有内容都会先经人工审核再转达。你可以随时通过邮件或会员中心的编号查询页面要求退出、屏蔽或举报；退出后不会再进入任何匹配与发送队列。';
export const JOIN_CONSENT_TITLE = '需要你的明确同意';
export const JOIN_CONSENT_BODY = '这个项目必须自愿加入，请先勾选同意说明。';
export const JOIN_FAILED_TITLE = '未能完成登记';
export const BIRTHDAY_JOIN_NOTICE = '学号与联系邮箱直接来自你的账号，不能在这里修改。生日只需要「月」和「日」，不会收集出生年份。';
export const JOIN_NOTICE_TITLE = '这次会用到的信息';
export const BIRTHDAY_JOIN_FOOTNOTE = '生日资料之后可以再次提交更新';
export const LEGACY_JOIN_FOOTNOTE = '登记后仍需管理员人工确认';
export const BIRTHDAY_RECEIPT_TITLE = '已加入生日祝福计划';
export const LEGACY_RECEIPT_TITLE = '已记录你的参加意愿';
export const LEGACY_RECEIPT_NOTICE = '想退出时，把登记编号发给管理员，或直接回复任意一封项目邮件，都会立即停止发送。';
export const PRIVATE_RULE_NOTICE_TITLE = '怎么收到私人祝福';
export const JOIN_WRITE_ACTION = '去写生日祝福';
export const JOIN_MEMBER_ACTION = '去会员中心';
export const MEMBER_ENROLLMENTS_HREF = '/me?focus=member-warmth-enrollments';
export const MEMBER_BLESSINGS_HREF = '/me?focus=member-warmth-blessings';
export const COPY_CODE_LABEL = '复制登记编号';
export const COPY_DONE_TITLE = '已复制到剪贴板';
export const COPY_FAILED_TITLE = '无法访问剪贴板';
export const COPY_FAILED_BODY = '请手动选择文本后复制。';
/** §12 Q13 — the legacy placeholder must name all four campuses. */
export const LEGACY_CAMPUS_PLACEHOLDER = '鼓楼 / 仙林 / 苏州 / 浦口';
export const CAMPUS_PLACEHOLDER = '请选择校区';
export const CAMPUS_ERROR = '请选择校区';
export const FREQUENCY_LABEL = '接收频率';
export const FREQUENCY_ITEMS = [
  { value: 'weekly', label: '按周期接收' },
  { value: 'once', label: '只参加一次' },
] as const;
export const legacyCollectsNotice = (collects: readonly string[]) =>
  `平台会记录：${collects.join('、')}。除此之外不收集其他个人信息。`;