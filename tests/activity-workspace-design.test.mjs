import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async path => readFile(new URL(path, root), 'utf8');

test('activity management loads one scoped design baseline', async () => {
  const [html, css] = await Promise.all([
    read('public/index.html'),
    read('public/styles/activity-workspace-redesign.css'),
  ]);
  assert.match(html, /href="\/styles\/activity-workspace-redesign\.css"[^>]*data-surface="console"/);
  assert.match(css, /\.activity-v2 \{[\s\S]*--workspace-control-h/);
  assert.match(css, /--workspace-control-h: 40px/);
  assert.match(css, /font-size: var\(--fs-body\)/);
  assert.match(css, /font-family: var\(--font-sans\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /font-size:\s*10px/);
});

test('directory separates category surface, phase chip and selected outline', async () => {
  const [css, tokens, plaza] = await Promise.all([
    read('public/styles/activity-workspace-redesign.css'),
    read('public/styles/tokens.css'),
    read('public/styles/events-plaza.css'),
  ]);
  assert.match(css, /--activity-card-bg: color-mix\(in srgb, var\(--category-label-bg/);
  assert.match(css, /\.activity-v2-card:is\(\[aria-pressed=true\], \[aria-current=true\]\) \{[^}]*border-color: var\(--accent\)/s);
  assert.match(css, /\.activity-v2 \.activity-v2-badge \{[^}]*background: var\(--stage-fill\)/s);
  assert.match(css, /\.activity-v2-heading li\.is-current \{[^}]*background: var\(--stage-fill\)/s);
  assert.match(css, /@container activity-directory \(min-width: 22rem\)/);
  assert.match(tokens, /\.activity-v2-group,\.activity-v2-card/);
  for (const category of ['主席团专项', '博爱中心', '生命中心', '综事中心', '一加助残专项', '献血车专项', '排班专项']) {
    const escaped = category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const token = tokens.match(new RegExp(`\\[data-category='${escaped}'\\][^{]*\\{([^}]+)\\}`))?.[1];
    const plazaRule = plaza.match(new RegExp(`\\[data-category='${escaped}'\\][^{]*\\{([^}]+)\\}`))?.[1];
    assert.ok(token && plazaRule, `${category} should have a shared palette`);
    assert.equal(token.trim().toLowerCase(), plazaRule.trim().toLowerCase());
  }
});

test('desktop directory width is resizable by pointer, keyboard and persisted preference', async () => {
  const [page, css, module] = await Promise.all([
    read('public/app/console/pages/activity-workspace-page.js'),
    read('public/styles/activity-workspace-redesign.css'),
    read('public/app/console/activity-directory-width.js'),
  ]);
  assert.match(page, /bindActivityDirectoryWidth\(\{workspace,directory,handle:directoryResizer,desktop\}/);
  assert.match(page, /role:'separator'/);
  assert.match(page, /aria-orientation':'vertical'/);
  assert.match(page, /directoryWidth\?\.sync\(\)/);
  assert.match(css, /clamp\(260px, var\(--activity-directory-width, 300px\), 460px\)/);
  assert.match(css, /\.activity-v2-directory-resizer\[hidden\][\s\S]*display: none/);
  assert.match(module, /prefs\.set\(KEY, width\)/);
  assert.match(module, /ArrowLeft: -STEP, ArrowRight: STEP, Home: -Infinity, End: Infinity/);
  assert.match(module, /new ResizeObserver/);
});

test('final hours columns keep readable type, stable classes and aligned review controls', async () => {
  const [css, scoped, source] = await Promise.all([
    read('public/styles/activity-workspace.css'),
    read('public/styles/activity-workspace-redesign.css'),
    read('public/app/console/pages/activity-final-hours-workspace.js'),
  ]);
  assert.match(source, /const columnClass=key=>`activity-final-hours-col-\$\{key\}`/);
  assert.match(source, /statusIndicator\(approved\?'通过':'未通过'/);
  assert.match(source, /activity-final-hours-review__status/);
  assert.match(source, /activity-final-hours-review__actions/);
  assert.match(source, /--final-hours-table-width/);
  assert.match(css, /\.activity-final-hours-table>table\{[^}]*--final-hours-table-width/);
  assert.match(css, /\.activity-final-hours-table th,\.activity-final-hours-table td\{[^}]*font-size:var\(--fs-body\)/s);
  assert.match(css, /\.activity-final-hours-review\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.activity-final-hours-review__status\{[^}]*align-items:center/);
  assert.match(css, /\.activity-final-hours-review__status \.status/);
  assert.match(css, /\.activity-hours-person__name/);
  assert.match(css, /\.activity-final-hours-col-studentId/);
  assert.doesNotMatch(css, /\.activity-final-hours-table[^{]*\{[^}]*width:1%/);
  assert.doesNotMatch(scoped, /\.activity-v2 \.activity-final-hours-table/);
  assert.match(source, /activity-hours-progress__body/);
  assert.match(source, /role:'progressbar'/);
  assert.match(source, /data:\{tone:toneOf\(row\)\}/);
  assert.match(css, /\.activity-hours-progress__body\{[^}]*max-height/);
  assert.match(css, /\.activity-hours-progress__row\{[^}]*grid-template-columns/);
  assert.match(css, /\.activity-final-hours-table\{[^}]*max-height/);
  assert.match(css, /\.activity-final-hours-table\{[^}]*overflow:auto/);
  assert.match(css, /\.activity-final-hours-table>table thead th\{[^}]*position:sticky/);
  assert.match(css, /\.activity-registration-table\.activity-final-hours-table\{[^}]*overflow:auto/);
});

test('workspace marks one primary action and separates destructive menu actions', async () => {
  const [draft, page, leave] = await Promise.all([
    read('public/app/console/pages/activity-draft-workspace.js'),
    read('public/app/console/pages/activity-workspace-page.js'),
    read('public/app/console/pages/activity-leave-review.js'),
  ]);
  assert.match(draft, /button\(\{label:'预览并提交',variant:'primary'/);
  assert.match(page, /label:'删除活动',data:\{danger:'true'\}/);
  assert.match(page, /label:'取消活动',data:\{danger:'true'\}/);
  assert.match(leave, /button\(\{label:'批量请假审批',size:'sm',iconName:'checkCheck'/);
});

test('activity directory uses explicit list semantics and category metadata', async () => {
  const source = await read('public/app/console/pages/activity-workspace-page.js');
  assert.match(source, /activity-v2 activity-workspace-redesign/);
  assert.match(source, /value:'active',label:'未结束'/);
  assert.match(source, /ariaLabel:'活动阶段筛选'/);
  assert.match(source, /class:'activity-v2-stage-filter'/);
  assert.match(source, /class:'activity-v2-group',data:\{category:name\},'aria-labelledby':headingId/);
  assert.match(source, /h\('ul',\{role:'list','aria-labelledby':headingId\},\.\.\.cards\)/);
  assert.match(source, /data:\{category:'献血车专项',region:'nanjing'\}/);
  assert.match(source, /aria:\{pressed:String\(selectedCard\)\}/);
});

test('phone layout uses one column, 44px-safe controls and a scrollable action row', async () => {
  const css = await read('public/styles/activity-workspace-redesign.css');
  assert.match(css, /@media \(max-width: 960px\)/);
  assert.match(css, /\.activity-v2 \.activity-draft-toolbar \{[^}]*overflow-x: auto/s);
  assert.match(css, /\.activity-v2 \.activity-draft-grid,[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /overscroll-behavior-x: contain/);
});

test('people pickers use compact searchable multi-select menus', async () => {
  const [source, menu] = await Promise.all([
    read('public/app/console/pages/activity-project-people.js'),
    read('public/app/console/pages/activity-multi-select.js'),
  ]);
  const css = await read('public/styles/activity-workspace-redesign.css');
  assert.match(source, /activityMultiSelect/);
  assert.match(menu, /role:'combobox'/);
  assert.match(menu, /type:'checkbox'/);
  assert.match(menu, /activity-multi-select__search/);
  assert.match(css, /\.activity-multi-select__popup/);
  assert.match(css, /\.activity-people-pair \{[^}]*grid-template-columns: repeat\(2/s);
});

test('position rows become labelled cards across desktop and phone', async () => {
  const [source, css] = await Promise.all([
    read('public/app/console/pages/activity-draft-workspace.js'),
    read('public/styles/activity-workspace-redesign.css'),
  ]);
  assert.match(source, /const headings=\['岗位与人数','日期与时间','地点与工作','时长（小时）','操作'\]/);
  assert.match(source, /class:'activity-position-card'/);
  assert.match(source, /data:\{label\}/);
  assert.match(css, /\.activity-position-card__body \{[^}]*grid-template-columns: repeat\(2/s);
  assert.match(css, /\.activity-position-card__body \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /activity-position-cell\[data-label\]::before/);
});

test('activity information drawer uses a compact scoped stylesheet and real names', async () => {
 const [view, css, api, html] = await Promise.all([
  read('public/app/console/pages/legacy-activity-workspace.js'),
  read('public/styles/activity-information-view.css'),
  read('lib/events/workflow-api.js'),
  read('public/index.html'),
 ]);
 assert.match(view, /activity-info-summary/);
 assert.match(view, /displayNames/);
 assert.match(css, /\.activity-info-facts \{[^}]*grid-template-columns: repeat\(3/s);
 assert.match(api, /activityDisplayNames/);
 assert.match(html, /\/styles\/activity-information-view\.css/);
});
