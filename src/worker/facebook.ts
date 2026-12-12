import type { Env } from './env.ts';

// Facebook Page publishing through the Graph API. The Page id and a Page access token are secrets
// (wrangler secret put FB_PAGE_ID / FB_PAGE_TOKEN); the token goes in a header, is never logged and never returned.
// Nothing here is called by the AI: staff approve a draft first.

export const fbConfigured = (env: Env) => !!env.FB_PAGE_ID?.trim() && !!env.FB_PAGE_TOKEN?.trim();

const graph = (env: Env, path: string) => `https://graph.facebook.com/${env.FB_API_VERSION?.trim() || env.WHATSAPP_API_VERSION?.trim() || 'v24.0'}/${path}`;
const auth = (env: Env) => ({ authorization: `Bearer ${env.FB_PAGE_TOKEN?.trim()}` });
const page = (env: Env) => encodeURIComponent(env.FB_PAGE_ID?.trim() ?? '');

/** A short, safe reason from a Graph error body (never the token). */
async function graphError(r: Response, where: string): Promise<Error> {
  let msg = '';
  try { const j = (await r.json()) as { error?: { message?: string; code?: number } }; msg = `${j.error?.code ?? ''} ${j.error?.message ?? ''}`.trim(); } catch { /* not JSON */ }
  return new Error(`fb_${where}_${r.status}${msg ? `: ${msg.slice(0, 200)}` : ''}`);
}

export interface FbCheckResult { ok: boolean; name?: string; followers?: number | null; error?: string }

/** Read-only check: the Page's name (and follower count when allowed). Never logs the token. */
export async function fbCheck(env: Env): Promise<FbCheckResult> {
  if (!fbConfigured(env)) return { ok: false, error: 'not_configured' };
  try {
    const r = await fetch(graph(env, `${page(env)}?fields=name,followers_count`), { headers: auth(env) });
    if (!r.ok) return { ok: false, error: (await graphError(r, 'page')).message };
    const j = (await r.json()) as { name?: string; followers_count?: number };
    return { ok: true, name: j.name?.slice(0, 120), followers: typeof j.followers_count === 'number' ? j.followers_count : null };
  } catch (e) { return { ok: false, error: String((e as Error).message ?? e).slice(0, 200) }; }
}

export interface FbPhoto { data: ArrayBuffer; mime: string }

/**
 * Send one post to the Page: every photo is uploaded unpublished, then one feed post attaches them.
 * `scheduleAt` (10 minutes to 30 days ahead) makes Facebook publish it later. `cambodia` asks Facebook to prefer people in
 * Cambodia (preferred audience: it steers distribution, it does not guarantee views or hide the post from others).
 * If Facebook refuses the audience field the post is sent once more without it.
 */
export async function fbPublish(env: Env, x: { caption: string; photos: FbPhoto[]; scheduleAt: Date | null; cambodia: boolean }): Promise<{ id: string; targeted: boolean }> {
  if (!fbConfigured(env)) throw new Error('fb_not_configured');
  const ids: string[] = [];
  for (const p of x.photos.slice(0, 10)) {
    const fd = new FormData();
    fd.append('source', new Blob([p.data], { type: p.mime }), 'photo');
    fd.append('published', 'false');
    const r = await fetch(graph(env, `${page(env)}/photos`), { method: 'POST', headers: auth(env), body: fd });
    if (!r.ok) throw await graphError(r, 'photo');
    const j = (await r.json()) as { id?: string };
    if (!j.id) throw new Error('fb_photo_no_id');
    ids.push(j.id);
  }
  const send = async (targeted: boolean) => {
    const body: Record<string, unknown> = { message: x.caption.slice(0, 3000), attached_media: ids.map((id) => ({ media_fbid: id })) };
    if (x.scheduleAt) { body.published = false; body.scheduled_publish_time = Math.floor(x.scheduleAt.getTime() / 1000); }
    if (targeted) body.feed_targeting = { geo_locations: { countries: ['KH'] } };
    return fetch(graph(env, `${page(env)}/feed`), { method: 'POST', headers: { ...auth(env), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };
  let targeted = x.cambodia;
  let r = await send(targeted);
  if (!r.ok && targeted) { targeted = false; r = await send(false); }
  if (!r.ok) throw await graphError(r, 'feed');
  const j = (await r.json()) as { id?: string };
  if (!j.id) throw new Error('fb_feed_no_id');
  return { id: j.id, targeted };
}
