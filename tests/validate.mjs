import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(import.meta.dirname, '..');

const data = require('../js/data.js');
const engine = require('../js/engine.js');

test('题库结构完整且每题包含唯一 ID 与 ABCD 四个维度选项', () => {
  assert.equal(data.QUESTIONS.length, 25);
  const seenIds = new Set();
  for (const q of data.QUESTIONS) {
    assert.ok(Number.isInteger(q.id), `题目缺少整数 id: ${JSON.stringify(q)}`);
    assert.ok(!seenIds.has(q.id), `重复题目 id: ${q.id}`);
    seenIds.add(q.id);
    assert.ok(typeof q.q === 'string' && q.q.trim().length > 10);
    assert.equal(q.options.length, 4);
    const dims = q.options.map((o) => o.dim).sort();
    assert.deepEqual(dims, ['A', 'B', 'C', 'D']);
    for (const o of q.options) {
      assert.ok(typeof o.text === 'string' && o.text.trim().length > 5);
    }
  }
});

test('20 位投资大师数据、四维向量与本地图片一一对应且无冗余图片', () => {
  assert.equal(data.MASTERS.length, 20);
  const imgFiles = fs.readdirSync(path.join(rootDir, 'image')).sort();
  const referencedImgs = data.MASTERS.map((m) => m.img).sort();
  assert.deepEqual(referencedImgs, imgFiles, 'masters 引用图片必须与 image/ 目录完全一致');

  const validSchools = new Set(data.SCHOOLS.filter((s) => s.id !== 'all').map((s) => s.id));
  const seenIds = new Set();
  for (const m of data.MASTERS) {
    assert.ok(!seenIds.has(m.id), `重复大师 id: ${m.id}`);
    seenIds.add(m.id);
    assert.ok(validSchools.has(m.school), `大师 ${m.name} 流派无效: ${m.school}`);
    assert.equal(m.profile.length, 4);
    const sum = m.profile.reduce((acc, v) => acc + v, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `大师 ${m.name} profile 和应为 1，当前为 ${sum}`);
  }
});

test('createQuizSession 打乱题序与选项后，计分仍能 100% 精准还原原始维度', () => {
  const session = engine.createQuizSession(data.QUESTIONS);
  assert.equal(session.length, 25);

  const answersById = {};
  for (const q of session) {
    const pick = q.options.find((o) => o.dim === 'C');
    assert.ok(pick);
    answersById[q.id] = pick.dim;
  }

  const res = engine.evaluateResult(answersById, data.QUESTIONS, data.MASTERS, data.TYPE_DATA);
  assert.deepEqual(res.counts, { A: 0, B: 0, C: 25, D: 0 });
  assert.equal(res.dominantKey, 'C');
  assert.equal(res.topMatch.master.id, 'bogle');
  assert.equal(res.isComposite, false);
});

test('所有 20 位投资大师均可被合理的四维作答组合匹配为 Top-1', () => {
  const winnerCounts = new Map(data.MASTERS.map((m) => [m.id, 0]));

  for (let a = 0; a <= 25; a++) {
    for (let b = 0; b <= 25 - a; b++) {
      for (let c = 0; c <= 25 - a - b; c++) {
        const d = 25 - a - b - c;
        const ranked = engine.rankMasters([a / 25, b / 25, c / 25, d / 25], data.MASTERS);
        const topId = ranked[0].master.id;
        winnerCounts.set(topId, (winnerCounts.get(topId) || 0) + 1);
      }
    }
  }

  for (const [id, count] of winnerCounts.entries()) {
    assert.ok(count > 0, `大师 ${id} 从未被任何答题组合匹配为第一名`);
  }

  const pureD = {};
  for (let id = 1; id <= 25; id++) pureD[id] = 'D';
  const resD = engine.evaluateResult(pureD, data.QUESTIONS, data.MASTERS, data.TYPE_DATA);
  assert.equal(resD.dominantKey, 'D');
  assert.equal(resD.topMatch.master.id, 'simons');
});

test('绝对平局时能识别为双核复合型，且不硬编码偏向 A', () => {
  // 构造 B=8, C=8, A=5, D=4，且最后几道核心锚点题选 B，大师也偏 B+C（都铎·琼斯/德鲁肯米勒）
  const answersById = {};
  for (let id = 1; id <= 25; id++) {
    if (id <= 5) answersById[id] = 'A';
    else if (id <= 13) answersById[id] = 'C';
    else if (id <= 21) answersById[id] = 'B';
    else answersById[id] = 'D';
  }
  const res = engine.evaluateResult(answersById, data.QUESTIONS, data.MASTERS, data.TYPE_DATA);
  assert.equal(res.counts.B, 8);
  assert.equal(res.counts.C, 8);
  assert.equal(res.isExactTie, true);
  assert.equal(res.isComposite, true);
  assert.ok(res.compositeBadge.includes('双核并重'));
  assert.equal(res.dominantKey, 'B'); // 与最高匹配大师保罗·都铎·琼斯的 B 权重更高一致
});

test('静态资源、CSS 动画无重名覆盖、敏感本地文件已清理', () => {
  assert.equal(fs.existsSync(path.join(rootDir, '.claude')), false, '.claude 不应存在于仓库');
  assert.equal(fs.existsSync(path.join(rootDir, '.assetsignore')), true);
  assert.equal(fs.existsSync(path.join(rootDir, '.gitignore')), true);
  assert.equal(fs.existsSync(path.join(rootDir, 'favicon.svg')), true);

  const css = fs.readFileSync(path.join(rootDir, 'css/style.css'), 'utf8');
  const keyframeNames = [...css.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  assert.equal(new Set(keyframeNames).size, keyframeNames.length, `存在重复 @keyframes 定义: ${keyframeNames}`);

  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert.ok(!html.includes('user-scalable=no'), '不应禁用无障碍缩放');
  assert.ok(html.includes('css/style.css'));
  assert.ok(html.includes('js/data.js'));
  assert.ok(html.includes('js/engine.js'));
  assert.ok(html.includes('js/app.js'));
});
