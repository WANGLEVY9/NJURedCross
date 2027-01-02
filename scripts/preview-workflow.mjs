import {countPublicOpenSeats} from '../lib/events/public-overview.js';
import {createWishlist,WISHLIST_SCHEMA} from '../lib/events/wishlist.js';
import {organizationAuthority} from '../lib/events/organization-authority.js';
import {seedSpecialActivities} from './fixtures/special-activities.mjs';
import {projectWorkflowEvents} from '../lib/events/public-workflow.js';
import {openMailSettings} from '../lib/mail/templates.js';
import {mailSettingsRoutes} from '../lib/mail/settings-api.js';
import {MEDIA} from '../public/app/portal/media-manifest.js';
import {HOME_IMAGE_PREFIX} from '../lib/http/home-image-catalog.js';
import {homeImage} from '../lib/http/home-images.js';
import {workspaceNotificationItems} from '../lib/events/workspace-notifications.js';
import {seedLeaveAttention} from './fixtures/leave-attention.mjs';
import {adminModulePreview} from './fixtures/admin-modules.mjs';
import {AUDIT_BOARDS,readAuditSnapshot,seedAuditRows} from './fixtures/audit-log.mjs';
import {seedVolunteerBase,volunteerOverviewPayload} from './fixtures/volunteer-base.mjs';
import {seedShowcaseRows,showcasePayload,SHOWCASE_PREVIEW_COVERS} from './fixtures/showcase-base.mjs';
import {seedTaskRows,TASK_PREVIEW_TABLES,previewAccountStars} from './fixtures/tasks-base.mjs';
import {publicTaskRoutes} from '../lib/attachment/tasks.js';
import {seedReimbursements,REIMBURSEMENT_PREVIEW_ACTOR} from './fixtures/reimbursements-base.mjs';
import {createReimbursementLocalHandler} from '../lib/reimbursements/local-http.js';
import { createActivityChangeStore } from '../lib/events/activity-change-store.js';
import {createWorkspaceSubmissions} from '../lib/events/workspace-submissions.js';
import {createWorkspaceWorkflowBridge} from '../lib/events/workspace-workflow-bridge.js';
import {createWorkspaceApprovalRouting} from '../lib/events/workspace-approval-routing.js';
import {createActivityApprovalRouter} from '../lib/events/workspace-providers.js';
import {messageRoutes,MESSAGE_TABLE,MESSAGE_COLUMNS} from '../lib/community/messages.js';
import {craneRoutes,craneAdminRoutes,CRANE_TABLE,CRANE_COLUMNS} from '../lib/community/cranes.js';
import {FEEDBACK_TABLE,FEEDBACK_COLUMNS,feedbackActivityChoices,feedbackRoutes} from '../lib/feedback/index.js';
/** Isolated browser QA: synthetic in-memory rows; no .env, SMTP or SeaTable. */
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createWorkflow,WF,workflowApprovalHash} from '../lib/events/workflow.js';
import {BLOOD_SOURCE_TABLE} from '../lib/events/blood-source.js';
import {workflowRoutes} from '../lib/events/workflow-api.js';
import {json} from '../lib/http/response.js';
import {apiFailure} from '../lib/http/errors.js';
import {createStaticHandler} from '../lib/http/static.js';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApprovalRouting} from '../lib/events/approval-routing.js';
import {createMutationQueue} from '../lib/events/safety.js';
import {ACTIVITY_CATEGORY_OPTIONS} from '../public/app/shared/activity-taxonomy.js';
import {compileWorkspaceRoleAssignments,withWorkspaceSuperAdmins} from '../lib/events/workspace-role-policy.js';
import {roleSettingsAccounts} from '../lib/events/workspace-role-store.js';
import {ORDINARY_GROUP_TABLE} from '../lib/events/ordinary-groups.js';
import {openWorkspaceDraftStore} from '../lib/events/workspace-draft-store.js';
import {createWorkspaceDrafts} from '../lib/events/workspace-drafts.js';
import {workspaceDraftAccess,workspaceDraftListScope,createWorkspaceDraftAuthorization} from '../lib/events/workspace-draft-access.js';
import {assertWorkspaceResponsible} from '../lib/events/workspace-responsible.js';
// 控制台三域（宣传 / 社区 / 活动）合成 fixture：只在 PREVIEW_CONSOLE_PHASE4C=1 时挂载。
// 关闭时这些模块不被实例化，路由、payload 与 404 与改动前完全一致。
import {createOutreachPreview,OUTREACH_PREVIEW_EMAIL} from './preview-outreach-fixtures.mjs';
import {createCommunityPreview} from './preview-community-fixtures.mjs';
import {createActivityPreview} from './preview-activity-fixtures.mjs';
import {createMorningPreview} from './preview-morning-fixtures.mjs';
import {createMediaSkillsPreview} from './preview-media-skills-fixtures.mjs';
import {createMaterialsAgentPreview} from './preview-materials-agent-fixtures.mjs';
import {createPortalMePreview} from './preview-portal-me-fixtures.mjs';
const consolePhase4c=process.env.PREVIEW_CONSOLE_PHASE4C==='1';
const specialPreviewEnabled=process.env.PREVIEW_SPECIAL_ACTIVITIES==='1';
if(specialPreviewEnabled){process.env.WORKFLOW_EVIDENCE_PROVIDER='local';process.env.WORKFLOW_EVIDENCE_DIR=await mkdtemp(join(tmpdir(),'special-preview-evidence-'));}
const bloodAttendancePreview=process.env.PREVIEW_BLOOD_ATTENDANCE==='1';
const workspaceRoster={complete:true,rows:[
 ...(bloodAttendancePreview?[{accountId:'synthetic-blood-chair',region:'nanjing',role:'presidium',active:true,categories:['献血车专项'],finalCategories:['献血车专项'],name:'模拟献血车分管主席'}]:[]),
 {accountId:'synthetic-organizer',region:'nanjing',role:'director',active:true,categories:bloodAttendancePreview?['生命中心','献血车专项']:['生命中心'],name:'合成生命主任'},
 {accountId:'synthetic-life-director-two',region:'nanjing',role:'director',active:true,categories:['生命中心'],name:'合成生命主任'},
 {accountId:'synthetic-suzhou-director',region:'suzhou',role:'director',active:true,categories:['生命中心'],name:'合成苏州主任'},
 {accountId:'synthetic-suzhou-chair',region:'suzhou',role:'presidium',active:true,categories:[],initialCategories:['生命中心'],finalCategories:['生命中心'],name:'合成苏州主席团'},
 {accountId:'synthetic-super',region:'nanjing',role:'presidium',active:true,categories:[],name:'合成主席团'},
]};
// Optional local-only examples: names exercise defaults; IDs and permissions are synthetic.
if(process.env.PREVIEW_PROJECT_PEOPLE==='1')for(const region of ['nanjing','suzhou']){
 for(const [id,name]of [['synthetic-default-jin','金中宸'],['synthetic-default-yuan','袁金雨']])workspaceRoster.rows.push({accountId:id,name,region,role:'global',active:true,categories:[]});
}
const workspaceProfileData={complete:true,baseUuid:'synthetic-profiles',accounts:[],bindings:[],profiles:[]};
for(const [i,row]of workspaceRoster.rows.filter(row=>row.role==='director').entries()){
 const studentId=String(999990010+i),profileId=`synthetic-profile-${i}`;
 workspaceProfileData.accounts.push({accountId:row.accountId,realName:row.name,studentId,emailVerified:true,status:'启用'});
 workspaceProfileData.bindings.push({'账号ID':row.accountId,'资料BaseUUID':'synthetic-profiles','资料行ID':profileId,'资料同步状态':'已同步'});
 workspaceProfileData.profiles.push({_id:profileId,'姓名':row.name,'学号':studentId,'院系':`合成院系${i+1}`,'年级':'2030级','校区':row.region==='suzhou'?'苏州':'仙林'});
}
const workspaceDraftStore=openWorkspaceDraftStore(':memory:');
const workspaceDraftQueue=createMutationQueue();
const previewWorkspaceDrafts=createWorkspaceDrafts({...workspaceDraftStore,queue:workspaceDraftQueue,getListScope:actor=>workspaceDraftListScope(actor,workspaceRoster),getCopyEvent:async(id,actor)=>{const row=rows[WF.events].find(row=>row._id===id);if(!row||row['负责人账号ID']!==actor&&actor!=='synthetic-super')throw Object.assign(new Error('无权复制此活动'),{statusCode:403});return structuredClone(row);},validateResponsible:(content,actor,options)=>assertWorkspaceResponsible(content,actor,workspaceRoster,options),getAccess:(row,actor)=>workspaceDraftAccess(row,actor,workspaceRoster),authorize:(row,actor,intent)=>createWorkspaceDraftAuthorization({actor,getRoster:async()=>workspaceRoster})(row,actor,intent)});
const projectPeoplePreview=process.env.PREVIEW_PROJECT_PEOPLE==='1'?await previewWorkspaceDrafts.create({requestId:'synthetic-project-people-preview',content:{qqGroup:'123456789',name:'合成活动 · 立项与审批人员示例',region:'nanjing',category:'生命中心',projectOwnerId:'synthetic-organizer',responsibleId:'synthetic-organizer',responsibleIds:['synthetic-organizer'],reviewerIds:['synthetic-super','synthetic-default-jin','synthetic-default-yuan'],bookingMode:'unified',date:'2030-01-01',endDate:'2030-01-01',start:'09:15',end:'11:45',deadline:'2029-12-31T18:00',location:'合成活动室',capacity:'20',serviceHours:'2.5',trainingHours:'0',travelHours:'0',work:'合成服务',notice:'合成通知，仅供本地演示。'}},'synthetic-organizer'):null;
let seq=0;const rows=Object.fromEntries(Object.values(WF).map(t=>[t,[]]));
rows[ORDINARY_GROUP_TABLE]=[];
rows[CRANE_TABLE]=[{_id:'synthetic-crane-approved',寄语ID:'CRANE-synthetic-approved',内容:'合成测试寄语：每一次行动，都让善意更近一步。',署名:'合成纸鹤',来源:'首页千纸鹤',状态:'已发布',创建人:'synthetic-member',创建时间:'2026-10-12T02:00:00.000Z',更新人:'synthetic-member',更新时间:'2026-10-12T02:00:00.000Z'},{_id:'synthetic-crane-pending',寄语ID:'CRANE-synthetic-pending',内容:'合成待审寄语：愿每一次急救培训，都让更多人敢伸手。',署名:'合成小纸鹤',来源:'首页千纸鹤',状态:'待审核',创建人:'synthetic-member',创建时间:'2026-10-12T03:00:00.000Z',更新人:'synthetic-member',更新时间:'2026-10-12T03:00:00.000Z'}];
const base={async getMetadata(){return{tables:Object.keys(rows).map(name=>({name,columns:name===MESSAGE_TABLE?MESSAGE_COLUMNS.map(name=>({name,type:'text'})):name===CRANE_TABLE?CRANE_COLUMNS.map(name=>({name,type:'text'})):name===FEEDBACK_TABLE?FEEDBACK_COLUMNS.map(name=>({name,type:'text'})):[]}))};},async listRows(t,_v,_o,_c,s=0,n=500){return structuredClone(rows[t].slice(s,s+n));},async appendRow(t,row){const r={...row,_id:`synthetic-${++seq}`};rows[t].push(r);return {_id:r._id};},async updateRow(t,id,patch){Object.assign(rows[t].find(r=>r._id===id),patch);}};
rows['活动报名总表']=[{_id:'legacy1',活动类别:'志愿服务',活动名称:'校园生命教育宣传',报名日期:'2026-10-10',报名时段:'下午',岗位:'宣传岗',姓名:'仅合成',学号:'999990003'}];
// The two workspace versions both adopt a real fixture row on desktop and mobile.
// Leave independent sources available throughout the shared preview session.
rows['登记审批']=[
 {_id:'app1',活动名称:'秋季急救培训',活动类别:'急救培训',活动日期:'2026-10-12'},
 {_id:'app2',活动名称:'校园急救体验',活动类别:'急救培训',活动日期:'2026-10-13'},
 {_id:'app3',活动名称:'社区急救宣讲',活动类别:'急救培训',活动日期:'2026-10-14'},
];
rows['市血液献血车排班表（模板表）']=[{_id:'template',序号:'周一',点位:'新街口中央',活动时间:'上午 11~15点'}];
rows['个人主页（编辑版）']=[];rows['活动签到']=[];
let clock=Date.parse('2026-10-04T12:00:00+08:00');
rows[BLOOD_SOURCE_TABLE]=Array.from({length:7},(_,day)=>['新街口中央|上午 11~15点','新街口中央|下午 14~18点','新街口印象汇|上午 10~14点','新街口印象汇|下午 13~17点','仙林学则路|下午 14~18点','浦口弘阳广场|上午 11~15点','浦口弘阳广场|下午 15~19点'].map((text,i)=>{const [point,slot]=text.split('|');return {_id:`source-${day}-${i}`,日期:`2026-10-${12+day}`,点位:point,活动时间:slot,周次:46};})).flat();
if(bloodAttendancePreview)rows[BLOOD_SOURCE_TABLE].push({_id:'preview-archived-seat',日期:'2026-10-05',点位:'新街口中央',活动时间:'上午 11~15点',周次:45},{_id:'preview-next-seat',日期:'2026-10-19',点位:'新街口中央',活动时间:'上午 11~15点',周次:47});
let previewArchivedEvent;
let routingEnabled=false;
const demoApprovers={
 '苏州分部':{id:'synthetic-suzhou-chair',name:'模拟苏州主席'},
 '主席团专项':{id:'synthetic-presidium-chair',name:'模拟主席团审核人'},
 '一加助残专项':{id:'synthetic-disability-chair',name:'模拟一加助残审核人'},
 '博爱中心':{id:'synthetic-reviewer',name:'模拟博爱主席'},
 '生命中心':{id:'synthetic-life-chair',name:'模拟生命主席'},
 '综事中心':{id:'synthetic-second-chair',name:'模拟综事主席'},
 '排班专项':{id:'synthetic-scheduling-chair',name:'模拟排班审核人'},
 '献血车专项':{id:'synthetic-blood-chair',name:'模拟献血车审核人'},
};
const approvalAccounts=[...Object.values(demoApprovers).map(a=>({accountId:a.id,username:a.id,realName:a.name,role:'platform_admin',permissions:['events']})),{accountId:'synthetic-organizer',username:'synthetic-organizer',realName:'模拟负责人',role:'platform_admin',permissions:['events']},{accountId:'synthetic-super',username:'synthetic-super',realName:'模拟超级管理员',role:'super_admin',emailVerified:true}];
let previewRoleSettings={version:0,assignments:[]};
const previewRoleAccounts=()=>approvalAccounts.map(row=>({...row,emailVerified:true,email:`${row.accountId}@example.test`}));
function assertPreviewRoleAdmin(actor){if(actor!=='synthetic-super')throw Object.assign(new Error('仅平台总权限管理员可以分配活动权限'),{statusCode:403});}
const previewRoleStore={settings:async actor=>{assertPreviewRoleAdmin(actor);return {...structuredClone(previewRoleSettings),accounts:roleSettingsAccounts(previewRoleAccounts(),previewRoleSettings.assignments),legacyRows:0};},save:async(actor,body)=>{
 assertPreviewRoleAdmin(actor);if(body.version!==previewRoleSettings.version)throw Object.assign(new Error('活动权限配置已变化'),{statusCode:409});
 const rows=compileWorkspaceRoleAssignments(body.assignments,previewRoleAccounts(),{validateAccounts:true});
 previewRoleSettings={version:body.version+1,assignments:structuredClone(body.assignments)};
 Object.assign(workspaceRoster,withWorkspaceSuperAdmins({complete:true,policy:'two-stage',rows},previewRoleAccounts()));return {version:previewRoleSettings.version};
}};
let approvalSettings={version:0,mappings:Object.fromEntries(ACTIVITY_CATEGORY_OPTIONS.map(c=>[c,demoApprovers[c].id]))};
const approvalWrites=createMutationQueue();
const approvalRouting=createApprovalRouting({getAccounts:async()=>approvalAccounts,store:{read:async()=>structuredClone(approvalSettings),update:(version,build)=>approvalWrites(async()=>{if(version!==approvalSettings.version)throw Object.assign(Error('配置已变化，请刷新后再保存'),{statusCode:409});approvalSettings={version:version+1,mappings:await build()};return structuredClone(approvalSettings);})}});
for(const row of workspaceRoster.rows){row.email=`${row.accountId}@example.test`;row.emailVerified=true;}
const workspaceApprovalRouting=createWorkspaceApprovalRouting({getRoster:async()=>workspaceRoster});
// The integrated preview obtains an authority snapshot before loading the
// directory. Match the production partition for returned regional activities.
const previewRouting=createActivityApprovalRouter({legacy:approvalRouting,getRoster:async()=>workspaceRoster});
const regionalEvent=event=>{try{const c=JSON.parse(event['报名页配置']||'{}');return c.approval?.mode==='workspace-regional'||Boolean(c.workspaceSubmission);}catch{return false;}};
// Existing service fixtures retain their historical approvals; only new submissions are routed.
const workflow=createWorkflow(base,{activityChangeStore:createActivityChangeStore(':memory:'),now:()=>clock,bloodSourceTable:BLOOD_SOURCE_TABLE,approvalRouting:{
 assign:event=>regionalEvent(event)?workspaceApprovalRouting.assign(event):routingEnabled?approvalRouting.assign(event):undefined,
 assertReviewer:(event,actor)=>regionalEvent(event)?workspaceApprovalRouting.assertReviewer(event,actor):routingEnabled?approvalRouting.assertReviewer(event,actor):undefined,
 authorizeRemovalProject:(events,actor,options)=>workspaceApprovalRouting.authorizeRemovalProject(events,actor,options),
 assertRemovalManager:(event,actor)=>workspaceApprovalRouting.assertRemovalManager(event,actor),
 assertRemovalReviewer:(event,actor)=>workspaceApprovalRouting.assertRemovalReviewer(event,actor),
 assertPublisher:(event,actor)=>regionalEvent(event)?workspaceApprovalRouting.assertPublisher(event,actor):undefined,
 assertRegistrar:(event,actor)=>regionalEvent(event)?workspaceApprovalRouting.assertRegistrar(event,actor):undefined,
 assertHoursRecorder:(event,actor)=>regionalEvent(event)?workspaceApprovalRouting.assertHoursRecorder(event,actor):undefined,
 assertHoursReviewer:(event,actor)=>(regionalEvent(event)||bloodAttendancePreview&&routingEnabled&&JSON.parse(event['报名页配置']||'{}').source?.kind==='generated_blood')?workspaceApprovalRouting.assertHoursReviewer(event,actor):undefined,
 hoursRecipient:event=>regionalEvent(event)?workspaceApprovalRouting.hoursRecipient(event):undefined,
}});const account={accountId:'synthetic-ui',studentId:'999990001',realName:'合成测试同学',email:'999990001@smail.nju.edu.cn',emailVerified:true,campus:'鼓楼',department:'合成测试院系',qq:'123456789',wechat:'synthetic_wechat',gender:'女',certificate:'否',phone:'13800000000',grade:'2023级'};
const previewWorkspaceBridge=createWorkspaceWorkflowBridge({workflow,getRoster:async()=>workspaceRoster,readSubmission:async id=>workspaceDraftStore.readById(id)[0]?.submission});
const previewWorkspaceSubmissions=createWorkspaceSubmissions({...workspaceDraftStore,queue:workspaceDraftQueue,drafts:previewWorkspaceDrafts,authorize:(row,actor,intent)=>createWorkspaceDraftAuthorization({actor,getRoster:async()=>workspaceRoster})(row,actor,intent),...previewWorkspaceBridge});
const e=await workflow.create({name:'工位值班（合成界面测试）',date:'2026-10-04',slot:'上午',position:'现场服务岗',capacity:3,serviceHours:2,trainingHours:0.5,travelHours:1,location:'合成测试地点',work:'协助现场引导与签到核验'},'synthetic-organizer');await workflow.approve(e._id,'synthetic-reviewer');await workflow.publish(e._id);const r=await workflow.register(e._id,account);await workflow.confirm(r._id);await workflow.checkin(r._id,'synthetic-checker','合成到场核验');const l=await workflow.reviewHours(r._id,'synthetic-hour-checker');await workflow.approveHours(l._id,'synthetic-reviewer');await workflow.post(l._id);
const b=(await workflow.publicRead()).events.find(e=>e['活动ID'].startsWith('BS-')&&e['地点']==='新街口中央');const br=await workflow.register(b._id,account);await workflow.confirm(br._id);clock=Date.parse('2026-10-12T11:15:00+08:00');
rows[MESSAGE_TABLE]=[{_id:'synthetic-message',内容:'合成测试寄语：每一次行动，都让善意更近一步。',署名:'合成测试',来源:'仅用于界面测试',状态:'已发布',更新时间:'2026-10-09T00:00:00Z'}];
rows[FEEDBACK_TABLE]=[
 {_id:'synthetic-feedback-1',反馈ID:'FDB-SYNTHETIC-1',分类:'活动',反馈内容:'合成示例：希望活动详情页更早显示集合地点，方便提前安排交通。',提交人:'合成测试同学',提交人标识:'ACC-SYNTHETIC',来源:'活动平台成员',提交时间:'2026-10-09T08:30:00.000Z',状态:'待解决',解决人:'',解决时间:'',关联活动ID:'preview-first-aid',关联活动名称:'校园急救培训',负责人邮件状态:'已发送',负责人邮件时间:'2026-10-09T08:30:01.000Z',反馈人邮箱:'feedback-member@example.test',解决方案:'',解决通知状态:'',解决通知时间:''},
 {_id:'synthetic-feedback-2',反馈ID:'FDB-SYNTHETIC-2',分类:'物资',反馈内容:'合成示例：物资借用表单的归还时间提示可以更醒目。',提交人:'访客',提交人标识:'',来源:'公众访客',提交时间:'2026-10-08T03:15:00.000Z',状态:'待解决',解决人:'',解决时间:'',关联活动ID:'',关联活动名称:'',负责人邮件状态:'',负责人邮件时间:'',反馈人邮箱:'feedback-guest@example.test',解决方案:'',解决通知状态:'',解决通知时间:''},
];
const demoDate=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
clock=Date.parse(`${demoDate}T09:00:00+08:00`);
const serviceDemo=await workflow.create({name:'校园急救知识宣传 · 签到与时长演示',date:demoDate,slot:'14:00–17:00',position:'宣传服务岗',capacity:40,serviceHours:3,trainingHours:1,travelHours:1,location:'南京大学仙林校区 · 学生活动中心',work:'协助急救知识宣传、现场引导和物料整理'},'synthetic-organizer');
await workflow.approve(serviceDemo._id,'synthetic-reviewer');await workflow.publish(serviceDemo._id);
// All identities are invented. Independent permutations make the three UI sorts visibly different.
// Seed 10 unchecked, 8 awaiting review, 4 returned, 6 approved and 2 posted records.
const demoNames=['周宁','陈悦','王澄','李禾','赵安','林晓','张予','孙晴','吴桐','许言','郑然','何舟','沈星','高远','徐知','黄溪','罗辰','朱雨','梁夏','唐月','宋清','谢初','韩青','冯一','邓嘉','曹乐','彭可','曾明','白羽','杜秋'];
const demoDepartments=['模拟文学院','模拟医学院','模拟计算机学院','模拟商学院','模拟外国语学院','模拟物理学院'];
const demoWork=['急救知识讲解与现场答疑','签到引导与秩序维护','宣传物料发放与回收','体验区协助与活动后整理'];
const returnReasons=['请核对实际离场时间，按实际服务时长修改。','请确认是否参加培训，核实培训时长。','请核对交通时长，本次为校内活动。','工作内容过于笼统，请补充实际承担的工作。'];
for(let index=0;index<demoNames.length;index++){
 const sid=String(999991000+(index*11+7)%30+1);
 clock=Date.parse(`${demoDate}T10:00:00+08:00`)+((index*7+11)%30)*3*60_000;
 const registration=await workflow.register(serviceDemo._id,{accountId:`synthetic-service-${index}`,studentId:sid,realName:`模拟·${demoNames[index]}`,department:demoDepartments[index%demoDepartments.length],email:`${sid}@smail.nju.edu.cn`,emailVerified:true});
 // Creation timestamps use wall time in the workflow; seed the in-memory fixture explicitly.
 await base.updateRow(WF.registrations,registration._id,{创建时间:new Date(clock).toISOString()});
 await workflow.confirm(registration._id);
 if(index%6!==5)rows['个人主页（编辑版）'].push({_id:`member-${index}`,学号:sid,姓名:registration['姓名'],部门:['博爱','生命中心主任团','综事','志愿者','苏州'][index%6],急救证:index%2?'有':'无'});
 if(index===1||index===2)await base.updateRow(WF.registrations,registration._id,{签到照片ID:'00000000-0000-4000-8000-000000000001',签到提交时间:`${demoDate}T06:05:00.000Z`});
 if(index===0){rows['活动报名总表'].push({_id:'demo-legacy-registration',活动名称:serviceDemo['活动名称'],活动类别:serviceDemo['活动类别'],报名日期:demoDate,报名时段:serviceDemo['报名时段'],岗位:serviceDemo['岗位'],姓名:registration['姓名'],学号:sid,签到表:[{row_id:'demo-legacy-checkin'}]});rows['活动签到'].push({_id:'demo-legacy-checkin',姓名:registration['姓名'],学号:sid,活动名称:[{row_id:'demo-legacy-registration'}],活动时间:`${demoDate}T06:00:00.000Z`,创建时间:`${demoDate}T06:03:00.000Z`,备注:'模拟旧签到表记录：现场签到，供关联演示。',已核对并录入:'未核对'});}
 if(index>=10){
  clock=Date.parse(`${demoDate}T14:00:00+08:00`)+index*60_000;
  const result=await workflow.attendanceBatch(serviceDemo._id,[{id:registration._id,hours:{serviceHours:[3,2.5,2,1.5][index%4],trainingHours:[0,0.5,1][index%3],travelHours:index%2?0.5:0,work:demoWork[index%4]}}],'synthetic-organizer');
  if(result.failed)throw new Error(`Synthetic attendance seed failed: ${result.results[0].message}`);
  const entry=result.results[0].result;
  if(index>=18&&index<22)await workflow.returnHours(entry._id,'synthetic-reviewer','platform_admin',returnReasons[index-18],entry['核对摘要']);
  if(index>=22)await workflow.approveHours(entry._id,'synthetic-reviewer');
  if(index>=28)await workflow.post(entry._id);
 }
}
// Repeat participation demonstrates monthly aggregation without changing live NJUTable rows.
clock=Date.parse('2026-10-04T09:00:00+08:00');
const monthEvents=(await workflow.overview()).events.filter(e=>e._id.startsWith('BS-'));
let monthlyDemo;
for(let i=0;i<4;i++){
 const event=monthEvents.find(e=>e['报名日期']===`2026-10-${12+i}`&&e['地点']===(i%2?'新街口中央':'新街口印象汇')&&e['报名时段'].startsWith('上午'));
 monthlyDemo ||= event;
 const student={accountId:'synthetic-monthly',studentId:'999992001',realName:'模拟·月度志愿者',department:'模拟文学院',email:'999992001@smail.nju.edu.cn',emailVerified:true};
 const r=await workflow.register(event._id,student);await workflow.confirm(r._id);
 await base.updateRow(WF.registrations,r._id,{签到照片ID:'00000000-0000-4000-8000-000000000001',签到提交时间:`2026-10-${12+i}T03:05:00Z`});
 const result=await workflow.attendanceBatch(event._id,[{id:r._id,hours:{serviceHours:[4,4.5,0,3][i],trainingHours:1,travelHours:1,work:'献血车志愿者'}}],'synthetic-organizer');
 if(result.failed)throw Error(result.results[0].message);
}
rows['个人主页（编辑版）'].push({_id:'monthly-member',学号:'999992001',姓名:'模拟·月度志愿者',部门:'生命',急救证:'有'});
// Extra monthly examples: identities, service dates, review states and ordering vary independently.
const monthlyExamples=[
 {name:'陈悦',sid:'999992019',hours:[3,4,2.5],department:'生命',state:'pending'},
 {name:'王澄',sid:'999992005',hours:[4,4],department:'综事',state:'approved'},
 {name:'孙晴',sid:'999992012',hours:[2.5,3.5],department:'志愿者',state:'pending'},
 {name:'周宁',sid:'999992008',hours:[4,2,3],department:'博爱',state:'mixed'},
 {name:'李禾',sid:'999992025',hours:[3],department:'生命中心主任团',state:'returned'},
 {name:'林晓',sid:'999992003',hours:[4,3],department:'志愿者',state:'pending'},
 {name:'林晓',sid:'999992027',hours:[2,4.5],department:'苏州',state:'approved'},
 {name:'许言',sid:'999992014',hours:[0],department:'',state:'pending'},
];
const occupiedMonthly=new Set(rows[WF.registrations].map(r=>r['活动ID']));
for(const [index,example] of monthlyExamples.entries()){
 const dates=new Set();
 for(const [occurrence,hours] of example.hours.entries()){
  const targetDate=`2026-10-${12+(index+occurrence*2)%7}`;
  const available=monthEvents.filter(e=>!occupiedMonthly.has(e['活动ID'])&&!dates.has(e['报名日期']));
  const event=available.find(e=>e['报名日期']===targetDate)||available[0];
  if(!event)throw Error('Not enough distinct synthetic shifts for monthly examples');
  occupiedMonthly.add(event['活动ID']);dates.add(event['报名日期']);
  const student={accountId:`synthetic-monthly-extra-${index}`,studentId:example.sid,realName:`模拟·${example.name}`,department:demoDepartments[index%demoDepartments.length],email:`${example.sid}@smail.nju.edu.cn`,emailVerified:true};
  const registration=await workflow.register(event._id,student);await workflow.confirm(registration._id);
  await base.updateRow(WF.registrations,registration._id,{创建时间:new Date(Date.parse('2026-10-04T09:00:00+08:00')+((index*3)%8)*3600000+occurrence*60000).toISOString(),签到照片ID:'00000000-0000-4000-8000-000000000001',签到提交时间:`${event['报名日期']}T08:05:00Z`});
  const result=await workflow.attendanceBatch(event._id,[{id:registration._id,hours:{serviceHours:hours,trainingHours:occurrence%2?0.5:1,travelHours:index%3===0?0.5:1,work:['献血登记与现场引导','献血知识宣传与咨询答疑','服务物料整理与秩序维护'][occurrence%3],remark:hours===0?'模拟：本次未实际服务，不计入导出':example.name==='林晓'?'模拟：同名但学号不同的两位同学':''}}],'synthetic-organizer');
  if(result.failed)throw Error(result.results[0].message);
  const entry=result.results[0].result;
  if(example.state==='approved'||example.state==='mixed'&&occurrence===0)await workflow.approveHours(entry._id,'synthetic-reviewer');
  if(example.state==='returned')await workflow.returnHours(entry._id,'synthetic-reviewer','platform_admin','模拟：请核对实际离场时间后重新提交。',entry['核对摘要']);
 }
 if(example.department)rows['个人主页（编辑版）'].push({_id:`monthly-extra-member-${index}`,学号:example.sid,姓名:`模拟·${example.name}`,部门:example.department,急救证:index%2?'有':'无'});
}
// UI-only multi-person attendance fixture for the selected monthly shift. Direct in-memory
// seeding deliberately bypasses the real one-person position limit; production rules stay intact.
const attendanceNames=bloodAttendancePreview?['无签到·待初审','已传凭证·未核验','已传凭证·待初审','服务结束后·待上传凭证','时长退回·待重新初审','初审通过·待终审','终审通过·待导出']:['何舟','沈星','高远','郑然','黄溪','罗辰','朱雨'];
for(const [index,name] of attendanceNames.entries()){
 const sid=String(999993001+index),photo=index!==3&&(!bloodAttendancePreview||index!==0);
 const registration=await base.appendRow(WF.registrations,{活动ID:monthlyDemo['活动ID'],活动名称:monthlyDemo['活动名称'],活动类别:monthlyDemo['活动类别'],报名ID:`WR-synthetic-attendance-${index}`,账号ID:`synthetic-attendance-${index}`,姓名:`模拟·${name}`,学号:sid,邮箱:`${sid}@smail.nju.edu.cn`,院系:demoDepartments[index%demoDepartments.length],报名日期:monthlyDemo['报名日期'],报名时段:monthlyDemo['报名时段'],岗位:monthlyDemo['岗位'],报名状态:'已确认',是否报名成功:'true',录入状态:'网站待核对',创建时间:`2026-10-04T0${index}:00:00Z`,...(photo?{签到照片ID:'00000000-0000-4000-8000-000000000001',签到提交时间:'2026-10-12T02:05:00Z'}:{})});
 rows['个人主页（编辑版）'].push({_id:`attendance-member-${index}`,姓名:`模拟·${name}`,学号:sid,部门:['生命','博爱','志愿者','综事'][index%4],急救证:index%2?'有':'无'});
 if(index>=4){
  const result=await workflow.attendanceBatch(monthlyDemo._id,[{id:registration._id,hours:{serviceHours:3,trainingHours:0.5,travelHours:1,work:'献血登记、现场引导与物料整理'}}],'synthetic-organizer');
  if(result.failed)throw Error(result.results[0].message);
  const entry=result.results[0].result;
  if(index===4)await workflow.returnHours(entry._id,'synthetic-reviewer','platform_admin','模拟：请核对实际离场时间。',entry['核对摘要']);
  if(index===6)await workflow.approveHours(entry._id,'synthetic-reviewer');
 }
}
// Optional future blood session for interactive leave QA; memory only.
if(process.env.PREVIEW_LEAVE_EXAMPLES==='1'){
 rows[BLOOD_SOURCE_TABLE].push({_id:'source-future-leave',日期:'2030-10-23',点位:'新街口中央',活动时间:'上午 11~15点',周次:43});
 const future=(await workflow.publicRead()).events.find(row=>row['报名日期']==='2030-10-23'&&row['活动ID'].startsWith('BS-'));
 const booking=await workflow.register(future._id,account);await workflow.confirm(booking._id);
}
// 游戏挂载是发布期生成物（CI 检出无 public/games）；预览启动时重建，
// 浏览器验收才能测到真实游戏包而非 404 空壳。
execFileSync(process.execPath, [fileURLToPath(new URL('./build-game-mounts.mjs', import.meta.url))], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' });
const staticFile=createStaticHandler(fileURLToPath(new URL('../public/',import.meta.url)));
const session={username:'synthetic-reviewer',role:process.env.PREVIEW_SUPER_ADMIN==='1'?'super_admin':'platform_admin',csrf:'synthetic-ui'};
if(projectPeoplePreview)session.username='synthetic-organizer';
if(specialPreviewEnabled&&session.role==='super_admin')session.username='synthetic-super';
if(session.role==='super_admin'&&!specialPreviewEnabled){
 const own=await workflow.create({name:'超级管理员时长审批（合成）',date:'2026-10-05',slot:'上午',position:'合成服务岗',capacity:2,serviceHours:2,trainingHours:0,travelHours:0,location:'合成测试场地',work:'仅供测试'},session.username);
 await workflow.approve(own._id,session.username,session.role);await workflow.publish(own._id);
 const registration=await workflow.register(own._id,account);await workflow.confirm(registration._id);await workflow.checkin(registration._id,session.username,'合成证据');await workflow.reviewHours(registration._id,session.username);
}

routingEnabled=true;
const approvalDemoDate=new Date(Date.parse(`${demoDate}T00:00:00Z`)+7*86400000).toISOString().slice(0,10);
for(const center of ['博爱中心','综事中心'])await workflow.create({name:`${center} · 待主席审核（演示）`,center,category:'志愿服务',date:approvalDemoDate,slot:'09:00-12:00',startTime:'09:00',endTime:'12:00',capacity:8,serviceHours:3,location:'合成演示活动室',work:'合成演示现场服务'},'synthetic-organizer');
await workflow.create({name:'苏州地区 · 草稿（演示）',center:'生命中心',region:'苏州活动',date:approvalDemoDate,slot:'14:00-16:00',capacity:8,serviceHours:2,location:'合成苏州活动室',work:'合成演示现场服务',submit:false},'synthetic-organizer');
// A complete new-workspace hours-review fixture, constructed through native lifecycle APIs.
for(const variant of ['desktop-chromium','mobile-chromium','firefox','webkit']){
 const savedClock=clock,previousDate=new Date(Date.parse(`${demoDate}T00:00:00Z`)-86400000).toISOString().slice(0,10);
 clock=Date.parse(`${previousDate}T12:00:00+08:00`);
 const content={qqGroup:'123456789',name:'时长审核 · 分工表（合成）-'+variant,region:'nanjing',category:'生命中心',responsibleId:'synthetic-organizer',bookingMode:'unified',date:demoDate,endDate:demoDate,start:'09:00',end:'12:00',deadline:`${previousDate}T18:00`,location:'合成仙林活动室',capacity:'4',serviceHours:'2.5',trainingHours:'0.5',travelHours:'1',work:'合成活动服务',notice:'合成活动通知'};
 const draft=await previewWorkspaceDrafts.create({requestId:'synthetic-final-hours-demo-'+variant,content},'synthetic-organizer'),proof=await previewWorkspaceDrafts.preview(draft.id,{expectedVersion:1},'synthetic-organizer');
 await previewWorkspaceDrafts.confirmPreview(draft.id,{expectedVersion:1,digest:proof.digest},'synthetic-organizer');
 const handoff=await previewWorkspaceSubmissions.submit(draft.id,{expectedVersion:1,digest:proof.digest},'synthetic-organizer'),event=rows[WF.events].find(row=>row['活动ID']===handoff.activityId);
 await workflow.approve(event._id,'synthetic-super','super_admin',workflowApprovalHash(event));await workflow.publish(event._id,{actor:'synthetic-super'});
 const hoursStudents={'desktop-chromium':['999990099','999990098'],'mobile-chromium':['999990097','999990096'],'firefox':['999990095','999990094'],'webkit':['999990093','999990092']};
 const [volunteerId,absentId]=hoursStudents[variant];
 const first=await workflow.register(event._id,{...account,accountId:'synthetic-hours-volunteer-'+variant,realName:'合成时长同学',studentId:volunteerId,email:`${volunteerId}@smail.nju.edu.cn`}),second=await workflow.register(event._id,{...account,accountId:'synthetic-hours-absent-'+variant,realName:'合成未到场同学',studentId:absentId,email:`${absentId}@smail.nju.edu.cn`});
 const detail=await workflow.detail(event._id);await workflow.stageRoster(event._id,[first._id,second._id],'confirm','',detail.events.find(row=>row._id===event._id).rosterToken,{immediate:true,actor:'synthetic-organizer'});
 await workflow.close(event._id,{scope:'project',actor:'synthetic-organizer'});clock=Date.parse(`${demoDate}T10:00:00+08:00`);
 await workflow.submitAttendance(first['报名ID'],{accountId:'synthetic-hours-volunteer-'+variant},'00000000-0000-4000-8000-000000000001');
 const review=await workflow.runningReview(event._id,'synthetic-organizer'),items=[{id:first._id,serviceHours:2.5,trainingHours:0.5,travelHours:1,decision:'pass',reason:'',evidenceChecked:true},{id:second._id,serviceHours:0,trainingHours:0,travelHours:0,decision:'fail',reason:'未到场',evidenceChecked:false}];
 const preview=await workflow.previewRunningReview(event._id,{token:review.token,items},'synthetic-organizer');await workflow.submitRunningReview(event._id,preview,'synthetic-organizer');clock=savedClock;
}
if(process.env.PREVIEW_LEAVE_ATTENTION==='1'){
 const demo=await seedLeaveAttention({drafts:previewWorkspaceDrafts,submissions:previewWorkspaceSubmissions,workflow});
 session.username='synthetic-super';session.role='super_admin';
 console.log(`Leave attention: http://127.0.0.1:${process.env.PORT||3121}/console/events?event=${demo._id} (synthetic only)`);
}
if(bloodAttendancePreview){
 clock=Date.parse('2026-10-04T12:00:00+08:00');
 previewArchivedEvent=(await workflow.catalog()).events.find(e=>e['报名日期']==='2026-10-05'&&e._id.startsWith('BS-'));
 const student={accountId:'synthetic-archived-person',studentId:'999994001',realName:'模拟·已归档历史同学',email:'999994001@smail.nju.edu.cn',emailVerified:true};
 const reg=await workflow.register(previewArchivedEvent._id,student);await workflow.confirm(reg._id);
 clock=Date.parse('2026-10-05T16:00:00+08:00');
 const result=await workflow.attendanceBatch(previewArchivedEvent._id,[{id:reg._id,hours:{serviceHours:4,trainingHours:0,travelHours:0,work:'历史周合成服务'},attendanceConfirmation:{confirmed:true,reason:'合成历史到场核实'}}],'synthetic-organizer');
 if(result.failed)throw Error(result.results[0].message);
 const entry=result.results[0].result;
 const approved=await workflow.approveBatch(previewArchivedEvent._id,[{id:entry._id,expectedDigest:entry['核对摘要']}],'synthetic-blood-chair','platform_admin');if(approved.failed)throw Error(approved.results[0].message);
 await workflow.archiveBloodWeek(previewArchivedEvent._id,'synthetic-blood-chair');
 clock=Date.parse('2026-10-12T16:00:00+08:00');session.username='synthetic-organizer';session.role='platform_admin';
}
const ADMIN_PREVIEW_PERMISSIONS=['materials','events','outreach','community','data','settings','accounts'];
const PREVIEW_ACCOUNTS=Object.freeze({
 admin:{username:'preview-admin',role:'platform_admin',label:'预览管理员',permissions:ADMIN_PREVIEW_PERMISSIONS},
 member:{username:'preview-member',role:'member',label:'普通用户',permissions:[]},
 super:{username:'preview-super',role:'super_admin',label:'预览超级管理员',permissions:ADMIN_PREVIEW_PERMISSIONS},
 'synthetic-reviewer':{username:'synthetic-reviewer',role:'platform_admin',label:'合成测试审核人',permissions:ADMIN_PREVIEW_PERMISSIONS},
 'synthetic-super':{username:'synthetic-super',role:'super_admin',label:'合成超级管理员',permissions:ADMIN_PREVIEW_PERMISSIONS},
 events:{username:'synthetic-events-only',role:'platform_admin',label:'活动权限管理员',permissions:['events']},
});
function applyPreviewAccount(name,{signIn=true}={}){
 const key=String(name||'admin').trim().toLowerCase();
 const alias={admin:'admin','preview-admin':'admin',member:'member','preview-member':'member',user:'member','synthetic-reviewer':'synthetic-reviewer','synthetic-super':'synthetic-super','preview-super':'super','synthetic-events-only':'events'}[key];
 const selected=PREVIEW_ACCOUNTS[alias]||{
  username:key||'synthetic-reviewer',
  role:'platform_admin',
  label:'合成测试审核人',
  permissions:ADMIN_PREVIEW_PERMISSIONS,
 };
 session.username=selected.username;session.role=selected.role;
 previewPermissions=[...selected.permissions];
 if(signIn)signedIn=true;
 return selected;
}
let signedIn=bloodAttendancePreview||process.env.PREVIEW_START_SIGNED_OUT!=='1';
let previewPermissions=[...ADMIN_PREVIEW_PERMISSIONS];
if(!bloodAttendancePreview&&process.env.PREVIEW_ACCOUNT)applyPreviewAccount(process.env.PREVIEW_ACCOUNT,{signIn:signedIn});
const hasConsolePreviewAccess=()=>signedIn&&(session.role==='platform_admin'||session.role==='super_admin');
// All authenticated workflow pages read the wishlist, even without the special activities demo.
rows[WISHLIST_SCHEMA.name]=[];
// Timestamps are relative to boot so the console's default 近 7 天 range has rows.
const auditRows=seedAuditRows();
const volunteerBase=seedVolunteerBase();
const showcaseBase=seedShowcaseRows();
const taskBase=seedTaskRows();
rows[TASK_PREVIEW_TABLES.task]=taskBase.tasks;
rows[TASK_PREVIEW_TABLES.claim]=taskBase.claims;
// 报销默认关闭：开启后会话多出财务权限，管理端导航会多出财务入口。
const reimbursementPreview=process.env.PREVIEW_REIMBURSEMENTS==='1'?await seedReimbursements():null;
const reimbursementHandler=reimbursementPreview?createReimbursementLocalHandler(reimbursementPreview.service,{root:'/api/reimbursements'}):null;
const reimbursementActor=()=>({...(reimbursementPreview?REIMBURSEMENT_PREVIEW_ACTOR:{}),id:session.username,canReview:session.role!=='member',financePermissions:session.role==='member'?[]:['initial','final','view','payment']});
const previewWishlist=createWishlist(base,workflow,{now:()=>clock,sendMail:async()=>{}});
const specialPreview=specialPreviewEnabled?await seedSpecialActivities({workflow,rows,account,setTime:value=>{clock=Date.parse(value);}}):null;
const sessionPayload=()=>{
 if(!signedIn)return{ok:true,authenticated:false};
 const accountMeta=Object.values(PREVIEW_ACCOUNTS).find(item=>item.username===session.username);
 const consoleAccess=session.role==='platform_admin'||session.role==='super_admin';
 const label=bloodAttendancePreview?(session.username==='synthetic-blood-chair'?'模拟分管主席团':'模拟活动负责人'):accountMeta?.label||'合成测试审核人';
 return{ok:true,authenticated:true,csrfToken:session.csrf,user:{...session,roleLabel:session.role==='member'?'活动平台用户':session.role==='super_admin'?'超级管理员':'运营管理员',consoleAccess,activityWorkspaceV2:true,permissions:previewPermissions,label,displayName:label,surfaces:consoleAccess?['console','portal']:['portal'],...(reimbursementPreview?{reimbursementsEnabled:true,financePermissions:reimbursementActor().financePermissions}:{})}};
};
let overviewRequests=0;
const previewMediaPaths=new Set(Object.values(MEDIA).flatMap(media=>[media.src,...media.srcset.split(',').map(candidate=>candidate.trim().split(/\s+/)[0])]).map(source=>new URL(source,'http://localhost').pathname));
const previewMailSettings=await openMailSettings(fileURLToPath(new URL('../.write-state/preview-mail-'+process.pid+'.json',import.meta.url)));
// 宣传域 fixture 在所有启动播种之后实例化：只新增表与行，不改动既有 workflow/报销 fixture。
// 审核身份是刻意的合成放宽——对接人表邮箱与预览账号邮箱一致，任何控制台预览账号都能推进审核链，
// 这样探针不必切换账号（切换会翻转全局 signedIn，影响其他正在跑的客户端）。
const previewReadJson=async request=>{let body='';for await(const chunk of request)body+=chunk;return JSON.parse(body||'{}');};
const previewRequireCsrf=(request,response)=>{if(request.headers['x-csrf-token']===session.csrf)return true;json(response,403,{ok:false,code:'csrf_failed'});return false;};
const outreachPreview=consolePhase4c?createOutreachPreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 getAccount:()=>({...account,role:session.role,username:session.username,email:OUTREACH_PREVIEW_EMAIL}),
 hasScope:scope=>previewPermissions.includes(scope),
 json,readJson:previewReadJson,requireCsrf:previewRequireCsrf,audit:async()=>{},
 realNameForRef:ref=>approvalAccounts.find(row=>row.accountId===ref||row.username===ref)?.realName||'',
 tables:TASK_PREVIEW_TABLES,showcaseBase,
 thumbBytes:async()=>readFile(fileURLToPath(new URL('./fixtures/demo-attendance.png',import.meta.url))),
}):null;
const communityPreview=consolePhase4c?createCommunityPreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 hasScope:scope=>previewPermissions.includes(scope),
 json,readJson:previewReadJson,requireCsrf:previewRequireCsrf,audit:async()=>{},
}):null;
const activityPreview=consolePhase4c?await createActivityPreview({
 workspaceRoster,drafts:previewWorkspaceDrafts,account,base,workflow,
 getSession:()=>signedIn?session:null,
 getPermissions:()=>previewPermissions,
}):null;
// 早安晚安域不设 env 门控：这些端点原本无条件 404，挂载不改 capabilities，也不翻转 legacy 分支。
const morningPreview=createMorningPreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 getAccount:()=>({...account,role:session.role,username:session.username}),
 hasScope:scope=>previewPermissions.includes(scope),
 json,readJson:previewReadJson,requireCsrf:previewRequireCsrf,audit:async()=>{},
});
// 影像库与会员技能同样不设门控：Box 请求由 config.njuboxFetch 在进程内应答（box.js:132），不出网。
const mediaSkillsPreview=createMediaSkillsPreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 getAccount:()=>({...account,role:session.role,username:session.username}),
 json,readJson:previewReadJson,requireCsrf:previewRequireCsrf,audit:async()=>{},
 realNameForRef:ref=>approvalAccounts.find(row=>row.accountId===ref||row.username===ref)?.realName||'',
 thumbBytes:async()=>readFile(fileURLToPath(new URL('./fixtures/demo-attendance.png',import.meta.url))),
});
// 工厂是 async：打开 :memory: store 并用真实 submit/review 播种归还记录，必须 await。
const materialsAgentPreview=await createMaterialsAgentPreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 getAccount:()=>({...account,role:session.role,username:session.username}),
 hasScope:scope=>previewPermissions.includes(scope),
 json,readJson:previewReadJson,requireCsrf:previewRequireCsrf,audit:async()=>{},
});
// 工厂是 async：readFile('../server.js') 后按锚点 vm 切出 /api/portal/me 与三条祝福 GET，必须 await。
// 只读会员端，不消费 hasScope/readJson/requireCsrf/audit；未登录由切片自写 401。
const portalMePreview=await createPortalMePreview({
 base,rows,
 getSession:()=>signedIn?session:null,
 json,
});
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');
const previewAccountRoute=url.pathname.match(/^\/preview\/account\/([^/]+)$/);
if(req.method==='GET'&&previewAccountRoute){
 const selected=applyPreviewAccount(decodeURIComponent(previewAccountRoute[1]));
 const requested=url.searchParams.get('next')||'/';
 const next=requested.startsWith('/')&&!requested.startsWith('//')?requested:'/';
 res.writeHead(302,{Location:next,'Cache-Control':'no-store'});res.end();return;
}
if(consolePhase4c&&req.method==='GET'&&url.pathname==='/preview/phase4c'){return json(res,200,{ok:true,activity:activityPreview?.manifest??null});}
if(bloodAttendancePreview&&req.method==='GET'&&url.pathname==='/preview/blood-attendance'){
 if(url.searchParams.get('role')){session.username=url.searchParams.get('role')==='reviewer'?'synthetic-blood-chair':'synthetic-organizer';session.role='platform_admin';signedIn=true;
  if(url.searchParams.get('time')==='week-ended')clock=Date.parse('2026-10-19T09:00:00+08:00');
  const history=url.searchParams.get('history')==='1',catalog=await workflow.catalog(),active=catalog.events.filter(e=>JSON.parse(e['报名页配置']||'{}').source?.kind==='generated_blood'&&!JSON.parse(e['报名页配置']||'{}').bloodWeekArchive),event=history?previewArchivedEvent:active.find(e=>e._id===monthlyDemo._id)||active[0]||monthlyDemo,task=history||session.username==='synthetic-blood-chair'?'hours':'checkins';
  const view=url.searchParams.get('rosterView')==='list'?'list':'board';
  res.writeHead(302,{Location:`/console/events?event=${event._id}&scheduleTask=${task}&rosterView=${view}${history?'&history=1':''}`});res.end();return;
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>献血车流程预览</title><style>body{font:16px/1.7 system-ui;background:#f6f7fa;color:#243043;margin:0;padding:24px}main{max-width:720px;margin:auto;background:white;padding:28px;border-radius:18px}a{display:block;margin:14px 0;padding:14px;border:1px solid #d9dee7;border-radius:10px;color:#a71938;text-decoration:none}</style><main><h1>献血车流程预览</h1><p>仅使用合成数据，重启预览后恢复示例。负责人完成初审后，切换分管主席团终审。</p><a href="?role=organizer">1. 负责人：签到与批量初审</a><a href="?role=reviewer">2. 分管主席团：终审、补录与分批导出</a><a href="?role=reviewer&time=week-ended">3. 本周服务结束：核对待办，导出并结束本周</a><a href="?role=reviewer&history=1">4. 已归档历史周：查看最终表和下载</a><a href="/console/admin">管理员中心：历史活动查看入口</a><p>当前周仍有未完成事项时，不能直接归档；先核实到场、处理未到场和终审。</p></main></html>`);return;
}
if(process.env.PREVIEW_TRACE==='1')console.log(req.method,url.pathname);
if(await mailSettingsRoutes(req,res,url,{store:previewMailSettings,json,readJson:async req=>{let body='';for await(const chunk of req)body+=chunk;return JSON.parse(body||'{}');},requireConsoleAccess:()=>hasConsolePreviewAccess()?session:null,requireCsrf:(_req,res)=>{if(_req.headers['x-csrf-token']===session.csrf)return true;json(res,403,{ok:false});return false;},getAccounts:async()=>[{accountId:session.username,username:session.username,role:session.role,status:'启用',emailVerified:true}],audit:async()=>{}}))return;
if(url.pathname==='/api/telemetry/client'){req.resume();res.writeHead(204);res.end();return;}
// Production volunteer photos are deployed separately and excluded from source.
// Supply configured originals and responsive variants with synthetic bytes only.
// Unknown media paths still fall through to the real static handler and return 404.
// PREVIEW_REAL_MEDIA=1 让本地预览读取真实托管影像（仅在本机已生成变体时使用），
// 便于核对主视觉的裁切与观感；默认仍用合成字节，避免误把真实照片带进测试。
const previewRealMedia=process.env.PREVIEW_REAL_MEDIA==='1';
if(previewRealMedia&&url.pathname.startsWith(HOME_IMAGE_PREFIX))return homeImage(req,res,url);
if(!previewRealMedia&&req.method==='GET'&&(previewMediaPaths.has(url.pathname)||/^\/assets\/volunteers\/volunteer-0[1-4]\.jpg$/.test(url.pathname))){
 const bytes=await readFile(fileURLToPath(new URL('./fixtures/demo-attendance.png',import.meta.url)));
 res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});res.end(bytes);return;
}
// A clearly labelled synthetic image; no student photo or external asset is used.
const demoPhoto=url.pathname.match(/^\/api\/volunteer\/workflow\/registrations\/([^/]+)\/photo$/);
if(req.method==='GET'&&demoPhoto&&signedIn&&rows[WF.registrations].some(r=>r._id===decodeURIComponent(demoPhoto[1])&&r['签到照片ID']==='00000000-0000-4000-8000-000000000001')){
 const bytes=await readFile(fileURLToPath(new URL('./fixtures/demo-attendance.png',import.meta.url)));res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store'});res.end(bytes);return;
}
if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow'&&++overviewRequests===Number(process.env.PREVIEW_REFRESH_FAIL_AT))return json(res,503,{ok:false,message:'合成刷新故障'});
// Optional latency injection is confined to this synthetic server.
if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow'&&process.env.PREVIEW_REFRESH_DELAY_MS)await new Promise(resolve=>setTimeout(resolve,Number(process.env.PREVIEW_REFRESH_DELAY_MS)));
// The shell reads this on every portal page, so it must answer even without the
// special-activities flag; a 404 here paints a profile banner on unrelated routes.
if(url.pathname==='/api/auth/account'){
 if(!signedIn)return json(res,401,{ok:false});
 if(req.method!=='GET'&&req.method!=='PATCH')return json(res,405,{ok:false});
 const profile={...account,role:session.role,username:session.username,displayName:session.username,accountId:'synthetic-ui',memberCode:'',registeredAt:'2026-01-01T00:00:00+08:00',lastLoginAt:'2026-12-01T00:00:00+08:00',notificationEmail:account.email};
 if(process.env.PREVIEW_PROFILE_INCOMPLETE==='1'){profile.wechat='';profile.phone='';}
 if(specialPreviewEnabled)return json(res,200,{ok:true,account:{...profile,status:'启用'}});
 return json(res,200,{ok:true,account:profile,profileMapping:{state:'已同步',options:{},readonly:{}}});
}
if(url.pathname==='/api/auth/session')return json(res,200,sessionPayload());
// 外壳在每个门户页读 capabilities；预览必须应答，否则广场暖场程序区 404。
if(url.pathname==='/api/public/warmth/capabilities')return json(res,200,{birthday:{enabled:true,ready:true}});
if(url.pathname==='/api/auth/login'){
 let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw||'{}');
 applyPreviewAccount(body.username);
 return json(res,200,sessionPayload());
}
if(url.pathname==='/api/auth/logout'){signedIn=false;return json(res,200,{ok:true});}
const modulePreview=(outreachPreview&&outreachPreview.owns(url.pathname))||(communityPreview&&communityPreview.owns(url.pathname))?null:adminModulePreview(url.pathname);
if(modulePreview){if(!signedIn)return json(res,401,{ok:false});if(!previewPermissions.includes(modulePreview.scope))return json(res,403,{ok:false});if(req.method!=='GET')return json(res,405,{ok:false,message:'该模块仅提供只读模拟样例，不保存业务操作'});return json(res,200,modulePreview.data);}
// Public discovery fixtures remain entirely in memory; no upstream service is called.
const discoveryEvents=[
 {eventId:'preview-first-aid',name:'校园急救培训',type:'急救培训',campus:'仙林',location:'合成教学楼',status:'报名中',remaining:17,capacity:20,confirmed:3},
 {eventId:'preview-suzhou',name:'校园公益分享会',type:'公益活动',campus:'苏州',location:'合成活动室',status:'报名中',remaining:12,capacity:15,confirmed:3},
 {eventId:'preview-ended',name:'生命教育主题活动',type:'生命教育',campus:'鼓楼',location:'合成报告厅',status:'已结束',remaining:0,capacity:10,confirmed:10},
 {eventId:'preview-blood',name:'献血车志愿服务',type:'献血车专项',blood:true,workflowId:'preview-blood',campus:'南京',location:'新街口中央',status:'报名中',remaining:2,capacity:3,confirmed:1},
].map(event=>({...event,description:'仅用于界面测试的合成活动，不是真实排班。',startAt:'2026-10-12T11:00:00+08:00',endAt:'2026-10-12T15:00:00+08:00',registrationEnd:'2026-10-11T23:00:00+08:00',waitlisted:0,sessions:[]}));
const feedbackCenters={ 'preview-first-aid':'生命中心', 'preview-suzhou':'博爱中心', 'preview-ended':'生命中心', 'preview-blood':'献血车专项' };
const feedbackPreviewEvents=()=>discoveryEvents.map(event=>({...event,activityCategory:event.activityCategory||feedbackCenters[event.eventId]||''}));
if(process.env.PREVIEW_CATEGORY_LABELS==='1'){
 const template=discoveryEvents[0];
 discoveryEvents.splice(0,discoveryEvents.length,...ACTIVITY_CATEGORY_OPTIONS.map((category,index)=>({
  ...template,eventId:`preview-category-${index}`,name:`${category} · 标签效果演示`,
  center:category,activityCategory:category,type:category,
  ...(category==='献血车专项'?{blood:true,workflowId:'preview-category-blood'}:{}),
 })));
}
if(specialPreviewEnabled&&url.pathname==='/preview/special-manifest')return json(res,200,{ok:true,...specialPreview});
// 发现列表里的普通活动行本身就是完整详情投影，但详情处理器此前只解析 workflow 事件，
// 导致 preview-first-aid 等普通活动详情 404、in-place 详情渲染无法验收。回退到 discoveryEvents。
if(specialPreviewEnabled&&url.pathname.startsWith('/api/public/events/')){const id=decodeURIComponent(url.pathname.slice('/api/public/events/'.length)),data=await workflow.publicRead(),event=projectWorkflowEvents(data.events,data.registrations,clock).find(e=>e.eventId===id||e.recurringDuty&&e.sessions?.some(s=>'workflow:'+s.sessionId===id))||discoveryEvents.find(e=>e.eventId===id);return json(res,event?200:404,{ok:Boolean(event),event});}
if(url.pathname==='/api/public/events')return json(res,200,{ok:true,events:specialPreviewEnabled?[...discoveryEvents,...await workflow.publicRead().then(d=>projectWorkflowEvents(d.events,d.registrations,clock))]:discoveryEvents,facets:{campuses:['仙林','鼓楼','苏州','南京']}});
if(url.pathname==='/api/public/overview'){const projected=specialPreviewEnabled?await workflow.publicRead().then(d=>projectWorkflowEvents(d.events,d.registrations,clock)):[];return json(res,200,{ok:true,stats:{openSeats:specialPreviewEnabled?countPublicOpenSeats([...discoveryEvents,...projected]):31,totalRegistrations:17,inventoryCategories:5}});}
if(url.pathname==='/api/public/showcase')return json(res,200,showcasePayload(showcaseBase));
// 封面在生产是 302 进 NJU Box；预览没有 Box，改为 302 到已授权的本地活动照，
// 浏览器仍走「<img src> → 302 → 取字节」同一条路径。
const showcaseCover=url.pathname.match(/^\/api\/public\/showcase\/(?:covers|design-cover)\/([A-Za-z0-9-]+)$/);
if(showcaseCover){const asset=SHOWCASE_PREVIEW_COVERS[showcaseCover[1]];if(!asset)return json(res,404,{ok:false,message:'封面不存在。'});res.writeHead(302,{location:asset,'cache-control':'no-store'});res.end();return;}
if(url.pathname==='/api/health')return json(res,200,{ok:true,server:'synthetic',tables:[],tableCount:0});
if(url.pathname==='/api/notifications/overview'){if(!signedIn)return json(res,401,{ok:false});const items=previewPermissions.includes('events')?await workspaceNotificationItems({drafts:await workspaceDraftStore.read(),events:(await workflow.catalog()).events,actor:session.username,roster:workspaceRoster}):[];return json(res,200,{ok:true,items,stats:{total:items.length,high:0,medium:items.length,low:0}});}
if(url.pathname==='/api/audit/recent')return json(res,200,{ok:true,entries:[]});
if(url.pathname==='/api/audit/logs'){if(!signedIn)return json(res,401,{ok:false,code:'login_required'});if(!previewPermissions.includes('settings'))return json(res,403,{ok:false,code:'permission_denied',requiredScope:'settings'});const p=url.searchParams,snapshot=readAuditSnapshot(auditRows,{limit:Number(p.get('limit')||50),before:p.get('before')||'',beforeId:p.get('beforeId')||'',after:p.get('after')||'',actor:String(p.get('actor')||'').trim().slice(0,120),role:String(p.get('role')||'').trim().slice(0,40),board:String(p.get('board')||'').trim().slice(0,40),result:String(p.get('result')||'').trim().slice(0,40)});return json(res,200,{ok:true,source:'seatable:操作审计表',boards:AUDIT_BOARDS,...snapshot});}
if(url.pathname==='/api/volunteer/overview'){if(!signedIn)return json(res,401,{ok:false,code:'login_required'});if(!previewPermissions.includes('events'))return json(res,403,{ok:false,code:'permission_denied',requiredScope:'events'});if(process.env.PREVIEW_VOLUNTEER_UNCONFIGURED==='1')return json(res,503,{ok:false,code:'volunteer_not_configured',message:'服务暂时不可用，请稍后重试。',seaTableStatus:null});return json(res,200,volunteerOverviewPayload(volunteerBase));}
if(url.pathname==='/api/volunteer/workflow/sources'&&process.env.PREVIEW_SOURCE_DELAY_MS)await new Promise(resolve=>setTimeout(resolve,Number(process.env.PREVIEW_SOURCE_DELAY_MS)));
const ctx={getWorkspaceRoleStore:async()=>previewRoleStore,sendHoursMail:async()=>({ok:true,transport:"smtp"}),getWorkspaceBridge:async()=>previewWorkspaceBridge,getWorkspaceSubmissions:async()=>previewWorkspaceSubmissions,getWorkspaceRoster:async()=>workspaceRoster,getWorkspaceProfileData:async()=>workspaceProfileData,getWorkspaceDrafts:async()=>previewWorkspaceDrafts,approvalRouting:{...approvalRouting,describeForAuthority:previewRouting.describeForAuthority,assertHoursReviewer:async(event,actor)=>bloodAttendancePreview&&JSON.parse(event['报名页配置']||'{}').source?.kind==='generated_blood'?workspaceApprovalRouting.assertHoursReviewer(event,actor):approvalRouting.assertReviewer(event,actor),describe:async(events,actor,role)=>Promise.all(events.map(async event=>(await (JSON.parse(event['报名页配置']||'{}').source?.kind==='generated_blood'?workspaceApprovalRouting.describeSourceRegistration([event],actor):(regionalEvent(event)?workspaceApprovalRouting:approvalRouting).describe([event],actor,role)))[0]))},getDirectory:async()=>approvalAccounts,json,requireConsoleAccess:()=>hasConsolePreviewAccess()?session:null,requirePortalSession:()=>signedIn?session:null,requireCsrf:(_req,response)=>{if(_req.headers['x-csrf-token']===session.csrf)return true;json(response,403,{ok:false,code:'csrf_failed'});return false;},getWorkflow:async()=>workflow,getAccount:async()=>specialPreviewEnabled?{...account,role:session.role,status:'启用'}:account,actor:()=>session.username,realNameForRef:ref=>approvalAccounts.find(row=>row.accountId===ref||row.username===ref)?.realName||'',audit:async()=>{},readJson:async request=>{let body='';for await(const chunk of request)body+=chunk;return JSON.parse(body||'{}');}};
if(outreachPreview&&outreachPreview.owns(url.pathname)){const outreachHandled=await outreachPreview.handle(req,res,url);if(outreachHandled)return;}
if(communityPreview&&communityPreview.owns(url.pathname)){const communityHandled=await communityPreview.handle(req,res,url);if(communityHandled)return;}
if(morningPreview.owns(url.pathname)){const morningHandled=await morningPreview.handle(req,res,url);if(morningHandled)return;}
if(mediaSkillsPreview.owns(url.pathname)){const mediaHandled=await mediaSkillsPreview.handle(req,res,url);if(mediaHandled)return;}
if(materialsAgentPreview.owns(url.pathname)){const materialsAgentHandled=await materialsAgentPreview.handle(req,res,url);if(materialsAgentHandled)return;}
if(portalMePreview.owns(url.pathname)){const portalMeHandled=await portalMePreview.handle(req,res,url);if(portalMeHandled)return;}
if(url.pathname==='/api/public/feedback'||url.pathname.startsWith('/api/public/feedback/')||url.pathname==='/api/console/feedback'||url.pathname.startsWith('/api/console/feedback/')){
 return await feedbackRoutes(req,res,url,{
  json,readJson:ctx.readJson,getBase:async()=>base,enforceLimit:()=>{},recordAudit:async()=>{},
  getSession:()=>signedIn?session:null,getAccount:()=>account,
  requireConsoleAccess:(_request,response)=>{
   if(hasConsolePreviewAccess())return session;
   json(response,signedIn?403:401,{ok:false,code:signedIn?'console_forbidden':'login_required',message:signedIn?'当前账号没有管理平台权限。':'请先登录管理平台。'});
   return null;
  },
  requireCsrf:ctx.requireCsrf,
  listActivities:async()=>feedbackActivityChoices(feedbackPreviewEvents()),
  resolveActivity:async id=>{
   const activity=feedbackActivityChoices(feedbackPreviewEvents()).find(event=>event.id===id);
   return activity?{...activity,recipients:[{email:'activity-owner@example.test',name:'合成活动负责人'}]}:null;
  },
  sendActivityMail:async()=>({ok:true,transport:'synthetic'}),
  sendResolutionMail:async()=>({ok:true,transport:'synthetic'}),
  resolveFeedbackEmail:async({session,account,body})=>session?(account.notificationEmail||account.email):String(body.contactEmail||''),
  resolveReplyEmail:async row=>String(row['反馈人邮箱']||''),
  canViewActivity:async(activityId,session)=>{
   if(!activityId)return true;
   if(session.role==='super_admin'||['preview-admin','synthetic-suzhou-chair','synthetic-blood-chair','synthetic-organizer'].includes(session.username))return true;
   return false;
  },
  managementUrl:`http://127.0.0.1:${process.env.PORT||3121}/console/feedback`,
 });
}
if(url.pathname==='/api/public/cranes'){
 if(req.method==='POST'&&(!signedIn||!ctx.requireCsrf(req,res))){if(!signedIn)json(res,401,{ok:false,message:'请先登录'});return;}
 return await craneRoutes(req,res,url,{base,session:signedIn?session:null,json,readJson:ctx.readJson,audit:ctx.audit});
}
if(url.pathname==='/api/community/messages'||url.pathname.startsWith('/api/community/messages/')){if(!signedIn)return json(res,401,{ok:false});if(!previewPermissions.includes('community'))return json(res,403,{ok:false});if(req.method!=='GET'&&!ctx.requireCsrf(req,res))return;return await messageRoutes(req,res,url,{base,session,json,readJson:ctx.readJson,audit:ctx.audit});}
// 千纸鹤寄语审核：与留言墙同一道社区门禁，PATCH 只改合成 CRANE_TABLE 行的状态。
if(url.pathname==='/api/community/cranes'||url.pathname.startsWith('/api/community/cranes/')){if(!signedIn)return json(res,401,{ok:false});if(!previewPermissions.includes('community'))return json(res,403,{ok:false});if(req.method!=='GET'&&!ctx.requireCsrf(req,res))return;return await craneAdminRoutes(req,res,url,{base,session,json,readJson:ctx.readJson,audit:ctx.audit});}
if(url.pathname==='/api/public/tasks'||url.pathname.startsWith('/api/public/tasks/')){
 if(!signedIn)return json(res,401,{ok:false,code:'login_required',message:'请先登录。'});
 return await publicTaskRoutes(req,res,url,{json,readJson:ctx.readJson,getBase:async()=>base,recordAudit:async()=>{},enforceLimit:()=>{},requirePortalSession:()=>signedIn?session:null,requireCsrf:ctx.requireCsrf,ownsBusinessRef:(s,ref)=>ref===s.username,businessAccountRef:s=>s.username,accountStars:previewAccountStars,tables:TASK_PREVIEW_TABLES,config:{}});
}
if(reimbursementHandler&&(url.pathname==='/api/reimbursements'||url.pathname.startsWith('/api/reimbursements/'))){
 if(!signedIn)return json(res,401,{ok:false,code:'login_required',message:'请先登录。'});
 if(req.method!=='GET'&&!ctx.requireCsrf(req,res))return;
 return await reimbursementHandler(req,res,url,reimbursementActor());
}
ctx.getWishlist=async()=>previewWishlist;
if(specialPreviewEnabled){ctx.getAuthorityBase=async()=>base;ctx.getEventAuthority=async()=>organizationAuthority({...account,accountId:session.username,role:session.role,status:'启用'},base,(await workflow.publicRead()).events,{workspaceRoster});}
if(activityPreview){ctx.getAuthorityBase=async()=>base;ctx.getEventAuthority=activityPreview.getEventAuthority;}
const handled=await workflowRoutes(req,res,url,ctx);if(handled!==false)return handled;
if(url.pathname.startsWith('/api/'))return json(res,404,{ok:false,message:'合成界面测试不提供此接口'});await staticFile(req,res,url);
}catch(error){if(process.env.PREVIEW_DEBUG_ERRORS==='1')console.error(error);const f=apiFailure(error);json(res,f.status,f.payload);}});
server.listen(Number(process.env.PORT||3121),'127.0.0.1',()=>{
 if(bloodAttendancePreview)console.log(`Blood preview navigation: http://127.0.0.1:${process.env.PORT||3121}/preview/blood-attendance\nBlood attendance examples: http://127.0.0.1:${process.env.PORT||3121}/console/events?event=${monthlyDemo._id}&scheduleTask=checkins&rosterView=list (synthetic organizer; no external writes)`);
 console.log(`Synthetic workflow UI: http://127.0.0.1:${process.env.PORT||3121}/console/workflow?event=${serviceDemo._id} (no external writes)\nMonthly review: http://127.0.0.1:${process.env.PORT||3121}/console/workflow?event=${monthlyDemo._id}&tab=hours`);
 if(specialPreview)console.log(`Special activities: http://127.0.0.1:${process.env.PORT||3121}/events/workflow:${specialPreview.provinceId}\nComponent donation: http://127.0.0.1:${process.env.PORT||3121}/events/workflow:${specialPreview.componentId}\nAdmin centre: http://127.0.0.1:${process.env.PORT||3121}/console/admin`);
 if(projectPeoplePreview)console.log(`Project people: http://127.0.0.1:${process.env.PORT||3121}/console/events?draft=${projectPeoplePreview.id} (synthetic identities only)`);
});
