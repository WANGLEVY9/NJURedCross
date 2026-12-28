/**
 * Every verbatim string and frozen constant on 内容投稿, in one place so the
 * three steps, the dock and the receipt cannot drift apart.
 *
 * Source: public/app/portal/pages/submit.js. Copy is frozen — do not paraphrase.
 * The upload ceilings are NOT here: they come from
 * `@njuredcross/shared/upload-limits`, which the server file matrix also reads.
 */

export const PAGE_TITLE = '内容投稿';

export type SubmitKind = 'article' | 'design';

export interface KindCopy {
  value: SubmitKind;
  label: string;
  hint: string;
  iconName: string;
  brief: string;
  tag: string;
  tone: 'accent' | 'neutral';
  tagIconName: string;
}

/** submit.js:25-36 — two strict tracks sharing one table. */
export const KINDS: readonly KindCopy[] = [
  {
    value: 'article',
    label: '文字稿件',
    hint: '活动通讯、人物专访、科普短文',
    iconName: 'edit',
    brief: '实名投稿，与劳务费结算绑定：署名固定为实名，学号与联系方式由统一身份认证自动带出，不可修改。',
    tag: '实名 · 绑定劳务费',
    tone: 'accent',
    tagIconName: 'user',
  },
  {
    value: 'design',
    label: '文创设计',
    hint: '海报、徽章、贴纸、卡牌、表情包',
    iconName: 'sparkle',
    brief: '笔名投稿、对外匿名展示：不绑定实名与薪酬信息。默认以你填写的笔名公开展示；美编对接后再补充作品标题。',
    tag: '笔名 · 对外匿名',
    tone: 'neutral',
    tagIconName: 'sparkle',
  },
];

export function kindCopy(kind: SubmitKind): KindCopy {
  return KINDS.find((item) => item.value === kind) ?? KINDS[0];
}

/** submit.js:39 — 卡牌 keeps the historical UNO submission wording. */
export const DESIGN_CATEGORIES: readonly string[] = ['徽章', '贴纸', '卡牌', '表情包', '海报', '文创周边', '其他'];

/** submit.js:42 — matches lib/attachment/store.js MEDIA_CENTERS; 苏州分部 was removed 2026-10-27. */
export const MEDIA_CENTER_FALLBACK: readonly string[] = ['生命中心', '博爱中心', '综事中心', '主席团活动'];

/**
 * submit.js:51-52 — first-paint fallback only. The dictionary truth is the
 * server's, delivered through the `config` of /api/public/attachments.
 */
export const ARCHIVE_REQUIRED_FALLBACK: readonly string[] = ['活动预热', '活动总结'];
export const DEFAULT_ARCHIVE_FALLBACK = { center: '主席团活动', activity: '宣新工作组' } as const;

/** submit.js:225-226 — used when /api/public/writing-types fails or returns empty. */
export const ARTICLE_CATEGORY_FALLBACK: readonly string[] = [
  '小红帮推', '活动预热', '活动总结', '健康小蓝鲸', '今日节日',
  '心灵慢车', '南男女侣', '红会新闻', '南小红月报', '人道法言', '红会招新',
];

/** submit.js:56-58. The cap is this constant, not config.maxFilesPerSubmission. */
export const MAX_FILES = 12;
export const DRAFT_KEY = 'nju-rc-submit-draft-v2';
export const DRAFT_DEBOUNCE_MS = 800;

export const CONTENT_MAX_LENGTH = 4000;
export const CONTENT_MIN_LENGTH = 20;
export const PEN_NAME_MAX_LENGTH = 16;

export const STEP_LABELS: readonly string[] = ['选择类型', '填写内容', '附件与提交'];

/* ---- page head (submit.js:944-950) -------------------------------------- */

export const BACK_HREF = '/outreach';
export const BACK_LABEL = '返回宣传广场';
export const HEAD_LABEL = '宣传广场 · 投稿';
export const HEAD_BADGE = '人工审核';
export const HEAD_TITLE = '把你的记录与创作交给我们';
export const HEAD_PROSE =
  '文字稿件实名投稿、绑定劳务费；文创设计以笔名对外匿名展示。活动照片请前往影像库上传，那里支持按活动归档与批量整理。';

/* ---- step 1 (submit.js:634-641) ----------------------------------------- */

export const KIND_STEP_TITLE = '这次要投的是什么？';
export const KIND_GROUP_LABEL = '投稿类型';
export const KIND_NEXT_LABEL = '下一步 · 填写内容';

/* ---- step 2 (submit.js:644-715) ----------------------------------------- */

export const DESIGN_STEP_TITLE = '文创设计 · 填写内容';
export const DESIGN_STEP_INTRO =
  '作品以笔名对外匿名展示，不绑定实名与薪酬信息；源文件（PSD/AI/PDF/压缩包）在下一步上传，统一存到云盘「内容投稿 / 文创设计工作组」目录（与「文字稿件」并列），无需选择部门和活动。';
export const ARTICLE_STEP_TITLE = '文字稿件 · 填写内容';
export const ARTICLE_STEP_INTRO = '实名投稿：姓名与学号由统一身份认证自动绑定，提交后不可修改。';

export const IDENTITY_GROUP_LABEL = '实名信息（自动绑定）';
export const IDENTITY_NAME_LABEL = '姓名（实名，不可修改）';
export const IDENTITY_NAME_EMPTY = '（账号未绑定实名）';
export const IDENTITY_STUDENT_LABEL = '学号（自动回填）';
export const IDENTITY_STUDENT_EMPTY = '（账号缺少学号）';
export const IDENTITY_EMAIL_LABEL = '联系邮箱';
export const IDENTITY_EMAIL_EMPTY = '（账号未绑定邮箱）';
export const IDENTITY_INCOMPLETE_NOTICE =
  '当前账号缺少实名或学号信息，无法提交文字稿件。请联系管理员在身份库中补全后再来投稿；文创设计投稿不受影响。';

export const TITLE_LABEL = '稿件标题';
export const TITLE_PLACEHOLDER = '一句话说明这篇稿件是什么';
export const DESIGN_TITLE_LABEL = '文创名称';
export const DESIGN_TITLE_PLACEHOLDER = '例如：红十字急救徽章·二代';
export const DESIGN_CATEGORY_LABEL = '文创类别';
export const DESIGN_CATEGORY_HINT = '选择最接近的类别；卡牌类沿用历史 UNO 卡牌投稿口径。';
export const ARTICLE_CATEGORY_LABEL = '推文栏目';
export const ARTICLE_CATEGORY_PLACEHOLDER = '（选择推文栏目）';
export const ARTICLE_CATEGORY_HINT = '决定进入哪一组对接人/审核人；不确定时选「红会新闻」。';
export const ARTICLE_CHIP_GROUP_LABEL = '推文栏目快选';
export const CONTENT_LABEL = '正文';
export const CONTENT_PLACEHOLDER = '请直接粘贴正文全文，编辑会保留段落结构进入审核。';
export const CONTENT_HINT = '最多 4000 字。';
export const DESIGN_CONTENT_LABEL = '作品简介';
export const DESIGN_CONTENT_PLACEHOLDER = '设计理念、使用场景、希望传达的信息。';
export const DESIGN_CONTENT_HINT = '最多 4000 字，至少 20 字。';
export const CONTENT_COUNTER_NOTE = '正文会原样进入审核队列';
export const DESIGN_COUNTER_NOTE = '简介会原样进入审核队列';

export const CENTER_LABEL = '所属部门';
export const CENTER_PLACEHOLDER = '（选择所属部门）';
export const CENTER_HINT = '决定作品在云盘的归档目录（/<部门>/<活动名>/）。';
export const ACTIVITY_LABEL = '所属活动';
export const ACTIVITY_PLACEHOLDER_NO_CENTER = '（请先选择所属部门）';
export const ACTIVITY_PLACEHOLDER = '（选择所属活动）';
export const ACTIVITY_PLACEHOLDER_EMPTY = '（该部门暂无可投稿的活动）';
export const ACTIVITY_HINT = '只能从活动项目表中该部门已登记的活动里选择，不支持手动输入。';
export const ACTIVITY_LOAD_FAILED_TITLE = '活动列表未加载';
export const ACTIVITY_LOAD_FAILED_BODY = '为保持归档目录与活动项目表一致，活动只能从下拉中选择。请刷新页面后重试。';

export const ARCHIVE_READONLY_LABEL = '归档位置（自动）';
export const ARCHIVE_READONLY_HINT =
  '该栏目不属于某一场具体活动，稿件与附件统一归档到这里。需要按活动归档时，请把栏目改成「活动预热」或「活动总结」。';

export const BACK_LABEL_STEP = '上一步';
export const CONTENT_NEXT_LABEL = '下一步 · 附件与提交';

export const ERR_TITLE = '请填写标题';
export const ERR_DESIGN_TITLE = '请填写文创名称';
export const ERR_DESIGN_CATEGORY = '请选择文创类别';
export const ERR_ARTICLE_CATEGORY = '请选择推文栏目';
export const ERR_CENTER = '请选择所属部门';
export const ERR_ACTIVITY = '请选择所属活动';
export const ERR_CONTENT = '正文至少 20 个字，便于审核判断';
export const ERR_DESIGN_CONTENT = '作品简介至少 20 个字';
export const ERR_PEN_NAME = '请填写展示笔名';

/* ---- step 3 (submit.js:718-780) ----------------------------------------- */

export const ATTACH_STEP_TITLE = '附件';
export const DESIGN_SOURCE_STEP_TITLE = '原始源文件';
export const ATTACH_STEP_INTRO =
  '先上传、后提交：附件在本页就完成了存储，提交投稿时一并绑定。刷新页面不会丢失已上传的文件。';
export const DESIGN_SOURCE_STEP_INTRO =
  '上传设计源文件（PSD/AI/PDF/图片/压缩包），统一归档到云盘「内容投稿 / 文创设计工作组」。先上传、后提交：文件在本页就完成了存储，提交时一并绑定。';
export const STORAGE_OFF_NOTICE =
  '文件直传暂未开放，请把作品链接（校内网盘、相册分享）写在正文中；链接与直接上传的审核时效一致。';

export const DROPZONE_TITLE = '点击选择文件，或把文件拖到这里';
export const DROPZONE_FALLBACK_HINT = '图片/视频/PDF/压缩包';

export const FILE_PENDING_SUB = '尚未上传（刷新页面找回了这个空槽位）';
export const FILE_UPLOADED_SUFFIX = '已上传';
export const FILE_UPLOADING_SUFFIX = '上传中';
export const FILE_ERROR_FALLBACK = '上传失败';
export const FILE_RETRY_LABEL = '重试上传';
export const FILE_REMOVE_LABEL = '移除';
export const FILE_DELETE_LABEL = '删除附件';
export const FILE_GONE_ERROR = '本地文件已不可用，请重新添加。';
export const FILE_UPLOAD_FALLBACK_ERROR = '上传失败，请重试。';

export const PEN_NAME_LABEL = '展示笔名';
export const PEN_NAME_PLACEHOLDER = '对外展示使用的笔名（不出现真实姓名）';
export const PEN_NAME_HINT = '首次填写即绑定，绑定后不可更改。';
export const DESIGN_SIGNATURE_TITLE = '署名（笔名 · 对外匿名）';
export const DESIGN_SIGNATURE_INTRO =
  '作品公开展示时只出现这个笔名；平台不会在展示页出现你的实名、学号或联系方式。';
export const CONSENT_TITLE = '授权确认';
export const ARTICLE_IDENTITY_TITLE = '实名信息与联系方式';
export const ARTICLE_IDENTITY_INTRO =
  '实名信息由统一身份认证绑定，不可修改；联系方式仅用于审核沟通与劳务费结算，不会公开展示。';
export const ARTICLE_IDENTITY_GROUP_LABEL = '实名信息与联系方式（自动绑定）';
export const IDENTITY_SHORT_NAME = '姓名';
export const IDENTITY_SHORT_STUDENT = '学号';
export const IDENTITY_DASH = '—';
export const ARTICLE_IDENTITY_FOOTNOTE = '三项均由统一身份认证绑定，不可在此修改；如需变更请联系管理员。';

export const ORIGINAL_CONFIRM_LABEL = '内容为本人原创，或已获得原作者授权';
export const ORIGINAL_CONFIRM_DESC = '若使用了他人的文字、照片、插画或音乐，请在正文中注明来源并确认已获得授权。';
export const PORTRAIT_CONFIRM_LABEL = '内容中出现的人物已知情并同意公开（如适用）';
export const PORTRAIT_CONFIRM_DESC = '涉及可识别人物的照片或视频，需要事先取得被拍摄者同意。';
export const USE_CONSENT_LABEL = '同意由红十字会在校内宣传渠道中使用本内容';
export const USE_CONSENT_DESC =
  '使用范围包括平台页面、校内邮件、公众号与 QQ 群公告。所有内容都会先经过人工审核；不通过或退回修改时会告知原因。';
export const DESIGN_CONSENT_LABEL = '同意作品以笔名对外匿名展示';
export const DESIGN_CONSENT_DESC = '文创作品不绑定实名与薪酬信息；展示、获奖或后续制作对接时均以笔名沟通。';

export const DOCK_TITLE_EMPTY = '（标题待填）';
export const DOCK_NO_ATTACHMENT = '无附件';
export const SUBMIT_LABEL = '提交投稿';
export const SUBMIT_UPLOADING_TITLE = '附件上传完成后即可提交';

/* ---- submit warnings (submit.js:784-916) -------------------------------- */

export const WARN_ARCHIVE_FIRST_TITLE = '请先选择所属部门与活动';
export const WARN_ARCHIVE_FIRST_BODY =
  '选择「活动预热」或「活动总结」时，附件按「/<部门>/<活动名>/」归档，请回到上一步补全后再上传。';
export const WARN_FILE_CAP_TITLE = '附件数量已达上限';
export const WARN_FILE_SKIPPED_TITLE = '已跳过一个文件';
export const WARN_DELETE_FAILED_TITLE = '附件暂未删除';
export const WARN_ARCHIVE_MISSING_TITLE = '还缺少归档信息';
export const WARN_ARCHIVE_MISSING_BODY =
  '选择「活动预热」或「活动总结」时，附件与稿件按「/<部门>/<活动名>/」归档，请补全后再提交。';
export const WARN_EMAIL_TITLE = '账号未绑定联系邮箱';
export const WARN_EMAIL_BODY = '联系邮箱由账号自动绑定，当前账号缺少邮箱。请先联系管理员补全后再投稿。';
export const WARN_CONSENT_TITLE = '还需要两项确认';
export const WARN_CONSENT_BODY = '请确认原创/授权声明与展示或使用范围。';
export const WARN_IDENTITY_TITLE = '账号实名信息不完整';
export const WARN_IDENTITY_BODY = '缺少姓名或学号，无法提交实名稿件。请先联系管理员补全身份信息。';
export const WARN_UPLOADING_TITLE = '附件还在上传';
export const WARN_UPLOADING_BODY = '请等附件全部完成后再提交。';
export const WARN_FAILED_FILES_TITLE = '有附件未上传成功';
export const WARN_FAILED_FILES_BODY = '请移除失败的附件或点击重试，再提交投稿。';
export const WARN_TOO_MANY_TITLE = '附件数量超过上限';
export const SUBMIT_REJECTED_TITLE = '投稿未提交';
export const SUBMIT_ERROR_TITLE = '投稿未提交';
export const OFFLINE_TITLE = '网络连接中断';
export const ERROR_BODY_FALLBACK = '请稍后重试，或联系平台管理员。';

/**
 * The frozen uncertain criterion is `!status || status >= 500`: the write may
 * already have landed, so neither「已提交」nor「未提交」may be asserted.
 */
export const SUBMIT_UNCERTAIN_TITLE = '投稿结果待核对';
export const SUBMIT_UNCERTAIN_BODY =
  '没有收到平台的明确答复，这次投稿可能已经写入。请到会员中心的投稿记录里核对，不要重复提交。';

/* ---- receipt (submit.js:889-907) ---------------------------------------- */

export const RECEIPT_TITLE_ARTICLE = '投稿已进入人工审核队列';
export const RECEIPT_TITLE_DESIGN = '文创作品已进入人工审核队列';
export const RECEIPT_ID = '投稿编号';
export const RECEIPT_TITLE = '标题';
export const RECEIPT_DESIGN_TITLE = '文创名称';
export const RECEIPT_STATUS = '当前状态';
export const RECEIPT_ATTACHMENTS = '附件';
export const RECEIPT_ARCHIVE = '归档目录';
export const RECEIPT_SIGNATURE = '署名';
export const RECEIPT_PEN_NAME = '展示笔名';
export const RECEIPT_SUBMITTED_AT = '提交时间';
export const RECEIPT_NO_ATTACHMENT = '无';
export const RECEIPT_REAL_NAME_SIGNATURE = '实名署名';
export const RECEIPT_ARCHIVE_UNCLASSIFIED = '未归类';
export const RECEIPT_ARCHIVE_UNNAMED = '未命名活动';
export const DESIGN_WORKGROUP_DIR_FALLBACK = '/内容投稿/文创设计工作组';
export const COPY_ID_LABEL = '复制投稿编号';
export const RECEIPT_CONTACT_DESIGN = '审核结果会以笔名与你沟通。';
export const RECEIPT_CONTACT_ARTICLE = '审核结果会发送到你的联系邮箱。';
export const RECEIPT_NEXT_DESIGN =
  '审核通过后作品将以笔名进入展示排期；需要对接美编或补充作品标题时，运营会通过平台联系你。';
export const RECEIPT_NEXT_ARTICLE =
  '审核通过的内容会进入排期，由运营同学确认后再对外发布；被退回修改时你会收到具体意见。';
export const AGAIN_LABEL = '再投一篇';
export const HOME_LABEL = '返回首页';
export const HOME_HREF = '/';
export const SUBMIT_SUCCESS_TITLE = '投稿已提交';

export const COPY_DONE_TITLE = '已复制到剪贴板';
export const COPY_FAILED_TITLE = '无法访问剪贴板';
export const COPY_FAILED_BODY = '请手动选择文本后复制。';

/* ---- draft + login panel ------------------------------------------------ */

export const DRAFT_RESTORED_TITLE = '已恢复上次编辑的草稿';
export const DRAFT_RESTORED_BODY = '内容保存在本机浏览器，提交成功后自动清除。';
export const LOGIN_WHAT = '投稿';
export const LOGIN_HINT = '投稿的审核结论会回到你的账号，不必再翻邮箱。';
export const LOADING_LABEL = '正在加载投稿工作台';

/* ---- composed strings (the interpolated ones, still verbatim) ------------ */

/** submit.js:393 — the hint text is the shared matrix's, the cap is this page's. */
export function dropzoneHint(allowed: string): string {
  return `${allowed}，最多 ${MAX_FILES} 个`;
}

export const WARN_FILE_CAP_BODY = `每篇投稿最多 ${MAX_FILES} 个附件。`;

export function skippedTypeBody(filename: string, accepted: string): string {
  return `${filename}：暂不支持该类型，支持 ${accepted}。`;
}

export function skippedSizeBody(filename: string, label: string): string {
  return `${filename}：超过上限（${label}）。`;
}

/** submit.js:328 — replaces the default hint once the account has a bound pen name. */
export function penNameBoundHint(penName: string): string {
  return `已绑定为「${penName}」，绑定后不可更改。`;
}

/** submit.js:313 — the dropdown stays disabled; free text is never offered. */
export function activityFailedHint(message: string): string {
  return `活动列表加载失败，请刷新页面重试（${message || '网络异常'}）。`;
}

export function contentCounter(length: number): string {
  return `${length} / ${CONTENT_MAX_LENGTH}`;
}

export function archiveReadonlyValue(center: string, activity: string): string {
  return `${center} / ${activity}`;
}