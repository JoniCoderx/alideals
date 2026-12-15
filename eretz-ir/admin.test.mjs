import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdmin } from './admin.mjs';
import { Room } from './room.mjs';
import { Stats, memoryStore, statsApi } from './stats.mjs';
import { checkAnswer } from './public/check.mjs';

const CODE = process.env.ADMIN_CODE_FOR_TEST; // הקוד האמיתי לא נשמר בריפו
const ID = (n) => String(n).padStart(2, '0').repeat(10);

test('wrong / empty / huge codes are refused', async () => {
  assert.equal(await isAdmin('AAAA-BBBB-CCCC-DDDD'), false);
  assert.equal(await isAdmin(''), false);
  assert.equal(await isAdmin(undefined), false);
  assert.equal(await isAdmin('x'.repeat(500)), false);
  if (CODE) assert.equal(await isAdmin(CODE), true);
});

test('room autofill fills valid answers and is excluded from the public tables', async (t) => {
  const room = new Room('2222', 'he'); t.after(() => room.dispose());
  const reports = []; room.onReport = (r) => reports.push(r);
  const a = room.addPlayer('A', { profile: ID(1), ip: '1.1.1.1' }), b = room.addPlayer('B', { profile: ID(2), ip: '2.2.2.2' }), c = room.addPlayer('C', { profile: ID(3), ip: '3.3.3.3' });
  for (const p of [a, b, c]) room.connect(p, { send() {} });
  assert.equal(room.autofill(a).error, 'bad_phase');
  room.settings.rounds = 1; room.act(a, { type: 'start' }); room.clearTimer(); room.phase = 'playing'; room.letter = 'ב';
  room.answers[a.id] = ['ברזיל'];
  const r = room.autofill(a);
  assert.equal(r.answers[0], 'ברזיל', 'keeps a correct answer the admin already wrote');
  r.answers.forEach((ans, i) => assert.equal(checkAnswer(ans, 'ב', room.categories[i]).status, 'ok', room.categories[i] + ': ' + ans));
  room.phase = 'review'; room.recompute(); room.act(a, { type: 'finishReview' });
  assert.ok(!reports[0].players.some((p) => p.profile === ID(1)), 'admin round not reported');
  assert.equal(reports[0].players.length, 2);
  assert.ok(!reports[1].winners.includes(ID(1)) && !reports[1].players.includes(ID(1)));
});

test('daily fill needs the code and keeps the result out of the daily table', async () => {
  const s = new Stats(memoryStore());
  const base = { pid: ID(7), secret: 'secret-secret-secret', name: 'אדמין' };
  await statsApi(s, '/daily/start', base);
  assert.equal((await statsApi(s, '/daily/fill', { ...base, adminCode: 'AAAA-BBBB-CCCC-DDDD' }))[0], 403);
  if (!CODE) return;
  const f = await statsApi(s, '/daily/fill', { ...base, adminCode: CODE });
  assert.equal(f[0], 200); assert.equal(f[1].answers.length, 8);
  const sub = await statsApi(s, '/daily/submit', { ...base, answers: f[1].answers });
  assert.ok(sub[1].result.excluded); assert.equal(sub[1].result.place, null);
  assert.ok(sub[1].result.score >= 80);
  assert.equal((await s.top('day')).total, 0, 'not in the daily table');
});
