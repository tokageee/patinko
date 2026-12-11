/*
 * 通常時の演出テーブル
 * 大当りかどうかは engine.js で先に決まり、ここでは結果に合わせて演出を選ぶだけ（スペックは変わらない）。
 * 各演出の「大当り時の出現率」を決め、公表信頼度になるように「ハズレ時の出現率」を逆算する。
 *   信頼度 R = p·h / (p·h + (1-p)·m)  →  m = p·h·(1-R) / (R·(1-p))
 * 公表値: ノーマル0.01% / 忘れません9.8% / シナリオ50.3% / クライマックス71.5% / ヒロイン登場88.3%
 *         我らが死神予告79.8%（一撃パターン88.7%）/ シン＆レーナ予告78.6% / 金保留93.1%
 *         赤保留73.2%（ファイド保留変化）/ ギアバイブ 通常91.1%・UP96.9%・超UP濃厚
 * 推定値: バトルリーチ全体40%、緑保留20%、青保留8%
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.E86FX = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const P = 1 / 239.1;
  const miss = (h, R, p = P) => p * h * (1 - R) / (R * (1 - p));

  // 最終的に到達したリーチ（PREMIUMは全回転で別扱い）
  const REACH = [
    // 実機はほとんどリーチしない：ノーマルリーチはハズレの0.5%だけ（信頼度は公表どおり約0.01%）
    { id: 'normal', name: 'ノーマルリーチ', hit: 0.0001, missRate: 0.005 },
    { id: 'wasure', name: '忘れませんリーチ', rel: 0.098, hit: 0.080 },
    { id: 'scenario', name: 'シナリオリーチ', rel: 0.503, hit: 0.250 },
    { id: 'battle', name: 'バトルリーチ', rel: 0.40, hit: 0.300, estimated: true },
    { id: 'climax', name: 'クライマックスリーチ', rel: 0.715, hit: 0.3699 },
  ];
  for (const r of REACH) {
    r.miss = r.missRate !== undefined ? r.missRate : miss(r.hit, r.rel);
    if (r.rel === undefined) r.rel = P * r.hit / (P * r.hit + (1 - P) * r.miss);
  }
  // 発展するリーチ（ノーマル以外）。先バレはハズレ時これにだけ付ける
  const devMiss = REACH.filter((r) => r.id !== 'normal').reduce((s, r) => s + r.miss, 0);
  const SP = ['scenario', 'battle', 'climax'];
  const spHit = REACH.filter((r) => SP.includes(r.id)).reduce((s, r) => s + r.hit, 0);
  const spMiss = REACH.filter((r) => SP.includes(r.id)).reduce((s, r) => s + r.miss, 0);
  const anyReachMiss = REACH.reduce((s, r) => s + r.miss, 0);

  // 予告（SPリーチに発展する変動でのみ出る）
  const YOKOKU = {
    shinigami: { name: '我らが死神予告', rel: 0.798, hit: 0.20 },
    shinren: { name: 'シン＆レーナ予告', rel: 0.786, hit: 0.18 },
  };
  for (const y of Object.values(YOKOKU)) { y.missAll = miss(y.hit, y.rel); y.pHit = y.hit / spHit; y.pMiss = y.missAll / spMiss; }
  // 死神予告の一撃パターン（88.7%）
  const ICHI = { rel: 0.887, shareHit: 0.30 };
  {
    const y = YOKOKU.shinigami;
    const mIchi = miss(y.hit * ICHI.shareHit, ICHI.rel);
    ICHI.pHit = ICHI.shareHit;
    ICHI.pMiss = mIchi / y.missAll;
  }
  // ヒロイン登場（バトルリーチ中、88.3%）
  const HEROINE = { name: 'ヒロイン登場', rel: 0.883, hitIn: 0.40 };
  {
    const b = REACH.find((r) => r.id === 'battle');
    const pb = P * b.hit, mb = (1 - P) * b.miss;
    HEROINE.pHit = HEROINE.hitIn;
    HEROINE.pMiss = pb * HEROINE.hitIn * (1 - HEROINE.rel) / (HEROINE.rel * mb);
  }
  // 保留の色（ハズレ時はリーチがかかる変動にだけ付ける）
  const HOLD = [
    { id: 'gold', name: '金保留', rel: 0.931, hit: 0.08 },
    { id: 'red', name: '赤保留', rel: 0.732, hit: 0.20 },
    { id: 'green', name: '緑保留', rel: 0.20, hit: 0.15, estimated: true },
    { id: 'blue', name: '青保留', rel: 0.08, hit: 0.12, estimated: true },
  ];
  for (const h of HOLD) { h.missAll = miss(h.hit, h.rel); h.pMiss = h.missAll / anyReachMiss; }

  // 先フラ（先バレ）MODEカスタム。信頼度はなな徹調べ（nana-press）の公表値、出現率（占有率）は未公表のため推定
  //   at: 'entry' = 保留入賞時に告知、'turn' = 当該変動で告知、'button' = フレデリカボタンで告知
  //   any: true ならリーチなしのハズレにも出る（シンの1段階のみ＝低信頼度のガセ）。それ以外のハズレは発展するリーチにだけ付ける
  const SAKI = {
    off: { name: 'OFF', pats: [] },
    m86: { name: '86MODE', pats: [
      { id: 'flash', name: '先フラ', rel: 0.477, hit: 0.45 },
    ] },
    shin: { name: 'シンMODE', pats: [
      { id: 's1', name: '1段階のみ', rel: 0.035, hit: 0.03, any: true },
      { id: 's12', name: '1段階→2段階', rel: 0.477, hit: 0.42 },
    ] },
    lena: { name: 'レーナMODE', pats: [
      { id: 'blue', name: '青フラッシュ', rel: 0.279, hit: 0.10 },
      { id: 'green', name: '緑フラッシュ', rel: 0.399, hit: 0.10 },
      { id: 'purple', name: '紫フラッシュ', rel: 0.608, hit: 0.10 },
      { id: 'red', name: '赤フラッシュ', rel: 0.906, hit: 0.12 },
      { id: 'rainbow', name: '虹フラッシュ', rel: 1, hit: 0.03 },
    ] },
    fred: { name: 'フレデリカMODE', pats: [
      { id: 'f', name: '告知発生', rel: 0.215, hit: 0.25 },
      { id: 'fp', name: '告知→プレミアム', rel: 1, hit: 0.03 },
    ] },
    duo: { name: 'シン＆レーナMODE', pats: [
      { id: 's1', name: '1段のみ', rel: 0.031, hit: 0.03, any: true },
      { id: 'blue', name: '1段→2段→青', rel: 0.275, hit: 0.08 },
      { id: 'green', name: '1段→2段→緑', rel: 0.392, hit: 0.08 },
      { id: 'purple', name: '1段→2段→紫', rel: 0.601, hit: 0.09 },
      { id: 'red', name: '1段→2段→赤', rel: 0.903, hit: 0.12 },
      { id: 'rainbow', name: '1段→2段→虹', rel: 1, hit: 0.03 },
    ] },
  };
  for (const m of Object.values(SAKI)) for (const pt of m.pats) {
    const mm = pt.rel >= 1 ? 0 : miss(pt.hit, pt.rel);
    pt.pMiss = pt.any ? mm : mm / devMiss;
  }
  // 戻り値: null または { mode, pat }
  function sakibare(rng, mode, pl) {
    const m = SAKI[mode];
    if (!m || !m.pats.length) return null;
    let r = rng(), acc = 0;
    for (const pt of m.pats) {
      if (pl.hit) acc += pt.hit;
      else if (pt.any || (pl.reach && pl.reach !== 'normal')) acc += pt.pMiss;
      else continue;
      if (r < acc) return { mode, pat: pt.id };
    }
    return null;
  }

  // ギアバイブ（リーチ中にレバーが激しく振動）。カスタムで信頼度が変わる。出現率は推定
  const GEAR = {
    normal: { name: '通常', rel: 0.911, hit: 0.10 },
    up: { name: 'UP', rel: 0.969, hit: 0.14 },
    sup: { name: '超UP', rel: 1, hit: 0.18 },
  };
  for (const g of Object.values(GEAR)) g.pMiss = g.rel >= 1 ? 0 : miss(g.hit, g.rel) / spMiss;
  // 当りは全回転以外のリーチ、ハズレはSPリーチ（シナリオ・バトル・クライマックス）にだけ付く
  function gear(rng, custom, pl) {
    const g = GEAR[custom];
    if (!g || !pl.reach || pl.reach === 'zenkaiten') return false;
    if (pl.hit) return rng() < g.hit;
    return SP.includes(pl.reach) && rng() < g.pMiss;
  }

  function pickBy(rng, rows, key) {
    let r = rng(), acc = 0;
    for (const row of rows) { acc += row[key]; if (r < acc) return row; }
    return null;
  }

  // 1変動ぶんの演出を決める。hit: null（ハズレ）または特図1振り分けの行
  function plan(rng, hit) {
    if (hit && hit.id === 'PREMIUM') return { hit, reach: 'zenkaiten', hold: 'rainbow', yokoku: [], heroine: false, via: null };
    const isHit = !!hit;
    const key = isHit ? 'hit' : 'miss';
    let reach = pickBy(rng, REACH, key);
    // ハズレでリーチなしの場合は null
    const reachId = reach ? reach.id : null;
    const yokoku = [];
    let ichigeki = false;
    if (SP.includes(reachId)) {
      for (const [id, y] of Object.entries(YOKOKU)) {
        if (rng() < (isHit ? y.pHit : y.pMiss)) yokoku.push(id);
      }
      if (yokoku.includes('shinigami')) ichigeki = rng() < (isHit ? ICHI.pHit : ICHI.pMiss);
    }
    const heroine = reachId === 'battle' && rng() < (isHit ? HEROINE.pHit : HEROINE.pMiss);
    let hold = 'white';
    if (isHit || reachId) {
      const row = isHit ? pickBy(rng, HOLD, 'hit') : pickBy(rng, HOLD, 'pMiss');
      if (row) hold = row.id;
    }
    // クライマックスはシナリオかバトルを経由して発展
    const via = reachId === 'climax' ? (rng() < 0.5 ? 'scenario' : 'battle') : null;
    return { hit, reach: reachId, hold, yokoku, ichigeki, heroine, via };
  }

  return { P, REACH, YOKOKU, ICHI, HEROINE, HOLD, SAKI, sakibare, GEAR, gear, plan, reachName: (id) => (REACH.find((r) => r.id === id) || {}).name };
});
