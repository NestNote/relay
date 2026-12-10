'use strict';
// Proof of work: per-person summaries, proof cards (portfolio items) and the public profile.
const { ROLES, QUIZ } = require('../public/content.js');

const prof = u => JSON.parse(u.profile || '{}');
const ymd = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

/**
 * Done projects this person took part in until the end. Demo accounts are private sandboxes: their
 * projects count for the demo user only, never toward anyone else's public record.
 */
function doneCollabs(db, uid) {
  const u = db.q('SELECT kind FROM users WHERE id=?').get(uid);
  return db.q(`SELECT c.* FROM collabs c JOIN collab_members m ON m.collab_id=c.id
               WHERE m.user_id=? AND m.state='joined' AND c.status='done'${u?.kind === 'demo' ? '' : `
               AND NOT EXISTS (SELECT 1 FROM collab_members x JOIN users xu ON xu.id=x.user_id WHERE x.collab_id=c.id AND xu.kind='demo')`}`).all(uid);
}
const customersFor = (db, cid) => db.q('SELECT count(*) n FROM customers WHERE collab_id=?').get(cid).n;
const onTime = c => !!c.done_at && ymd(c.done_at) <= c.deadline;

function ratingOf(db, u) {
  const r = u.kind === 'demo'
    ? db.q('SELECT avg(stars) avg, count(*) n FROM ratings WHERE ratee_id=?').get(u.id)
    : db.q(`SELECT avg(stars) avg, count(*) n FROM ratings r JOIN users ru ON ru.id=r.rater_id WHERE r.ratee_id=? AND ru.kind<>'demo'`).get(u.id);
  if (r.n) return { rating: Math.round(r.avg * 10) / 10, ratingCount: r.n };
  return { rating: u.base_rating ?? null, ratingCount: 0 };
}

/** What the app shows next to a person: verified projects, customers they helped bring, on-time record. */
function proofSummary(db, u) {
  const done = doneCollabs(db, u.id);
  return {
    verified: done.length,
    onTime: done.filter(onTime).length,
    customers: done.reduce((a, c) => a + customersFor(db, c.id), 0),
    items: db.q('SELECT count(*) n FROM portfolio_items WHERE user_id=? AND visible=1').get(u.id).n
  };
}

/** Everyone in the project has agreed to show its files publicly. */
function filesConsented(db, cid) {
  const ms = db.q(`SELECT show_files FROM collab_members WHERE collab_id=? AND state='joined'`).all(cid);
  return ms.length > 0 && ms.every(m => m.show_files);
}

function trustOf(item, collab) {
  if (item.collab_id) return collab && collab.status === 'done' ? 'verified' : 'self';
  return item.confirm === 'confirmed' ? 'confirmed' : 'self';
}

/**
 * A proof card. For a project card the facts come from the project itself (team, contribution,
 * customers, rating, timing), not from what the owner typed.
 * `pub` hides files without consent and anything private.
 */
function itemView(db, item, { pub = false } = {}) {
  const collab = item.collab_id ? db.q('SELECT * FROM collabs WHERE id=?').get(item.collab_id) : null;
  const owner = db.q('SELECT * FROM users WHERE id=?').get(item.user_id);
  const out = {
    id: item.id, title: item.title, summary: item.summary, result: item.result, link: item.link,
    visible: !!item.visible, trust: trustOf(item, collab), confirm: item.confirm, sample: !!item.sample,
    collab: item.collab_id, role: prof(owner).roles?.[0] || null, contribution: '', team: [],
    customers: 0, rating: null, onTime: null, shape: null, date: ymd(item.created_at), files: []
  };
  if (item.partner_id) {
    const p = db.q('SELECT * FROM users WHERE id=?').get(item.partner_id);
    out.partner = p ? { id: p.id, name: prof(p).name } : null;
  }
  if (collab) {
    const ms = db.q(`SELECT m.*, u.profile FROM collab_members m JOIN users u ON u.id=m.user_id WHERE m.collab_id=? AND m.state='joined' ORDER BY m.pos`).all(collab.id);
    const mine = ms.find(m => m.user_id === item.user_id);
    out.role = mine?.role || out.role;
    out.contribution = mine?.gives || '';
    out.team = ms.map(m => ({ id: m.user_id, name: prof(m).name, role: m.role, gives: m.gives }));
    out.customers = customersFor(db, collab.id);
    const r = db.q('SELECT avg(stars) a, count(*) n FROM ratings WHERE collab_id=? AND ratee_id=?').get(collab.id, item.user_id);
    out.rating = r.n ? Math.round(r.a * 10) / 10 : null;
    out.reviews = db.q(`SELECT r.review, r.stars, u.profile FROM ratings r JOIN users u ON u.id=r.rater_id WHERE r.collab_id=? AND r.ratee_id=? AND r.review<>''`)
      .all(collab.id, item.user_id).map(x => ({ by: prof(x).name, stars: x.stars, text: x.review }));
    out.onTime = onTime(collab);
    out.shape = collab.shape;
    out.date = collab.done_at ? ymd(collab.done_at) : out.date;
    const chosen = JSON.parse(item.files || '[]');
    const consent = filesConsented(db, collab.id);
    if (!pub || consent) {
      out.files = chosen.length ? db.q(`SELECT id,name,size,stored FROM files WHERE collab_id=? AND id IN (${chosen.map(() => '?').join(',')})`).all(collab.id, ...chosen)
        .map(f => ({ id: f.id, name: f.name, size: f.size, stored: !!f.stored })) : [];
    }
    out.filesPublic = consent;
  }
  if (pub) { delete out.visible; delete out.confirm; }
  return out;
}

const badgesOf = (db, uid) => db.q('SELECT key,best FROM tests WHERE user_id=? AND best>=4').all(uid)
  .map(t => QUIZ[t.key]?.title).filter(Boolean);

/** The public profile, or null when this person has no public page (demo accounts, unfinished sign-ups). */
function publicProfile(db, uid) {
  const u = db.q('SELECT * FROM users WHERE id=?').get(uid);
  if (!u || u.kind === 'demo' || !u.onboarded) return null;
  const p = prof(u);
  const roles = p.roles?.length ? p.roles : ['founder'];
  const items = db.q('SELECT * FROM portfolio_items WHERE user_id=? AND visible=1 ORDER BY pos, created_at DESC').all(uid).map(i => itemView(db, i, { pub: true }));
  return {
    id: u.id, name: p.name, roles, title: p.title || (roles.includes('founder') && p.biz ? `Founder, ${p.biz}` : roles.map(r => ROLES[r].name).join(', ')),
    loc: p.loc || '', bio: p.intro || '', offers: p.offers || [], needs: p.needs || [], sample: u.kind === 'seed',
    ...ratingOf(db, u), proof: proofSummary(db, u), badges: badgesOf(db, uid), items
  };
}

/* ---------- the public page, rendered on the server ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TRUST = { verified: ['Verified on RELAY', 'Done in RELAY and confirmed by everyone in the project'], confirmed: ['Partner-confirmed', 'Entered by the owner and confirmed by their partner'], self: ['Self-reported', 'The owner’s own description'] };
const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB';

function renderPublicPage(pr) {
  const role = ROLES[pr.roles[0]] || ROLES.founder;
  const stat = (n, l) => `<div class="st"><b>${esc(n)}</b><span>${esc(l)}</span></div>`;
  const card = i => {
    const [label, tip] = TRUST[i.trust];
    return `<article class="card">
<div class="top"><span class="trust t-${i.trust}" title="${esc(tip)}">${i.trust === 'self' ? '' : '✓ '}${esc(label)}</span><span class="mut">${esc(i.date)}</span></div>
<h3>${esc(i.title)}</h3>
${i.contribution ? `<p><b>Their part:</b> ${esc(i.contribution)}</p>` : ''}
${i.summary ? `<p>${esc(i.summary)}</p>` : ''}${i.result ? `<p><b>Result:</b> ${esc(i.result)}</p>` : ''}
${i.collab ? `<p class="facts">${i.customers ? `<span>${i.customers} customer${i.customers === 1 ? '' : 's'} from this project</span>` : ''}${i.onTime ? '<span>Finished on time</span>' : ''}${i.rating ? `<span>★ ${i.rating} from the team</span>` : ''}</p>` : ''}
${i.team.length > 1 ? `<p class="team">${i.team.map(m => `<span><b>${esc(m.name)}</b>${m.gives ? ': ' + esc(m.gives) : ''}</span>`).join('')}</p>` : ''}
${(i.reviews || []).map(r => `<blockquote>${esc(r.text)}<cite>${esc(r.by)} · ${'★'.repeat(r.stars)}</cite></blockquote>`).join('')}
${i.files.length ? `<p class="files">${i.files.map(f => f.stored ? `<a href="/api/public/files/${encodeURIComponent(f.id)}" download>${esc(f.name)} <span class="mut">${kb(f.size)}</span></a>` : `<span>${esc(f.name)}</span>`).join('')}</p>` : ''}
${i.link ? `<p><a href="${esc(i.link)}" rel="nofollow noopener noreferrer" target="_blank">${esc(i.link.replace(/^https?:\/\//, ''))}</a></p>` : ''}
${i.partner && i.trust === 'confirmed' ? `<p class="mut">Confirmed by ${esc(i.partner.name)}</p>` : ''}
</article>`;
  };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pr.name)} · RELAY</title><meta name="description" content="${esc(pr.title)} on RELAY: ${pr.proof.verified} verified projects.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@800&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#14161a;--mut:#5d636e;--bg:#f6f3ef;--card:#fff;--acc:#ff5a36;--ok:#1f9d55;--line:#e7e2db}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif}
main{max-width:680px;margin:0 auto;padding:28px 18px 60px}
.hero{display:flex;gap:16px;align-items:center;margin-bottom:14px}
.av{width:72px;height:72px;border-radius:50%;display:grid;place-items:center;font:800 26px Archivo,sans-serif;flex:none;background:${role.color}}
h1{font:800 30px/1.1 Archivo,sans-serif;margin:0}h3{margin:6px 0 8px;font-size:18px}p{margin:6px 0}
.mut{color:var(--mut);font-size:14px}.tags span{display:inline-block;background:#fff;border:1px solid var(--line);border-radius:99px;padding:2px 10px;margin:2px 4px 2px 0;font-size:13px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:18px 0}
.st{background:var(--card);border-radius:14px;padding:12px}.st b{display:block;font:800 24px Archivo,sans-serif}.st span{font-size:13px;color:var(--mut)}
.card{background:var(--card);border-radius:18px;padding:16px 18px;margin:12px 0;box-shadow:0 1px 0 var(--line)}
.top{display:flex;justify-content:space-between;gap:8px;align-items:center}
.trust{font-size:12px;font-weight:700;border-radius:99px;padding:3px 10px;background:#eceae6}
.t-verified{background:#e3f5ea;color:#13693a}.t-confirmed{background:#e6f0fb;color:#1d5e9e}
.facts span,.team span{display:inline-block;margin:0 12px 4px 0;font-size:14px}.facts span{color:var(--ok);font-weight:600}
.team{border-top:1px solid var(--line);padding-top:8px}
blockquote{margin:10px 0;padding:8px 12px;background:var(--bg);border-radius:12px}cite{display:block;font-style:normal;font-size:13px;color:var(--mut);margin-top:4px}
.files a{display:inline-block;margin:0 10px 4px 0}a{color:#c2381a}
.badge{display:inline-block;background:#ffd166;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:700;margin:2px 4px 2px 0}
.sample{background:#fff3cd;border-radius:12px;padding:8px 12px;font-size:14px;margin-bottom:12px}
footer{margin-top:30px;text-align:center}.cta{display:inline-block;background:var(--acc);color:#fff;text-decoration:none;font-weight:700;border-radius:99px;padding:12px 22px}
@media(max-width:520px){.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body><main>
${pr.sample ? '<p class="sample">This is a sample profile that shows how RELAY profiles look.</p>' : ''}
<div class="hero"><div class="av" aria-hidden="true">${esc(String(pr.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase())}</div>
<div><h1>${esc(pr.name)}</h1><p class="mut">${esc(pr.title)}${pr.loc ? ' · ' + esc(pr.loc) : ''}</p></div></div>
${pr.bio ? `<p>${esc(pr.bio)}</p>` : ''}
${pr.badges.length ? `<p>${pr.badges.map(b => `<span class="badge">${esc(b)}</span>`).join('')}</p>` : ''}
<div class="stats">${stat(pr.proof.verified, 'verified projects')}${stat(pr.proof.customers, 'customers helped')}${stat(pr.proof.onTime, 'finished on time')}${stat(pr.rating != null ? '★ ' + pr.rating : '–', pr.ratingCount ? `${pr.ratingCount} rating${pr.ratingCount === 1 ? '' : 's'}` : 'rating')}</div>
${pr.offers.length ? `<p class="tags"><b>Offers</b> ${pr.offers.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
<h2 style="font:800 22px Archivo,sans-serif;margin:22px 0 4px">Proven work</h2>
${pr.items.length ? pr.items.map(card).join('') : '<p class="mut">No projects shown yet.</p>'}
<footer><a class="cta" href="/">Collaborate on RELAY</a></footer>
</main></body></html>`;
}

module.exports = { proofSummary, itemView, publicProfile, renderPublicPage, filesConsented, ratingOf, doneCollabs };
