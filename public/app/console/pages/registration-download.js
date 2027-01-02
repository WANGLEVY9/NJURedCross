import {requestBlob} from '../../core/api.js';
import {h} from '../../core/dom.js';
import {button} from '../../ui/primitives.js';
import {reportError} from '../../core/toast.js';
import {scheduledSession} from '../../shared/schedule-board-layout.js';
import {selectExportWeeks} from './schedule-export-weeks.js';
export function registrationDownloadButton(event, { canDownload = () => true, onBusy = () => {} } = {}) {
  let current = null;
  const label = '下载报名信息表';
  const control = button({
    label,
    onClick: () => {
      if (current) current.abort();
      else if (canDownload()) void download();
    },
  });
  const caption = control.querySelector('span');
  async function download() {
    const controller = new AbortController();
    current = controller;
    onBusy(true);
    try {
      const weeks = scheduledSession(event) ? await selectExportWeeks(event) : undefined;
      if (weeks === null || controller.signal.aborted || !control.isConnected) return;
      caption.textContent = '取消下载';
      const query = weeks ? '?weeks=' + encodeURIComponent(weeks.join(',')) : '';
      const { blob } = await requestBlob(
        `/api/volunteer/workflow/events/${encodeURIComponent(event._id)}/registration-export${query}`,
        { method: 'GET', signal: controller.signal },
      );
      if (controller.signal.aborted || !control.isConnected) return;
      const url = URL.createObjectURL(blob);
      const link = h('a', { href: url, download: `${event['活动名称']}-报名信息表.xlsx` });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      if (!controller.signal.aborted) reportError(error, '报名信息表下载失败');
    } finally {
      current = null;
      caption.textContent = label;
      onBusy(false);
    }
  }
  return control;
}
