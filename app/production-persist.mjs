import {referenceYear,reference} from './validation.mjs';
import {persistPhotos} from './photos.mjs';
export async function persist(pool,d,hash,photos=[]){
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=? FOR UPDATE',[d.requestId]);
    if(existing.length){await conn.rollback();return existing[0].request_hash===hash?{reference:existing[0].reference,replayed:true}:{conflict:true};}
    const year=referenceYear();await conn.execute('INSERT INTO ves_counters(ref_year,next_number) VALUES (?,1) ON DUPLICATE KEY UPDATE ref_year=ref_year',[year]);
    const [rows]=await conn.execute('SELECT next_number FROM ves_counters WHERE ref_year=? FOR UPDATE',[year]);const ref=reference(year,Number(rows[0].next_number),'production');
    await conn.execute('UPDATE ves_counters SET next_number=next_number+1 WHERE ref_year=?',[year]);
    const [insert]=await conn.execute('INSERT INTO ves_enquiries(reference,request_id,request_hash,customer,telephone,email,location,category,description,acknowledged_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))',[ref,d.requestId,hash,d.customer,d.telephone,d.email||null,d.location,d.category,d.description]);
    await persistPhotos(conn,insert.insertId,photos);
    await conn.execute("INSERT INTO ves_events(enquiry_id,event_type,created_at) VALUES (?,'received',UTC_TIMESTAMP(6))",[insert.insertId]);await conn.execute('INSERT INTO ves_notification_outbox(enquiry_id,created_at) VALUES (?,UTC_TIMESTAMP(6))',[insert.insertId]);await conn.commit();return {reference:ref,replayed:false};
  }catch(err){await conn.rollback().catch(()=>{});if(['ER_DUP_ENTRY','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(err.code)){const [existing]=await conn.execute('SELECT reference,request_hash FROM ves_enquiries WHERE request_id=?',[d.requestId]);if(existing.length)return existing[0].request_hash===hash?{reference:existing[0].reference,replayed:true}:{conflict:true};}throw err;}finally{conn.release();}
}
