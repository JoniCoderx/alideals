import test from 'node:test';
import assert from 'node:assert/strict';
import { Stats, memoryStore, weekKey, dayKey, dailyLetter, dailyNumber, scoreDaily, statsApi, DAILY_SECONDS } from './stats.mjs';
import { Room } from './room.mjs';

const ID = (n) => String(n).padStart(2, '0').repeat(10);   // 20 hex chars
const SEC = 'secret-secret-secret';
const at = (s) => Date.parse(s);

test('week starts on Sunday (Israel time), daily letter is stable', () => {
  assert.equal(weekKey(at('2026-12-01T10:00:00Z')), '2026-11-29'); // שלישי -> ראשון
  assert.equal(weekKey(at('2026-12-05T23:30:00Z')), '2026-12-06'); // מוצ"ש 01:30 בישראל = יום ראשון
  assert.equal(dayKey(at('2026-12-01T22:30:00Z')), '2026-12-02');
  assert.equal(dailyLetter('2026-12-01'), dailyLetter('2026-12-01'));
  assert.equal(dailyNumber('2026-12-01'), 1);
});

test('profile auth: wrong secret is refused, name updates', async () => {
  const s = new Stats(memoryStore());
  assert.ok(await s.auth(ID(1), SEC, 'יוני'));
  assert.equal(await s.auth(ID(1), 'wrong-secret-xxxxxxxx', 'האקר'), null);
  assert.equal((await s.auth(ID(1), SEC, 'יוני ב')).name, 'יוני ב');
  assert.equal(await s.auth('not-hex', SEC, 'x'), null);
});

test('ranked rounds add to the week; unranked do not; streak + badges', async () => {
  let t = at('2026-12-01T10:00:00Z');
  const s = new Stats(memoryStore(), () => t);
  for (const n of [1, 2, 3]) await s.auth(ID(n), SEC, 'p' + n);
  await s.report({ type: 'round', ranked: true, players: [{ profile: ID(1), pts: 50, solos: 3, perfect: true }, { profile: ID(2), pts: 20 }] });
  await s.report({ type: 'round', ranked: false, players: [{ profile: ID(1), pts: 999 }] });
  await s.report({ type: 'game', ranked: true, winners: [ID(1)], players: [ID(1), ID(2)] });
  const top = await s.top('week', ID(2));
  assert.deepEqual(top.top.map((r) => [r.name, r.pts, r.wins]), [['p1', 50, 1], ['p2', 20, 0]]);
  assert.ok(top.top[1].me);
  const p1 = await s.publicProfile(await s.getProfile(ID(1)));
  assert.ok(['first_game', 'solo_king', 'perfect', 'first_win'].every((b) => p1.badges.includes(b)));
  assert.equal(p1.streak, 1);
  t += 86400000; await s.report({ type: 'round', ranked: false, players: [{ profile: ID(1), pts: 1 }] });
  t += 86400000; await s.report({ type: 'round', ranked: false, players: [{ profile: ID(1), pts: 1 }] });
  const p1b = await s.publicProfile(await s.getProfile(ID(1)));
  assert.equal(p1b.streak, 3); assert.ok(p1b.badges.includes('streak3'));
  t += 3 * 86400000; // דילג על ימים -> הרצף נשבר
  assert.equal((await s.publicProfile(await s.getProfile(ID(1)))).streak, 0);
});

test('daily: one attempt per day, scored on the server, time limit', async () => {
  let t = at('2026-12-01T10:00:00Z');
  const s = new Stats(memoryStore(), () => t);
  const st = await statsApi(s, '/daily/start', { pid: ID(4), secret: SEC, name: 'דנה' });
  assert.equal(st[0], 200); assert.equal(st[1].letter, dailyLetter('2026-12-01')); assert.ok(!st[1].done);
  t += 20000;
  const sub = await statsApi(s, '/daily/submit', { pid: ID(4), secret: SEC, answers: ['x', '', '', '', '', '', '', ''] });
  assert.equal(sub[1].result.score, 0);
  const again = await statsApi(s, '/daily/submit', { pid: ID(4), secret: SEC, answers: ['ברזיל'] });
  assert.equal(again[1].result.score, 0, 'second submit does not change the score');
  const restart = await statsApi(s, '/daily/start', { pid: ID(4), secret: SEC });
  assert.ok(restart[1].done);
  // תוצאה מאוחרת מדי נספרת כ-0
  await statsApi(s, '/daily/start', { pid: ID(5), secret: SEC, name: 'לייט' });
  t += (DAILY_SECONDS + 60) * 1000;
  const late = await statsApi(s, '/daily/submit', { pid: ID(5), secret: SEC, answers: ['a'] });
  assert.equal(late[1].result.score, 0);
  assert.equal((await statsApi(s, '/daily/submit', { pid: ID(5), secret: 'wrong-wrong-wrong-xx', answers: [] }))[0], 403);
});

test('scoreDaily: 10 per dictionary word, +20 all, speed bonus only when all correct', () => {
  const r = scoreDaily('ב', ['ברזיל', 'בת ים', 'ברווז', 'בננה', 'בקבוק', 'בנאי', 'בן', 'במבה'], 40);
  assert.equal(r.correct, 8); assert.equal(r.score, 80 + 20 + 20);
  const r2 = scoreDaily('ב', ['ברזיל', 'בבב', 'בראווז'], 80);
  assert.equal(r2.correct, 1); assert.equal(r2.score, 10); assert.equal(r2.cells[2].suggest, 'ברווז');
});

test('room reports ranked rounds only with 3 players from 2+ networks', async (t) => {
  const room = new Room('4321', 'he'); t.after(() => room.dispose());
  const reports = []; room.onReport = (r) => reports.push(r);
  const a = room.addPlayer('A', { profile: ID(1), ip: '1.1.1.1' });
  const b = room.addPlayer('B', { profile: ID(2), ip: '1.1.1.1' });
  const c = room.addPlayer('C', { profile: ID(3), ip: '2.2.2.2' });
  for (const p of [a, b, c]) room.connect(p, { send() {} });
  room.settings.rounds = 1; room.act(a, { type: 'start' }); room.clearTimer();
  room.phase = 'review'; room.letter = 'ב'; room.answers = { [a.id]: ['ברזיל'] }; room.recompute();
  room.act(a, { type: 'finishReview' });
  assert.equal(reports[0].type, 'round'); assert.equal(reports[0].ranked, true);
  assert.equal(reports[0].players.length, 3);
  assert.equal(reports[1].type, 'game'); assert.deepEqual(reports[1].winners, [ID(1)]);
});
