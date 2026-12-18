import {createHash,timingSafeEqual} from 'node:crypto';
import {verifiedPhoto} from './photos.mjs';
import {productionAdminReady} from './production-config.mjs';

const digest = value => createHash('sha256').update(value).digest();
const esc = value => String(value ?? '—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => {
  if (!value) return '—';
  const d=new Date(value);
  return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'medium',timeZone:'Australia/Sydney'}).format(d);
};
const refPattern=/^TEST-VES-\d{4}-\d{6,16}$/;
const productionRef=/^VES-\d{4}-\d{6,16}$/;
const pageSize=25;
const maxId=18446744073709551615n;
function cursor(value) {
  if (value===undefined) return null;
  if (typeof value!=='string'||!/^[1-9]\d{0,19}$/.test(value)||BigInt(value)>maxId) throw Error('Invalid cursor');
  return value;
}
export function adminCredentials(env, stagingUser, stagingPassword) {
  const user=env.VES_ADMIN_USER, pass=env.VES_ADMIN_PASSWORD;
  // Default to unavailable; never use the staging credentials as a fallback.
  if(typeof user!=='string'||!/^[A-Za-z0-9_.-]{3,64}$/.test(user)||typeof pass!=='string'||pass.length<24||pass.length>256||/[\x00-\x1f\x7f]/.test(pass)||user===stagingUser||pass===stagingPassword) return null;
  return digest(user+':'+pass);
}
export function authorised(header,expected) {
  if(!expected||typeof header!=='string'||header.length>2048||!/^Basic [A-Za-z0-9+/]+={0,2}$/i.test(header))return false;
  const encoded=header.slice(6), raw=Buffer.from(encoded,'base64');
  // Reject noncanonical encodings, even if Buffer would silently accept them.
  if(raw.toString('base64')!==encoded)return false;
  return timingSafeEqual(digest(raw),expected);
}
const css= ' :root{color-scheme:light;--bg:#eef5fb;--fg:#12324d;--muted:#58728a;--accent:#1d6fb8;--line:#c9dced}*{box-sizing:border-box}body{margin:0;background:linear-gradient(#f6fbff,var(--bg));color:var(--fg);font:16px/1.55 system-ui,sans-serif;padding:clamp(12px,4vw,40px)}main{max-width:1050px;margin:auto;background:white;border:1px solid var(--line);border-radius:18px;padding:clamp(18px,4vw,38px);box-shadow:0 14px 38px #12324d12}header{display:flex;align-items:center;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:20px;margin-bottom:22px}.mark{font-size:52px;font-weight:800;letter-spacing:-.045em;color:var(--accent);line-height:1}.brand-logo{display:block;flex:0 0 auto;width:90px;max-width:100%;height:auto}h1,h2,p{margin:0 0 12px}h1{font-size:clamp(23px,4vw,32px);line-height:1.2}h2{font-size:22px}.muted,small{color:var(--muted)}a{color:var(--accent);overflow-wrap:anywhere;text-underline-offset:3px}a:focus-visible{outline:3px solid var(--accent);outline-offset:4px}nav{display:flex;gap:18px;flex-wrap:wrap;margin-bottom:24px}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:16px 0 28px}.metric,.panel{border:1px solid var(--line);border-radius:10px;padding:16px;background:#f6fbff}.metric strong{display:block;font-size:29px;line-height:1.2;margin-bottom:5px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:12px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-size:14px}td{overflow-wrap:anywhere}.tag{display:inline-block;padding:3px 8px;border-radius:5px;background:#e3edf5;font-size:14px}.pager{margin-top:20px;display:flex;gap:20px}dl{display:grid;grid-template-columns:minmax(100px,1fr) 2fr;gap:8px 18px}dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}.description{white-space:pre-wrap;overflow-wrap:anywhere}.notice{border-left:3px solid var(--accent);padding:10px 14px;background:#eef5fb;margin-bottom:20px}.history{margin:0;padding-left:20px}footer{border-top:1px solid var(--line);margin-top:30px;padding-top:15px;color:var(--muted);font-size:13px}@media(max-width:550px){dl{grid-template-columns:1fr;gap:4px}dd{margin-bottom:12px}th,td{padding:9px 6px}}';
function layout(title,content,production=false) {
  return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+esc(title)+' | VES administration</title><style>'+css+'</style></head><body><main><header>'+(production?'<img class="brand-logo" src="/assets/ves-logo.webp" alt="VES" width="384" height="145" decoding="async">':'<span class="mark" aria-hidden="true">VES</span>')+'<div><h1>Vaughn Electrical Services</h1><span class="muted">Private administration · v1.0.0</span></div></header><nav aria-label="Administration"><a href="/admin">Overview</a><a href="/admin/enquiries">Enquiries</a><a href="/admin/system">System</a></nav><p class="notice">'+(production?'Production · Read-only · Confidential customer information':'Staging only · Read-only · Synthetic data only')+'</p>'+content+'<footer>VES · Times shown in Australia/Sydney · Close your browser session to clear cached HTTP Basic credentials where supported.</footer></main></body></html>';
}
const metric=(label,n)=>'<div class="metric"><strong>'+esc(n)+'</strong><span class="muted">'+esc(label)+'</span></div>';
function list(rows,before,showMore) {
  if(!rows.length)return '<p>No enquiries on this page.</p>'+(before?'<p><a href="/admin/enquiries">Return to newest</a></p>':'');
  return '<div class="table-wrap" tabindex="0" aria-label="Enquiries table"><table><thead><tr><th>Reference</th><th>Received</th><th>Category</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><a href="/admin/enquiries/'+encodeURIComponent(r.reference)+'">'+esc(r.reference)+'</a></td><td>'+esc(date(r.created_at))+'</td><td>'+esc(r.category)+'</td><td><span class="tag">'+esc(r.status)+'</span></td></tr>').join('')+'</tbody></table></div><div class="pager">'+(before?'<a href="/admin/enquiries">Newest enquiries</a>':'')+(showMore?'<a href="/admin/enquiries?before='+encodeURIComponent(rows.at(-1).cursor_id)+'">Older enquiries</a>':'')+'</div>';
}
function detail(row,events,outbox,photos,photoList=[]) {
  const fields=[['Reference',row.reference],['Status',row.status],['Customer',row.customer],['Telephone',row.telephone],['Email',row.email],['Job location',row.location],['Category',row.category],['Received',date(row.created_at)],['Acknowledged',date(row.acknowledged_at)],['Photo metadata records',photos],['Notification',outbox?.state??'Not queued']];
  return '<p><a href="/admin/enquiries">Back to enquiries</a></p><h2>'+esc(row.reference)+'</h2><dl>'+fields.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl><h2>Job description</h2><p class="panel description">'+esc(row.description)+'</p>'+(photoList.length?'<h2>Photographs</h2><ol>'+photoList.map(p=>'<li><a href="/admin/enquiries/'+encodeURIComponent(row.reference)+'/photos/'+encodeURIComponent(p.position)+'">View photograph '+esc(p.position)+'</a> · '+esc(Math.ceil(Number(p.byte_length)/1024))+' KiB</li>').join('')+'</ol>':'')+'<h2>Activity history</h2>'+(events.length?'<ol class="history">'+events.map(e=>'<li>'+esc(e.event_type)+' · '+esc(date(e.created_at))+'</li>').join('')+'</ol>':'<p>No recorded events.</p>')+(events.length===100?'<p class="muted">Showing the newest 100 events.</p>':'');
}
// Use the existing pool but force every admin data read into a read-only transaction.
// No migrations, schema modifications, writes, exports or photo access.
async function readOnly(pool,fn) {
  const conn=await pool.getConnection();
  try { await conn.query('START TRANSACTION READ ONLY'); return await fn(conn); }
  finally { try { await conn.rollback(); } finally { conn.release(); } }
}
async function overview(db) {
  const [counts]=await db.execute('SELECT COUNT(*) AS total, COALESCE(SUM(status = ?),0) AS received FROM ves_enquiries',['received']);
  const [queue]=await db.execute('SELECT COUNT(*) AS pending FROM ves_notification_outbox WHERE state=?',['pending']);
  const [rows]=await db.query('SELECT CAST(id AS CHAR) AS cursor_id,reference,category,status,created_at FROM ves_enquiries ORDER BY id DESC LIMIT 5');
  return '<h2>Overview</h2><div class="metrics">'+metric('Total enquiries',counts[0].total)+metric('Received',counts[0].received)+metric('Pending notifications',queue[0].pending)+'</div><h2>Recent enquiries</h2>'+list(rows,null,false)+'<p><a href="/admin/enquiries">View all enquiries</a></p>';
}
export function createAdminHandler({pool,env,stagingUser,stagingPassword,submissionsEnabled=false,photosEnabled=false}) {
  const production=env.VES_MODE==='production';
  const expected=production&&!productionAdminReady(env)?null:adminCredentials(env,stagingUser,stagingPassword);
  let failed=0,windowStart=Date.now();
  return async(req,res)=>{
    res.set({'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Authorization','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
    const reply=(status,title,body)=>res.status(status).type('html').send(layout(title,body,production));
    if(!expected)return res.status(404).type('text').send('Not found.');
    if(!authorised(req.get('authorization'),expected)){
      if(production){if(Date.now()-windowStart>=60000){failed=0;windowStart=Date.now();}if(++failed>10){res.set('Retry-After','60');return res.status(429).type('text').send('Try again shortly.');}}
      res.set('WWW-Authenticate','Basic realm="VES private administration", charset="UTF-8"');
      return res.status(401).type('text').send('Administrator authentication required.');
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){
      res.set('Allow','GET, HEAD');return res.status(405).type('text').send('Read-only administration.');
    }
    try {
      if(req.path==='/'||req.path==='')return reply(200,'Overview',await readOnly(pool,overview));
      if(req.path==='/system'){
        const body=await readOnly(pool,async db=>{
          await db.query('SELECT ref_year,next_number FROM ves_counters LIMIT 0');
          await db.query('SELECT id FROM ves_enquiries LIMIT 0');
          await db.query('SELECT storage_bucket,object_key,object_version,storage_status,verified_at FROM ves_photos LIMIT 0');
          await db.query('SELECT id FROM ves_events LIMIT 0');
          await db.query('SELECT id FROM ves_notification_outbox LIMIT 0');
          return '<h2>System</h2><dl><dt>Database</dt><dd>Five schema checks passed</dd><dt>Application</dt><dd>v1.0.0</dd><dt>Environment</dt><dd>'+(production?'Production':'Private staging')+'</dd><dt>'+(production?'Submissions':'Test submissions')+'</dt><dd>'+((production?submissionsEnabled:env.ALLOW_TEST_SUBMISSIONS==='yes')?'Enabled':'Disabled')+'</dd><dt>Photo uploads</dt><dd>'+((production&&photosEnabled&&submissionsEnabled)?'Enabled':'Disabled')+'</dd><dt>Notification delivery</dt><dd>'+(env.VES_EMAIL_ENABLED==='yes'?'Enabled in configuration; check delivery state':'Disabled')+'</dd></dl>';
        });return reply(200,'System',body);
      }
      if(req.path==='/enquiries'){
        let before;try{before=cursor(req.query.before)}catch{return reply(400,'Invalid page','<p>Invalid page cursor.</p>');}
        const rows=await readOnly(pool,async db=>{
          const select='SELECT CAST(id AS CHAR) AS cursor_id,reference,category,status,created_at FROM ves_enquiries';
          const [result]=before===null?await db.query(select+' ORDER BY id DESC LIMIT 26'):await db.execute(select+' WHERE id < ? ORDER BY id DESC LIMIT 26',[before]);return result;
        });return reply(200,'Enquiries','<h2>Enquiries</h2>'+list(rows.slice(0,pageSize),before,rows.length>pageSize));
      }
      const photoMatch=/^\/enquiries\/(VES-\d{4}-\d{6,16})\/photos\/([1-5])$/.exec(req.path);
      if(production&&photosEnabled&&photoMatch){
        const bytes=await readOnly(pool,async db=>{
          const [rows]=await db.execute("SELECT p.content_type,p.content_sha256,p.byte_length,p.storage_status,p.storage_bucket,b.image_bytes FROM ves_enquiries e JOIN ves_photos p ON p.enquiry_id=e.id JOIN ves_photo_blobs b ON b.photo_id=p.id WHERE e.reference=? AND p.position=? LIMIT 1",[photoMatch[1],Number(photoMatch[2])]);
          return verifiedPhoto(rows[0]);
        });
        if(!bytes)return res.status(404).type('text').send('Photograph unavailable.');
        res.set('Content-Disposition','inline; filename="VES-photograph-'+photoMatch[2]+'.jpg"');
        return res.status(200).type('image/jpeg').send(bytes);
      }
      const match=/^\/enquiries\/([^/]+)$/.exec(req.path);
      if(!match||!(production?productionRef:refPattern).test(match[1]))return reply(404,'Not found','<p>Enquiry not found.</p>');
      const body=await readOnly(pool,async db=>{
        const [rows]=await db.execute('SELECT CAST(id AS CHAR) AS enquiry_id,reference,customer,telephone,email,location,category,description,status,created_at,acknowledged_at FROM ves_enquiries WHERE reference=? LIMIT 1',[match[1]]);
        if(!rows.length)return null;
        const row=rows[0],id=row.enquiry_id;
        const [events]=await db.execute('SELECT event_type,created_at FROM ves_events WHERE enquiry_id=? ORDER BY id DESC LIMIT 100',[id]);
        const [outbox]=await db.execute('SELECT state FROM ves_notification_outbox WHERE enquiry_id=? LIMIT 1',[id]);
        const [photos]=await db.execute('SELECT COUNT(*) AS total FROM ves_photos WHERE enquiry_id=?',[id]);
        const [photoList]=production&&photosEnabled?await db.execute("SELECT position,byte_length FROM ves_photos WHERE enquiry_id=? AND storage_status='verified' ORDER BY position LIMIT 5",[id]):[[]];
        return detail(row,events,outbox[0],photos[0].total,photoList);
      });return body===null?reply(404,'Not found','<p>Enquiry not found.</p>'):reply(200,'Enquiry',body);
    } catch(err) {
      console.error('VES admin read failed:',typeof err.code==='string'?err.code:'INTERNAL');
      return reply(503,'Unavailable','<h2>Temporarily unavailable</h2><p>Could not retrieve enquiry data. Please try again.</p>');
    }
  };
}
