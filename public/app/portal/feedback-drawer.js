import { h } from '../core/dom.js';
import { request, getSessionState } from '../core/api.js';
import { reportError, notify } from '../core/toast.js';
import { button, field, notice, runWithLoading, segmented } from '../ui/primitives.js';
import { openDrawer } from '../ui/overlay.js';
import { ACTIVITY_CATEGORY_OPTIONS, ACTIVITY_FEEDBACK_FORMS, ACTIVITY_FEEDBACK_ANSWER_LIMIT } from '../shared/activity-taxonomy.js';

const CATEGORIES = ['活动', '物资', '内建', '宣传', '其他'];
const MAX_LENGTH = 200;

let activeDrawer = null;

export function openFeedbackDrawer({ category: initialCategory = '', activityId: initialActivityId = '', existingFeedback = null, onSaved = async () => {} } = {}) {
  if (activeDrawer) {
    activeDrawer.surface.querySelector('[data-feedback-category]')?.focus();
    return activeDrawer;
  }

  let category = existingFeedback?.category|| (CATEGORIES.includes(initialCategory) ? initialCategory : '');
  let activityCenter = '';
  let activityId = existingFeedback?.activityId || initialActivityId;
  let activities = [];
  let centerField = null;
  let activityField = null;
  let activityHost = null;
  let activityLoading = false;
  let activitiesLoaded = false;
  const session = getSessionState();
  const categoryError = h('p', {
    class: 'field__error',
    id: 'feedback-category-error',
    attrs: { role: 'alert', 'aria-live': 'polite' },
    hidden: true,
  });
  const activitySlot = h('div', { class: 'feedback-compose__activity', hidden: true });
  const categoryTabs = segmented({
    items: CATEGORIES.map((value) => ({ value, label: value })),
    value: category,
    ariaLabel: '问题分类',
    describedBy: 'feedback-category-error',
    role: 'radiogroup',
    onChange: (value) => {
      category = value;
      categoryTabs.setValue(value);
      categoryTabs.dataset.selected = value;
      categoryError.hidden = true;
      activitySlot.hidden = value !== '活动';
      renderTemplate();
      if (value === '活动') void ensureActivities();
    },
  });
  categoryTabs.dataset.selected = category;
  categoryTabs.setValue(category);
  activitySlot.hidden = category !== '活动';
  categoryTabs.querySelector('[role="radio"]')?.setAttribute('data-autofocus', 'true');

  const content = field({
    label: '反馈意见',
    name: 'feedback-content',
    value:existingFeedback?.content||'',
    multiline: true,
    rows: 6,
    required: true,
    placeholder: '请具体描述你遇到的问题或建议，最多 200 字',
  });
  const resultEmail = session.authenticated||existingFeedback
    ? null
    : field({
      label: '处理结果接收邮箱',
      name: 'feedback-result-email',
      type: 'email',
      required: true,
      autocomplete: 'email',
      inputmode: 'email',
      placeholder: 'name@smail.nju.edu.cn',
      hint: '管理员完成处理后，解决方案会发送到该邮箱。',
    });
  const counter = h('p', {
    class: 'feedback-compose__counter t-caption',
    attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  const formError = h('div', { aria: { live: 'polite' } });
  const charCount = () => Array.from(content.control.value || '').length;
  const syncCounter = () => {
    const count = charCount();
    counter.textContent = `${count} / ${MAX_LENGTH} 字`;
    counter.dataset.limit = count >= MAX_LENGTH ? 'reached' : '';
    content.setError(count > MAX_LENGTH ? `反馈意见不能超过 ${MAX_LENGTH} 字。` : '');
  };
  content.control.addEventListener('input', syncCounter);
  syncCounter();

  const plainFields = h('div', { class: 'stack-2' }, content, counter);
  const templateFields = h('div', { class: 'stack-3', hidden: true, 'aria-live': 'polite' });
  const drafts = new Map();
  let form = null;

  function renderTemplate() {
    const selected = activities.find(activity => activity.id === activityId);
    const template = category === '活动' && (existingFeedback ? existingFeedback.template : selected?.feedbackTemplate);
    const schema = Object.hasOwn(ACTIVITY_FEEDBACK_FORMS, template) ? ACTIVITY_FEEDBACK_FORMS[template] : null;
    plainFields.hidden = Boolean(schema);
    templateFields.hidden = !schema;
    if (!schema) { form = null; return; }
    const key = JSON.stringify([activityId, template]);
    if (form?.key === key) return;
    if (!drafts.has(key)) {
      const answers = existingFeedback?.answers || {};
      const controls = schema.fields.map(([name, label], index) => {
        const rating = name === 'rating';
        const node = field({
          label: template === 'ihl' ? (index + 1) + '. ' + label : label,
          name: 'activity-feedback-' + name,
          value: String(answers[name] ?? ''),
          required: template !== 'simple-rating' || rating,
          ...(rating
            ? { options: [{ value: '', label: '请选择评分' }, ...[1, 2, 3, 4, 5].map(value => ({ value: String(value), label: value + ' 星' }))] }
            : { multiline: true, rows: 3, hint: '最多 ' + ACTIVITY_FEEDBACK_ANSWER_LIMIT + ' 字' }),
        });
        node.control.addEventListener('input', () => node.setError(''));
        return [name, node];
      });
      drafts.set(key, { key, template, controls });
    }
    form = drafts.get(key);
    templateFields.replaceChildren(h('h3', { class: 't-h3', text: schema.label }), ...form.controls.map(([, node]) => node));
  }

  function structuredPayload() {
    const answers = {};
    for (const [name, node] of form.controls) {
      const value = node.control.value.trim();
      const error = !value && node.control.required ? '请填写此项。'
        : Array.from(value).length > ACTIVITY_FEEDBACK_ANSWER_LIMIT ? '此项回答超出字数限制。' : '';
      node.setError(error);
      if (error) { (node.querySelector('[role="combobox"]') || node.control).focus(); return null; }
      answers[name] = name === 'rating' ? Number(value) : value;
    }
    return { template: form.template, answers };
  }

  const focusSelect = (control) => control?.querySelector('[role="combobox"]')?.focus();
  const centerOf = (activity) => activity?.center || '未分类';

  function activityLabel(activity) {
    return [
      activity.name,
      activity.startAt ? String(activity.startAt).slice(0, 10) : '',
      activity.status || '',
    ].filter(Boolean).join(' · ');
  }

  function activityHintText() {
    const selected = activities.find((activity) => activity.id === activityId);
    if (activityCenter && !activities.some((activity) => centerOf(activity) === activityCenter)) {
      return '该中心当前没有可反馈的活动。';
    } else if (selected?.locations?.length) {
      return `服务地点：${selected.locations.join('、')}`;
    } else if (!activityCenter) {
      return '可不选中心，直接选择或搜索关联活动。';
    } else {
      return '反馈提交后会直接发送给该活动的负责人。';
    }
  }

  function renderActivityOptions({ focus = false } = {}) {
    const inCenter = activityCenter
      ? activities.filter((activity) => centerOf(activity) === activityCenter)
      : activities;
    if (activityId && !inCenter.some((activity) => activity.id === activityId)) activityId = '';
    const options = [
      {
        value: '',
        label: inCenter.length ? '请选择或搜索活动' : '该中心暂无活动',
        disabled: true,
      },
      ...inCenter.map((activity) => ({
        value: activity.id,
        label: activityLabel(activity),
        description: activity.locations?.length
          ? activity.locations.join(' / ')
          : [centerOf(activity), activity.location].filter(Boolean).join(' · '),
      })),
    ];
    activityField = field({
      label: '关联活动',
      name: 'feedback-activity',
      options,
      value: activityId,
      required: true,
      searchable: true,
      disabled: !inCenter.length,
      hint: activityHintText(),
      onInput: (event) => {
        activityId = event.target.value;
        activityField?.setError('');
        const hint = activityField?.querySelector('.field__hint');
        if (hint) hint.textContent = activityHintText();
        renderTemplate();
      },
    });
    activityHost.replaceChildren(activityField);
    renderTemplate();
    if (focus) requestAnimationFrame(() => focusSelect(activityField));
  }

  function renderActivityPicker() {
    const centerNames = [...new Set(activities.map(centerOf))];
    const centers = [
      ...ACTIVITY_CATEGORY_OPTIONS.filter((center) => centerNames.includes(center)),
      ...centerNames.filter((center) => center !== '未分类' && !ACTIVITY_CATEGORY_OPTIONS.includes(center)),
      ...(centerNames.includes('未分类') ? ['未分类'] : []),
    ];
    if (!centers.includes(activityCenter)) activityCenter = '';
    centerField = field({
      label: '中心分类（可选）',
      name: 'feedback-activity-center',
      options: [
        { value: '', label: '全部中心' },
        ...centers.map((center) => ({ value: center, label: center })),
      ],
      value: activityCenter,
      onInput: (event) => {
        activityCenter = event.target.value;
        activityId = '';
        renderActivityOptions({ focus: true });
      },
    });
    activityHost = h('div');
    activitySlot.replaceChildren(h('div', { class: 'feedback-compose__activity-fields' }, centerField, activityHost));
    renderActivityOptions();
  }

  async function ensureActivities() {
    if (activityLoading || activitiesLoaded) return;
    activityLoading = true;
    activitySlot.replaceChildren(notice('正在读取可反馈的活动…', { tone: 'neutral' }));
    try {
      const result = await request('/api/public/feedback/activities');
      activities = Array.isArray(result.activities) ? result.activities.filter((activity) => activity?.id) : [];
      if (!activities.length) {
        activitySlot.replaceChildren(notice('当前没有可供选择的活动。', { tone: 'warning' }));
        activitiesLoaded = true;
        return;
      }
      renderActivityPicker();
      activitiesLoaded = true;
    } catch (error) {
      activitySlot.replaceChildren(
        notice(error.message || '活动列表暂时无法读取。', { tone: 'error', title: '无法选择活动' }),
        button({ label: '重新读取活动', variant: 'secondary', size: 'sm', onClick: () => ensureActivities() }),
      );
    } finally {
      activityLoading = false;
    }
  }

  let drawer;
  const submit = button({
    label: '提交反馈',
    variant: 'primary',
    iconName: 'send',
    onClick: () => runWithLoading(submit, async () => {
      formError.replaceChildren();
      if (!category) {
        categoryError.hidden = false;
        categoryError.replaceChildren('请先选择问题分类。');
        categoryTabs.querySelector('[role="radio"]')?.focus();
        return;
      }
      if (!existingFeedback&&category === '活动' && (!activityId || !activityField)) {
        activityField?.setError('请选择反馈对应的活动。');
        focusSelect(activityField);
        if (!activityField) {
          formError.replaceChildren(notice('活动列表尚未加载完成，请稍后重试。', { tone: 'warning' }));
        }
        return;
      }
      const text = content.control.value.trim();
      const count = Array.from(text).length;
      if (!form && (!text || count > MAX_LENGTH)) {
        content.setError(!text ? '请填写反馈意见。' : '反馈意见不能超过 ' + MAX_LENGTH + ' 字。');
        content.control.focus();
        return;
      }
      const payload = form ? structuredPayload() : { content: text };
      if (!payload) return;
      if (resultEmail && !resultEmail.control.reportValidity()) {
        resultEmail.control.focus();
        return;
      }
      try {
        const result = await request(existingFeedback?`/api/public/feedback/mine/${encodeURIComponent(existingFeedback.id)}`:'/api/public/feedback', {
          method: existingFeedback?'PATCH':'POST',
          body: existingFeedback?{...payload,expectedVersion:existingFeedback.version}:{
            category,
            ...payload,
            ...(category === '活动' ? { activityId } : {}),
            ...(resultEmail ? { contactEmail: resultEmail.control.value } : {}),
          },
        });
        if (result.notification?.required && !result.notification.ok) {
          notify.warning('反馈已记录，但负责人邮件暂未送达', result.message, { duration: 7000 });
        } else {
          notify.success(existingFeedback?'反馈已更新':'反馈已提交', result.message, { duration: 5000 });
        }
        drawer.close();
        await onSaved(result.feedback);
      } catch (error) {
        formError.replaceChildren(notice(error.message || '反馈未提交，请稍后重试。', {
          tone: 'error',
          title: '提交未完成',
        }));
        reportError(error, '反馈未提交');
      }
    }),
  });

  drawer = openDrawer({
    eyebrow: '南京大学红十字会 · 问题反馈',
    title: existingFeedback?'修改活动反馈':'告诉我们哪里可以做得更好',
    description: '请选择问题所属分类；活动反馈可先按中心筛选，也可直接选择或搜索活动。',
    width: 560,
    body: [
      notice(
        session.authenticated
          ? '活动类反馈会直接发送给所选活动的负责人；管理员完成后，解决方案会发送到你在“会员中心 › 通知偏好”中设置的收信邮箱。'
          : '活动类反馈会直接发送给所选活动的负责人；管理员完成后，解决方案会发送到你填写的处理结果接收邮箱。请勿填写密码、身份证号等敏感信息。',
        { tone: 'info' },
      ),
      h('div', { class: 'feedback-compose' },
        h('div', { class: 'feedback-compose__field', data: { feedbackCategory: 'true' } },
          h('p', { class: 'field__label' }, h('span', { text: '问题分类' }), h('span', { class: 'field__req', text: '必选' })),
          categoryTabs,
          categoryError),
        activitySlot,
        plainFields,
        templateFields,
        ...(resultEmail ? [resultEmail] : []),
        formError),
    ],
    footer: [
      button({ label: '取消', variant: 'ghost', onClick: () => drawer.close() }),
      h('span', { class: 'spacer' }),
      submit,
    ],
    onClose: () => { activeDrawer = null; },
  });
  activeDrawer = drawer;
  if (existingFeedback) {
    for (const control of categoryTabs.querySelectorAll('button,input')) control.disabled = true;
    activitySlot.hidden = true;
    renderTemplate();
  } else if (category === '活动') void ensureActivities();
  return drawer;
}
