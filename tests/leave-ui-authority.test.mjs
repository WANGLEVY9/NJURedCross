import test from 'node:test';
import assert from 'node:assert/strict';
import {canReviewActivityLeave as canReviewLeave} from '../public/app/shared/activity-responsibility.js';
test('leave buttons honor server permission for regional presidium and deny explicit revocation',()=>{
 const event={负责人账号ID:'owner',approvalAccess:{canManageRegistration:true}};
 assert.equal(canReviewLeave(event,{accountId:'regional-chair',role:'platform_admin'}),true);
 assert.equal(canReviewLeave({...event,approvalAccess:{canManageRegistration:false}},{accountId:'owner',role:'super_admin'}),false);
 assert.equal(canReviewLeave({负责人账号ID:'owner'},{accountId:'stranger'}),false);
});
