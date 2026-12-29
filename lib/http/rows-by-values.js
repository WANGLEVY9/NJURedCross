import {assertRequestActive,awaitWithinRequest} from './request-budget.js';
import {readPagedRows} from './paged-rows.js';

const identifier=value=>`\`${String(value).replace(/`/g,'``')}\``;
const quote=value=>`'${String(value).replace(/'/g,"''")}'`;
const throttled=error=>Number(error?.response?.status)===429||/\b429\b/.test(String(error?.message||''));
async function backoff(){
 let timer;
 try{await awaitWithinRequest(new Promise(resolve=>{timer=setTimeout(resolve,700);}));}
 finally{clearTimeout(timer);}
}
const invalidPage=()=>new Error('条件查询失败或数据不完整');

function validatePage(batch,limit){
 if(!Array.isArray(batch)||batch.length>limit||batch.readMeta?.truncated||batch.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw invalidPage();
 return batch;
}

/** Local row bound only. An upstream failure must never trigger batch splitting. */
export class RowsLimitExceeded extends Error {
 constructor(){super('条件查询超过读取上限');}
}

// A short page proves the end of the result. A speculative request beyond
// that point may fail, but actual rows there would contradict that boundary.
async function readWave(fetchPage,count,limit){
 const results=await awaitWithinRequest(Promise.allSettled(Array.from({length:count},(_,i)=>fetchPage(i))));
 assertRequestActive();
 for(const result of results)if(result.status==='fulfilled')validatePage(result.value,limit);
 const end=results.findIndex(r=>r.status==='fulfilled'&&r.value.length<limit);
 if(end>=0){
  if(results.slice(end+1).some(r=>r.status==='fulfilled'&&r.value.length))throw invalidPage();
  results.length=end+1;
 }
 const fatal=results.find(r=>r.status==='rejected'&&!throttled(r.reason));
 if(fatal)throw fatal.reason;
 const retry=results.findIndex(r=>r.status==='rejected');
 if(retry<0)return {pages:results.map(r=>r.value),limited:false};

 // Offsets can shift during backoff. Never splice a page fetched before a
 // throttle onto one fetched after it. Resume serially at the first gap.
 const pages=results.slice(0,retry).map(r=>r.value);
 await backoff();
 for(let i=retry;i<count;i++){
  const batch=validatePage(await fetchPage(i),limit);
  pages.push(batch);
  if(batch.length<limit)break;
 }
 return {pages,limited:true};
}

// Only callers that select row IDs, accept ID ordering and set a hard cap opt
// in. Do not speculate on either of the first two pages or the overflow probe.
async function orderedPages(client,statement,maxRows){
 const size=1000,step=size-1;
 const configured=Number(process.env.PLATFORM_PAGED_READ_CONCURRENCY);
 let ceiling=Number.isSafeInteger(configured)&&configured>=1&&configured<=16?Math.min(4,configured):4;
 const rows=[];
 let width=1;
 for(;;){
  assertRequestActive();
  const remaining=maxRows-rows.length;
  // Every page repeats the previous last ID. A moving offset can otherwise
  // skip a row without producing a duplicate, especially out of order.
  const overlap=rows.length&&remaining?1:0;
  const limit=remaining?Math.min(size,remaining+overlap):1;
  const count=Math.min(width,Math.max(1,Math.floor(remaining/step)));
  const fetchPage=async index=>{
   assertRequestActive();
   const offset=rows.length-overlap+index*step;
   const batch=await client.query(`${statement} ORDER BY \`_id\` LIMIT ${limit} OFFSET ${offset}`);
   assertRequestActive();
   return batch;
  };
  const {pages,limited}=await readWave(fetchPage,count,limit);
  if(limited)ceiling=1;
  for(const batch of pages){
   if(overlap&&(!batch[0]?._id||batch[0]._id!==rows.at(-1)._id))throw invalidPage();
   if(rows.length+batch.length-overlap>maxRows)throw new RowsLimitExceeded();
   rows.push(...batch.slice(overlap));
   if(batch.length<limit)return rows;
  }
  if(rows.length>size)width=Math.min(ceiling,width*2);
 }
}

/** Server-owned table/column names; bounded, fresh, exact-value reads. */
export async function rowsByValues(client,table,column,values,columns='*',{maxRows,orderedById=false}={}){
 if(maxRows!==undefined&&(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000))throw new TypeError('条件查询行数上限无效');
 const unique=[...new Set(values)];
 if(!unique.length)return [];
 // Memory fixtures and older non-SQL adapters only; never fall back on SQL errors.
 if(!client.query)return (await readPagedRows(client,table,{pageSize:1000,maxRows:maxRows??100000,requireComplete:true})).filter(row=>unique.includes(row[column]));
 const select=where=>`SELECT ${columns} FROM ${identifier(table)} WHERE ${identifier(column)} IN (${where})`;
 if(orderedById){
  if(maxRows===undefined||unique.length>100)throw new TypeError('有序分页需要单组查询和明确的行数上限');
  return orderedPages(client,select(unique.map(quote).join(',')),maxRows);
 }
 // SeaTable counts the SQL endpoint as a write and throttles it separately;
 // one short back-off keeps bounded reads alive without masking real errors.
 const query=async sql=>{
  try{return await client.query(sql);}
  catch(error){
   if(!throttled(error))throw error;
   await backoff();
   assertRequestActive();
   return await client.query(sql);
  }
 };
 const rows=[];
 for(let start=0;start<unique.length;start+=100){
  const where=unique.slice(start,start+100).map(quote).join(',');
  for(let offset=0;offset<=100000;offset+=1000){
   // Only an explicit cap permits a one-row probe beyond the default page budget.
   if(offset===100000&&maxRows===undefined)throw new RowsLimitExceeded();
   assertRequestActive();
   // At the exact cap a one-row probe distinguishes a complete result from overflow.
   const limit=maxRows===undefined?1000:Math.min(1000,maxRows-rows.length+1);
   const batch=await query(`${select(where)} LIMIT ${limit} OFFSET ${offset}`);
   assertRequestActive();
   validatePage(batch,limit);
   if(maxRows!==undefined&&rows.length+batch.length>maxRows)throw new RowsLimitExceeded();
   rows.push(...batch);
   if(batch.length<1000)break;
  }
 }
 return rows;
}
