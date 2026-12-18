// Pure staging notification renderer. No SMTP, database, or network operations.
const categories=Object.freeze({electrical:'Electrical',maintenance:'Property maintenance',equipment:'Equipment repairs',technical:'Technical Services',other:'Other'});
const refPattern=/^TEST-VES-\d{4}-\d{6,16}$/;
const realPattern=/^VES-\d{4}-\d{6,16}$/;
const html=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Intentionally conservative, single ASCII mailbox; no display names or lists.
function mailbox(value) {
  if(typeof value!=='string'||value.length>254||/[\r\n\x00-\x1f\x7f]/.test(value))return null;
  const match=/^([A-Za-z0-9!#$%&'*+/=?^_\x60{|}~.-]+)@([A-Za-z0-9.-]+)$/.exec(value);
  if(!match)return null;
  const [,local,domain]=match;
  if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..'))return null;
  const labels=domain.split('.');
  if(labels.length<2||labels.some(l=>!l||l.length>63||!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(l)))return null;
  return {address:value};
}
export function notificationConfig(env) {
  // Disabled by default. Configuration alone does not send any mail.
  if(env.VES_EMAIL_ENABLED!=='yes')return null;
  if(env.VES_MODE==='production'){
    if(env.VES_PRODUCTION_MAIL_READY!=='yes')return null;
    const address='hello@vaughnelectrical.com.au';
    if(env.VES_EMAIL_FROM!==address||env.VES_EMAIL_TEST_TO!==address)throw Error('Invalid production mailbox');
    return {from:{address},to:{address},origin:'https://vaughnelectrical.com.au',mode:'production'};
  }
  if(env.VES_MODE!=='staging')return null;
  const from=mailbox(env.VES_EMAIL_FROM),to=mailbox(env.VES_EMAIL_TEST_TO);
  if(!from||!to)throw Error('Configure a single authenticated sender and approved test recipient.');
  let origin;
  try{origin=new URL(env.STAGING_ORIGIN);}catch{throw Error('Invalid staging origin');}
  if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password)throw Error('Invalid staging origin');
  return {from,to,origin:origin.origin,mode:'staging'};
}
function field(value,max,optional=false){
  if(optional&&(value===undefined||value===null||value===''))return '';
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))throw Error('Invalid notification field');
  return value;
}
export function renderNotification(enquiry,env) {
  const config=notificationConfig(env);
  if(!config)return null;
  const ref=enquiry.reference;
  if(typeof ref!=='string'||!(config.mode==='production'?realPattern:refPattern).test(ref))throw Error('Reference does not match environment');
  if(!Object.hasOwn(categories,enquiry.category))throw Error('Invalid notification category');
  const date=new Date(enquiry.created_at);
  if(!enquiry.created_at||Number.isNaN(date.getTime()))throw Error('Invalid received time');
  const received=new Intl.DateTimeFormat('en-AU',{dateStyle:'medium',timeStyle:'long',timeZone:'Australia/Sydney'}).format(date);
  const category=categories[enquiry.category];
  const count=Number(enquiry.photo_count||0);const photoText=Number.isInteger(count)&&count>0&&count<=5?'Photographs: '+count+' — view securely in administration':'Photographs: not included';
  const customer=field(enquiry.customer,120),phone=field(enquiry.telephone,40),location=field(enquiry.location,120),description=field(enquiry.description,3000);
  const reply=mailbox(enquiry.email);
  const email=reply?.address??'Not supplied or unsupported';
  const link=config.origin+'/admin/enquiries/'+encodeURIComponent(ref);
  const rows=[['Reference',ref],['Received',received],['Customer',customer],['Telephone',phone],['Email',email],['Location',location],['Category',category]];
  const notice=config.mode==='production'?'PRIVATE — customer enquiry':'PRIVATE STAGING — fictional enquiry only';
  const subject=(config.mode==='production'?'New VES enquiry | ':'[TEST] VES enquiry | ')+ref+' | '+category;
  const text=['VAUGHN ELECTRICAL SERVICES',notice,'',...rows.map(([k,v])=>k+': '+v),'','Job description',description,'',photoText,'View in administration: '+link,'','This is not a booking or a quotation.'].join('\n');
  const body='<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>'+html(subject)+'</title></head><body style="margin:0;background:#eef5fb;color:#12324d;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="16"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fff;border:1px solid #c9dced;border-radius:12px"><tr><td style="padding:24px"><div style="font-size:48px;font-weight:800;letter-spacing:-.045em;color:#1d6fb8">VES</div><h1 style="font-size:22px;margin:6px 0">Vaughn Electrical Services</h1><p style="color:#58728a">'+html(notice)+'</p><h2 style="font-size:18px">New enquiry</h2><table width="100%" cellspacing="0" cellpadding="8" style="background:#eef5fb;border-collapse:collapse">'+rows.map(([k,v])=>'<tr><th scope="row" align="left" style="color:#58728a;font-size:14px;width:105px">'+html(k)+'</th><td style="overflow-wrap:anywhere">'+html(v)+'</td></tr>').join('')+'</table><h2 style="font-size:18px">Job description</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+html(description).replace(/\r\n|\r|\n/g,'<br>')+'</p><p style="color:#58728a">' +html(photoText)+'</p><p><a href="'+html(link)+'" style="display:inline-block;background:#1d6fb8;color:white;padding:12px 18px;text-decoration:none;border-radius:6px">View enquiry in administration</a></p><p style="font-size:13px;color:#58728a">This is not a booking or a quotation.</p></td></tr></table></td></tr></table></body></html>';
  return {from:{name:'VES Enquiry System',...config.from},to:config.to,...(reply?{replyTo:reply}:{}),subject,text,html:body,messageId:'<'+ref.toLowerCase()+'@'+config.from.address.split('@')[1].toLowerCase()+'>'};
}
