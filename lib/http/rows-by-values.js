import {assertRequestActive} from './request-budget.js';
import {readPagedRows} from './paged-rows.js';

const identifier=value=>`\`${String(value).replace(/`/g,'``')}\``;
const quote=value=>`'${String(value).replace(/'/g,"''")}'`;
const throttled=error=>Number(error?.response?.status)===429||/\b429\b/.test(String(error?.message||''));

/** Local row bound only. An upstream failure must never trigger batch splitting. */
export class RowsLimitExceeded extends Error {
 constructor(){super('条件查询超过读取上限');}
}

/** Server-owned table/column names; bounded, fresh, exact-value reads. */
export async function rowsByValues(client,table,column,values,columns='*',{maxRows}={}){
 if(maxRows!==undefined&&(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000))throw new TypeError('条件查询行数上限无效');
 const unique=[...new Set(values)];
 if(!unique.length)return [];
 // Memory fixtures and older non-SQL adapters only; never fall back on SQL errors.
 if(!client.query)return (await readPagedRows(client,table,{pageSize:1000,maxRows:maxRows??100000,requireComplete:true})).filter(row=>unique.includes(row[column]));
 // SeaTable counts the SQL endpoint as a write and throttles it separately;
 // one short back-off keeps bounded reads alive without masking real errors.
 const query=async sql=>{
  try{return await client.query(sql);}
  catch(error){
   if(!throttled(error))throw error;
   await new Promise(resolve=>setTimeout(resolve,700));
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
   const batch=await query(`SELECT ${columns} FROM ${identifier(table)} WHERE ${identifier(column)} IN (${where}) LIMIT ${limit} OFFSET ${offset}`);
   assertRequestActive();
   if(!Array.isArray(batch)||batch.length>limit||batch.readMeta?.truncated||batch.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw new Error('条件查询失败或数据不完整');
   if(maxRows!==undefined&&rows.length+batch.length>maxRows)throw new RowsLimitExceeded();
   rows.push(...batch);
   if(batch.length<1000)break;
  }
 }
 return rows;
}
