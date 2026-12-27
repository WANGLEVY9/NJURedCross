import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** One page per request with a bounded lifetime. Killing the child also ends its OCR threads. */
export function processLocalAnalysis(input) {
  return new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(new URL('./analysis-child.js', import.meta.url)), [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
      execArgv: ['--max-old-space-size=384'], windowsHide: true,
    });
    const failure = message => Object.assign(new Error(message), { statusCode: 503, code: 'reimbursement_analysis_failed' });
    let cleanupTimer;
    let replied = false;
    let stopped = false;
    function finish() {
      stopped = true;
      clearTimeout(deadline);
      clearTimeout(cleanupTimer);
    }
    function stop() {
      if (stopped) return;
      finish();
      child.kill();
    }
    function onError() {
      if (!replied) reject(failure('本地识别进程无法启动，请人工核对。'));
      stop();
    }
    const deadline = setTimeout(() => {
      if (!replied) reject(failure('本页识别超过 45 秒，请使用更清晰的材料或人工核对。'));
      stop();
    }, 45000);
    child.once('message', payload => {
      if (stopped) return;
      // The child disconnects after replying. Let its OCR threads flush on exit,
      // without delaying the caller or extending the original 45-second limit.
      replied = true;
      cleanupTimer = setTimeout(stop, 2000);
      if (payload.ok) resolve(payload.result); else reject(failure(payload.message));
    });
    child.once('error', onError);
    child.once('exit', () => {
      finish();
      if (!replied) reject(failure('本地识别进程已停止，请重试或人工核对。'));
    });
    try { child.send(input); } catch { onError(); }
  });
}
