import {randomUUID} from 'node:crypto';
import {notificationConfig,renderNotification} from './notification-render.mjs';

const maxAttempts=4;
const waitSeconds=[60,300,1800];
export function workerConfig(env){
  const mail=notificationConfig(env);
  if(!mail)return null;
  const min=env.VES_EMAIL_MIN_OUTBOX_ID;
  // A deliberate activation boundary. Inaugural staging record is never eligible.
  if(typeof min!=='string'||!/^[1-9]\d{0,19}$/.test(min)||BigInt(min)<(mail.mode==='production'?1n:2n)||BigInt(min)>18446744073709551615n)throw Error('Configure a valid new-outbox activation boundary.');
  if(!env.VES_SMTP_PASSWORD||env.VES_SMTP_USER!==mail.from.address)throw Error('Configure authenticated SMTP credentials.');
  if(!env.DB_NAME||!env.DB_USER||!env.DB_PASSWORD||!env.DB_HOST)throw Error('Missing DB configuration');
  if(mail.mode==='production'&&(env.DB_NAME!=='u752325701_ves_prod'||env.DB_USER!=='u752325701_ves_prod'))throw Error('Production database mismatch');
  return {min,mail};
}
export function classifyFailure(err,attempt){
  const code=Number(err?.responseCode);
  // Explicit negative SMTP response means rejection, not acceptance.
  // Transport interruption after DATA may have accepted the message.
  if(Number.isInteger(code)&&code>=400&&code<500){
    return attempt<maxAttempts?{state:'retry_wait',delay:waitSeconds[attempt-1],error:'SMTP_'+code}:{state:'failed',delay:0,error:'SMTP_'+code};
  }
  if(Number.isInteger(code)&&code>=500&&code<600)return {state:'failed',delay:0,error:'SMTP_'+code};
  return {state:'uncertain',delay:0,error:'SMTP_OUTCOME_UNKNOWN'};
}
export function createOutboxStore(pool,min,mode='staging'){
  if(!['production','staging'].includes(mode))throw Error('Invalid mode');
  const prefix=mode==='production'?'VES-%':'TEST-VES-%';
  return {
    async claim(){
      const conn=await pool.getConnection();
      try{
        await conn.query('SET SESSION innodb_lock_wait_timeout=5');
        await conn.beginTransaction();
        // An expired sender may have delivered successfully. Never blindly retry.
        await conn.execute("UPDATE ves_notification_outbox o JOIN ves_enquiries e ON e.id=o.enquiry_id SET o.state='uncertain',o.last_error='LEASE_EXPIRED',o.lease_token=NULL,o.lease_expires_at=NULL WHERE o.id>=? AND e.reference LIKE ? AND o.state='sending' AND o.lease_expires_at<=UTC_TIMESTAMP(6)",[min,prefix]);
        const [rows]=await conn.execute("SELECT CAST(o.id AS CHAR) AS outbox_id,o.attempt_count,e.reference,e.created_at,e.customer,e.telephone,e.email,e.location,e.category,e.description,(SELECT COUNT(*) FROM ves_photos p WHERE p.enquiry_id=e.id AND p.storage_status='verified') AS photo_count FROM ves_notification_outbox o JOIN ves_enquiries e ON e.id=o.enquiry_id WHERE o.id>=? AND e.reference LIKE ? AND (o.state='pending' OR (o.state='retry_wait' AND o.next_attempt_at<=UTC_TIMESTAMP(6))) AND o.attempt_count<4 ORDER BY o.id LIMIT 1 FOR UPDATE",[min,prefix]);
        if(!rows.length){await conn.commit();return null;}
        const row=rows[0],token=randomUUID();
        const [updated]=await conn.execute("UPDATE ves_notification_outbox SET state='sending',attempt_count=attempt_count+1,lease_token=?,lease_expires_at=DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 120 SECOND),next_attempt_at=NULL WHERE id=?",[token,row.outbox_id]);
        if(updated.affectedRows!==1)throw Error('Claim failed');
        await conn.commit();
        return {...row,attempt:Number(row.attempt_count)+1,token};
      }catch(err){await conn.rollback().catch(()=>{});throw err;}
      finally{conn.release();}
    },
    async finish(job,result){
      const [r]=await pool.execute("UPDATE ves_notification_outbox SET state=?,last_error=?,message_id=?,next_attempt_at=CASE WHEN ? > 0 THEN DATE_ADD(UTC_TIMESTAMP(6),INTERVAL ? SECOND) ELSE NULL END,sent_at=CASE WHEN ?='sent' THEN UTC_TIMESTAMP(6) ELSE sent_at END,lease_token=NULL,lease_expires_at=NULL WHERE id=? AND state='sending' AND lease_token=? AND lease_expires_at>UTC_TIMESTAMP(6)",[result.state,result.error??null,result.messageId??null,result.delay??0,result.delay??0,result.state,job.outbox_id,job.token]);
      if(r.affectedRows!==1)throw Error('Lease lost; delivery requires reconciliation');
    }
  };
}
export async function runOnce({env,store,transport}){
  const config=workerConfig(env);
  if(!config)return {state:'disabled'};
  const job=await store.claim();
  if(!job)return {state:'idle'};
  if(typeof job.outbox_id!=='string'||!/^[1-9]\d{0,19}$/.test(job.outbox_id)||BigInt(job.outbox_id)<BigInt(config.min))throw Error('Claim outside activation boundary');
  let message;
  try{message=renderNotification(job,env);if(!message)throw Error('Renderer disabled');}
  catch{await store.finish(job,{state:'failed',error:'RENDER_INVALID',delay:0});return {state:'failed'};}
  let result;
  try{
    const info=await transport.sendMail(message);
    // A single approved recipient. No recipients accepted means definite failure only
    // if the provider gave a negative SMTP response; otherwise hold for reconciliation.
    result=Array.isArray(info.accepted)&&info.accepted.length===1&&Array.isArray(info.rejected)&&info.rejected.length===0?{state:'sent',messageId:message.messageId,delay:0}:{state:'uncertain',messageId:message.messageId,error:'SMTP_OUTCOME_UNKNOWN',delay:0};
  }catch(err){result={...classifyFailure(err,job.attempt),messageId:message.messageId};}
  // Do not try a second send if persisting the final state fails.
  await store.finish(job,result);
  return {state:result.state};
}
