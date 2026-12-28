import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationOutcome} from '../public/app/shared/registration-outcome.js';
test('waitlist conclusion and next step agree even when the legacy result says pending',()=>{
 const outcome=registrationOutcome({status:'候补',result:'待确认'});
 assert.equal(outcome.label,'候补中');assert.match(outcome.next,/等待递补通知/);
});
test('success rejection and cancellation conclusions agree with next steps',()=>{
 assert.equal(registrationOutcome({status:'已确认',result:'待确认'}).label,'报名成功');
 assert.equal(registrationOutcome({status:'未入选'}).label,'报名未通过');
 assert.match(registrationOutcome({status:'已取消'}).next,/已取消/);
});
