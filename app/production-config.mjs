// Fixed, non-secret production mail settings. Explicit overrides (including no) win.
// The dedicated DB identity prevents these defaults from enabling staging delivery.
export function productionEnvironment(env){
  if((env.VES_MODE||'production')!=='production'||env.DB_NAME!=='u752325701_ves_prod'||env.DB_USER!=='u752325701_ves_prod')return env;
  return {VES_MODE:'production',VES_ADMIN_USER:'ves-admin',VES_ADMIN_ENABLED:'yes',VES_ACCEPT_ENQUIRIES:'yes',VES_PHOTOS_ENABLED:'yes',VES_EMAIL_ENABLED:'yes',VES_PRODUCTION_MAIL_READY:'yes',VES_EMAIL_FROM:'hello@vaughnelectrical.com.au',VES_EMAIL_TEST_TO:'hello@vaughnelectrical.com.au',VES_SMTP_USER:'hello@vaughnelectrical.com.au',VES_EMAIL_MIN_OUTBOX_ID:'1',...env};
}
export function productionAdminReady(env){
  return env.VES_ADMIN_ENABLED==='yes'&&typeof env.VES_ADMIN_USER==='string'&&/^[A-Za-z0-9_.-]{3,64}$/.test(env.VES_ADMIN_USER)&&typeof env.VES_ADMIN_PASSWORD==='string'&&env.VES_ADMIN_PASSWORD.length>=32&&env.VES_ADMIN_PASSWORD.length<=256&&!/[\x00-\x1f\x7f]/.test(env.VES_ADMIN_PASSWORD)&&env.VES_ADMIN_PASSWORD!==env.VES_SMTP_PASSWORD&&env.VES_ADMIN_PASSWORD!==env.DB_PASSWORD&&env.VES_ADMIN_PASSWORD!==env.STAGING_PASSWORD;
}
export function productionConfig(env){
  env=productionEnvironment(env);
  const mode=env.VES_MODE||'production';
  if(mode!=='production')throw Error('Production entry point requires production mode');
  const origin='https://vaughnelectrical.com.au';
  const dbReady=env.DB_NAME==='u752325701_ves_prod'&&env.DB_USER==='u752325701_ves_prod'&&!!env.DB_PASSWORD&&!!env.DB_HOST;
  const open=dbReady&&env.VES_LAUNCH_VERIFIED!=='no'&&env.VES_PRODUCTION_MAIL_READY==='yes'&&productionAdminReady(env)&&env.VES_ACCEPT_ENQUIRIES==='yes'&&env.VES_EMAIL_ENABLED==='yes'&&env.VES_EMAIL_FROM==='hello@vaughnelectrical.com.au'&&env.VES_EMAIL_TEST_TO==='hello@vaughnelectrical.com.au'&&env.VES_SMTP_USER==='hello@vaughnelectrical.com.au'&&!!env.VES_SMTP_PASSWORD&&env.VES_EMAIL_MIN_OUTBOX_ID==='1';
  return {mode,origin,dbReady,open,photosReady:dbReady&&env.VES_PHOTOS_ENABLED==='yes',adminReady:dbReady&&productionAdminReady(env)};
}

// Commercial intake is enabled by the approved production release, not by a claim that a live transaction has been tested. Set VES_ACCEPT_ENQUIRIES=no (or legacy VES_LAUNCH_VERIFIED=no) to close intake.
