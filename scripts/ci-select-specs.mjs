// Choose the browser specs a pull request actually needs.
//
// main 上的推送与每日全量仍跑全部用例；这里只用于给 PR 一个更快的反馈：按改动
// 路径挑出受影响的用例文件。规则刻意保守——只要碰到共享层、后端或改动面过大，
// 就返回空（调用方按"全量"处理），宁可多跑也不漏跑。
//
// Usage: node scripts/ci-select-specs.mjs < changed-files.txt
//        空输出 = 跑全量；否则输出 spec 文件相对路径（每行一个）。
const changed = (await new Promise((resolve) => {
  let text = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => { text += chunk; });
  process.stdin.on('end', () => resolve(text));
})).split('\n').map(line => line.trim()).filter(Boolean);

/** 这些路径影响整个前端或整个请求链路，任何改动都不做裁剪。 */
const BROAD = [
  /^server\.js$/,
  /^package(-lock)?\.json$/,
  /^lib\/http\//,
  /^lib\/cache\//,
  /^lib\/seatable/,
  /^public\/index\.html$/,
  /^public\/app\/boot\.js$/,
  /^public\/app\/main\.js$/,
  /^public\/app\/core\//,
  /^public\/app\/ui\//,
  /^public\/styles\//,
  /^tests\/helpers\//,
  /^playwright\.config/,
  /^\.github\/workflows\/ci\.yml$/,
  /^scripts\/(?:run-browser-shard|ci-quality-report|check-browser-contracts|check-web)\.mjs$/,
  // Next 兄弟应用（web/）的共享地基：配置、proxy（nonce CSP）、根布局、设计系统原语、
  // 共享 lib/样式与静态资源。任何一处改动都退回全量，宁可多跑也不漏跑。
  /^web\/package(-lock)?\.json$/,
  /^web\/components\.json$/,
  /^web\/(?:next|postcss|tailwind|eslint|tsconfig)/,
  /^web\/(?:src\/)?proxy\.ts$/,
  /^web\/(?:src\/)?app\/layout\.tsx$/,
  /^web\/(?:src\/)?app\/globals\.css$/,
  /^web\/(?:src\/)?app\/api\//,
  /^web\/(?:src\/)?(?:components\/ui|lib|styles|shared)\//,
  /^web\/(?:src\/)?app\/styles\//,
  /^web\/public\//,
  // packages/shared 被 web/ 依赖并转发原生 public/app 逻辑：改动同时影响两套前端。
  /^packages\/shared\//,
];

/** web/ 路由段 → 原生 spec 家族。兼容 app/ 与 src/app/、路由组 (portal) 等。 */
const webRoute = segments => new RegExp(`^web/(?:src/)?(?:app|components|features)/(?:.*/)?\\(?(${segments})\\)?(?:/|$)`);

const MAP = [
  [/^(public\/app\/portal\/pages\/materials|public\/app\/console\/pages\/materials|public\/app\/shared\/material|lib\/materials\/|lib\/reimbursements\/)/, /^(materials|reimbursement)/],
  [/^(public\/app\/console\/pages\/activity|public\/app\/shared\/activity|lib\/events\/)/, /^(activity|workflow|events|ordinary)/],
  [/^(public\/app\/portal\/pages\/(warmth|morning)|public\/app\/console\/pages\/community|lib\/community\/)/, /^(community|morning|warmth)/],
  [/^(public\/app\/portal\/pages\/(me|me-)|public\/app\/portal\/member)/, /^(me|member)/],
  [/^(public\/app\/portal\/blood|public\/app\/portal\/booking|public\/app\/portal\/pages\/blood)/, /^(blood|booking|calendar)/],
  [/^(lib\/identity\/|public\/app\/portal\/pages\/(login|register|change-password))/, /^(login|session|console-access|auth)/],
  [/^(public\/app\/portal\/pages\/outreach|public\/app\/console\/pages\/outreach|lib\/outreach\/)/, /^(outreach|showcase)/],
  [/^(public\/app\/portal\/pages\/events|public\/app\/portal\/activity-row|public\/app\/shared\/events)/, /^(events|activity)/],
  // strangler 迁移期间，web/ 的某个路由改动仍要跑它所迁移的原生路由家族：
  // 原生壳继续服务未迁移路由，两套实现共享同一批业务契约。
  [webRoute('materials?|reimbursements?'), /^(materials|reimbursement)/],
  [webRoute('events|activity|activities'), /^(activity|workflow|events|ordinary)/],
  [webRoute('community|warmth|morning'), /^(community|morning|warmth)/],
  [webRoute('me|member'), /^(me|member)/],
  [webRoute('blood|booking|calendar'), /^(blood|booking|calendar)/],
  [webRoute('login|register|change-password|reset-password|verify-email'), /^(login|session|console-access|auth)/],
  [webRoute('outreach|submit|showcase|photos'), /^(outreach|showcase)/],
  [webRoute('console|admin'), /^(admin|audit|console)/],
  [webRoute('audit|feedback'), /^(audit|feedback)/],
  [/^web\/(?:src\/)?app\/(?:\([^/]+\)\/)?page\.tsx$/, /^(home|plaza|experience)/],
];

const specs = new Set();
let broad = false;
for (const file of changed) {
  if (BROAD.some(pattern => pattern.test(file))) { broad = true; break; }
  for (const [source, target] of MAP) {
    if (source.test(file)) specs.add(target);
  }
}

// 改动面过大时不做裁剪：PR 之间的合并噪声会让映射不可靠。
if (!broad && (changed.length > 40 || specs.size === 0)) broad = true;

if (broad) process.stdout.write('');
else {
  const { readdir } = await import('node:fs/promises');
  const files = (await readdir(new URL('../tests/browser/', import.meta.url))).filter(name => name.endsWith('.spec.mjs'));
  const selected = files.filter(name => [...specs].some(pattern => pattern.test(name)));
  process.stdout.write(selected.map(name => `tests/browser/${name}`).join('\n'));
}
