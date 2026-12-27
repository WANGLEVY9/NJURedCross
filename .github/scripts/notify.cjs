/** Trusted default-branch code; never executes the tested branch or reads its artifacts. */
const HANDLE = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
module.exports = async function notify({ github, context, core, collaborators, issueNumber }) {
  const run = context.payload.workflow_run;
  const repo = context.repo;
  const issue = Number(issueNumber);
  const configured = [...new Set(String(collaborators || '').split(',').map(s => s.trim()).filter(Boolean))];
  if (!Number.isSafeInteger(issue) || issue <= 0 || !configured.length || configured.some(h => !HANDLE.test(h))) {
    throw new Error('CI notification issue and collaborator list must be configured');
  }
  // main 的验证运行自带 deploy / production-smoke job，故以 main 完成为「main/部署」
  // 广播的单一来源；分支 / PR 验证只通知触发该运行的作者，避免贡献者每次推送邮件打扰全员。
  // Fork 的 PR 来源分支也可能叫 main，不能只靠分支名判断是否广播。
  const isMain = run.head_branch === 'main' && ['push', 'schedule', 'workflow_dispatch'].includes(run.event);
  const actor = run.actor && run.actor.login;
  const handles = isMain ? configured : [actor].filter(h => h && HANDLE.test(h));
  if (!handles.length) {
    core.warning('No valid notification audience for this run; skipping distribution');
    return;
  }
  const marker = `<!-- ci-run:${run.id}:${run.run_attempt} -->`;
  // 分支 / PR 的结果评论落到对应 PR 上（只触达 PR 作者/参与者），不进共享状态 issue：
  // 状态 issue 的作者会自动订阅每条评论，若分支通知也发在那里会持续邮件打扰作者。
  let target = issue;
  if (!isMain) {
    const pulls = await github.paginate(github.rest.pulls.list, { ...repo, state: 'open', per_page: 100 });
    // Fork 运行可能没有关联的 PR 编号。此时按来源仓库、分支、提交共同匹配。
    // 同名分支、已经前移的提交或多个可能目标都不能作为通知的猜测依据。
    const linked = new Set((run.pull_requests || []).map(pr => pr.number));
    const sourceId = run.head_repository?.id;
    const matches = pulls.filter(pr => {
      if (!pr.head || pr.head.ref !== run.head_branch || pr.head.sha !== run.head_sha) return false;
      if (linked.size) return linked.has(pr.number);
      // 不把旧运行重放到同一提交后来新开的 PR。
      return sourceId && pr.head.repo?.id === sourceId && Date.parse(pr.created_at) <= Date.parse(run.created_at);
    });
    if (matches.length !== 1) {
      core.info('No unique open PR for this run; skipping distribution');
      return;
    }
    target = matches[0].number;
  }
  const comments = await github.paginate(github.rest.issues.listComments, { ...repo, issue_number: target, per_page: 100 });
  if (comments.some(c => c.user?.login === 'github-actions[bot]' && c.body.includes(marker))) {
    core.info('This run attempt was already distributed');
    return;
  }
  const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...repo, run_id: run.id, attempt_number: run.run_attempt, per_page: 100,
  });
  // Escape metadata supplied by branch authors to prevent fake mentions or Markdown links.
  const escape = s => String(s || '').replace(/[^\p{L}\p{N} _.,()/:-]/gu, '');
  const body = [marker,
    `### CI/CD：${escape(run.conclusion)}`,
    `提交：\`${run.head_sha.slice(0, 12)}\` · 分支：${escape(run.head_branch)} · 第 ${run.run_attempt} 次运行`,
    `[查看完整检查及部署结果](${run.html_url})`, '',
    '| 阶段 | 结果 |', '| --- | --- |',
    ...jobs.map(j => `| ${escape(j.name)} | ${escape(j.conclusion || j.status)} |`), '',
    '失败时请查看对应阶段日志；浏览器报告和部署回执位于运行页面的 Artifacts。测试失败不会进入生产部署。', '',
    isMain ? '' : '（分支 / PR 验证通知：仅推送给提交作者，不打扰其他协作人。）', '',
    handles.map(h => `@${h}`).join(' '),
  ].join('\n');
  await github.rest.issues.createComment({ ...repo, issue_number: target, body });
};
