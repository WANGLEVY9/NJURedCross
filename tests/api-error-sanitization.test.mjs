import test from 'node:test';
import assert from 'node:assert/strict';
import { apiFailure } from '../lib/http/errors.js';

const secret = 'synthetic-private-token';

function assertSanitized(result) {
  assert.equal(JSON.stringify(result).includes(secret), false);
}

test('unexpected exceptions hide messages, codes and causes', () => {
  const error = Object.assign(new Error(`/private/${secret}`), {
    code: secret,
    cause: new Error(secret),
  });

  const result = apiFailure(error);

  assert.equal(result.status, 500);
  assert.equal(result.payload.code, null);
  assertSanitized(result);
});

test('explicit server failures retain safe codes but hide details', () => {
  for (const statusCode of [500, 502, 503]) {
    const result = apiFailure({
      statusCode,
      code: 'storage_unavailable',
      message: secret,
    });

    assert.equal(result.status, statusCode);
    assert.equal(result.payload.code, 'storage_unavailable');
    assertSanitized(result);
  }
});

test('explicit client errors retain business messages and statuses', () => {
  for (const statusCode of [400, 401, 403, 404, 409, 413, 429]) {
    const result = apiFailure({
      statusCode,
      code: 'invalid_request',
      message: '请检查提交参数。',
    });

    assert.equal(result.status, statusCode);
    assert.equal(result.payload.code, 'invalid_request');
    assert.equal(result.payload.message, '请检查提交参数。');
  }
});

test('upstream authentication failures cannot become application logout', () => {
  for (const status of [401, 403]) {
    const result = apiFailure({
      code: secret,
      message: secret,
      response: { status, data: { detail: secret } },
    });

    assert.equal(result.status, 503);
    assert.equal(result.payload.code, 'seatable_auth_failed');
    assert.equal(result.payload.seaTableStatus, status);
    assertSanitized(result);
  }
});

test('other upstream failures hide their messages and codes', () => {
  const result = apiFailure({
    code: secret,
    message: secret,
    response: { status: 500, data: secret },
  });

  assert.equal(result.status, 502);
  assert.equal(result.payload.code, null);
  assert.equal(result.payload.seaTableStatus, 500);
  assertSanitized(result);
});

test('malformed application codes are not exposed', () => {
  for (const code of [
    `/private/${secret}`,
    'invalid code',
    'x'.repeat(81),
    { token: secret },
  ]) {
    const result = apiFailure({
      statusCode: 503,
      code,
      message: secret,
    });

    assert.equal(result.payload.code, null);
    assertSanitized(result);
  }
});

test('invalid status values cannot control the HTTP response', () => {
  for (const status of [0, 200, 600, '503', NaN, Infinity]) {
    const result = apiFailure({
      statusCode: status,
      message: secret,
      response: { status },
    });

    assert.equal(result.status, 500);
    assert.equal(result.payload.seaTableStatus, null);
    assertSanitized(result);
  }
});

test('Axios cancellation keeps its public cancellation classification', () => {
  const result = apiFailure({
    code: 'ERR_CANCELED',
    message: secret,
    cause: new Error(secret),
  });

  assert.equal(result.status, 503);
  assert.equal(result.payload.code, 'external_request_cancelled');
  assertSanitized(result);
});

test('request deadlines retain a code and warn about uncertain writes', () => {
  const result = apiFailure({
    statusCode: 503,
    code: 'external_request_timeout',
    message: secret,
  });

  assert.equal(result.status, 503);
  assert.equal(result.payload.code, 'external_request_timeout');
  assert.ok(result.payload.message.includes('核对'));
  assertSanitized(result);
});

test('read requests never claim a write may need checking', () => {
  const cases = [
    { error: { code: secret, message: secret, response: { status: 500 } } },
    { error: { statusCode: 503, code: 'external_request_timeout', message: secret } },
    { error: { code: 'ERR_CANCELED', message: secret } },
  ];

  for (const method of ['GET', 'get', 'HEAD']) {
    for (const { error } of cases) {
      const result = apiFailure(error, { method });
      assert.equal(JSON.stringify(result.payload.message).includes('写入'), false, `${method} ${result.payload.message}`);
      assert.equal(result.payload.message.includes('核对'), false, `${method} ${result.payload.message}`);
      assertSanitized(result);
    }
  }
});

test('write requests keep the uncertain-write warning', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const upstream = apiFailure({ code: secret, message: secret, response: { status: 500 } }, { method });
    assert.ok(upstream.payload.message.includes('核对'), `${method} ${upstream.payload.message}`);

    const cancelled = apiFailure({ code: 'ERR_CANCELED', message: secret }, { method });
    assert.ok(cancelled.payload.message.includes('核对'), `${method} ${cancelled.payload.message}`);
  }
});

test('an unknown or missing method stays on the conservative write wording', () => {
  const error = { code: secret, message: secret, response: { status: 500 } };
  for (const options of [undefined, {}, { method: undefined }, { method: 42 }, { method: 'OPTIONS' }]) {
    const result = options === undefined ? apiFailure(error) : apiFailure(error, options);
    assert.ok(result.payload.message.includes('核对'), String(options && options.method));
    assertSanitized(result);
  }
});
test('rate limits expose the remaining seconds so the client can wait exactly', () => {
  const limited = apiFailure(Object.assign(new Error('提交过于频繁，请在 48 分钟后重试。'), {
    statusCode: 429,
    retryAfterSeconds: 2880,
  }));

  assert.equal(limited.status, 429);
  assert.equal(limited.payload.retryAfterSeconds, 2880);
  assert.ok(limited.payload.message.includes('48 分钟'));
  assertSanitized(limited);
});

test('rate limits drop malformed retry hints instead of echoing them', () => {
  for (const retryAfterSeconds of [0, -5, 1.5, 'later', null, undefined]) {
    const result = apiFailure(Object.assign(new Error('提交过于频繁。'), {
      statusCode: 429,
      retryAfterSeconds,
    }));
    assert.equal(result.status, 429);
    assert.equal('retryAfterSeconds' in result.payload, false, String(retryAfterSeconds));
  }
});

test('超时与排队保留可行动文案，只读请求仍用读语义', () => {
  const timeout = apiFailure(Object.assign(new Error('操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。'), {
    statusCode: 503,
    code: 'external_request_timeout',
  }));
  assert.equal(timeout.status, 503);
  assert.equal(timeout.payload.code, 'external_request_timeout');
  assert.equal(timeout.payload.message, '操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。');

  const queued = apiFailure(Object.assign(new Error('当前访问较多，本次请求没有开始处理，请稍后重试。'), {
    statusCode: 503,
    code: 'request_queue_full',
  }));
  assert.equal(queued.payload.message, '当前访问较多，本次请求没有开始处理，请稍后重试。');

  // 写锁被拒时业务还没开始，不能提示「写入可能需要核对」，要说明可以放心重试。
  for (const code of ['write_lock_busy', 'write_lock_timeout']) {
    const locked = apiFailure(Object.assign(new Error('等待共享写锁超时，请稍后重试。'), { statusCode: 503, code }));
    assert.ok(locked.payload.message.includes('没有开始处理'), code);
    assert.equal(locked.payload.message.includes('核对'), false, code);
  }

  // 一次 GET 没有写入可核对，不能提示「已执行的写入可能需要核对」。
  const read = apiFailure(Object.assign(new Error('操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。'), {
    statusCode: 503,
    code: 'external_request_timeout',
  }), { method: 'GET' });
  assert.equal(read.payload.message, '服务暂时不可用，请稍后重试。');
});
