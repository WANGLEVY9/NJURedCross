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
    external_request_failed: '外部服务连接失败；写入结果可能需要核对。',
    request_queue_full: '当前访问较多，本次请求没有开始处理，请稍后重试。',
    // 写锁在进入业务前就被拒绝，这次请求一定没有落库，可以放心重试。
    write_lock_busy: '其他写入正在进行，本次请求没有开始处理，请稍后重试。',
    write_lock_timeout: '等待其他写入完成超时，本次请求没有开始处理，请稍后重试。',
    /**
     * 报销存储：以下失败都发生在写业务表之前，这次提交没有任何记录落库，
     * 可以直接重试；继续用「服务暂时不可用」会把「材料没传上去」和
     * 「已经写了一半」混成一句，用户只能靠猜。
     */
    reimbursement_box_save_failed: '材料上传到云盘失败；本次提交没有写入记录，请稍后重试。',
    reimbursement_box_read_failed: '读取已存材料失败；本次提交没有写入记录，请稍后重试。',
    reimbursement_box_not_configured: '报销材料云盘尚未配置，暂时无法提交，请联系财务负责人。',
    reimbursement_material_needed: '材料尚未读取完成；本次提交没有写入记录，请稍后重试。',
    reimbursement_storage_unavailable: '报销存储暂时不可用；本次提交没有写入记录，请稍后重试。',
    reimbursement_state_corrupt: '报销记录校验未通过，本次提交没有写入记录，请联系财务负责人核对。',
    reimbursement_material_corrupt: '已存材料校验未通过，请先核对原始文件，必要时重新上传。',
    reimbursement_material_capacity: '本次读取的材料过多，请减少材料数量后重试。',
    reimbursement_chunk_save_failed: '报销记录写入失败；本次提交没有写入记录，请稍后重试。',
    reimbursement_chunk_corrupt: '报销记录写入校验未通过，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_journal_conflict: '报销记录正在被其他操作更新，本次提交没有写入记录，请稍后重试。',
    // 投影发生在事务落库之后，所以这几条绝不能再说「没有写入记录」——那是假话，
    // 会诱导用户重复提交。现在投影失败改为记入待重试、不冒泡给用户，文案只作兜底。
    reimbursement_projection_pending: '提交已记录，但财务展示表还没更新确认，下次写入会自动补上；如需立即核对请联系财务负责人。',
    reimbursement_projection_ambiguous: '财务展示表里存在重复行，平台未自动覆盖；提交已记录，请联系财务负责人核对。',
    reimbursement_fence_invalid: '报销写锁状态异常，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_commit_unconfirmed: '报销记录写入结果未能确认，请先核对「我的报销申请」再决定是否重试。',
    /**
     * 目录与基础设施：出问题的地方不在业务校验，用户改材料也没用，必须说清是
     * 哪一层坏了。写诊断时这几条一旦落到「服务暂时不可用」，就只能靠猜。
     */
    reimbursement_catalogue_unavailable: '活动目录读取失败；本次提交没有写入记录，请稍后重试。',
    reimbursement_catalogue_incomplete: '活动目录读取不完整；本次提交没有写入记录，请稍后重试。',
    reimbursement_processing_failed: '提交处理异常，结果待确认；请先核对「我的报销申请」再决定是否重试。',
    reimbursement_table_not_configured: '报销记录表尚未配置，暂时无法提交，请联系财务负责人。',
    reimbursement_base_mismatch: '报销记录表连接到了错误的表格，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_writes_disabled: '报销写入当前已关闭，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_query_unavailable: '读取报销记录失败；本次提交没有写入记录，请稍后重试。',
    reimbursement_query_incomplete: '读取报销记录不完整；本次提交没有写入记录，请稍后重试。',
    reimbursement_query_key_invalid: '报销记录查询条件异常，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_replay_capacity: '报销记录已超过可重放容量，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_commit_unknown: '报销记录写入结果未知，请先核对「我的报销申请」再决定是否重试。',
    reimbursement_box_repository_required: '报销材料云盘未指定存放目录，暂时无法提交，请联系财务负责人。',
    reimbursement_box_repository_mismatch: '报销材料云盘的目录与配置不一致，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_box_setup_directory_mismatch: '报销材料云盘目录不一致，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_box_directory_conflict: '报销材料云盘目录冲突，本次提交没有写入记录，请联系财务负责人。',
    reimbursement_box_invalid_directory: '报销材料云盘目录返回异常，本次提交没有写入记录，请稍后重试。',
    reimbursement_box_invalid_link: '报销材料云盘返回的链接异常，本次提交没有写入记录，请稍后重试。',
    reimbursement_box_invalid_response: '报销材料云盘响应异常，本次提交没有写入记录，请稍后重试。',
    reimbursement_box_invalid_server: '报销材料云盘地址异常，本次提交没有写入记录，请联系财务负责人。',
    paged_read_unavailable: '数据读取失败，本次操作没有执行，请稍后重试。',
    incomplete_operational_data: '数据读取不完整，本次操作没有执行，请稍后重试。',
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
