/* global fetch, AbortController, TextDecoder */
import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './boai-telemetry-fixture.mjs';
import { randomUUID } from 'node:crypto';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const rooms = '/api/games/boai/rooms';
const endpoint = '/api/telemetry/client';

test('联机观测串联请求、错误和推送中断，日志不含房间、玩家或凭证',async t=>{
  const {origin,post,waitFor,records}=await start(t,true);
  const clientTrace=randomUUID();
  const created=await post(rooms,{name:'玩家隐私样本',playerCount:3},{'X-Client-Trace-ID':clientTrace});
  const requestId=created.headers.get('X-Request-ID');
  assert.match(requestId||'',uuid);
  const host=await created.json();
  assert.ok(host.roomId && host.token);
  const record=await waitFor(r=>r.type==='http'&&r.requestId===requestId);
  assert.equal(record.status,200);
  assert.equal(record.clientTrace,clientTrace);
  assert.equal(record.aborted,false);
  assert.ok(record.durationMs>=0);
  const prefix=rooms+'/'+host.roomId;
  const denied=await post(prefix+'/action',{seat:0,token:'not-the-credential',type:'chat',text:'消息隐私样本'});
  assert.equal(denied.status,403);
  const failed=await waitFor(r=>r.requestId===denied.headers.get('X-Request-ID'));
  assert.equal(failed.status,403);
  assert.ok(!failed.route.includes(host.roomId));
  const trace=randomUUID();
  const ctrl=new AbortController();
  const stream=await fetch(origin+prefix+'/events?seat=0&token='+host.token,{signal:ctrl.signal,headers:{'X-Client-Trace-ID':trace}});
  const streamId=stream.headers.get('X-Request-ID');
  assert.match(streamId||'',uuid);
  const reader=stream.body.getReader();
  let first='';
  while(!first.includes('event: state')){
    const chunk=await reader.read();
    assert.equal(chunk.done,false);
    first+=new TextDecoder().decode(chunk.value);
  }
  assert.ok(first.includes('id: '+streamId+'\n'));
  ctrl.abort();
  const stopped=await waitFor(r=>r.requestId===streamId);
  assert.equal(stopped.aborted,true);
  assert.equal(stopped.clientTrace,trace);
  const report={phase:'api',method:'POST',route:prefix+'/action?token='+host.token,
    status:403,outcome:'http',durationMs:1500,requestId:failed.requestId,clientTrace,
    text:'消息隐私样本',name:'玩家隐私样本',token:host.token};
  assert.equal((await post(endpoint,report)).status,204);
  const logged=await waitFor(r=>r.type==='browser'&&r.requestId===failed.requestId);
  assert.equal(logged.source,'untrusted_client');
  assert.equal(logged.route,failed.route);
  assert.equal(logged.outcome,'http');
  assert.equal((await post(endpoint,{...report,outcome:'unsafe'})).status,400);
  assert.equal((await post(endpoint,report,{Origin:'https://example.invalid'})).status,403);
  assert.equal((await fetch(origin+endpoint)).status,405);
  assert.equal((await post(endpoint,{...report,extra:'x'.repeat(2200)})).status,413);
  for(const sensitive of ['/'+host.roomId,host.token,'消息隐私样本','玩家隐私样本','not-the-credential','?token','?seat',origin]){
    assert.equal(JSON.stringify(records).includes(sensitive),false);
  }
});

test('关闭监控时房间工作正常，不生成请求标识和观测日志',async t=>{
  const {post,records}=await start(t,false);
  const response=await post(rooms,{name:'同学',playerCount:3});
  assert.equal(response.status,200);
  assert.equal(response.headers.has('X-Request-ID'),false);
  assert.ok((await response.json()).roomId);
  assert.equal((await post(endpoint,{phase:'api',durationMs:5,outcome:'success'})).status,404);
  assert.deepEqual(records,[]);
});
