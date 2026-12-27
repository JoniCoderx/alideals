// מצב אדמין: רק מי שיודע את הקוד. בקוד נשמר רק ה-SHA-256 של הקוד (עם מלח), לא הקוד עצמו –
// גם מי שקורא את הקוד הפתוח לא יכול לשחזר אותו. כדי להחליף קוד: מחשבים hash חדש ומחליפים כאן.
const ADMIN_HASH = '2574060f303268b38ddd24b5848b9b4a47c5f9fafeda0edaed45ad956df410d1';

export async function isAdmin(code) {
  if (typeof code !== 'string' || code.length < 8 || code.length > 64) return false;
  const norm = code.trim().toUpperCase();
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('eretzir-admin:' + norm));
  const hex = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  let diff = 0; for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ ADMIN_HASH.charCodeAt(i);
  return diff === 0 && hex.length === ADMIN_HASH.length;
}
