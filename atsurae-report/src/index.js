// ATSURAE 月次レポート
//
// 毎月の流れ:
//   3日 9:00  先月分の数字を集め、お店ごとにレポートの下書きを作る → ATSURAE に「下書きができました」メール
//   その後    管理画面（/admin/）で自動の「気づき」を見ながら一言コメントを書き、送信ボタンでお店に届ける
// 10分ごと    お店のサイトが開けるか確認し、止まったら ATSURAE にすぐ知らせる
//
//   /r/:token               お店向けのレポート（Web 版）
//   /api/admin/...          管理画面の API（ADMIN_TOKEN が必要）

import { collect, lastMonthJst } from './collect.js';
import { insights } from './insights.js';
import { renderReport } from './render.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'r' && parts[1]) return viewReport(env, parts[1]);
      if (parts[0] !== 'api') return env.ASSETS.fetch(request);
      if (parts[1] === 'admin') {
        if (!(await isAdmin(request, env))) return json({ error: '合言葉が違います。' }, 401);
        return adminApi(request, env, ctx, url, parts.slice(2));
      }
      return json({ error: 'ページが見つかりません。' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: err.message || 'エラーが起きました。' }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    if (event.cron === '*/10 * * * *') {
      ctx.waitUntil(checkAll(env));
    } else {
      ctx.waitUntil(generateAll(env, lastMonthJst(new Date(event.scheduledTime))).then((r) => notifyDrafts(env, r)));
    }
  },
};

/* ---------- レポートを作る ---------- */

async function activeSites(env) {
  return (await env.DB.prepare('SELECT * FROM sites WHERE active = 1 ORDER BY id').all()).results;
}

export async function generateAll(env, month, onlySlug) {
  const sites = (await activeSites(env)).filter((s) => !onlySlug || s.slug === onlySlug);
  const results = [];
  // お店ごとに順番に（外部 API の回数制限に配慮して並列にしない）
  for (const site of sites) {
    try {
      results.push(await generateOne(env, site, month));
    } catch (err) {
      console.error(site.slug, err);
      results.push({ slug: site.slug, error: String(err.message || err) });
    }
  }
  return { month, results };
}

async function generateOne(env, site, month) {
  const existing = await env.DB.prepare('SELECT id, status FROM reports WHERE site_id = ? AND month = ?').bind(site.id, month).first();
  if (existing?.status === 'sent') return { slug: site.slug, skipped: '送信済み' };
  const data = await collect(env, site, month);
  const hints = insights(data);
  if (existing) {
    // 作り直し（コメントは残す）
    await env.DB.prepare('UPDATE reports SET data_json = ?, hints_json = ?, created_at = datetime(\'now\') WHERE id = ?')
      .bind(JSON.stringify(data), JSON.stringify(hints), existing.id)
      .run();
  } else {
    await env.DB.prepare('INSERT INTO reports (site_id, month, data_json, hints_json, token) VALUES (?, ?, ?, ?, ?)')
      .bind(site.id, month, JSON.stringify(data), JSON.stringify(hints), crypto.randomUUID())
      .run();
  }
  return { slug: site.slug, ok: true, hints: hints.length };
}

async function notifyDrafts(env, { month, results }) {
  const ok = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => r.error);
  const lines = [
    `${month} のレポートの下書きが ${ok} 件できました。`,
    '管理画面で一言コメントを書き、送信してください。',
    `${env.PUBLIC_URL}/admin/`,
    ...(failed.length ? ['', '作れなかったお店:', ...failed.map((f) => `- ${f.slug}: ${f.error}`)] : []),
  ];
  await sendMail(env, { to: env.ADMIN_EMAIL, subject: `【ATSURAE】${month} 月次レポートの下書き`, text: lines.join('\n') });
}

/* ---------- お店向けの Web 版 ---------- */

async function viewReport(env, token) {
  const r = await env.DB.prepare('SELECT r.*, s.name, s.owner_name, s.slug FROM reports r JOIN sites s ON s.id = r.site_id WHERE r.token = ?')
    .bind(token)
    .first();
  // 下書きはお店からは見えない（管理画面のプレビューは API から取る）
  if (!r || r.status !== 'sent') {
    return new Response('レポートが見つかりません。', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const html = renderReport(r, r, { webUrl: null });
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  });
}

/* ---------- 管理画面の API ---------- */

async function adminApi(request, env, ctx, url, p) {
  const method = request.method;

  // GET /api/admin/reports?month=YYYY-MM
  if (method === 'GET' && p[0] === 'reports' && !p[1]) {
    const month = url.searchParams.get('month') || lastMonthJst();
    const rows = await env.DB.prepare(
      `SELECT r.id, r.month, r.status, r.comment, r.hints_json, r.token, r.sent_at, r.created_at,
              s.slug, s.name, s.owner_email, s.demo
       FROM reports r JOIN sites s ON s.id = r.site_id WHERE r.month = ? ORDER BY s.id`,
    )
      .bind(month)
      .all();
    const sites = await activeSites(env);
    return json({
      month,
      reports: rows.results.map((r) => ({ ...r, hints: JSON.parse(r.hints_json), hints_json: undefined })),
      sites: sites.map((s) => ({ slug: s.slug, name: s.name, down: !!s.down_since })),
    });
  }

  // POST /api/admin/generate { month, slug? }  下書きを作る・作り直す
  if (method === 'POST' && p[0] === 'generate') {
    const body = await request.json().catch(() => ({}));
    const month = /^\d{4}-\d{2}$/.test(body.month || '') ? body.month : lastMonthJst();
    return json(await generateAll(env, month, body.slug));
  }

  // POST /api/admin/check  稼働確認をすぐ実行
  if (method === 'POST' && p[0] === 'check') {
    return json(await checkAll(env));
  }

  if (p[0] === 'reports' && /^\d+$/.test(p[1] || '')) {
    const id = Number(p[1]);
    const report = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first();
    if (!report) return json({ error: 'レポートが見つかりません。' }, 404);

    // GET /api/admin/reports/:id/preview  下書きの見た目（HTML）
    if (method === 'GET' && p[2] === 'preview') {
      const site = await env.DB.prepare('SELECT * FROM sites WHERE id = ?').bind(report.site_id).first();
      return new Response(renderReport(site, report), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }

    // PUT /api/admin/reports/:id { comment }
    if (method === 'PUT' && !p[2]) {
      const body = await request.json();
      const comment = String(body.comment ?? '').slice(0, 2000);
      await env.DB.prepare('UPDATE reports SET comment = ? WHERE id = ?').bind(comment || null, id).run();
      return json({ ok: true });
    }

    // POST /api/admin/reports/:id/send { test?: true }
    if (method === 'POST' && p[2] === 'send') {
      const body = await request.json().catch(() => ({}));
      const site = await env.DB.prepare('SELECT * FROM sites WHERE id = ?').bind(report.site_id).first();
      if (report.status === 'sent' && !body.test) return json({ error: 'すでに送信済みです。' }, 409);
      const to = body.test ? env.ADMIN_EMAIL : site.owner_email;
      const [y, m] = report.month.split('-').map(Number);
      const webUrl = `${env.PUBLIC_URL}/r/${report.token}`;
      const html = renderReport(site, report, { webUrl: body.test ? null : webUrl });
      await sendMail(env, {
        to,
        subject: `${body.test ? '【確認用】' : ''}${site.name}｜${y}年${m}月のサイトレポート`,
        html,
        text: `${site.name} ${y}年${m}月のサイトレポート\n${report.comment || ''}\n\nブラウザで開く: ${webUrl}`,
        replyTo: env.ADMIN_EMAIL,
      });
      if (!body.test) await env.DB.prepare("UPDATE reports SET status = 'sent', sent_at = datetime('now') WHERE id = ?").bind(id).run();
      return json({ ok: true, to });
    }
  }

  return json({ error: 'ページが見つかりません。' }, 404);
}

/* ---------- サイトの稼働確認 ---------- */

export async function checkAll(env) {
  const sites = (await activeSites(env)).filter((s) => !s.demo);
  const results = await Promise.all(sites.map((s) => checkOne(env, s)));
  // 古い記録を消す
  await env.DB.prepare("DELETE FROM checks WHERE at < datetime('now', '-100 days')").run();
  return { checked: results.length, results };
}

async function checkOne(env, site) {
  const started = Date.now();
  let ok = false;
  let status = null;
  let detail = '';
  try {
    const res = await fetch(site.url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'ATSURAE-uptime/1.0' },
      signal: AbortSignal.timeout(15_000),
      cf: { cacheTtl: 0 },
    });
    status = res.status;
    ok = res.status < 500 && res.status !== 404;
    if (!ok) detail = `HTTP ${res.status}`;
  } catch (err) {
    detail = err.name === 'TimeoutError' ? '15秒たっても応答なし' : String(err.message || err);
  }
  const ms = Date.now() - started;
  await env.DB.prepare("INSERT INTO checks (site_id, at, ok, status, ms) VALUES (?, datetime('now'), ?, ?, ?)")
    .bind(site.id, ok ? 1 : 0, status, ms)
    .run();

  if (ok) {
    if (site.down_since) {
      await env.DB.prepare("UPDATE incidents SET ended_at = datetime('now') WHERE site_id = ? AND ended_at IS NULL").bind(site.id).run();
      await sendMail(env, {
        to: env.ADMIN_EMAIL,
        subject: `【復旧】${site.name} のサイトが開けるようになりました`,
        text: `${site.url}\n止まり始め（UTC）: ${site.down_since}`,
      });
    }
    if (site.fail_count || site.down_since) await env.DB.prepare('UPDATE sites SET fail_count = 0, down_since = NULL WHERE id = ?').bind(site.id).run();
    return { slug: site.slug, ok, status, ms };
  }

  // 1回の失敗は一時的なことが多いので、2回続いたら「止まった」と判断して知らせる
  const fails = site.fail_count + 1;
  if (fails === 2) {
    await env.DB.prepare("UPDATE sites SET fail_count = ?, down_since = datetime('now', '-10 minutes') WHERE id = ?").bind(fails, site.id).run();
    await env.DB.prepare("INSERT INTO incidents (site_id, started_at, detail) VALUES (?, datetime('now', '-10 minutes'), ?)").bind(site.id, detail).run();
    await sendMail(env, {
      to: env.ADMIN_EMAIL,
      subject: `【停止】${site.name} のサイトが開けません`,
      text: `${site.url}\n内容: ${detail}\n20分続けて開けない状態です。確認してください。`,
    });
  } else {
    await env.DB.prepare('UPDATE sites SET fail_count = ? WHERE id = ?').bind(fails, site.id).run();
  }
  return { slug: site.slug, ok, status, ms, detail };
}

/* ---------- メール ---------- */

async function sendMail(env, { to, subject, html, text, replyTo }) {
  if (!env.RESEND_API_KEY) {
    // 開発中・設定前はログに出すだけ
    console.log(`[mail] to=${to} subject=${subject}\n${text || ''}`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, text, reply_to: replyTo }),
  });
  if (!res.ok) throw new Error(`メールを送れませんでした（${res.status}）: ${(await res.text()).slice(0, 200)}`);
}

/* ---------- 小物 ---------- */

async function isAdmin(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!given) return false;
  // 長さの違いで手がかりを与えないよう、ハッシュどうしで比べる
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(env.ADMIN_TOKEN))]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

