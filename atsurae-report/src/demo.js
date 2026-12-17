// 見本の数字（sites.demo = 1 のお店）。外部の設定をする前に、レポートの見え方を確かめるために使う。
// 同じお店・同じ月なら毎回同じ数字になる。

const PROFILES = {
  'bien-manger': {
    visits: 1850,
    queries: [
      ['ビアンマンジェ 京都', 9.8, 0.42],
      ['京都 和牛 カウンター', 6.4, 0.06],
      ['新町通 レストラン', 8.1, 0.05],
      ['京都 フレンチ 和牛', 11.6, 0.02],
      ['京都 記念日 ディナー カウンター', 14.2, 0.01],
      ['四条 ディナー 個室', 18.5, 0.004],
      ['bien manger kyoto', 2.1, 0.35],
      ['京都 かまど ご飯 ディナー', 5.3, 0.08],
    ],
    pages: ['/', '/cuisine/', '/en/', '/space/', '/chef/'],
    countries: [['Japan', 0.71], ['United States', 0.09], ['Taiwan', 0.06], ['Australia', 0.04], ['France', 0.03]],
    referers: [['www.google.com', 0.46], ['(直接・ブックマーク)', 0.21], ['www.instagram.com', 0.17], ['tabelog.com', 0.08], ['l.facebook.com', 0.02]],
    clicks: { reserve_click: 64, tel_click: 31, map_click: 48, instagram_click: 57 },
    speed: { score: 82, lcp: 2600, cls: 0.02, tbt: 120 },
  },
  'will-english': {
    visits: 640,
    queries: [
      ['松阪 英会話', 7.2, 0.07],
      ['will英会話', 1.4, 0.55],
      ['松阪 子供 英語教室', 12.8, 0.02],
      ['松阪 英検 対策', 15.3, 0.015],
      ['松阪市 英会話 大人', 9.6, 0.04],
      ['三重 オンライン英会話 対面', 22.4, 0.005],
      ['松阪 英語 幼児', 10.9, 0.03],
    ],
    pages: ['/', '/courses.html', '/kids.html', '/access.html', '/teachers.html'],
    countries: [['Japan', 0.96], ['United States', 0.02], ['Philippines', 0.01]],
    referers: [['www.google.com', 0.52], ['(直接・ブックマーク)', 0.24], ['line.me', 0.12], ['www.instagram.com', 0.07]],
    clicks: { line_click: 38, map_click: 22, trial_click: 17 },
    speed: { score: 91, lcp: 1900, cls: 0.01, tbt: 60 },
  },
};

const GENERIC = {
  visits: 900,
  queries: [['お店の名前', 2, 0.4], ['地域 業種', 9, 0.05], ['地域 業種 おすすめ', 14, 0.02]],
  pages: ['/', '/menu/', '/access/'],
  countries: [['Japan', 0.9], ['United States', 0.04]],
  referers: [['www.google.com', 0.5], ['(直接・ブックマーク)', 0.3]],
  clicks: { reserve_click: 30, tel_click: 12, map_click: 20 },
  speed: { score: 85, lcp: 2300, cls: 0.03, tbt: 90 },
};

export function demoData(site, month) {
  const p = PROFILES[site.slug] || GENERIC;
  const rand = seeded(`${site.slug}:${month}`);
  const wobble = (n, w = 0.15) => Math.max(0, Math.round(n * (1 - w + rand() * 2 * w)));

  const visits = wobble(p.visits);
  const prevVisits = wobble(p.visits, 0.2);
  const queries = p.queries.map(([q, pos, ctr]) => {
    const impressions = wobble(Math.round(4200 / (pos + 2)), 0.3);
    return { query: q, impressions, clicks: Math.round(impressions * ctr), position: Math.round(pos * 10) / 10 };
  });
  const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
  const clicks = Object.fromEntries(Object.entries(p.clicks).map(([k, v]) => [k, wobble(v)]));
  const prevClicks = Object.fromEntries(Object.entries(p.clicks).map(([k, v]) => [k, wobble(v, 0.25)]));

  const booking =
    site.booking_slug
      ? {
          status: 'ok',
          confirmed: wobble(86),
          cancelled: wobble(7),
          prevConfirmed: wobble(80),
          weekdays: [18, 9, 0, 11, 12, 16, 22].map((n) => wobble(n)),
          hours: { 10: wobble(14), 11: wobble(12), 13: wobble(17), 14: wobble(15), 15: wobble(11), 16: wobble(9), 18: wobble(8) },
          menus: [
            { name: 'カット', n: wobble(38) },
            { name: 'カット＋カラー', n: wobble(27) },
            { name: 'ジェルネイル（ワンカラー）', n: wobble(14) },
          ],
        }
      : { status: 'off' };

  return {
    month,
    demo: true,
    traffic: {
      status: 'ok',
      visits,
      pageviews: Math.round(visits * (2.1 + rand() * 0.6)),
      prevVisits,
      pages: p.pages.map((path, i) => ({ path, views: Math.round((visits * 1.3) / (i + 1.2)) })),
      countries: p.countries.map(([name, r]) => ({ name, visits: Math.round(visits * r) })),
      devices: [
        { name: 'mobile', visits: Math.round(visits * 0.74) },
        { name: 'desktop', visits: Math.round(visits * 0.22) },
        { name: 'tablet', visits: Math.round(visits * 0.04) },
      ],
      referers: p.referers.map(([name, r]) => ({ name, visits: Math.round(visits * r) })),
    },
    search: {
      status: 'ok',
      clicks: sum(queries, 'clicks') + wobble(40),
      impressions: sum(queries, 'impressions') + wobble(900),
      prevClicks: wobble(sum(queries, 'clicks'), 0.25),
      prevImpressions: wobble(sum(queries, 'impressions') + 900, 0.25),
      position: Math.round((8 + rand() * 4) * 10) / 10,
      queries: queries.sort((a, b) => b.impressions - a.impressions),
      pages: [],
    },
    clicks: { status: 'ok', counts: clicks, prev: prevClicks },
    booking,
    speed: { status: 'ok', ...p.speed },
  };
}

function seeded(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
