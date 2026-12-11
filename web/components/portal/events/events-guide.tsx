/**
 * Participation guide — port of portal/events-showcase.js:36-40. Static copy:
 * the four steps are the same whatever the list above them contains, so the
 * section is never hidden when data or media is missing.
 */
const STEPS: readonly (readonly [string, string])[] = [
  ['选择活动', '浏览感兴趣的活动'],
  ['提交报名', '填写并提交报名信息'],
  ['等待确认', '查看审核结果'],
  ['到场参与', '按时参加活动'],
];

export function EventsGuide() {
  return (
    <aside className="events-guide" aria-label="参与流程">
      <h2>参与流程</h2>
      <ol>
        {STEPS.map(([title, detail], index) => (
          <li key={title}>
            <b>{index + 1}</b>
            <div>
              <strong>{title}</strong>
              <span>{detail}</span>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}