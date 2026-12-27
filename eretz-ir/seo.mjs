import { DICT } from './public/dict-data.mjs';
// התאמת index.html לכל בקשה: כתובות מלאות (canonical / og:url / og:image) לפי הדומיין שבו האתר רץ,
// גרסה באנגלית ל-?lang=en, ותצוגה מקדימה אישית לקישור חדר (/1234) – "יוני מזמין/ה אותך לשחק".
// משותף לשרת Node ול-Cloudflare Worker.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function setMeta(html, attr, key, value) {
  const re = new RegExp(`(<meta ${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content=")[^"]*(")`);
  return html.replace(re, `$1${esc(value)}$2`);
}

const EN = {
  title: 'Eretz Ir Online – the Country-City word game with friends, free',
  description: 'Play Eretz Ir (Country, City, Animal… also known as Stop or Categories) online with friends: open a room, share the link, play from your phone. Timer, Stop!, dictionary answer check and automatic scoring. Free, no sign-up.',
  ogTitle: 'Eretz Ir Online – come play with friends!',
  ogDesc: 'Open a room, share the link, play. Timer, Stop! and automatic scoring. Free, no sign-up.',
};

/**
 * @param {string} html  index.html המקורי
 * @param {{origin: string, lang?: 'he'|'en', room?: {code: string, host?: string, lang?: string}|null}} o
 */
const ROUTES = {
  daily: { title: 'האתגר היומי – ארץ עיר אונליין | אות חדשה כל יום', desc: 'אות אחת לכל הארץ, 8 קטגוריות ו-90 שניות. כל תשובה נבדקת מול מילון, ויש טבלת מובילים יומית. כמה תצליחו היום?' },
  top: { title: 'שחקני השבוע – ארץ עיר אונליין', desc: 'טבלת המובילים השבועית של ארץ עיר אונליין ושל האתגר היומי. משחקים עם חברים, צוברים נקודות ומטפסים לפסגה.' },
};
export function renderIndex(html, { origin, lang = 'he', room = null, route = null }) {
  const en = lang === 'en';
  const home = origin + '/';
  const url = room ? `${origin}/${room.code}` : en ? `${home}?lang=en` : home;
  const image = `${origin}/${en ? 'og-image-en.png' : 'og-image.png'}`;

  let h = html
    .replace('<link rel="canonical" href="/">', `<link rel="canonical" href="${esc(en ? `${home}?lang=en` : home)}">`)
    .replace('<link rel="alternate" hreflang="he" href="/">', `<link rel="alternate" hreflang="he" href="${esc(home)}">`)
    .replace('<link rel="alternate" hreflang="en" href="/?lang=en">', `<link rel="alternate" hreflang="en" href="${esc(home)}?lang=en">`)
    .replace('<link rel="alternate" hreflang="x-default" href="/">', `<link rel="alternate" hreflang="x-default" href="${esc(home)}">`)
    .replace('"url": "/"', `"url": ${JSON.stringify(home)}`)
    .replace('"image": "/og-image.png"', `"image": ${JSON.stringify(`${origin}/og-image.png`)}`);
  h = setMeta(h, 'property', 'og:url', url);
  h = setMeta(h, 'property', 'og:image', image);
  h = setMeta(h, 'name', 'twitter:image', image);

  if (en) {
    h = h.replace('<html lang="he" dir="rtl">', '<html lang="en" dir="ltr">')
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(EN.title)}</title>`);
    h = setMeta(h, 'name', 'description', EN.description);
    h = setMeta(h, 'property', 'og:locale', 'en_US');
    h = setMeta(h, 'property', 'og:locale:alternate', 'he_IL');
    h = setMeta(h, 'property', 'og:title', EN.ogTitle);
    h = setMeta(h, 'property', 'og:description', EN.ogDesc);
    h = setMeta(h, 'property', 'og:image:alt', 'Eretz Ir Online – a word game with friends');
    h = setMeta(h, 'name', 'twitter:title', EN.ogTitle);
    h = setMeta(h, 'name', 'twitter:description', EN.ogDesc);
  }

  // /daily: המסך הראשון שנשלח הוא כבר מסך האתגר (במקום מסך הבית) – כך הוא מופיע מיד
  if (route === 'daily' && !en) {
    const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
    const n = Math.round((Date.parse(d) - Date.parse('2026-12-01')) / 86400000) + 1;
    h = h.replace(/<main class="home">[\s\S]*?<\/main>/, `<header class="topbar"><span class="btn link back-btn">→ לדף הבית</span><span class="spacer"></span></header><main class="page">
      <div class="daily-hero"><div class="letter-tile mystery">?</div><div><h1>האתגר היומי #${n}</h1><p class="muted">אות אחת לכל הארץ · 90 שניות</p></div></div>
      <section class="card"><ol class="daily-rules"><li>אות אחת לכל הארץ, מתחלפת כל לילה בחצות.</li><li>8 קטגוריות, 90 שניות, ניסיון אחד ביום.</li><li>כל תשובה נבדקת מול המילון: 10 נקודות לכל תשובה נכונה.</li><li>כל 8 נכונות? +20, ועוד בונוס מהירות.</li></ol>
      <label class="lbl">השם שלך בטבלה</label><input class="inp big" placeholder="איך קוראים לך?" disabled>
      <span class="btn primary xl" aria-disabled="true" style="margin-top:14px">🎯 יאללה, מתחילים!</span></section></main>`)
      .replace('<body class="landing">', '<body>');
  }

  if (route && ROUTES[route] && !en) {
    const R = ROUTES[route];
    h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(R.title)}</title>`)
      .replace(`<link rel="canonical" href="${esc(home)}">`, `<link rel="canonical" href="${esc(origin + '/' + route)}">`);
    h = setMeta(h, 'name', 'description', R.desc);
    h = setMeta(h, 'property', 'og:title', R.title);
    h = setMeta(h, 'property', 'og:description', R.desc);
    h = setMeta(h, 'property', 'og:url', origin + '/' + route);
    h = setMeta(h, 'name', 'twitter:title', R.title);
    h = setMeta(h, 'name', 'twitter:description', R.desc);
  }

  if (room) {
    const host = room.host ? String(room.host).slice(0, 20) : '';
    const title = en
      ? (host ? `${host} invited you to play Eretz Ir! 🎲` : 'You\'re invited to play Eretz Ir! 🎲')
      : (host ? `${host} מזמין/ה אותך לשחק ארץ עיר! 🎲` : 'הוזמנת לשחק ארץ עיר! 🎲');
    const desc = en
      ? `Tap to join room ${room.code}. No sign-up, no download.`
      : `לחצו כדי להצטרף לחדר ${room.code}. בלי הרשמה ובלי הורדה, משחקים מהנייד.`;
    h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
    h = setMeta(h, 'property', 'og:title', title);
    h = setMeta(h, 'property', 'og:description', desc);
    h = setMeta(h, 'name', 'twitter:title', title);
    h = setMeta(h, 'name', 'twitter:description', desc);
    h = setMeta(h, 'name', 'description', desc);
    // דפי חדרים זמניים: לא לאינדקס, אבל כן לעקוב אחרי הקישורים
    h = h.replace('<meta name="theme-color"', '<meta name="robots" content="noindex, follow">\n  <meta name="theme-color"');
  }
  return h;
}

export function robotsTxt(origin) {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function sitemapXml(origin) {
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${today}</lastmod>
    <xhtml:link rel="alternate" hreflang="he" href="${origin}/"/>
    <xhtml:link rel="alternate" hreflang="en" href="${origin}/?lang=en"/>
  </url>
  <url>
    <loc>${origin}/?lang=en</loc>
    <lastmod>${today}</lastmod>
    <xhtml:link rel="alternate" hreflang="he" href="${origin}/"/>
    <xhtml:link rel="alternate" hreflang="en" href="${origin}/?lang=en"/>
  </url>
${['/ארץ-עיר-בלי-הורדה', '/daily', '/top', '/אות', ...HE_LETTERS.map((l) => `/אות/${l}`)].map((p) => `  <url><loc>${origin}${encodeURI(p)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`;
}

// ---------- דפי אותיות: /אות/ב – "מילים באות ב לארץ עיר" (תוכן אמיתי מהמילון, לחיפושים כמו "מדינות באות ב") ----------
export const HE_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת'.split('');
const CAT_LABELS = [['country', 'מדינות', 'ארץ'], ['city', 'ערים', 'עיר'], ['animal', 'בעלי חיים', 'חי'], ['plant', 'צמחים, פירות וירקות', 'צומח'], ['object', 'חפצים', 'דומם'], ['job', 'מקצועות', 'מקצוע'], ['name', 'שמות', 'שם'], ['food', 'מאכלים', 'מאכל'], ['color', 'צבעים', 'צבע'], ['body', 'חלקי גוף', 'חלק בגוף'], ['instrument', 'כלי נגינה', 'כלי נגינה'], ['sport', 'ענפי ספורט', 'ספורט'], ['drink', 'משקאות', 'משקה']];
const FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
function wordsFor(cat, letter) {
  const seen = new Set(), out = [];
  for (const entry of DICT[cat].split(/[,\n]/)) {
    const w = entry.split('=')[0].trim();
    if (!w || !/^[\u05D0-\u05EA]/.test(w)) continue;
    const first = FIN[w[0]] || w[0];
    if (first !== letter || seen.has(w)) continue;
    seen.add(w); out.push(w);
  }
  return out.sort((a, b) => a.localeCompare(b, 'he'));
}
export const letterPath = (l) => `/אות/${l}`;

export function letterPage(letter, origin) {
  const url = origin + encodeURI(letterPath(letter));
  const sections = CAT_LABELS.map(([cat, title, short]) => [cat, title, short, wordsFor(cat, letter)]).filter((s) => s[3].length);
  const total = sections.reduce((n, s) => n + s[3].length, 0);
  const ex = (cat) => (sections.find((s) => s[0] === cat)?.[3] || []).slice(0, 3).join(', ');
  const title = `מילים באות ${letter} לארץ עיר – מדינות, ערים, חי, צומח ועוד`;
  const desc = `${total} תשובות באות ${letter} לארץ עיר: ${[ex('country'), ex('city'), ex('animal')].filter(Boolean).join(' · ')} ועוד. רשימה לפי קטגוריות, ומשחק ארץ עיר אונליין עם חברים בחינם.`;
  const nav = HE_LETTERS.map((l) => l === letter ? `<b class="lt on">${l}</b>` : `<a class="lt on" href="${encodeURI(letterPath(l))}">${l}</a>`).join('');
  const faq = sections.slice(0, 3).map(([, title, , ws]) => ({ q: `אילו ${title} מתחילים באות ${letter}?`, a: ws.slice(0, 12).join(', ') + (ws.length > 12 ? ' ועוד.' : '.') }));
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'ארץ עיר אונליין', item: origin + '/' }, { '@type': 'ListItem', position: 2, name: 'מילים לפי אות', item: origin + encodeURI('/אות') }, { '@type': 'ListItem', position: 3, name: `אות ${letter}`, item: url }] },
    { '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ] };
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${origin}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ef5b24"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700;800;900&display=swap" onload="this.onload=null;this.rel='stylesheet'">
<link rel="stylesheet" href="/style.css"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>
<body class="letter-page"><main class="lp">
<nav class="crumbs"><a href="/">ארץ עיר אונליין</a> › <a href="${encodeURI('/אות')}">מילים לפי אות</a> › אות ${letter}</nav>
<div class="lp-hero"><span class="letter-tile">${letter}</span><div><h1>מילים באות ${letter} לארץ עיר</h1><p class="muted">${total} תשובות שמתחילות ב-${letter}, לפי קטגוריות. כולן נמצאות במילון של המשחק, ולכן נספרות אוטומטית.</p></div></div>
<a class="btn primary xl lp-cta" href="/">🎲 בואו לשחק ארץ עיר אונליין עם חברים</a>
${sections.map(([cat, title, short, ws]) => `<section class="card"><h2>${title} באות ${letter} <span class="count">(${ws.length})</span></h2><p class="muted small">לקטגוריה "${short}"</p><ul class="words">${ws.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></section>`).join('\n')}
<section class="card"><h2>שאלות נפוצות</h2>${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>
<section class="card"><h2>אותיות נוספות</h2><div class="letters">${nav}</div></section>
<a class="btn primary xl lp-cta" href="/">🎲 פתיחת חדר וקישור לחברים – בחינם</a>
</main></body></html>`;
}

export function lettersIndex(origin) {
  const title = 'מילים לפי אות לארץ עיר – מדינות, ערים, חי וצומח מ-א עד ת';
  const desc = 'רשימות של מדינות, ערים, בעלי חיים, צמחים, חפצים, מקצועות ושמות לכל אות מ-א עד ת. עזר מושלם למשחק ארץ עיר.';
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${origin}${encodeURI('/אות')}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="${origin}/og-image.png">
<meta name="theme-color" content="#ef5b24"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head>
<body class="letter-page"><main class="lp"><nav class="crumbs"><a href="/">ארץ עיר אונליין</a> › מילים לפי אות</nav>
<h1>מילים לפי אות לארץ עיר</h1><p class="muted">בחרו אות וקבלו מדינות, ערים, בעלי חיים, צמחים, חפצים, מקצועות ושמות שמתחילים בה.</p>
<div class="letters big-letters">${HE_LETTERS.map((l) => `<a class="lt on" href="${encodeURI(letterPath(l))}">${l}</a>`).join('')}</div>
<a class="btn primary xl lp-cta" href="/">🎲 בואו לשחק ארץ עיר אונליין</a></main></body></html>`;
}

// ---------- דף נחיתה: "ארץ עיר בלי הורדה" ----------
export const NO_DL_PATH = '/ארץ-עיר-בלי-הורדה';
export function noDownloadPage(origin) {
  const url = origin + encodeURI(NO_DL_PATH);
  const title = 'ארץ עיר בלי הורדה – משחקים ישר מהדפדפן, עם חברים, בחינם';
  const desc = 'רוצים לשחק ארץ עיר עכשיו, בלי להתקין אפליקציה? פותחים חדר בדפדפן, שולחים קישור בוואטסאפ, והחברים בפנים תוך שנייה – מאייפון, אנדרואיד או מחשב. עד 16 שחקנים, בחינם.';
  const faq = [
    ['צריך להוריד אפליקציה כדי לשחק ארץ עיר אונליין?', 'לא. המשחק רץ ישר בדפדפן – בכרום, בספארי או בכל דפדפן אחר – באייפון, באנדרואיד ובמחשב. לוחצים על הקישור, כותבים שם ומשחקים.'],
    ['איך מצטרפים חברים בלי אפליקציה?', 'מי שפותח חדר שולח קישור בוואטסאפ (יש כפתור מוכן). כל מי שלוחץ על הקישור נכנס ישר לאותו חדר, בלי להתקין כלום ובלי להירשם.'],
    ['זה עובד גם באייפון?', 'כן. המשחק נבדק באייפון, באנדרואיד ובמחשב. אפשר גם להוסיף אותו למסך הבית, ואז הוא נפתח כמו אפליקציה.'],
    ['כמה חברים יכולים לשחק ביחד?', 'עד 16 שחקנים בחדר אחד. אפשר גם לשחק לבד באתגר היומי.'],
    ['זה עולה כסף?', 'לא. המשחק בחינם, בלי הרשמה ובלי פרסומות באמצע משחק.'],
  ];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'ארץ עיר אונליין', item: origin + '/' }, { '@type': 'ListItem', position: 2, name: 'ארץ עיר בלי הורדה', item: url }] },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ] };
  const row = (what, app, us) => `<tr><th>${what}</th><td>${app}</td><td class="win">${us}</td></tr>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${origin}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light dark"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700;800;900&display=swap" onload="this.onload=null;this.rel='stylesheet'">
<link rel="stylesheet" href="/style.css"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>
<body class="letter-page"><main class="lp">
<nav class="crumbs"><a href="/">ארץ עיר אונליין</a> › ארץ עיר בלי הורדה</nav>
<h1 class="nd-h1">ארץ עיר בלי הורדה: לוחצים על קישור ומשחקים</h1>
<p class="nd-lead">לא צריך להוריד אפליקציה, לפנות מקום בטלפון או לחכות שכל החברים יתקינו. ארץ עיר אונליין רץ ישר בדפדפן: פותחים חדר, שולחים קישור בוואטסאפ, והחברים בפנים תוך שנייה.</p>
<a class="btn primary xl lp-cta" href="/">🎲 פתיחת חדר – עכשיו, בלי להוריד כלום</a>
<section class="card"><h2>3 צעדים, 10 שניות</h2><ol class="seo-steps">
<li><b>כותבים שם</b> ולוחצים "פתיחת חדר חדש".</li>
<li><b>שולחים קישור</b> לחברים בוואטסאפ – יש כפתור מוכן.</li>
<li><b>משחקים.</b> מי שלוחץ על הקישור נכנס ישר לחדר, מכל טלפון ומחשב.</li></ol></section>
<section class="card"><h2>אפליקציה להורדה מול משחק בדפדפן</h2>
<div class="grid-wrap"><table class="agrid nd-table"><thead><tr><th></th><th>אפליקציה להורדה</th><th>ארץ עיר אונליין</th></tr></thead><tbody>
${row('להתחיל לשחק', 'חנות אפליקציות, הורדה, התקנה', '✓ לוחצים על קישור')}
${row('חברים מצטרפים', 'כל אחד צריך להתקין', '✓ קישור בוואטסאפ')}
${row('מקום בטלפון', 'תופס מקום', '✓ אפס')}
${row('הרשמה', 'לפעמים חובה', '✓ אין')}
${row('שחקנים בחדר', 'משתנה', '✓ עד 16')}
${row('עובד במחשב', 'לא תמיד', '✓ כן')}
</tbody></table></div></section>
<section class="card"><h2>מה מקבלים</h2><div class="seo-grid">
<div><h3>⏱️ טיימר ועצור!</h3><p>טיימר אחד לכולם, ומי שמילא הכול עוצר לכולם.</p></div>
<div><h3>✓ בדיקת תשובות</h3><p>כל תשובה נבדקת מול מילון, עם הצעה לתיקון טעויות כתיב.</p></div>
<div><h3>🎯 האתגר היומי</h3><p>אות אחת לכל הארץ, 90 שניות, טבלת מובילים יומית.</p></div>
<div><h3>🏆 שחקני השבוע</h3><p>צוברים נקודות מכל משחק עם חברים ומטפסים בטבלה.</p></div>
</div></section>
<section class="card"><h2>שאלות נפוצות</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>
<a class="btn primary xl lp-cta" href="/">🎲 בואו לשחק – בלי הורדה, בחינם</a>
<p class="center muted small"><a href="/daily">האתגר היומי</a> · <a href="/top">שחקני השבוע</a> · <a href="${encodeURI('/אות')}">מילים לפי אות</a></p>
</main></body></html>`;
}
