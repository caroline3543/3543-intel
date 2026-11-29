const productionProject = 'nrksysaynoklqzhyhnmd.supabase.co';

export function gameApiConfig(env = process.env) {
  const {GAME_API_URL: base, GAME_API_PUBLIC_KEY: key, GAME_SITE_TOKEN: token} = env;
  if (!base || !key || !token) return null;
  try {
    const url = new URL(base);
    if (env.VERCEL_ENV && env.VERCEL_ENV !== 'production' &&
        (url.hostname === productionProject || url.origin !== env.STATE_3573_PREVIEW_API_ORIGIN)) return null;
    return {base:url.origin, key, token};
  } catch {
    return null;
  }
}

export const isAttendancePreview = (env = process.env) =>
  env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'fix/3573-event-reliability-preview';

export function attendancePreviewConfig(env=process.env) {
  if (!isAttendancePreview(env)) return null;
  const {ATTENDANCE_QA_URL:base,ATTENDANCE_QA_KEY:key,ATTENDANCE_QA_TOKEN:token}=env;
  if (!base||!key||!token) return null;
  try {
    const url=new URL(base);
    if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co'))return null;
    return {base:url.origin,key,token};
  } catch {return null;}
}
