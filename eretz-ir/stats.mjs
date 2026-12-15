// סטטיסטיקות גלובליות: פרופילים אנונימיים, טבלת "שחקני השבוע", האתגר היומי, רצף ימים ותגים.
// רץ פעם אחת לכל האתר (Durable Object יחיד ב-Cloudflare, או אובייקט בזיכרון בשרת Node).
// האחסון מופשט: {get(key), put(key, value), list(prefix) -> Map}.
// נקודות נכנסות רק מהשרת (מהניקוד של החדר או מבדיקת האתגר היומי) – לקוח לא יכול לשלוח ניקוד.

import { checkAnswer, pickAnswer } from './public/check.mjs';
import { isAdmin } from './admin.mjs';
import { cleanName } from './room.mjs';

export const DAILY_SECONDS = 90;
export const DAILY_CATEGORIES = ['ארץ', 'עיר', 'חי', 'צומח', 'דומם', 'מקצוע', 'שם', 'מאכל']; // כולן עם מילון – אפשר לבדוק בלי שופטים
const DAILY_LETTERS = 'אבגדהחטיכלמנסעפצקרשת'.split(''); // בלי ו, ז – כמעט בלתי אפשריות ב-8 קטגוריות
const LAUNCH_DAY = '2026-12-01';
const MAX_RANKED_ROUNDS_PER_DAY = 40;
const TOP_N = 50;

export const BADGES = {
  first_game: { icon: '🎮', he: 'משחק ראשון', en: 'First game' },
  first_win: { icon: '🏆', he: 'ניצחון ראשון', en: 'First win' },
  solo_king: { icon: '👑', he: 'מלך ה-15', en: 'Solo king' },
  perfect: { icon: '💯', he: 'סיבוב מושלם', en: 'Perfect round' },
  streak3: { icon: '🔥', he: '3 ימים ברצף', en: '3-day streak' },
  streak7: { icon: '🌋', he: 'שבוע ברצף', en: '7-day streak' },
  daily_first: { icon: '🎯', he: 'אתגר יומי ראשון', en: 'First daily' },
  daily_master: { icon: '🧠', he: 'אלוף היומי (100+)', en: 'Daily master (100+)' },
};

// ---------- זמן (שעון ישראל) ----------
const ilDate = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
export const dayKey = (ms) => ilDate(ms);
const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);
const fromNum = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
/** שבוע שמתחיל ביום ראשון (שעון ישראל); המזהה הוא תאריך יום הראשון. */
export function weekKey(ms) {
  const d = dayKey(ms); const n = dayNum(d);
  const dow = new Date(n * 86400000).getUTCDay(); // 0 = ראשון
  return fromNum(n - dow);
}
export const dailyNumber = (d) => dayNum(d) - dayNum(LAUNCH_DAY) + 1;
export function dailyLetter(d) {
  // פיזור דטרמיניסטי: אותו יום -> אותה אות לכולם, בלי חזרה צמודה
  let h = 2166136261; for (const c of 'eretzir:' + d) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return DAILY_LETTERS[h % DAILY_LETTERS.length];
}

/** ניקוד האתגר היומי: 10 לכל תשובה שנמצאה במילון, +20 אם כל 8 נכונות, ובונוס מהירות. */
export function scoreDaily(letter, answers, secondsLeft) {
  const cells = DAILY_CATEGORIES.map((cat, i) => {
    const a = String(answers?.[i] ?? '').trim().slice(0, 40);
    const r = checkAnswer(a, letter, cat);
    const ok = r.status === 'ok' && r.check === 'dict';
    return { answer: a, ok, status: ok ? 'ok' : r.status, suggest: r.suggest || null };
  });
  const correct = cells.filter((c) => c.ok).length;
  const all = correct === DAILY_CATEGORIES.length;
  const speed = all ? Math.max(0, Math.min(30, Math.floor(secondsLeft / 2))) : 0;
  return { cells, correct, base: correct * 10, bonusAll: all ? 20 : 0, bonusSpeed: speed, score: correct * 10 + (all ? 20 : 0) + speed };
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const validId = (s) => typeof s === 'string' && /^[a-f0-9]{16,40}$/.test(s);
const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#c2255c', '#7048e8', '#0c8599', '#f08c00', '#5c940d', '#d6336c', '#3b5bdb', '#099268', '#ae3ec9'];
const colorOf = (id) => COLORS[parseInt(id.slice(0, 6), 16) % COLORS.length];

export class Stats {
  constructor(store, now = () => Date.now()) {
    this.store = store; this.now = now;
    this.profiles = new Map(); // id -> profile (מטמון)
    this.week = { key: null, rows: new Map() }; // id -> {pts, rounds, wins}
    this.day = { key: null, rows: new Map() };  // id -> {score, correct, at, cells}
    this.loading = null;
  }

  async ensureLoaded() {
    const wk = weekKey(this.now()), dk = dayKey(this.now());
    if (this.week.key === wk && this.day.key === dk) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      if (this.week.key !== wk) this.week = { key: wk, rows: new Map([...(await this.store.list(`w:${wk}:`))].map(([k, v]) => [k.slice(`w:${wk}:`.length), v])) };
      if (this.day.key !== dk) this.day = { key: dk, rows: new Map([...(await this.store.list(`d:${dk}:`))].map(([k, v]) => [k.slice(`d:${dk}:`.length), v])) };
    })();
    try { await this.loading; } finally { this.loading = null; }
  }

  async getProfile(id) {
    if (!validId(id)) return null;
    if (this.profiles.has(id)) return this.profiles.get(id);
    const p = await this.store.get(`p:${id}`);
    if (p) this.profiles.set(id, p);
    return p || null;
  }
  async saveProfile(p) { this.profiles.set(p.id, p); await this.store.put(`p:${p.id}`, p); }

  /** יוצר/מאמת פרופיל. מחזיר את הפרופיל או null אם הסוד לא תואם. */
  async auth(id, secret, name) {
    if (!validId(id) || typeof secret !== 'string' || secret.length < 16 || secret.length > 80) return null;
    const h = await sha(secret);
    let p = await this.getProfile(id);
    if (!p) {
      p = { id, h, name: cleanName(name) || 'שחקן', color: colorOf(id), created: this.now(), streak: 0, best: 0, lastDay: null, badges: [], ranked: { day: null, n: 0 } };
      await this.saveProfile(p);
    } else if (p.h !== h) return null;
    const n = cleanName(name);
    if (n && n !== p.name) { p.name = n; await this.saveProfile(p); }
    return p;
  }

  touchDay(p) {
    const today = dayKey(this.now());
    if (p.lastDay === today) return;
    const y = fromNum(dayNum(today) - 1);
    p.streak = p.lastDay === y ? (p.streak || 0) + 1 : 1;
    p.best = Math.max(p.best || 0, p.streak);
    p.lastDay = today;
    if (p.streak >= 3) this.badge(p, 'streak3');
    if (p.streak >= 7) this.badge(p, 'streak7');
  }
  badge(p, b) { if (!p.badges.includes(b)) { p.badges.push(b); (p._new ||= []).push(b); } }

  rankWeek(id) {
    const rows = [...this.week.rows.entries()].sort((a, b) => b[1].pts - a[1].pts || a[1].at - b[1].at);
    const i = rows.findIndex(([k]) => k === id);
    return i < 0 ? null : i + 1;
  }

  async publicProfile(p) {
    await this.ensureLoaded();
    const w = this.week.rows.get(p.id);
    const d = this.day.rows.get(p.id);
    // רצף שנשבר (לא שיחק אתמול ולא היום) מוצג כ-0
    const today = dayKey(this.now()), y = fromNum(dayNum(today) - 1);
    const streak = p.lastDay === today || p.lastDay === y ? p.streak : 0;
    return { name: p.name, color: p.color, streak, best: p.best || 0, badges: p.badges, newBadges: p._new || [],
      week: { pts: w ? w.pts : 0, rounds: w ? w.rounds : 0, wins: w ? w.wins : 0, rank: this.rankWeek(p.id), players: this.week.rows.size },
      daily: { played: !!d, score: d ? d.score : null } };
  }

  // ---------- דיווח מחדר ----------
  /** report: {type:'round', ranked, players:[{profile, pts, solos, perfect}]} | {type:'game', ranked, winners:[profile], players:[profile]} */
  async report(r) {
    await this.ensureLoaded();
    const today = dayKey(this.now());
    for (const pl of r.players || []) {
      const id = typeof pl === 'string' ? pl : pl.profile;
      const p = await this.getProfile(id); if (!p) continue;
      p._new = [];
      this.touchDay(p);
      if (r.type === 'round') {
        this.badge(p, 'first_game');
        if (pl.solos >= 3) this.badge(p, 'solo_king');
        if (pl.perfect) this.badge(p, 'perfect');
        if (r.ranked) {
          if (p.ranked.day !== today) p.ranked = { day: today, n: 0 };
          if (p.ranked.n < MAX_RANKED_ROUNDS_PER_DAY) {
            p.ranked.n++;
            const row = this.week.rows.get(id) || { pts: 0, rounds: 0, wins: 0, at: this.now() };
            row.pts += Math.max(0, Math.min(300, pl.pts | 0)); row.rounds++; row.at = this.now();
            this.week.rows.set(id, row); await this.store.put(`w:${this.week.key}:${id}`, row);
          }
        }
      }
      if (r.type === 'game' && r.ranked && (r.winners || []).includes(id)) {
        this.badge(p, 'first_win');
        const row = this.week.rows.get(id);
        if (row) { row.wins++; await this.store.put(`w:${this.week.key}:${id}`, row); }
      }
      delete p._new; await this.saveProfile(p);
    }
  }

  // ---------- טבלאות ----------
  async top(scope, meId) {
    await this.ensureLoaded();
    const src = scope === 'day' ? this.day.rows : this.week.rows;
    const val = (v) => (scope === 'day' ? v.score : v.pts);
    const rows = [...src.entries()].filter(([, v]) => !v.excluded).sort((a, b) => val(b[1]) - val(a[1]) || a[1].at - b[1].at);
    const out = [];
    for (let i = 0; i < Math.min(TOP_N, rows.length); i++) {
      const [id, v] = rows[i]; const p = await this.getProfile(id);
      out.push({ place: i + 1, me: id === meId, name: p ? p.name : '?', color: p ? p.color : '#888', pts: val(v), rounds: v.rounds, wins: v.wins, correct: v.correct });
    }
    let me = null;
    if (meId) { const i = rows.findIndex(([k]) => k === meId); if (i >= TOP_N) { const p = await this.getProfile(meId); me = { place: i + 1, me: true, name: p.name, color: p.color, pts: val(rows[i][1]) }; } }
    const d = dayKey(this.now());
    return { scope, week: this.week.key, day: d, daily: { n: dailyNumber(d) }, total: rows.length, top: out, me };
  }

  // ---------- האתגר היומי ----------
  async dailyStart(p) {
    await this.ensureLoaded();
    const d = dayKey(this.now());
    const done = this.day.rows.get(p.id);
    const base = { day: d, n: dailyNumber(d), categories: DAILY_CATEGORIES, seconds: DAILY_SECONDS };
    if (done) return { ...base, done: true, letter: dailyLetter(d), result: await this.dailyResult(p, done) };
    let st = await this.store.get(`ds:${d}:${p.id}`);
    if (!st) { st = { startedAt: this.now() }; await this.store.put(`ds:${d}:${p.id}`, st); }
    const endsAt = st.startedAt + DAILY_SECONDS * 1000;
    if (this.now() > endsAt + 15000) { // פג תוקף בלי הגשה – נספר כ-0
      return this.dailySubmit(p, []);
    }
    return { ...base, letter: dailyLetter(d), startedAt: st.startedAt, endsAt, serverNow: this.now() };
  }

  async dailySubmit(p, answers) {
    await this.ensureLoaded();
    const d = dayKey(this.now());
    const done = this.day.rows.get(p.id);
    const base = { day: d, n: dailyNumber(d), categories: DAILY_CATEGORIES, seconds: DAILY_SECONDS, letter: dailyLetter(d) };
    if (done) return { ...base, done: true, result: await this.dailyResult(p, done) };
    const st = await this.store.get(`ds:${d}:${p.id}`);
    if (!st) return { error: 'not_started' };
    const elapsed = (this.now() - st.startedAt) / 1000;
    const late = elapsed > DAILY_SECONDS + 15;
    const r = scoreDaily(dailyLetter(d), late ? [] : answers, Math.max(0, DAILY_SECONDS - elapsed));
    const row = { score: r.score, correct: r.correct, at: this.now(), cells: r.cells.map((c) => ({ a: c.answer, ok: c.ok, s: c.suggest })), bonusAll: r.bonusAll, bonusSpeed: r.bonusSpeed, excluded: !!st.admin };
    this.day.rows.set(p.id, row); await this.store.put(`d:${d}:${p.id}`, row);
    p._new = [];
    this.touchDay(p); this.badge(p, 'daily_first'); if (r.score >= 100) this.badge(p, 'daily_master');
    const newBadges = p._new; delete p._new; await this.saveProfile(p);
    return { ...base, done: true, result: { ...(await this.dailyResult(p, row)), newBadges } };
  }

  async dailyFill(p) {
    await this.ensureLoaded();
    const d = dayKey(this.now());
    if (this.day.rows.get(p.id)) return { error: 'bad_phase' };
    const st = await this.store.get(`ds:${d}:${p.id}`);
    if (!st) return { error: 'not_started' };
    st.admin = true; await this.store.put(`ds:${d}:${p.id}`, st);
    const L = dailyLetter(d);
    return { answers: DAILY_CATEGORIES.map((c) => pickAnswer(L, c) || '') };
  }

  async dailyResult(p, row) {
    const rows = [...this.day.rows.entries()].filter(([, v]) => !v.excluded).sort((a, b) => b[1].score - a[1].score || a[1].at - b[1].at);
    const place = row.excluded ? null : rows.findIndex(([k]) => k === p.id) + 1;
    return { excluded: !!row.excluded, score: row.score, correct: row.correct, cells: row.cells, bonusAll: row.bonusAll || 0, bonusSpeed: row.bonusSpeed || 0, place, players: rows.length };
  }
}

// ---------- אחסון ----------
/** אחסון בזיכרון עם שמירה לקובץ JSON (לשרת Node). */
export function memoryStore(file, fs) {
  const m = new Map();
  if (file && fs) { try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) m.set(k, v); } catch {} }
  let t = null;
  const flush = () => { t = null; if (file && fs) { try { fs.writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(m))); fs.renameSync(file + '.tmp', file); } catch {} } };
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    put: async (k, v) => { m.set(k, structuredClone(v)); if (!t) t = setTimeout(flush, 1000); },
    list: async (prefix) => new Map([...m].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
    flush,
  };
}

/** HTTP API משותף (Worker ו-Node). body = JSON. מחזיר [status, data]. */
export async function statsApi(stats, path, body) {
  if (path === '/report') { await stats.report(body); return [200, { ok: true }]; }
  const p = await stats.auth(body.pid, body.secret, body.name);
  if (path === '/top') return [200, await stats.top(body.scope === 'day' ? 'day' : 'week', p ? p.id : null)];
  if (!p) return [403, { error: 'bad_profile' }];
  if (path === '/profile') return [200, await stats.publicProfile(p)];
  if (path === '/daily/start') return [200, await stats.dailyStart(p)];
  if (path === '/daily/fill') { if (!(await isAdmin(body.adminCode))) return [403, { error: 'forbidden' }]; const r = await stats.dailyFill(p); return [r.error ? 400 : 200, r]; }
  if (path === '/daily/submit') { const r = await stats.dailySubmit(p, Array.isArray(body.answers) ? body.answers.slice(0, 8) : []); return [r.error ? 400 : 200, r]; }
  return [404, { error: 'not_found' }];
}
