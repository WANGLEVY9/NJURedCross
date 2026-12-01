/**
 * 只读请求失败时绝不能提示「写入结果可能需要核对」：
 * 一次 GET 没有产生任何写入，这句话会让用户以为自己的提交丢了。
 */
function isReadRequest(method) {
  const value = typeof method === 'string' ? method.toUpperCase() : '';
  return value === 'GET' || value === 'HEAD';
}

/** Separate application rejection from upstream and internal failures. */
export function apiFailure(error, options = {}) {
  const readOnly = isReadRequest(options.method);

  if (error?.code === 'ERR_CANCELED') {
    return {
      status: 503,
      payload: {
        ok: false,
        code: 'external_request_cancelled',
        message: readOnly
          ? '外部服务请求已取消，请稍后重试。'
          : '外部服务请求已取消；写入结果可能需要核对。',
        seaTableStatus: null,
      },
    };
  }

  const applicationStatus = Number.isInteger(error?.statusCode)
    && error.statusCode >= 400
    && error.statusCode <= 599
    ? error.statusCode
    : null;

  const upstreamStatus = Number.isInteger(error?.response?.status)
    && error.response.status >= 400
    && error.response.status <= 599
    ? error.response.status
    : null;

  const upstreamAuth = applicationStatus === null
    && [401, 403].includes(upstreamStatus);

  const status = upstreamAuth
    ? 503
    : applicationStatus ?? (upstreamStatus === null ? 500 : 502);

  let code = null;
  if (upstreamAuth) {
    code = 'seatable_auth_failed';
  } else if (
    applicationStatus !== null
    && typeof error?.code === 'string'
    && /^[a-z][a-z0-9_]{0,79}$/.test(error.code)
  ) {
    code = error.code;
  }

  let message;

  /**
   * 有些 5xx 的原因本身是可行动的信息，不能被统一兜底吞掉：
   * 预算到期、请求排队超限都属于「再点一次可能重复写入」的场景，
   * 用户必须看到「已执行的写入可能需要核对」而不是「服务暂时不可用」。
   *
   * 文案按 code 查表，绝不回显 error.message —— 这些 code 的 message 里
   * 可能被塞进上游响应文本，回显就等于把内部细节暴露给浏览器。
   * 只读请求不适用写入语义（GET 没有写入可核对）。
   */
  const actionMessage = readOnly ? '' : {
    external_request_timeout: '操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。',
    external_request_cancelled: '请求已取消；已执行的写入可能需要核对。',
    request_queue_full: '当前访问较多，本次请求没有开始处理，请稍后重试。',
    // 写锁在进入业务前就被拒绝，这次请求一定没有落库，可以放心重试。
    write_lock_busy: '其他写入正在进行，本次请求没有开始处理，请稍后重试。',
    write_lock_timeout: '等待其他写入完成超时，本次请求没有开始处理，请稍后重试。',
  }[error?.code] || '';

  if (upstreamAuth) {
    message = '数据服务连接暂时不可用，请稍后重试或联系管理员。';
  } else if (upstreamStatus !== null) {
    message = readOnly
      ? '数据服务请求失败，请稍后重试。'
      : '数据服务请求失败；写入结果可能需要核对。';
  } else if (actionMessage) {
    message = actionMessage;
  } else if (
    applicationStatus !== null
    && applicationStatus < 500
    && typeof error?.message === 'string'
    && error.message
  ) {
    message = error.message;
  } else {
    message = readOnly
      ? '服务暂时不可用，请稍后重试。'
      : '服务暂时不可用；若请求涉及写入，请保留记录并核对处理结果。';
  }

  const retryAfterSeconds = Number.isInteger(error?.retryAfterSeconds) && error.retryAfterSeconds > 0
    ? error.retryAfterSeconds
    : null;
  const required = applicationStatus === 403
    ? Object.fromEntries(['requiredScope', 'requiredRole'].filter(key =>
      typeof error[key] === 'string' && /^[a-z][a-z0-9_]{0,79}$/.test(error[key]),
    ).map(key => [key, error[key]]))
    : {};

  return {
    status,
    payload: {
      ok: false,
      code,
      message,
      seaTableStatus: upstreamStatus,
      ...required,
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    },
  };
}
