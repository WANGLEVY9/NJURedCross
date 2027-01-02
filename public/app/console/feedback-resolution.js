/** Only a successful delivery receipt confirms that a message was sent. */
export function feedbackMailLabel(status) {
  if (status === '已发送') return '解决方案已发送给反馈人';
  if (status === '发送失败') return '处理结果邮件未送达';
  if (status === '待发送') return '处理结果邮件待发送';
  return '处理结果邮件状态待核实';
}

export function resolutionOf({ item }) {
  return {
    version: item.version,
    resolved: item.resolved,
    status: item.status,
    resolvedBy: item.resolvedBy || '',
    resolvedAt: item.resolvedAt || '',
    solution: item.solution || '',
    resolutionMailStatus: item.resolutionMailStatus || '',
  };
}

/** Preserve only writes confirmed after this list read started. The next fresh read wins. */
export function feedbackItems({ items = [], since }, edits) {
  return items.map(item => {
    const edit = edits.get(item.id);
    return edit && edit.revision > since ? { ...item, ...edit.patch } : item;
  });
}
