/*
 * e86-エイティシックス- スペック再現エンジン
 * ブラウザ（index.html）と Node（sim.js）の両方から使う共通の抽選ロジック。
 *
 * 出典: P-WORLD / nana-press / パチ7 / p-town の公表値 + 実機仕様（ユーザー提供）
 *   - 通常時大当り 1/239.1（特図1）
 *   - 特図1振り分け: 4500個(1500×3)→Operation86 0.5% / 300個→突破チャレンジ 54.5% / 300個→通常 45.0%
 *   - 特図2振り分け（突破チャレンジ・Operation86共通）: 1500個 70% / 300個 30%
 *   - 1500個当選時の30%でキリヤ血戦
 *   - キリヤ血戦: 1戦目勝利保証、2戦目以降継続70%、最大5戦
 *       1〜4戦目の上乗せ: 300個 30% / 1500個 70%
 *       5戦目の上乗せ:    4500個 30% / 4800個 70%
 *   - フラグ管理バトル（JUDGEMENTチャッカー入賞ごとに抽選）
 *       攻撃フラグ 1/3.5、被弾フラグ 1/3.5（同確率）、残りはハズレ
 *       攻撃フラグ当選時の 1/32 が一撃フラグ（敵の残数を問わず大当り）
 *       味方5人。敵: 突破チャレンジ5機 / Operation86 3機
 *   - LAST JUDGE: 味方全滅時の一部で発生、成功期待度約29%。
 *       発生率は非公表のため、突破率55%・継続率79%（LAST JUDGE込み）に合うよう逆算。
 *   - スタサポ: 1段目1/2 → 2段目1/10 でヘソ直行（打ち出し約20発に1回）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.E86 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SPEC = {
    normalProb: 1 / 239.1,
    heso: [
      { id: 'PREMIUM', payout: 4500, next: 'op86', rate: 0.005, label: 'PREMIUM BONUS（全回転）' },
      { id: '86A', payout: 300, next: 'challenge', rate: 0.545, label: '86BONUS（突破チャレンジへ）' },
      { id: '86B', payout: 300, next: 'normal', rate: 0.450, label: '86BONUS（通常へ）' },
    ],
    densup: [
      { id: '1500', payout: 1500, rate: 0.70, label: '1500BONUS（虹V）' },
      { id: '300', payout: 300, rate: 0.30, label: '300BONUS（金V）' },
    ],
    kiriyaRate: 0.30,
    kiriyaCont: 0.70,
    kiriyaMaxBattles: 5,
    kiriyaAdd: [{ payout: 300, rate: 0.30 }, { payout: 1500, rate: 0.70 }],
    kiriyaFinal: [{ payout: 4500, rate: 0.30 }, { payout: 4800, rate: 0.70 }],
    attackProb: 1 / 3.5,
    hitProb: 1 / 3.5,
    ichigekiInAttack: 1 / 32,
    allies: 5,
    enemies: { challenge: 5, op86: 3 },
    lastJudgeSuccess: 0.29,
    target: { challenge: 0.55, op86: 0.79 },
    stasapo: { stage1: 1 / 2, stage2: 1 / 10 },
    ballsPer1000: 250,
  };

  // 標準の遊技条件（画面・CLIで変更可）
  const DEFAULT_OPTS = {
    spinsPer1000: 18,     // 回転率（1000円=250発あたりの回転数。スタサポ保証分約12.5回転を含む）
    roundRetention: 1400 / 1500, // ラウンド中の実獲得率（1500→約1400、300→約280）
    densupNetPerEntry: 0, // バトル中のJUDGEMENT1入賞あたりの差玉（打ち出し−賞球、マイナス＝減る）
    exchangeYen: 4,       // 換金時の1玉あたり円
    complete: 95000,      // コンプリート機能：MY（最も凹んだ所からの最大差玉）がこの値で打ち止め。0で無効
  };

  // バトル（敵 e・味方 m）でLAST JUDGEなしに勝つ確率
  function battleWinProb(enemies, allies) {
    const a = SPEC.attackProb, h = SPEC.hitProb, i = SPEC.ichigekiInAttack;
    const pI = a * i, pA = a * (1 - i), pH = h, t = pI + pA + pH;
    const memo = new Map();
    const f = (e, m) => {
      if (e === 0) return 1;
      if (m === 0) return 0;
      const k = e * 100 + m;
      if (memo.has(k)) return memo.get(k);
      const v = (pI + pA * f(e - 1, m) + pH * f(e, m - 1)) / t;
      memo.set(k, v);
      return v;
    };
    return f(enemies, allies);
  }

  // 公表の突破率・継続率に合わせてLAST JUDGE発生率を逆算
  const DERIVED = {};
  for (const mode of ['challenge', 'op86']) {
    const direct = battleWinProb(SPEC.enemies[mode], SPEC.allies);
    const need = (SPEC.target[mode] - direct) / (1 - direct);
    DERIVED[mode] = { direct, lastJudgeOccur: need / SPEC.lastJudgeSuccess, lastJudgePull: need };
  }

  // 乱数（シード付き mulberry32。シードなしなら Math.random）
  function makeRng(seed) {
    if (seed === undefined || seed === null || seed === '') return Math.random;
    let s = (Number(seed) >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, table) {
    let r = rng(), acc = 0;
    for (const row of table) { acc += row.rate; if (r < acc) return row; }
    return table[table.length - 1];
  }

  // ---- 単発の抽選 ----
  function drawHeso(rng) { return pick(rng, SPEC.heso); }

  // JUDGEMENT入賞1回のフラグ抽選: 'ichigeki' | 'attack' | 'hit' | 'none'
  function drawFlag(rng) {
    const r = rng();
    if (r < SPEC.attackProb) return rng() < SPEC.ichigekiInAttack ? 'ichigeki' : 'attack';
    if (r < SPEC.attackProb + SPEC.hitProb) return 'hit';
    return 'none';
  }

  // キリヤ血戦 n戦目（1〜5）の勝敗と上乗せ。1戦目は勝利保証、2戦目以降は70%
  function drawKiriyaBattle(rng, n) {
    const win = n === 1 || rng() < SPEC.kiriyaCont;
    const add = win ? pick(rng, n === SPEC.kiriyaMaxBattles ? SPEC.kiriyaFinal : SPEC.kiriyaAdd).payout : 0;
    return { n, win, add, last: !win || n === SPEC.kiriyaMaxBattles };
  }

  // 特図2大当り。resolveKiriya=false ならキリヤ血戦の当否だけ返し、戦いは呼び出し側で1戦ずつ進める
  function drawDensupBonus(rng, resolveKiriya = true) {
    const b = pick(rng, SPEC.densup);
    const res = { id: b.id, label: b.label, base: b.payout, payout: b.payout, kiriya: null, kiriyaStart: false };
    if (b.id === '1500' && rng() < SPEC.kiriyaRate) {
      res.kiriyaStart = true;
      if (resolveKiriya) {
        const battles = [];
        for (let n = 1; ; n++) {
          const k = drawKiriyaBattle(rng, n);
          battles.push(k);
          res.payout += k.add;
          if (k.last) break;
        }
        res.kiriya = battles;
      }
    }
    return res;
  }

  function lastJudge(rng, mode) {
    const occur = rng() < DERIVED[mode].lastJudgeOccur;
    return { occur, success: occur && rng() < SPEC.lastJudgeSuccess };
  }

  // ---- バトル1回分を最後まで（大量試行用） ----
  function runBattle(rng, mode) {
    let e = SPEC.enemies[mode], m = SPEC.allies, entries = 0, ichigeki = false;
    while (e > 0 && m > 0) {
      entries++;
      const f = drawFlag(rng);
      if (f === 'ichigeki') { ichigeki = true; e = 0; }
      else if (f === 'attack') e--;
      else if (f === 'hit') m--;
    }
    if (e === 0) return { win: true, entries, ichigeki, lastJudge: false };
    const lj = lastJudge(rng, mode);
    return { win: lj.success, entries, ichigeki: false, lastJudge: lj.occur };
  }

  // ---- 初当り1回から通常に戻るまで（一連） ----
  function runFirstHit(rng, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    const h = drawHeso(rng);
    const out = {
      heso: h.id, payout: h.payout, chain: 1, densupHits: 0, enteredChallenge: false,
      challengeWin: false, enteredLT: false, kiriya: 0, kiriyaPayouts: [], entries: 0, ljWins: 0,
    };
    let mode = h.next;
    if (mode === 'challenge') out.enteredChallenge = true;
    if (mode === 'op86') out.enteredLT = true;
    while (mode !== 'normal') {
      const b = runBattle(rng, mode);
      out.entries += b.entries;
      if (!b.win) break;
      if (b.lastJudge) out.ljWins++;
      if (mode === 'challenge') { out.challengeWin = true; out.enteredLT = true; }
      const bonus = drawDensupBonus(rng);
      out.payout += bonus.payout;
      out.chain++;
      out.densupHits++;
      if (bonus.kiriya) { out.kiriya++; out.kiriyaPayouts.push(bonus.payout); }
      mode = 'op86';
    }
    out.net = out.payout * opts.roundRetention + out.entries * opts.densupNetPerEntry;
    return out;
  }

  // ---- 実戦シミュレーション（指定回転数を打つ） ----
  function runSession(rng, spins, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    const costPerSpin = SPEC.ballsPer1000 / opts.spinsPer1000;
    let balls = 0, firstHits = 0, payout = 0, maxBalls = 0, minBalls = 0, completed = false, played = 0;
    for (let s = 0; s < spins; s++) {
      played++;
      balls -= costPerSpin;
      if (balls < minBalls) minBalls = balls;
      if (rng() < SPEC.normalProb) {
        const r = runFirstHit(rng, opts);
        firstHits++;
        payout += r.payout;
        balls += r.net;
        // コンプリート：一連の途中で上限に達した場合は、上限を超えた分は出ない
        if (opts.complete && balls - minBalls >= opts.complete) {
          balls = minBalls + opts.complete;
          completed = true;
        }
      }
      if (balls > maxBalls) maxBalls = balls;
      if (completed) break;
    }
    return { balls, firstHits, payout, maxBalls, minBalls, completed, played, yen: balls * opts.exchangeYen };
  }

  // ヘソ入賞率（1発あたり）: スタサポ分 + 釘分
  function hesoRatePerBall(spinsPer1000) {
    const stasapo = SPEC.stasapo.stage1 * SPEC.stasapo.stage2;
    return { total: spinsPer1000 / SPEC.ballsPer1000, stasapo, nail: Math.max(0, spinsPer1000 / SPEC.ballsPer1000 - stasapo) };
  }

  // 理論値（解析計算）
  function theory(opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    const avgAdd = SPEC.kiriyaAdd.reduce((s, r) => s + r.payout * r.rate, 0);
    const avgFinal = SPEC.kiriyaFinal.reduce((s, r) => s + r.payout * r.rate, 0);
    let kiriyaExtra = 0, p = 1;
    for (let n = 1; n <= SPEC.kiriyaMaxBattles; n++) {
      if (n > 1) p *= SPEC.kiriyaCont;
      kiriyaExtra += p * (n === SPEC.kiriyaMaxBattles ? avgFinal : avgAdd);
    }
    const hit = SPEC.densup.reduce((s, b) => s + b.rate * (b.payout + (b.id === '1500' ? SPEC.kiriyaRate * kiriyaExtra : 0)), 0);
    const pC = SPEC.target.challenge, pO = SPEC.target.op86;
    const vOp86 = pO * hit / (1 - pO);            // Operation86突入時（以降の期待払い出し）
    const vChallenge = pC * (hit + vOp86);        // 突破チャレンジ突入時
    const vFirst = 0.005 * (4500 + vOp86) + 0.545 * (300 + vChallenge) + 0.45 * 300;
    const perSpinBalls = vFirst * opts.roundRetention * SPEC.normalProb;
    return {
      kiriyaTotal: 1500 + kiriyaExtra, hit, vOp86, vChallenge, vFirst,
      ltAvgChain: 1 / (1 - pO),
      border: SPEC.ballsPer1000 / perSpinBalls, // 等価（4円）ボーダー
    };
  }

  return { SPEC, DEFAULT_OPTS, DERIVED, makeRng, drawHeso, drawFlag, drawDensupBonus, drawKiriyaBattle, lastJudge,
    runBattle, runFirstHit, runSession, battleWinProb, hesoRatePerBall, theory };
});
