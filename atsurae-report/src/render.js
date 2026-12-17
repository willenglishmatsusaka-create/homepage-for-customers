// レポートの見た目。メール本文と Web 版で同じ HTML を使う。
// メールソフトで崩れないよう、表（table）と style 属性だけで組んでいる。

import { CLICK_LABELS, fmt, pctChange } from './insights.js';

const C = { ink: '#1f2a3a', sub: '#5b6573', line: '#e4ded4', paper: '#f6f3ee', card: '#ffffff', accent: '#9a7b4f', up: '#3c7a4f', down: '#a2493c' };
const SERIF = "'Shippori Mincho','Hiragino Mincho ProN','Yu Mincho',serif";
const SANS = "'Noto Sans JP','Hiragino Sans','Yu Gothic',Meiryo,sans-serif";

const COUNTRY_JA = {
  Japan: '日本', 'United States': 'アメリカ', Taiwan: '台湾', 'South Korea': '韓国', China: '中国', 'Hong Kong': '香港',
  Australia: 'オーストラリア', France: 'フランス', 'United Kingdom': 'イギリス', Germany: 'ドイツ', Singapore: 'シンガポール',
  Thailand: 'タイ', Philippines: 'フィリピン', Canada: 'カナダ', Italy: 'イタリア', Spain: 'スペイン',
};
const DEVICE_JA = { mobile: 'スマホ', desktop: 'パソコン', tablet: 'タブレット' };
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export function renderReport(site, report, { webUrl } = {}) {
  const d = JSON.parse(report.data_json);
  const [y, m] = report.month.split('-').map(Number);
  const title = `${y}年${m}月のサイトレポート`;

  const body = [
    header(site, title, d.demo),
    report.comment ? commentBlock(report.comment) : '',
    summaryBlock(d),
    searchBlock(d.search),
    trafficBlock(d.traffic),
    clicksBlock(d.clicks),
    bookingBlock(d.booking),
    healthBlock(d.health, d.speed),
    footer(webUrl),
  ].join('');

  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(site.name)}｜${title}</title></head>
<body style="margin:0;padding:0;background:${C.paper};color:${C.ink};font-family:${SANS};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px">${body}</table>
</td></tr></table></body></html>`;
}

/* ---------- 部品 ---------- */

function header(site, title, demo) {
  return row(`
    <div style="font-family:'Cormorant Garamond',Georgia,serif;letter-spacing:.32em;font-size:12px;color:${C.accent}">ATSURAE&nbsp;by&nbsp;Will</div>
    <div style="font-family:${SERIF};font-size:24px;line-height:1.5;margin:10px 0 2px">${esc(site.name)}</div>
    <div style="font-size:14px;color:${C.sub}">${title}</div>
    ${site.owner_name ? `<div style="font-size:14px;margin-top:18px">${esc(site.owner_name)}</div>` : ''}
    <div style="font-size:14px;line-height:1.9;margin-top:6px;color:${C.ink}">先月のホームページの様子をお届けします。</div>
    ${demo ? `<div style="margin-top:12px;font-size:12px;color:${C.down}">※ これは見本の数字で作ったレポートです。</div>` : ''}
  `, 'padding:8px 4px 20px');
}

function commentBlock(text) {
  return card('今月のひとこと', `<div style="font-size:15px;line-height:2;white-space:pre-wrap">${esc(text)}</div>`, `border-left:3px solid ${C.accent}`);
}

function summaryBlock(d) {
  const tiles = [];
  if (d.traffic?.status === 'ok') {
    tiles.push(tile('訪問数', fmt(d.traffic.visits), change(d.traffic.visits, d.traffic.prevVisits), 'サイトを見に来た回数'));
    tiles.push(tile('ページを見た回数', fmt(d.traffic.pageviews), '', '1回の訪問で何ページも見ると増えます'));
  }
  if (d.search?.status === 'ok') {
    tiles.push(tile('Google 検索での表示', fmt(d.search.impressions), change(d.search.impressions, d.search.prevImpressions), '検索結果にお店が出た回数'));
    tiles.push(tile('検索からのクリック', fmt(d.search.clicks), change(d.search.clicks, d.search.prevClicks), '検索結果から来た人'));
  }
  if (d.clicks?.status === 'ok') {
    const key = ['reserve_click', 'line_click', 'tel_click', 'trial_click'].find((k) => k in d.clicks.counts);
    if (key) tiles.push(tile(`${CLICK_LABELS[key]}が押された`, fmt(d.clicks.counts[key]), change(d.clicks.counts[key], d.clicks.prev?.[key]), 'お問い合わせ・予約の入口'));
  }
  if (d.booking?.status === 'ok') {
    tiles.push(tile('予約（来店）', `${fmt(d.booking.confirmed)}件`, change(d.booking.confirmed, d.booking.prevConfirmed), 'この月に来店予定だった予約'));
  }
  if (!tiles.length) return '';
  // 2列に並べる
  let rows = '';
  for (let i = 0; i < tiles.length; i += 2) {
    rows += `<tr><td width="50%" valign="top" style="padding:6px">${tiles[i]}</td><td width="50%" valign="top" style="padding:6px">${tiles[i + 1] || ''}</td></tr>`;
  }
  return card('数字のまとめ', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:-6px">${rows}</table>`);
}

function tile(label, value, delta, note) {
  return `<div style="background:${C.paper};border-radius:6px;padding:14px 14px 12px">
    <div style="font-size:12px;color:${C.sub}">${label}</div>
    <div style="font-family:${SERIF};font-size:26px;line-height:1.3;margin-top:4px">${value}</div>
    <div style="font-size:12px;margin-top:2px;min-height:16px">${delta}</div>
    <div style="font-size:11px;color:${C.sub};margin-top:4px;line-height:1.5">${note}</div>
  </div>`;
}

function change(now, prev) {
  const ch = pctChange(now, prev);
  if (ch === null) return '';
  if (ch === 0) return `<span style="color:${C.sub}">先月と同じ</span>`;
  const up = ch > 0;
  return `<span style="color:${up ? C.up : C.down}">${up ? '▲' : '▼'} 先月より ${Math.abs(ch)}%</span>`;
}

function searchBlock(s) {
  if (!s) return '';
  if (s.status !== 'ok') return card('Google で検索されたことば', off(s, 'Search Console'));
  const rows = s.queries.slice(0, 10).map((q) => [esc(q.query), fmt(q.impressions), fmt(q.clicks), `${q.position}位`]);
  return card(
    'Google で検索されたことば',
    `<div style="font-size:13px;color:${C.sub};line-height:1.8;margin-bottom:10px">お店のサイトが検索結果に出たときの、検索されたことばです（表示回数の多い順）。</div>` +
      table(['ことば', '表示', 'クリック', '平均順位'], rows, [null, 'right', 'right', 'right']),
  );
}

function trafficBlock(t) {
  if (!t) return '';
  if (t.status !== 'ok') return card('どこから・どのページを', off(t, 'アクセス解析'));
  const total = t.devices.reduce((s, x) => s + x.visits, 0) || 1;
  const devices = t.devices
    .filter((x) => x.visits)
    .map((x) => bar(DEVICE_JA[x.name] || x.name, x.visits, total, `${Math.round((x.visits / total) * 100)}%`))
    .join('');
  const maxRef = Math.max(1, ...t.referers.map((r) => r.visits));
  const refs = t.referers.map((r) => bar(refName(r.name), r.visits, maxRef, fmt(r.visits))).join('');
  const maxC = Math.max(1, ...t.countries.map((r) => r.visits));
  const countries = t.countries.map((r) => bar(COUNTRY_JA[r.name] || r.name, r.visits, maxC, fmt(r.visits))).join('');
  const pages = table(['ページ', '見られた回数'], t.pages.map((p) => [esc(pageName(p.path)), fmt(p.views)]), [null, 'right']);
  return card(
    'どこから・どのページを',
    sub('見られた端末') + devices + sub('どこから来たか') + refs + sub('よく見られたページ') + pages + sub('国・地域') + countries,
  );
}

function clicksBlock(c) {
  if (!c || c.status === 'off') return '';
  if (c.status !== 'ok') return card('ボタンが押された回数', off(c, 'クリック計測'));
  const entries = Object.entries(c.counts);
  if (!entries.length) return '';
  const rows = entries.map(([k, n]) => [CLICK_LABELS[k] || esc(k), fmt(n), changeShort(n, c.prev?.[k])]);
  return card(
    'ボタンが押された回数',
    `<div style="font-size:13px;color:${C.sub};line-height:1.8;margin-bottom:10px">お客様が「行動」に移った回数です。来店やお問い合わせに一番近い数字です。</div>` +
      table(['ボタン', '回数', '先月比'], rows, [null, 'right', 'right']),
  );
}

function changeShort(now, prev) {
  const ch = pctChange(now, prev);
  if (ch === null) return '—';
  return `<span style="color:${ch >= 0 ? C.up : C.down}">${ch > 0 ? '+' : ''}${ch}%</span>`;
}

function bookingBlock(b) {
  if (!b || b.status === 'off') return '';
  if (b.status !== 'ok') return card('予約', off(b, '予約システム'));
  const maxW = Math.max(1, ...b.weekdays);
  const week = b.weekdays.map((n, i) => bar(`${WEEKDAYS[i]}曜`, n, maxW, `${n}件`)).join('');
  const hours = Object.entries(b.hours).sort((a, z) => Number(a[0]) - Number(z[0]));
  const maxH = Math.max(1, ...hours.map((h) => h[1]));
  const hourBars = hours.map(([h, n]) => bar(`${h}時台`, n, maxH, `${n}件`)).join('');
  const total = b.confirmed + b.cancelled;
  return card(
    '予約',
    `<div style="font-size:14px;line-height:1.9">来店 <b>${fmt(b.confirmed)}件</b>　キャンセル ${fmt(b.cancelled)}件${total ? `（${Math.round((b.cancelled / total) * 100)}%）` : ''}</div>` +
      sub('曜日ごと') + week + sub('時間帯ごと') + hourBars +
      (b.menus.length ? sub('人気のメニュー') + table(['メニュー', '件数'], b.menus.map((x) => [esc(x.name), `${x.n}件`]), [null, 'right']) : ''),
  );
}

function healthBlock(h, sp) {
  const items = [];
  if (h?.status === 'ok') {
    if (h.uptime !== null) items.push(['稼働', h.incidents.length ? `${h.uptime}%（停止 ${h.incidents.length}回）` : `${h.uptime}%　問題なし`, !h.incidents.length]);
    else items.push(['稼働', '確認を始めたばかりです', true]);
    if (h.domainExpires) {
      const days = Math.round((Date.parse(h.domainExpires) - Date.now()) / 86400000);
      items.push(['ドメインの期限', `${h.domainExpires}（あと${days}日）${days <= 60 ? '　更新の手続きをします' : ''}`, days > 60]);
    }
    items.push(['鍵マーク（SSL）', '自動で更新しています', true]);
  }
  if (sp?.status === 'ok') {
    items.push(['スマホでの表示速度', `${sp.score}点 ／ 最初の画面まで約${(sp.lcp / 1000).toFixed(1)}秒`, sp.score >= 70]);
  } else if (sp) {
    items.push(['スマホでの表示速度', '今月は測定できませんでした', true]);
  }
  if (!items.length) return '';
  const rows = items
    .map(
      ([k, v, ok]) => `<tr>
        <td style="padding:9px 0;border-bottom:1px solid ${C.line};font-size:13px;color:${C.sub};white-space:nowrap;vertical-align:top">${k}</td>
        <td style="padding:9px 0 9px 14px;border-bottom:1px solid ${C.line};font-size:14px"><span style="color:${ok ? C.up : C.down}">●</span> ${v}</td></tr>`,
    )
    .join('');
  return card('サイトの健康', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    <div style="font-size:12px;color:${C.sub};line-height:1.8;margin-top:10px">10分ごとにサイトが開けるか確認しています。止まったときは、こちらで気づいて対応します。</div>`);
}

function footer(webUrl) {
  return row(`
    <div style="font-size:13px;line-height:1.9;color:${C.sub}">
      気になる数字や、変えてみたいところがあれば、このメールにそのまま返信してください。
      ${webUrl ? `<br><a href="${esc(webUrl)}" style="color:${C.accent}">ブラウザで開く</a>` : ''}
    </div>
    <div style="font-family:'Cormorant Garamond',Georgia,serif;letter-spacing:.28em;font-size:11px;color:${C.accent};margin-top:22px">ATSURAE&nbsp;by&nbsp;Will</div>
    <div style="font-size:11px;color:${C.sub};margin-top:4px">運営：合同会社Will</div>
  `, 'padding:18px 4px 8px');
}

/* ---------- 小さな部品 ---------- */

function row(inner, style = '') {
  return `<tr><td style="${style}">${inner}</td></tr>`;
}

function card(title, inner, extra = '') {
  return row(
    `<div style="background:${C.card};border-radius:8px;padding:20px 20px 18px;${extra}">
      <div style="font-family:${SERIF};font-size:17px;margin:0 0 12px">${title}</div>${inner}</div>`,
    'padding:0 0 14px',
  );
}

function sub(text) {
  return `<div style="font-size:12px;color:${C.accent};letter-spacing:.08em;margin:16px 0 6px">${text}</div>`;
}

function bar(label, n, max, value) {
  const w = Math.max(2, Math.round((n / max) * 100));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:3px 0"><tr>
    <td width="30%" style="font-size:13px;padding-right:8px;white-space:nowrap;overflow:hidden">${esc(label)}</td>
    <td style="vertical-align:middle"><div style="background:${C.paper};border-radius:3px;height:10px"><div style="background:${C.accent};opacity:.8;border-radius:3px;height:10px;width:${w}%"></div></div></td>
    <td width="64" align="right" style="font-size:12px;color:${C.sub};padding-left:8px;white-space:nowrap">${value}</td></tr></table>`;
}

function table(head, rows, align) {
  const th = head
    .map((h, i) => `<th align="${align[i] || 'left'}" style="font-size:11px;font-weight:normal;color:${C.sub};padding:0 0 6px ${i ? '10px' : '0'};${i ? 'white-space:nowrap;' : ''}border-bottom:1px solid ${C.line}">${h}</th>`)
    .join('');
  const tr = rows
    .map(
      (r) =>
        `<tr>${r.map((c, i) => `<td align="${align[i] || 'left'}" style="font-size:13px;padding:8px 0 8px ${i ? '10px' : '0'};${i ? 'white-space:nowrap;' : ''}border-bottom:1px solid ${C.line}">${c}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${th}</tr>${tr}</table>`;
}

function off(x, what) {
  const msg = x.status === 'off' ? `${what}の設定がまだです。` : `${what}から今月の数字を取得できませんでした。`;
  return `<div style="font-size:13px;color:${C.sub}">${msg}</div>`;
}

function refName(host) {
  if (/google\./.test(host)) return 'Google 検索';
  if (/instagram/.test(host)) return 'Instagram';
  if (/facebook/.test(host)) return 'Facebook';
  if (/line\.me/.test(host)) return 'LINE';
  if (/tabelog/.test(host)) return '食べログ';
  if (/yahoo/.test(host)) return 'Yahoo!';
  if (/bing/.test(host)) return 'Bing';
  return host.replace(/^www\./, '');
}

function pageName(path) {
  if (path === '/') return 'トップページ';
  if (path === '/en/') return 'トップページ（英語）';
  return path;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
