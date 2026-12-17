// 数字から「気づき」を自動で拾う。ATSURAE が一言コメントを書くときの材料にする。
// お店には直接は見せない（コメントに使うかは書く人が決める）。

export const CLICK_LABELS = {
  reserve_click: '予約ボタン',
  tel_click: '電話ボタン',
  map_click: '地図・道順',
  line_click: 'LINE',
  instagram_click: 'Instagram',
  trial_click: '体験申し込み',
  mail_click: 'メール',
};

export function pctChange(now, prev) {
  if (!prev) return null;
  return Math.round(((now - prev) / prev) * 100);
}

export function insights(data) {
  const out = [];
  const add = (level, text) => out.push({ level, text }); // level: good | idea | warn

  const t = data.traffic;
  if (t?.status === 'ok') {
    const ch = pctChange(t.visits, t.prevVisits);
    if (ch !== null && ch >= 10) add('good', `訪問数が先月より ${ch}% 増えました（${t.prevVisits} → ${t.visits}）。`);
    if (ch !== null && ch <= -10) add('warn', `訪問数が先月より ${-ch}% 減りました（${t.prevVisits} → ${t.visits}）。季節の影響か、お知らせの更新が止まっていないか確認。`);
    const mobile = t.devices.find((d) => d.name === 'mobile');
    const total = t.devices.reduce((s, d) => s + d.visits, 0);
    if (mobile && total && mobile.visits / total >= 0.7)
      add('idea', `訪問の ${Math.round((mobile.visits / total) * 100)}% がスマホから。スマホの1画面目に予約・電話のボタンが見えているか確認。`);
    const abroad = t.countries.filter((c) => c.name !== 'Japan').reduce((s, c) => s + c.visits, 0);
    if (t.visits && abroad / t.visits >= 0.15)
      add('idea', `海外からの訪問が ${Math.round((abroad / t.visits) * 100)}%。英語ページの案内（予約方法・アクセス）を充実させる価値あり。`);
    const ig = t.referers.find((r) => /instagram/.test(r.name));
    if (ig && t.visits && ig.visits / t.visits >= 0.1)
      add('good', `Instagram から ${ig.visits} 回の訪問。投稿からサイトへの流れができています。`);
  }

  const s = data.search;
  if (s?.status === 'ok') {
    const ch = pctChange(s.impressions, s.prevImpressions);
    if (ch !== null && ch >= 15) add('good', `Google 検索での表示回数が ${ch}% 増加（${fmt(s.prevImpressions)} → ${fmt(s.impressions)}）。`);
    if (ch !== null && ch <= -15) add('warn', `Google 検索での表示回数が ${-ch}% 減少。`);
    // あと少しで1ページ目の上の方に入る言葉（表示はあるがクリックが少ない）
    const near = s.queries
      .filter((q) => q.position > 3 && q.position <= 15 && q.impressions >= 100)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 2);
    for (const q of near)
      add('idea', `「${q.query}」は月 ${fmt(q.impressions)} 回表示、平均 ${q.position} 位。この言葉をページの見出しや本文に入れると上位を狙えます。`);
    const top = s.queries.find((q) => q.position <= 3 && q.clicks >= 10);
    if (top) add('good', `「${top.query}」で平均 ${top.position} 位。`);
  }

  const c = data.clicks;
  if (c?.status === 'ok') {
    for (const [k, n] of Object.entries(c.counts)) {
      const ch = pctChange(n, c.prev?.[k]);
      if (ch !== null && Math.abs(ch) >= 25 && n >= 10)
        add(ch > 0 ? 'good' : 'warn', `${CLICK_LABELS[k] || k}が押された回数が ${ch > 0 ? '+' : ''}${ch}%（${c.prev[k]} → ${n}）。`);
    }
    const reserve = c.counts.reserve_click;
    if (data.traffic?.status === 'ok' && reserve !== undefined && data.traffic.visits) {
      const rate = (reserve / data.traffic.visits) * 100;
      if (rate < 2) add('idea', `予約ボタンを押す人は訪問の ${rate.toFixed(1)}%。ボタンの位置や文言を見直す余地あり。`);
    }
  }

  const b = data.booking;
  if (b?.status === 'ok') {
    const total = b.confirmed + b.cancelled;
    if (total && b.cancelled / total >= 0.1)
      add('warn', `キャンセルが ${Math.round((b.cancelled / total) * 100)}%（${b.cancelled}件）。前日のリマインドや、キャンセル規定の表示を検討。`);
    const days = ['日', '月', '火', '水', '木', '金', '土'];
    const open = b.weekdays.map((n, i) => ({ n, d: days[i] })).filter((x) => x.n > 0);
    if (open.length >= 3) {
      const low = open.reduce((a, x) => (x.n < a.n ? x : a));
      const high = open.reduce((a, x) => (x.n > a.n ? x : a));
      if (high.n >= low.n * 2) add('idea', `${high.d}曜は ${high.n} 件、${low.d}曜は ${low.n} 件。${low.d}曜限定の特典や、空き枠のお知らせで平日を埋める案。`);
    }
  }

  const sp = data.speed;
  if (sp?.status === 'ok') {
    if (sp.score < 50) add('warn', `スマホでの表示速度が ${sp.score} 点。写真の圧縮など、ATSURAE 側で改善します。`);
    else if (sp.lcp > 4000) add('warn', `スマホで最初の画面が出るまで ${(sp.lcp / 1000).toFixed(1)} 秒。改善の対象。`);
  }

  const h = data.health;
  if (h?.status === 'ok') {
    if (h.incidents.length) add('warn', `今月 ${h.incidents.length} 回、サイトが止まっていた時間がありました（合計 ${h.incidents.reduce((s, i) => s + i.minutes, 0)} 分）。`);
    if (h.domainExpires) {
      const days = Math.round((Date.parse(h.domainExpires) - Date.now()) / 86400000);
      if (days <= 60) add('warn', `ドメインの期限まであと ${days} 日（${h.domainExpires}）。更新を確認。`);
    }
  }

  return out;
}

export function fmt(n) {
  return Number(n || 0).toLocaleString('ja-JP');
}
