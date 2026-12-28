import {mailRecipient} from '../identity/mail-recipient.js';
import {isAccountActive} from '../permissions.js';

const key=value=>String(value||'').trim().toLowerCase();
/** Mail-only copies. Original liaison emails remain the identity used by review authorization. */
export function liaisonMailRecipients(rows,accounts){
 const byIdentity=new Map(),byPreference=new Map();
 const add=(map,keyValue,account,replace=false)=>{
  if(!keyValue)return;
  if(replace)map.set(keyValue,[account]);
  else{
   const matches=map.get(keyValue)||[];
   matches.push(account);map.set(keyValue,matches);
  }
 };
 for(const account of accounts){
  const identity=key(account.email)||key(account.username)||key(account.accountId);
  add(byIdentity,identity,account);
  add(byPreference,key(account.notificationEmail),account,true);
 }
 const valid=(value)=>{
  const text=String(value||'').trim();
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(text);
 };
 return rows.map(row=>{
  const original=String(row['邮箱']??row.email??'').trim();
  const originalKey=key(original);
  // Prefer an exact identity match. A delivery-preference match is only a
  // last resort for legacy rows whose liaison mailbox was already changed to
  // the account's notification address.
  let matches=byIdentity.get(originalKey)||[];
  const preferenceMatches=byPreference.get(originalKey)||[];
  // A direct identity match wins. A delivery preference is a legacy fallback
  // only when the address is not another account's identity.
  if(!matches.length&&preferenceMatches.length===1&&!byIdentity.has(originalKey))matches=preferenceMatches;
  // Never infer a recipient from a display name or from another person's delivery preference.
  let email=original;
  if(!matches.length)email='';
  if(matches.length>1)email='';
  if(matches.length===1){
   const account=matches[0];
   // Stopped accounts never receive management mail. A verified account uses
   // its current delivery preference. An otherwise trusted but unverified
   // account keeps the configured liaison address so reminders do not vanish
   // silently; the liaison table remains the authoritative business identity.
   if(!isAccountActive(account))email='';
   else if(account.emailVerified===true){
    const preferred=mailRecipient(account);
    email=valid(preferred)?preferred:'';
   }else email=valid(original)?original:'';
  }
  return {...row,email,邮箱:email};
 });
}
