// 月次レポートの数字を集める。
// どの取得先も、設定がない・失敗したときは { status: 'off' | 'error' } を返し、
// レポートのその欄だけ「未設定」「取得できませんでした」と出す（全体は止めない）。

import { googleAccessToken } from './google.js';
import { demoData } from './demo.js';

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 'YYYY-MM' の月の範囲（日本時間）を返す */
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  const start = `${month}-01`;
  const end = `${month}-${pad(last)}`;
  // UTC での範囲（日本時間の 1日 0:00 = 前日 15:00 UTC）
  const utcStart = new Date(Date.UTC(y, m - 1, 1) - JST_OFFSET_MS);
  const utcEnd = new Date(Date.UTC(y, m, 1) - JST_OFFSET_MS);
  return { start, end, days: last, utcStart, utcEnd };
}

export function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 日本時間で見た「先月」 */
export function lastMonthJst(now = new Date()) {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const ym = `${jst.getUTCFullYear()}-${String(jst.getUTCMonth() + 1).padStart(2, '0')}`;
  return prevMonth(ym);
}

export async function collect(env, site, month) {
  if (site.demo) return { ...demoData(site, month), health: await health(env, site, month) };

  const [traffic, search, clicks, booking, speed, health_] = await Promise.all([
    safe(() => cfTraffic(env, site, month)),
    safe(() => searchConsole(env, site, month)),
    safe(() => clickEvents(env, site, month)),
    safe(() => bookingStats(env, site, month)),
    safe(() => pageSpeed(env, site)),
    health(env, site, month),
  ]);
  return { month, traffic, search, clicks, booking, speed, health: health_ };
}

async function safe(fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(err);
    return { status: 'error', message: String(err.message || err).slice(0, 200) };
  }
}

/* ---------- Cloudflare Web Analytics（訪問数・ページ・国・端末・参照元） ---------- */

async function cfGraphql(env, query, variables) {
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors?.length) throw new Error(body.errors?.[0]?.message || `Cloudflare ${res.status}`);
  return body.data.viewer.accounts[0];
}

async function cfTraffic(env, site, month) {
  if (!site.cf_site_tag || !env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return { status: 'off' };
  const query = `query ($account: String!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject, $prev: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject) {
    viewer { accounts(filter: { accountTag: $account }) {
      total: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 1) { count sum { visits } }
      prevTotal: rumPageloadEventsAdaptiveGroups(filter: $prev, limit: 1) { count sum { visits } }
      pages: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 5, orderBy: [count_DESC]) { count dimensions { requestPath } }
      countries: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 5, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { countryName } }
      devices: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 5, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { deviceType } }
      referers: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 6, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { refererHost } }
    } }
  }`;
  const r = monthRange(month);
  const p = monthRange(prevMonth(month));
  const acc = await cfGraphql(env, query, {
    account: env.CF_ACCOUNT_ID,
    filter: { siteTag: site.cf_site_tag, date_geq: r.start, date_leq: r.end },
    prev: { siteTag: site.cf_site_tag, date_geq: p.start, date_leq: p.end },
  });
  const ownHost = new URL(site.url).hostname.replace(/^www\./, '');
  return {
    status: 'ok',
    visits: acc.total[0]?.sum.visits || 0,
    pageviews: acc.total[0]?.count || 0,
    prevVisits: acc.prevTotal[0]?.sum.visits || 0,
    pages: acc.pages.map((g) => ({ path: g.dimensions.requestPath, views: g.count })),
    countries: acc.countries.map((g) => ({ name: g.dimensions.countryName, visits: g.sum.visits })),
    devices: acc.devices.map((g) => ({ name: g.dimensions.deviceType, visits: g.sum.visits })),
    referers: acc.referers
      .map((g) => ({ name: g.dimensions.refererHost || '(直接・ブックマーク)', visits: g.sum.visits }))
      .filter((x) => !x.name.replace(/^www\./, '').endsWith(ownHost))
      .slice(0, 5),
  };
}

/* ---------- クリック計測（予約・電話・地図などのボタン） ---------- */

async function clickEvents(env, site, month) {
  if (!site.ae_dataset || !env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return { status: 'off' };
  if (!/^[a-z0-9_]+$/i.test(site.ae_dataset)) throw new Error('データセット名が正しくありません');
  const sql = (m) => {
    const r = monthRange(m);
    const t = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
    return `SELECT blob1 AS name, SUM(_sample_interval) AS n FROM ${site.ae_dataset}
      WHERE timestamp >= toDateTime('${t(r.utcStart)}') AND timestamp < toDateTime('${t(r.utcEnd)}')
      GROUP BY name ORDER BY n DESC`;
  };
  const run = async (q) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
      body: q,
    });
    if (!res.ok) throw new Error(`Analytics Engine ${res.status}`);
    const body = await res.json();
    return Object.fromEntries(body.data.map((row) => [row.name, Number(row.n)]));
  };
  const [now, prev] = await Promise.all([run(sql(month)), run(sql(prevMonth(month)))]);
  return { status: 'ok', counts: now, prev };
}

/* ---------- Google Search Console（検索されたことば・表示回数・順位） ---------- */

async function searchConsole(env, site, month) {
  if (!site.gsc_property || !env.GOOGLE_SA_JSON) return { status: 'off' };
  const token = await googleAccessToken(env, 'https://www.googleapis.com/auth/webmasters.readonly');
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site.gsc_property)}/searchAnalytics/query`;
  const query = async (m, dimensions, rowLimit) => {
    const r = monthRange(m);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate: r.start, endDate: r.end, dimensions, rowLimit, dataState: 'all' }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error?.message || `Search Console ${res.status}`);
    return body.rows || [];
  };
  const [total, prevTotal, queries, pages] = await Promise.all([
    query(month, [], 1),
    query(prevMonth(month), [], 1),
    query(month, ['query'], 50),
    query(month, ['page'], 5),
  ]);
  const t = total[0] || { clicks: 0, impressions: 0, position: 0 };
  const pt = prevTotal[0] || { clicks: 0, impressions: 0, position: 0 };
  return {
    status: 'ok',
    clicks: t.clicks,
    impressions: t.impressions,
    position: round1(t.position),
    prevClicks: pt.clicks,
    prevImpressions: pt.impressions,
    queries: queries.map((q) => ({
      query: q.keys[0],
      clicks: q.clicks,
      impressions: q.impressions,
      position: round1(q.position),
    })),
    pages: pages.map((p) => ({ page: p.keys[0], clicks: p.clicks, impressions: p.impressions })),
  };
}

/* ---------- 予約システム ---------- */

async function bookingStats(env, site, month) {
  if (!site.booking_slug || !env.BOOKING_DB) return { status: 'off' };
  const db = env.BOOKING_DB;
  const shop = await db.prepare('SELECT id FROM shops WHERE slug = ?').bind(site.booking_slug).first();
  if (!shop) return { status: 'error', message: '予約システムにお店が見つかりません' };
  const r = monthRange(month);
  const p = monthRange(prevMonth(month));
  const from = `${r.start}T00:00`;
  const to = `${r.end}T99:99`;

  const byStatus = await db
    .prepare('SELECT status, COUNT(*) AS n FROM bookings WHERE shop_id = ? AND start_at BETWEEN ? AND ? GROUP BY status')
    .bind(shop.id, from, to)
    .all();
  const prev = await db
    .prepare("SELECT COUNT(*) AS n FROM bookings WHERE shop_id = ? AND status = 'confirmed' AND start_at BETWEEN ? AND ?")
    .bind(shop.id, `${p.start}T00:00`, `${p.end}T99:99`)
    .first();
  // 曜日・時間帯（来店が決まっている予約だけ）
  const rows = await db
    .prepare(
      `SELECT start_at, m.name AS menu FROM bookings b JOIN menus m ON m.id = b.menu_id
       WHERE b.shop_id = ? AND b.status = 'confirmed' AND b.start_at BETWEEN ? AND ?`,
    )
    .bind(shop.id, from, to)
    .all();

  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const hours = {};
  const menus = {};
  for (const b of rows.results) {
    const [d, t] = b.start_at.split('T');
    weekdays[new Date(`${d}T00:00:00Z`).getUTCDay()]++;
    const h = Number(t.slice(0, 2));
    hours[h] = (hours[h] || 0) + 1;
    menus[b.menu] = (menus[b.menu] || 0) + 1;
  }
  const count = (s) => byStatus.results.find((x) => x.status === s)?.n || 0;
  return {
    status: 'ok',
    confirmed: count('confirmed'),
    cancelled: count('cancelled'),
    prevConfirmed: prev?.n || 0,
    weekdays,
    hours,
    menus: Object.entries(menus)
      .map(([name, n]) => ({ name, n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5),
  };
}

/* ---------- 表示速度（PageSpeed Insights、スマホ） ---------- */

export async function pageSpeed(env, site) {
  const u = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  u.searchParams.set('url', site.url);
  u.searchParams.set('strategy', 'mobile');
  u.searchParams.set('category', 'performance');
  if (env.PSI_API_KEY) u.searchParams.set('key', env.PSI_API_KEY);
  const res = await fetch(u, { signal: AbortSignal.timeout(90_000) });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || `PageSpeed ${res.status}`);
  const lh = body.lighthouseResult;
  const ms = (id) => lh.audits[id]?.numericValue ?? null;
  return {
    status: 'ok',
    score: Math.round((lh.categories.performance.score || 0) * 100),
    lcp: ms('largest-contentful-paint'),
    cls: lh.audits['cumulative-layout-shift']?.numericValue ?? null,
    tbt: ms('total-blocking-time'),
  };
}

/* ---------- サイトの健康（稼働率・停止・ドメイン期限） ---------- */

async function health(env, site, month) {
  const r = monthRange(month);
  const t = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  const c = await env.DB.prepare('SELECT COUNT(*) AS total, SUM(ok) AS ok FROM checks WHERE site_id = ? AND at >= ? AND at < ?')
    .bind(site.id, t(r.utcStart), t(r.utcEnd))
    .first();
  const inc = await env.DB.prepare(
    'SELECT started_at, ended_at FROM incidents WHERE site_id = ? AND started_at < ? AND (ended_at IS NULL OR ended_at >= ?) ORDER BY started_at',
  )
    .bind(site.id, t(r.utcEnd), t(r.utcStart))
    .all();
  const expires = site.domain_expires || (await rdapExpiry(site.url).catch(() => null));
  return {
    status: 'ok',
    checks: c?.total || 0,
    uptime: c?.total ? Math.round((c.ok / c.total) * 10000) / 100 : null,
    incidents: inc.results.map((i) => ({
      start: i.started_at,
      minutes: Math.max(1, Math.round(((i.ended_at ? Date.parse(`${i.ended_at}Z`) : Date.now()) - Date.parse(`${i.started_at}Z`)) / 60000)),
    })),
    domainExpires: expires,
  };
}

// .com などは RDAP でドメインの期限が取れる（.jp は取れないので手で入れる）
async function rdapExpiry(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (host.endsWith('.jp')) return null;
  const res = await fetch(`https://rdap.org/domain/${host}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const body = await res.json();
  const ev = body.events?.find((e) => e.eventAction === 'expiration');
  return ev ? ev.eventDate.slice(0, 10) : null;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
