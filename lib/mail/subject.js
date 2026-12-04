/**
 * 统一邮件主题：`<通知名称>-<概要>`（例如「活动报名-献血周献血车报名成功」）。
 *
 * 约定：
 * 1. 通知名称是名词短语（活动报名 / 志愿时长 / 报销审核 / 待办汇总…），
 *    概要写清这一封具体说了什么，两段之间用半角连字符分隔。
 * 2. 不再加「南大红会｜」式前缀——发件人名称已经在收件箱里展示，
 *    重复的品牌前缀只会挤占概要的位置。
 * 3. 不使用口语化整句（「…了」「…吧」「你有一条…」），收件人扫一眼就知道
 *    这是哪类通知、讲的是哪件事。
 *
 * 投递记录表的主题列按 120 字截断，这里直接收敛到同一长度，
 * 避免「表里存的」与「实际发出的」在核对时不一致。
 */
const SUBJECT_LIMIT = 120;

const flat = (value) => String(value ?? '')
  .replace(/[\r\n\t]+/g, ' ')
  .replace(/[\s\u3000]+/g, ' ')
  .trim();

export function mailSubject(topic, detail = '') {
  const head = flat(topic);
  if (!head) throw new Error('邮件主题缺少通知名称');
  const tail = flat(detail);
  const subject = tail ? `${head}-${tail}` : head;
  return subject.length > SUBJECT_LIMIT ? subject.slice(0, SUBJECT_LIMIT) : subject;
}
