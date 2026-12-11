#!/usr/bin/env node
/*
 * 大量試行シミュレーター（コマンドライン版）
 *   node sim.js                      … 初当り100万回の分析 + 2000回転×1万人の収支
 *   node sim.js --hits 300000 --rate 20 --spins 3000 --players 5000 --seed 86
 */
'use strict';
const E86 = require('./engine.js');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
  return acc;
}, []));
const num = (k, d) => (args[k] !== undefined ? Number(args[k]) : d);

const HITS = num('hits', 1000000);
const SPINS = num('spins', 2000);
const PLAYERS = num('players', 10000);
const opts = {
  spinsPer1000: num('rate', E86.DEFAULT_OPTS.spinsPer1000),
  exchangeYen: num('yen', E86.DEFAULT_OPTS.exchangeYen),
  densupNetPerEntry: num('densup', E86.DEFAULT_OPTS.densupNetPerEntry),
};
const rng = E86.makeRng(args.seed);

const pct = (x) => (x * 100).toFixed(2) + '%';
const n0 = (x) => Math.round(x).toLocaleString('ja-JP');

console.log('=== e86-エイティシックス- スペック再現シミュレーター ===');
console.log('LAST JUDGE発生率（逆算）: 突破チャレンジ ' + pct(E86.DERIVED.challenge.lastJudgeOccur) +
  ' / Operation86 ' + pct(E86.DERIVED.op86.lastJudgeOccur));
console.log('バトル直撃勝率: 突破チャレンジ ' + pct(E86.DERIVED.challenge.direct) + ' / Operation86 ' + pct(E86.DERIVED.op86.direct));

const th = E86.theory(opts);
console.log('\n--- 理論値 ---');
console.log('初当り1回の期待払い出し: ' + n0(th.vFirst) + '個');
console.log('Operation86突入時の期待払い出し: ' + n0(th.vOp86) + '個');
console.log('キリヤ血戦の期待総払い出し: ' + n0(th.kiriyaTotal) + '個');
console.log('等価ボーダー: ' + th.border.toFixed(2) + '回転/1000円');

// 初当り分析
let sumPay = 0, chall = 0, challWin = 0, lt = 0, ltHits = 0, ltRuns = 0, kiriya = 0, kiriyaPay = 0;
const chainHist = new Map();
const kiriyaHist = new Map();
for (let i = 0; i < HITS; i++) {
  const r = E86.runFirstHit(rng, opts);
  sumPay += r.payout;
  if (r.enteredChallenge) { chall++; if (r.challengeWin) challWin++; }
  chainHist.set(r.chain, (chainHist.get(r.chain) || 0) + 1);
  kiriya += r.kiriya;
  for (const p of r.kiriyaPayouts) { kiriyaPay += p; kiriyaHist.set(p, (kiriyaHist.get(p) || 0) + 1); }
}
// Operation86 継続率（バトル単体の勝率）
let opWin = 0; const OPN = Math.min(HITS, 1000000);
for (let i = 0; i < OPN; i++) if (E86.runBattle(rng, 'op86').win) opWin++;
let chWin = 0;
for (let i = 0; i < OPN; i++) if (E86.runBattle(rng, 'challenge').win) chWin++;

console.log('\n--- 初当り ' + n0(HITS) + '回の試行 ---');
console.log('初当り1回の平均払い出し: ' + n0(sumPay / HITS) + '個');
console.log('突破チャレンジ突入率: ' + pct(chall / HITS));
console.log('突破率（バトル単体）: ' + pct(chWin / OPN));
console.log('Operation86継続率（バトル単体）: ' + pct(opWin / OPN));
console.log('キリヤ血戦 発生 ' + n0(kiriya) + '回、平均総払い出し ' + n0(kiriyaPay / Math.max(1, kiriya)) + '個');
console.log('連チャン数の分布（初当り含む）:');
const keys = [...chainHist.keys()].sort((a, b) => a - b);
let cum = 0;
for (const k of keys) {
  if (k > 15) { cum += chainHist.get(k); continue; }
  console.log('  ' + String(k).padStart(2) + '連: ' + pct(chainHist.get(k) / HITS));
}
if (cum) console.log('  16連以上: ' + pct(cum / HITS));

// 収支
console.log('\n--- 収支: ' + n0(SPINS) + '回転 × ' + n0(PLAYERS) + '人（' + opts.spinsPer1000 + '回転/1000円、換金' + opts.exchangeYen + '円） ---');
const results = [];
let win = 0, comp = 0;
for (let p = 0; p < PLAYERS; p++) {
  const s = E86.runSession(rng, SPINS, opts);
  results.push(s.yen);
  if (s.yen > 0) win++;
  if (s.completed) comp++;
}
results.sort((a, b) => a - b);
const avg = results.reduce((a, b) => a + b, 0) / PLAYERS;
const q = (x) => results[Math.min(PLAYERS - 1, Math.floor(PLAYERS * x))];
console.log('平均収支: ' + n0(avg) + '円（1回転あたり ' + (avg / SPINS).toFixed(2) + '円）');
console.log('勝率: ' + pct(win / PLAYERS));
console.log('コンプリート（MY95,000発）到達: ' + pct(comp / PLAYERS));
console.log('下位10% ' + n0(q(0.1)) + '円 / 中央値 ' + n0(q(0.5)) + '円 / 上位10% ' + n0(q(0.9)) + '円');
