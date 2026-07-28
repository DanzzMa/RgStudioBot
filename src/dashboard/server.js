// src/dashboard/server.js
const express = require('express');
const fileUpload = require('express-fileupload');
const session = require('express-session');
const helmet  = require('helmet');
const path    = require('path');
const fs      = require('fs');
const { getSettings, updateSettings, jobStmt, ticketStmt, wordStmt } = require('../database');
const { performBackupAndSend, exportBackupBuffer, importBackupBuffer } = require('../modules/backup');

module.exports = function startDashboard(client) {
  const app  = express();
  const PORT = process.env.DASHBOARD_PORT || 3000;
  const PIN  = process.env.DASHBOARD_PIN  || '1234';

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(fileUpload());
  app.use(session({ secret: process.env.DASHBOARD_SECRET || 'studiobot_secret', resave: false, saveUninitialized: false, cookie: { maxAge: 24*60*60*1000 } }));

  function auth(req, res, next) {
    if (req.session && req.session.authed) return next();
    if (req.path && req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    res.redirect('/login');
  }

  function guildId() {
    return process.env.GUILD_ID || client.guilds?.cache?.first()?.id || '';
  }

  // ── Public Transcript Viewer ──────────────────────────────────────────────
  app.get('/transcript/:id', (req, res) => {
    const ticketId = req.params.id;
    const dir = path.join(__dirname, '..', '..', 'data', 'transcripts');
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter(f => f.startsWith(`transcript-ticket-${ticketId}-`) && f.endsWith('.html'));
      if (files.length > 0) {
        files.sort().reverse();
        return res.sendFile(path.join(dir, files[0]));
      }
    }
    res.status(404).send(`
      <!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Transcript Not Found</title>
      <style>body{font-family:system-ui,sans-serif;background:#0f0f1a;color:#e5e7eb;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}.card{background:#1a1a2e;border:1px solid #2d2d4e;padding:2rem;border-radius:12px;text-align:center}h2{margin-bottom:.5rem;color:#f87171}</style>
      </head><body><div class="card"><h2>❌ Transcript Tidak Ditemukan</h2><p style="color:#9ca3af;font-size:.9rem">Ticket #${ticketId} tidak ditemukan atau belum ditutup.</p></div></body></html>
    `);
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  app.get('/login', (_, res) => res.send(loginHtml()));
  app.post('/login', (req, res) => {
    const inputPin = (req.body.pin || '').toString().trim();
    const expectedPin = (PIN || '').toString().trim();
    if (inputPin && inputPin === expectedPin) {
      req.session.authed = true;
      req.session.save((err) => {
        if (err) console.error('Session save error:', err);
        res.redirect('/dashboard');
      });
    } else {
      res.send(loginHtml('PIN salah!'));
    }
  });
  app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });

  // ── Dashboard SPA ─────────────────────────────────────────────────────────
  app.get('/', (_, res) => res.send(landingHtml()));
  app.get('/dashboard', auth, (_, res) => res.send(dashHtml(client, guildId())));

  // ── API ───────────────────────────────────────────────────────────────────
  app.get('/api/settings', auth, (_, res) => { const gid=guildId(); res.json(gid ? getSettings(gid) : {}); });

  app.post('/api/settings', auth, (req, res) => {
    const gid = guildId(); if (!gid) return res.json({ error: 'No guild' });
    const BOOL = ['welcome_enabled','welcome_dm','goodbye_enabled','ticket_enabled','ticket_transcript_dm','ticket_backup_owner','ticket_save_local','auto_backup_db','automod_enabled','automod_antispam','log_enabled','log_joins','log_leaves','log_deletes','log_edits','log_bans','verify_enabled'];
    const updates = {};
    for (const [k, v] of Object.entries(req.body)) {
      updates[k] = BOOL.includes(k) ? (v==='1'||v===true||v==='on'?1:0) : v;
    }
    updateSettings(gid, updates);
    res.json({ ok: true });
  });


  app.get('/api/channels', auth, (_, res) => {
    const g = client.guilds.cache.get(guildId()); if (!g) return res.json([]);
    res.json(g.channels.cache.filter(c=>c.type===0).map(c=>({id:c.id,name:c.name})).sort((a,b)=>a.name.localeCompare(b.name)));
  });

  app.get('/api/categories', auth, (_, res) => {
    const g = client.guilds.cache.get(guildId()); if (!g) return res.json([]);
    res.json(g.channels.cache.filter(c=>c.type===4).map(c=>({id:c.id,name:c.name})));
  });

  app.get('/api/roles', auth, (_, res) => {
    const g = client.guilds.cache.get(guildId()); if (!g) return res.json([]);
    res.json(g.roles.cache.filter(r=>r.id!==guildId()).map(r=>({id:r.id,name:r.name})).sort((a,b)=>a.name.localeCompare(b.name)));
  });

  app.get('/api/bannedwords', auth, (_, res) => res.json(wordStmt.list.all(guildId()).map(r=>r.word)));
  app.post('/api/bannedwords/add', auth, (req, res) => { const w=(req.body.word||'').toLowerCase().trim(); if(w) wordStmt.add.run(guildId(),w); res.json({ok:true}); });
  app.post('/api/bannedwords/remove', auth, (req, res) => { wordStmt.remove.run(guildId(),req.body.word); res.json({ok:true}); });

  app.get('/api/jobs', auth, (_, res) => res.json(jobStmt.all.all(guildId())));
  app.post('/api/jobs/add', auth, (req, res) => {
    const { client: c, judul, status, deskripsi, assigned_to, deadline, price } = req.body;
    jobStmt.insert.run(guildId(), c || '', judul || '', status || 'queue', deskripsi || '', assigned_to || '', deadline || '', price || '');
    res.json({ ok: true });
  });
  app.post('/api/jobs/update', auth, (req, res) => {
    const { id, client: c, judul, status, deskripsi, assigned_to, deadline, price } = req.body;
    if (c !== undefined && judul !== undefined) {
      jobStmt.updateFull.run(c || '', judul || '', status || 'queue', deskripsi || '', assigned_to || '', deadline || '', price || '', id, guildId());
    } else {
      jobStmt.updateStatus.run(status, id, guildId());
    }
    res.json({ ok: true });
  });
  app.post('/api/jobs/delete', auth, (req, res) => {
    jobStmt.delete.run(req.body.id, guildId());
    res.json({ ok: true });
  });

  app.get('/api/tickets', auth, (_, res) => res.json(ticketStmt.all.all(guildId())));
  app.get('/api/stats', auth, (_, res) => {
    const gid=guildId();
    const rows=jobStmt.stats.all(gid), s={queue:0,take:0,edit:0,done:0};
    rows.forEach(r=>{s[r.status]=r.total;});
    const open=ticketStmt.allOpen.all(gid).length;
    res.json({...s,openTickets:open});
  });

  app.get('/api/botstatus', auth, (_, res) => {
    const isOnline = Boolean(client.isReady && client.isReady() && client.user);
    const currentGid = guildId();
    const guilds = client.guilds ? client.guilds.cache.map(g => ({
      id: g.id,
      name: g.name,
      icon: g.iconURL ? g.iconURL({ size: 64, extension: 'png' }) : null,
      memberCount: g.memberCount || 0,
      isCurrent: g.id === currentGid,
    })) : [];

    res.json({
      online: isOnline,
      user: client.user ? {
        username: client.user.username,
        tag: client.user.tag,
        id: client.user.id,
        avatar: client.user.displayAvatarURL ? client.user.displayAvatarURL({ size: 64, extension: 'png' }) : null,
      } : null,
      ping: client.ws && client.ws.ping >= 0 ? client.ws.ping : 0,
      uptime: client.uptime ? Math.floor(client.uptime / 1000) : 0,
      totalGuilds: guilds.length,
      guilds: guilds,
    });
  });

  // Trigger backup now for current guild (sends DB to configured channel)
  app.post('/api/backup', auth, async (_, res) => {
    const gid = guildId();
    try {
      await performBackupAndSend(client, gid);
      res.json({ ok: true });
    } catch (err) {
      console.error('Backup error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Export backup file for download
  app.get('/api/backup/export', auth, (_, res) => {
    try {
      const buf = exportBackupBuffer();
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="studiobot-${Date.now()}.db"`);
      res.send(buf);
    } catch (err) {
      console.error('Export error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Import backup file from upload
  app.post('/api/backup/import', auth, async (req, res) => {
    try {
      if (!req.files || !req.files.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }
      const result = importBackupBuffer(req.files.file.data);
      res.json({ ok: true, message: 'Backup restored successfully', backup: result.backupPath });
    } catch (err) {
      console.error('Import error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/botprofile', auth, async (req, res) => {
    if (!client.user) return res.json({ error: 'Bot offline' });
    const { username, avatar, status, activityType, activityText, streamUrl } = req.body;
    try {
      if (username && username.trim() !== client.user.username) {
        await client.user.setUsername(username.trim());
      }
      if (avatar && avatar.trim().startsWith('http')) {
        await client.user.setAvatar(avatar.trim());
      }
      if (status || activityText) {
        const typeMap = { playing: 0, streaming: 1, listening: 2, watching: 3, competing: 5 };
        const actType = typeMap[activityType] !== undefined ? typeMap[activityType] : 0;
        const actObj = { name: activityText, type: actType };
        if (activityType === 'streaming' && streamUrl && streamUrl.trim().startsWith('http')) {
          actObj.url = streamUrl.trim();
        }
        client.user.setPresence({
          status: status || 'online',
          activities: activityText ? [actObj] : [],
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('❌ Gagal update profil bot:', err.message);
      res.json({ error: err.message });
    }
  });


  app.listen(PORT, () => console.log(`🌐 Dashboard: http://localhost:${PORT}`));
};


// ─── LOGIN PAGE ───────────────────────────────────────────────────────────────
function loginHtml(err='') {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioBot Login</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;background:#0f0f1a;display:flex;align-items:center;justify-content:center;min-height:100vh;color:#e5e7eb}.card{background:#1a1a2e;border:1px solid #2d2d4e;border-radius:16px;padding:2.5rem;width:100%;max-width:360px;text-align:center}.logo{font-size:2.5rem;margin-bottom:.5rem}h1{font-size:1.3rem;margin-bottom:.25rem}p{color:#9ca3af;font-size:.85rem;margin-bottom:1.5rem}input{width:100%;padding:.75rem;border-radius:8px;border:1px solid #3d3d5e;background:#0f0f1a;color:#fff;font-size:1.1rem;text-align:center;letter-spacing:.4rem;margin-bottom:1rem}input:focus{outline:none;border-color:#7c3aed}button{width:100%;padding:.75rem;border-radius:8px;border:none;background:#7c3aed;color:#fff;font-size:1rem;cursor:pointer;font-weight:600}button:hover{background:#6d28d9}.err{color:#f87171;font-size:.85rem;margin-top:.75rem}</style></head>
<body><div class="card"><div class="logo">🎬</div><h1>StudioBot</h1><p>Masukkan PIN dashboard</p>
<form method="POST" action="/login"><input type="password" name="pin" placeholder="••••" autofocus><button>Masuk</button>${err?`<div class="err">❌ ${err}</div>`:''}</form></div></body></html>`;
}

function landingHtml() {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioBot Portofolio</title>
<style>
  :root{color-scheme:dark;color:#e5e7eb;background:#090a14;font-family:system-ui,Inter,sans-serif;}
  *{box-sizing:border-box;}
  body{margin:0;min-height:100vh;background:radial-gradient(circle at top,rgba(124,58,237,.18),transparent 35%),#090a14;}
  header{padding:4rem 1.5rem 2rem;text-align:center;}
  h1{font-size:clamp(2.5rem,5vw,4.5rem);margin:0;line-height:1.05;letter-spacing:-.04em;}
  p{max-width:680px;margin:.75rem auto 0;color:#a5b4fc;line-height:1.9;font-size:1rem;}
  .buttons{display:flex;flex-wrap:wrap;justify-content:center;gap:.9rem;margin-top:2rem;}
  .btn{display:inline-flex;align-items:center;justify-content:center;padding:.95rem 1.5rem;border-radius:999px;text-decoration:none;font-weight:700;transition:transform .18s ease,background .18s ease;}
  .btn-primary{background:#7c3aed;color:#fff;}
  .btn-secondary{background:rgba(255,255,255,.08);color:#e5e7eb;}
  .btn:hover{transform:translateY(-2px);}
  .features{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem;padding:2rem 1.5rem 3rem;max-width:1080px;margin:0 auto;}
  .card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:22px;padding:1.5rem;min-height:170px;}
  .card h3{margin-top:0;color:#fff;font-size:1.15rem;}
  .card p{margin:.75rem 0 0;color:#c7d2fe;line-height:1.75;font-size:.95rem;}
  footer{color:#94a3b8;text-align:center;padding:2rem 1.5rem 3rem;font-size:.92rem;}
</style>
</head><body>
<header>
  <p style="text-transform:uppercase;letter-spacing:.3em;color:#a78bfa;font-size:.82rem;margin-bottom:1rem;">StudioBot Portofolio</p>
  <h1>Dashboard admin & sistem ticketing yang mudah digunakan</h1>
  <p>Perlihatkan fitur bot Discord, panel admin, dan layanan portofolio Anda dalam satu halaman landing publik yang profesional.</p>
  <div class="buttons">
    <a class="btn btn-primary" href="/dashboard">Buka Dashboard</a>
    <a class="btn btn-secondary" href="/login">Login Admin</a>
  </div>
</header>
<section class="features">
  <div class="card"><h3>Fitur Dashboard</h3><p>Kelola verifikasi, welcome, ticketing, automod, dan logging dalam satu panel terpusat.</p></div>
  <div class="card"><h3>Sistem Ticketing</h3><p>Ticket panel dengan transcript otomatis dan riwayat penanganan untuk pelanggan dan tim support.</p></div>
  <div class="card"><h3>Profil Bot</h3><p>Atur identitas bot, status, dan aktivitas Discord langsung dari dashboard.</p></div>
  <div class="card"><h3>Portofolio</h3><p>Tampilkan studi kasus atau tawaran jasa dengan tampilan profesional bagi pengunjung website.</p></div>
</section>
<footer>StudioBot • Dashboard Discord • © 2026</footer>
</body></html>`;
}

function landingHtml() {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioBot Portofolio</title>
<style>
  :root{color-scheme:dark;color:#e5e7eb;background:#090a14;font-family:system-ui,Inter,sans-serif;}
  *{box-sizing:border-box;}
  body{margin:0;min-height:100vh;background:radial-gradient(circle at top,rgba(124,58,237,.18),transparent 35%),#090a14;}
  header{padding:4rem 1.5rem 2rem;text-align:center;}
  h1{font-size:clamp(2.5rem,5vw,4.5rem);margin:0;line-height:1.05;letter-spacing:-.04em;}
  p{max-width:680px;margin:.75rem auto 0;color:#a5b4fc;line-height:1.9;font-size:1rem;}
  .buttons{display:flex;flex-wrap:wrap;justify-content:center;gap:.9rem;margin-top:2rem;}
  .btn{display:inline-flex;align-items:center;justify-content:center;padding:.95rem 1.5rem;border-radius:999px;text-decoration:none;font-weight:700;transition:transform .18s ease,background .18s ease;}
  .btn-primary{background:#7c3aed;color:#fff;}
  .btn-secondary{background:rgba(255,255,255,.08);color:#e5e7eb;}
  .btn:hover{transform:translateY(-2px);}
  .features{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem;padding:2rem 1.5rem 3rem;max-width:1080px;margin:0 auto;}
  .card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:22px;padding:1.5rem;min-height:170px;}
  .card h3{margin-top:0;color:#fff;font-size:1.15rem;}
  .card p{margin:.75rem 0 0;color:#c7d2fe;line-height:1.75;font-size:.95rem;}
  footer{color:#94a3b8;text-align:center;padding:2rem 1.5rem 3rem;font-size:.92rem;}
</style>
</head><body>
<header>
  <p style="text-transform:uppercase;letter-spacing:.3em;color:#a78bfa;font-size:.82rem;margin-bottom:1rem;">StudioBot Portofolio</p>
  <h1>Dashboard admin & sistem ticketing yang mudah digunakan</h1>
  <p>Perlihatkan fitur bot Discord, panel admin, dan layanan portofolio Anda dalam satu halaman landing publik yang profesional.</p>
  <div class="buttons">
    <a class="btn btn-primary" href="/dashboard">Buka Dashboard</a>
    <a class="btn btn-secondary" href="/login">Login Admin</a>
  </div>
</header>
<section class="features">
  <div class="card"><h3>Fitur Dashboard</h3><p>Kelola verifikasi, welcome, ticketing, automod, dan logging dalam satu panel terpusat.</p></div>
  <div class="card"><h3>Sistem Ticketing</h3><p>Ticket panel dengan transcript otomatis dan riwayat penanganan untuk pelanggan dan tim support.</p></div>
  <div class="card"><h3>Profil Bot</h3><p>Atur identitas bot, status, dan aktivitas Discord langsung dari dashboard.</p></div>
  <div class="card"><h3>Portofolio</h3><p>Tampilkan studi kasus atau tawaran jasa dengan tampilan profesional bagi pengunjung website.</p></div>
</section>
<footer>StudioBot • Dashboard Discord • © 2026</footer>
</body></html>`;
}

// Export dashHtml for debugging/inspection
try { module.exports.dashHtml = dashHtml; } catch (e) { /* ignore in production */ }

// ─── MAIN DASHBOARD ───────────────────────────────────────────────────────────
function dashHtml(client, gid) {
  const guild = client.guilds.cache.get(gid);
  return `<!DOCTYPE html><html lang="id"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StudioBot Dashboard</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#0f0f1a;--surface:#1a1a2e;--border:#2d2d4e;--text:#e5e7eb;--muted:#9ca3af;--accent:#7c3aed}
body{font-family:system-ui,sans-serif;background:var(--bg);color:var(--text);display:flex;min-height:100vh}
.sidebar{width:220px;min-height:100vh;background:var(--surface);border-right:1px solid var(--border);position:fixed;display:flex;flex-direction:column}
.logo{padding:1.25rem 1.5rem;font-size:1rem;font-weight:700;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:.5rem}
.guild{padding:.6rem 1.5rem;font-size:.78rem;color:var(--muted);border-bottom:1px solid var(--border)}
nav{padding:.5rem .6rem;flex:1;overflow-y:auto}
nav a{display:flex;align-items:center;gap:.5rem;padding:.55rem .75rem;border-radius:7px;color:var(--muted);text-decoration:none;font-size:.88rem;margin-bottom:1px;cursor:pointer;transition:all .12s}
nav a:hover{background:rgba(124,58,237,.12);color:var(--text)}
nav a.active{background:rgba(124,58,237,.2);color:#c4b5fd}
.nav-sep{font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:#4b5563;padding:.5rem .75rem .2rem;margin-top:.4rem}
.sidebar-foot{padding:.75rem 1.5rem;border-top:1px solid var(--border)}
.sidebar-foot a{font-size:.8rem;color:var(--muted);text-decoration:none}
.main{margin-left:220px;flex:1;padding:1.75rem;max-width:960px}
h1{font-size:1.4rem;font-weight:700;margin-bottom:.2rem}
.sub{color:var(--muted);font-size:.85rem;margin-bottom:1.5rem}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.75rem;margin-bottom:1.5rem}
.stat{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1rem 1.25rem}
.stat-n{font-size:1.8rem;font-weight:700}
.stat-l{font-size:.78rem;color:var(--muted);margin-top:.2rem}
.card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1.25rem;margin-bottom:1rem}
.card-title{font-size:.95rem;font-weight:600;margin-bottom:.9rem;display:flex;align-items:center;gap:.4rem}
.fg{margin-bottom:.9rem}
label{display:block;font-size:.82rem;color:var(--muted);margin-bottom:.3rem}
input[type=text],input[type=number],select,textarea{width:100%;padding:.55rem .8rem;border-radius:7px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:.88rem}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent)}
textarea{resize:vertical;min-height:70px}
.tgl{display:flex;align-items:center;gap:.6rem;font-size:.88rem;cursor:pointer}
.tgl input{width:auto;cursor:pointer}
.fr{display:grid;grid-template-columns:1fr 1fr;gap:.9rem}
.pill{display:inline-flex;align-items:center;gap:.3rem;background:rgba(124,58,237,.15);border:1px solid rgba(124,58,237,.3);color:#c4b5fd;font-size:.78rem;padding:.18rem .55rem;border-radius:20px;margin:.15rem}
.pill button{background:none;border:none;color:#c4b5fd;cursor:pointer;font-size:.9rem;line-height:1}
.btn{padding:.5rem 1rem;border-radius:7px;border:none;font-size:.85rem;cursor:pointer;font-weight:500}
.btn-p{background:var(--accent);color:#fff}.btn-p:hover{background:#6d28d9}
.btn-sm{padding:.3rem .65rem;font-size:.78rem}
table{width:100%;border-collapse:collapse;font-size:.83rem}
th{text-align:left;padding:.45rem .65rem;color:var(--muted);border-bottom:1px solid var(--border);font-weight:500}
td{padding:.55rem .65rem;border-bottom:1px solid rgba(45,45,78,.4)}
.badge{display:inline-block;padding:.12rem .45rem;border-radius:20px;font-size:.73rem;font-weight:500}
.bq{background:#1e1b4b;color:#818cf8}.bt{background:#431407;color:#fb923c}.be{background:#451a03;color:#f59e0b}.bd{background:#052e16;color:#4ade80}
.bo{background:#1e3a5f;color:#60a5fa}.bc{background:#14532d;color:#4ade80}.bx{background:#1c1c1c;color:#6b7280}
#toast{position:fixed;bottom:1.25rem;right:1.25rem;background:#22c55e;color:#fff;padding:.6rem 1.1rem;border-radius:9px;font-size:.85rem;opacity:0;transition:opacity .3s;pointer-events:none;z-index:999}
#toast.show{opacity:1}
.kanban-board{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:.85rem;margin-top:.75rem}
.kanban-col{background:var(--surface);border:1px solid var(--border);border-radius:10px;display:flex;flex-direction:column;max-height:75vh}
.kanban-col-head{padding:.75rem 1rem;font-weight:600;font-size:.88rem;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border)}
.col-count{background:rgba(255,255,255,.1);padding:.1rem .45rem;border-radius:12px;font-size:.72rem}
.kanban-col-body{padding:.6rem;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:.6rem}
.job-card{background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:.75rem;box-shadow:0 2px 6px rgba(0,0,0,.2)}
.job-card-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:.35rem}
.job-id{font-size:.72rem;background:#2d2d4e;color:#a78bfa;padding:.1rem .35rem;border-radius:4px;font-weight:600}
.job-actions{display:flex;gap:.25rem}
.btn-icon{background:none;border:none;color:var(--muted);cursor:pointer;font-size:.85rem;padding:2px 4px;border-radius:4px}
.btn-icon:hover{color:#fff;background:rgba(255,255,255,.1)}
.job-title{font-size:.9rem;font-weight:600;margin-bottom:.35rem;color:#fff}
.job-meta{font-size:.76rem;color:var(--muted);margin-bottom:.15rem}
.job-desc{font-size:.75rem;color:#9ca3af;background:rgba(255,255,255,.04);padding:.4rem;border-radius:4px;margin-top:.35rem;white-space:pre-wrap}
.job-move-bar{display:flex;gap:.2rem;margin-top:.5rem;padding-top:.4rem;border-top:1px solid rgba(255,255,255,.06)}
.empty-col{color:var(--muted);font-size:.8rem;text-align:center;padding:1.5rem 0;font-style:italic}
.modal-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:9999}
.modal-card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.5rem;width:100%;max-width:540px;box-shadow:0 8px 30px rgba(0,0,0,.5)}
@media(max-width:700px){.sidebar{display:none}.main{margin-left:0}.fr{grid-template-columns:1fr}}

</style></head><body>

<div class="sidebar">
  <div class="logo"><span>🎬</span> StudioBot</div>
  <div class="guild">📡 ${guild?.name || 'Server'}</div>
  <nav>
    <div class="nav-sep">Umum</div>
    <a data-p="home">🏠 Beranda</a>
    <a data-p="botstatus">🤖 Status Bot & Server</a>
    <a data-p="botprofile">⚙️ Profil & Activity Bot</a>
    <a data-p="backup">💾 Backup</a>

    <div class="nav-sep">Fitur</div>
    <a data-p="verify">✅ Verifikasi Member</a>
    <a data-p="welcome">👋 Welcome & Goodbye</a>

    <a data-p="ticket">🎟️ Ticketing</a>
    <a data-p="announce">📢 Announcement</a>
    <a data-p="automod">🛡️ Auto-Mod</a>
    <a data-p="logging">📊 Logging</a>
    <div class="nav-sep">Data</div>
    <a data-p="jobs">⚙️ Job Tracker</a>
    <a data-p="tickets_list">🗂️ Riwayat Ticket</a>
  </nav>
  <div class="sidebar-foot"><a href="/logout">🚪 Keluar</a></div>
</div>

<div class="main" id="main">Memuat...</div>
<div id="toast"></div>

<script>
let cfg={}, channels=[], roles=[], cats=[];

async function fetchJson(url) {
  try {
    const r = await fetch(url);
    if (r.status === 401) {
      window.location.href = '/login';
      return {};
    }
    if (!r.ok) {
      console.warn('API returned error status:', url, r.status);
      return {};
    }
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      console.warn('API returned non-JSON content type:', url, ct);
      return {};
    }
    return await r.json();
  } catch (e) {
    console.error('Fetch error:', url, e);
    return {};
  }
}

async function load() {
  try {
    const res = await Promise.all([
      fetchJson('/api/settings'),
      fetchJson('/api/channels'),
      fetchJson('/api/roles'),
      fetchJson('/api/categories'),
    ]);
    cfg = res[0] || {};
    channels = Array.isArray(res[1]) ? res[1] : [];
    roles = Array.isArray(res[2]) ? res[2] : [];
    cats = Array.isArray(res[3]) ? res[3] : [];
  } catch (err) {
    console.error('Load error:', err);
  }
}

function toast(msg, isSuccess=true) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.innerText = msg;
  el.className = 'show';
  el.style.background = isSuccess ? '#22c55e' : '#ef4444';
  setTimeout(() => el.className = '', 3000);
}

async function save(field, value) {
  try {
    const r = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ [field]: value })
    });
    const j = await r.json();
    if (j.ok) toast('✅ Disimpan');
    else toast('❌ Gagal menyimpan', false);
  } catch (err) {
    console.error('Save error:', err);
    toast('❌ Gagal menyimpan: ' + (err.message||err), false);
  }
}

async function triggerBackup() {
  const el = document.getElementById('backupStatus');
  if (el) el.innerText = 'Memproses...';
  try {
    const r = await fetch('/api/backup', { method: 'POST' });
    const j = await r.json();
    if (j.ok) {
      if (el) el.innerText = '✅ Backup terkirim!';
      toast('✅ Backup database dikirim ke channel backup.');
    } else {
      if (el) el.innerText = '❌ Gagal: ' + (j.error||'Error');
      toast('❌ Gagal membuat backup: ' + (j.error||'Error'), false);
    }
  } catch (err) {
    if (el) el.innerText = '❌ Gagal: ' + (err.message||err);
    toast('❌ Gagal membuat backup: ' + (err.message||err), false);
  }
}

function downloadBackup() {
  const el = document.getElementById('importStatus');
  if (el) el.innerText = '⬇️ Mengunduh...';
  try {
    const a = document.createElement('a');
    a.href = '/api/backup/export';
    a.download = \`studiobot-\${new Date().toISOString().split('T')[0]}.db\`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (el) el.innerText = '✅ Backup berhasil diunduh!';
    toast('✅ Backup berhasil diunduh!');
  } catch (err) {
    if (el) el.innerText = '❌ Gagal unduh backup';
    toast('❌ Gagal mengunduh backup: ' + (err.message||err), false);
  }
}

async function uploadBackup(input) {
  if (!input.files || !input.files[0]) return;
  const el = document.getElementById('importStatus');
  if (el) el.innerText = '⬆️ Mengunggah...';
  const formData = new FormData();
  formData.append('file', input.files[0]);
  try {
    const r = await fetch('/api/backup/import', { method: 'POST', body: formData });
    const j = await r.json();
    if (j.ok) {
      if (el) el.innerText = '✅ Restore selesai!';
      toast('✅ Backup berhasil di-restore! Halaman akan refresh...');
      setTimeout(() => location.reload(), 2000);
    } else {
      if (el) el.innerText = '❌ Gagal: ' + (j.error||'Error');
      toast('❌ Gagal restore backup: ' + (j.error||'Error'), false);
    }
  } catch (err) {
    if (el) el.innerText = '❌ Gagal upload backup';
    toast('❌ Gagal mengunggah backup: ' + (err.message||err), false);
  }
  input.value = '';
}

function chSel(name,val){return \`<select onchange="save('\${name}',this.value)"><option value="">— Pilih channel —</option>\${channels.map(c=>\`<option value="\${c.id}"\${val==c.id?' selected':''}>#\${c.name}</option>\`).join('')}</select>\`;}
function rlSel(name,val){return \`<select onchange="save('\${name}',this.value)"><option value="">— Pilih role —</option>\${roles.map(r=>\`<option value="\${r.id}"\${val==r.id?' selected':''}>\${r.name}</option>\`).join('')}</select>\`;}
function ctSel(name,val){return \`<select onchange="save('\${name}',this.value)"><option value="">— Pilih kategori —</option>\${cats.map(c=>\`<option value="\${c.id}"\${val==c.id?' selected':''}>\${c.name}</option>\`).join('')}</select>\`;}
function tgl(name,val,lbl){return \`<label class="tgl"><input type="checkbox"\${val?' checked':''} onchange="save('\${name}',this.checked?1:0)"> \${lbl}</label>\`;}
function fld(lbl,inner){return \`<div class="fg"><label>\${lbl}</label>\${inner}</div>\`;}
function ta(name,val){return \`<textarea onblur="save('\${name}',this.value)">\${val||''}</textarea>\`;}

const pages = {
  async home() {
    const s = await fetchJson('/api/stats');
    const b = await fetchJson('/api/botstatus');
    const botOnline = Boolean(b && b.online);
    const botTag = (b && b.user && b.user.tag) ? b.user.tag : 'Bot';
    const botBadge = botOnline
      ? \`<span class="badge bd">🟢 ONLINE (\${botTag})</span>\`
      : \`<span class="badge bt">🔴 OFFLINE (Token belum valid di .env)</span>\`;

    return \`<h1>🏠 Beranda</h1><p class="sub">Dashboard StudioBot • Status Bot: \${botBadge}</p>
    <div class="stats">
      <div class="stat"><div class="stat-n" style="color:#818cf8">\${s.queue || 0}</div><div class="stat-l">⏳ Antrian</div></div>
      <div class="stat"><div class="stat-n" style="color:#fb923c">\${s.take || 0}</div><div class="stat-l">🎬 Take Video</div></div>
      <div class="stat"><div class="stat-n" style="color:#f59e0b">\${s.edit || 0}</div><div class="stat-l">✂️ Edit</div></div>
      <div class="stat"><div class="stat-n" style="color:#4ade80">\${s.done || 0}</div><div class="stat-l">✅ Selesai</div></div>
      <div class="stat"><div class="stat-n" style="color:#60a5fa">\${s.openTickets || 0}</div><div class="stat-l">🎟️ Ticket Terbuka</div></div>
    </div>
    <div class="card">
      <div class="card-title">🤖 Connection & Server Status</div>
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem">
        <div>
          <p style="font-size:1.05rem;font-weight:600;margin-bottom:.2rem">\${botOnline ? \`🟢 Bot Terhubung (\${botTag})\` : '🔴 Bot Belum Terhubung'}</p>
          <p style="color:var(--muted);font-size:.83rem">Terhubung ke <b>\${b.totalGuilds || 0} Server</b> • Ping: <b>\${b.ping || 0} ms</b></p>
        </div>

        <button class="btn btn-p btn-sm" onclick="nav('botstatus')">Lihat Detail Server & Bot →</button>
      </div>
    </div>
    <div class="card"><div class="card-title">ℹ️ Info</div><p style="color:var(--muted);font-size:.88rem">Gunakan menu kiri untuk mengatur semua fitur. Setiap perubahan langsung tersimpan ke database.</p></div>\`;
  },
  verify(){return \`<h1>✅ Verifikasi Member</h1><p class="sub">Sistem verifikasi ber-tombol untuk member baru</p>
  <div class="card"><div class="card-title">⚙️ Pengaturan Verifikasi</div>
    \${fld('',tgl('verify_enabled',cfg.verify_enabled,'Aktifkan Sistem Verifikasi Member'))}
    <div class="fr">
      \${fld('Channel Verifikasi Default',chSel('verify_channel',cfg.verify_channel))}
      \${fld('Verified Role (Role yang Diberikan)',rlSel('verify_role',cfg.verify_role))}
    </div>
    \${fld('Pesan Embed Verifikasi',ta('verify_message',cfg.verify_message))}
    <p style="color:var(--muted);font-size:.82rem;margin-top:.5rem">Setelah menyimpan pengaturan, gunakan perintah <code>/verify panel</code> di Discord pada channel verifikasi untuk menampilkan tombol verifikasi.</p>
  </div>\`;},
  welcome(){return \`<h1>👋 Welcome & Goodbye</h1><p class="sub">Pesan otomatis saat member join / leave</p>

  <div class="card"><div class="card-title">👋 Welcome</div>
    \${fld('',tgl('welcome_enabled',cfg.welcome_enabled,'Aktifkan Welcome Message'))}
    \${fld('Channel Welcome',chSel('welcome_channel',cfg.welcome_channel))}
    \${fld('Pesan Welcome',ta('welcome_message',cfg.welcome_message))}
    <small style="color:var(--muted)">Variabel: {user} {username} {server} {membercount}</small>
    <div style="margin-top:.75rem">\${fld('URL Gambar Banner Welcome (Kustom Image)',\`<input type="text" value="\${cfg.welcome_image||''}" placeholder="https://i.imgur.com/example.png" onblur="save('welcome_image',this.value)">\`)}</div>
    <small style="color:var(--muted)">Masukkan URL gambar (PNG/JPG/GIF) yang ingin ditampilkan sebagai banner sambutan member di Discord.</small>
    <div style="margin-top:.75rem">\${fld('',tgl('welcome_dm',cfg.welcome_dm,'Kirim DM ke member baru'))}</div>
    \${fld('Isi DM',ta('welcome_dm_msg',cfg.welcome_dm_msg))}
  </div>
  <div class="card"><div class="card-title">🚪 Goodbye</div>
    \${fld('',tgl('goodbye_enabled',cfg.goodbye_enabled,'Aktifkan Goodbye Message'))}
    \${fld('Channel Goodbye',chSel('goodbye_channel',cfg.goodbye_channel))}
    \${fld('Pesan Goodbye',ta('goodbye_message',cfg.goodbye_message))}
  </div>\`;},
  async botprofile() {
    const b = await fetchJson('/api/botstatus');
    return \`<h1>⚙️ Profil & Activity Bot</h1><p class="sub">Ubah Nama, Avatar, Status Presence & Aktivitas Discord Bot</p>
    <div class="card">
      <div class="card-title">👤 Identitas Bot</div>
      <div class="fr">
        \${fld('Nama Bot (Username)',\`<input type="text" id="bp_name" value="\${b.user?.username||'StudioBot'}" placeholder="StudioBot">\`)}
        \${fld('URL Avatar Bot',\`<input type="text" id="bp_avatar" value="\${b.user?.avatar||''}" placeholder="https://example.com/avatar.png">\`)}
      </div>
    </div>
    <div class="card">
      <div class="card-title">🎮 Status & Aktivitas Bot</div>
      <div class="fr">
        \${fld('Status Presence',\`<select id="bp_status">
          <option value="online">🟢 Online</option>
          <option value="idle">🌙 Idle (AFK)</option>
          <option value="dnd">🔴 Do Not Disturb</option>
        </select>\`)}
        \${fld('Tipe Aktivitas',\`<select id="bp_type" onchange="toggleStreamUrl(this.value)">
          <option value="playing">🎮 Playing</option>
          <option value="watching">📺 Watching</option>
          <option value="listening">🎧 Listening to</option>
          <option value="streaming">💜 Streaming (Live Twitch / YouTube)</option>
          <option value="competing">🏆 Competing in</option>
        </select>\`)}
      </div>
      \${fld('Teks Aktivitas / Deskripsi Status',\`<input type="text" id="bp_text" placeholder="Contoh: ⚡ RG Studio | /help">\`)}
      <div id="stream_url_box" style="display:none;margin-top:.75rem">
        \${fld('URL Stream (Twitch/YouTube)',\`<input type="text" id="bp_stream" placeholder="https://twitch.tv/yourchannel">\`)}
      </div>
      <div style="margin-top:1.25rem">
        <button class="btn btn-p" onclick="updateBotProfile()">💾 Simpan Profil Bot</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title">💡 Panduan Gambar & Status Rich Presence</div>
      <p style="color:var(--muted);font-size:.88rem;line-height:1.5">
        • <b>Kustom Teks & Emoji</b>: Kamu bisa menggunakan teks bebas + emoji pada <i>Teks Aktivitas</i>.<br>
        • <b>Ikon Gambar Aplikasi di Status</b>: Untuk menambahkan logo/gambar ikon besar di status bot, buka <a href="https://discord.com/developers/applications" target="_blank" style="color:var(--accent)">Discord Developer Portal</a> -> Pilih Bot -> <b>Rich Presence</b> -> <b>Art Assets</b> -> Unggah Gambar Ikon Aplikasi. Ikon akan otomatis diasosiasikan dengan Application ID bot kamu!
      </p>
    </div>\`;
  },




  ticket(){return \`<h1>🎟️ Ticketing</h1><p class="sub">Sistem tiket support dengan transcript otomatis</p>
  <div class="card"><div class="card-title">⚙️ Pengaturan</div>
    \${fld('',tgl('ticket_enabled',cfg.ticket_enabled,'Aktifkan Ticketing'))}
    \${fld('',tgl('ticket_transcript_dm',cfg.ticket_transcript_dm,'Kirim transcript ke DM pelanggan saat ticket ditutup'))}
    <div class="fr">
      \${fld('Kategori Channel Ticket',ctSel('ticket_category',cfg.ticket_category))}
      \${fld('Channel Log Ticket',chSel('ticket_log_ch',cfg.ticket_log_ch))}
    </div>
    \${fld('Role Support Team',rlSel('ticket_support_role',cfg.ticket_support_role))}
    \${fld('Pesan Panel Ticket',ta('ticket_message',cfg.ticket_message))}
    <p style="color:var(--muted);font-size:.82rem;margin-top:.5rem">Setelah simpan, jalankan <code>/ticket panel</code> di Discord.</p>
  </div>
  <div class="card"><div class="card-title">📄 Fitur Transcript</div>
    <p style="color:var(--muted);font-size:.85rem;line-height:1.6">Saat ticket ditutup, bot otomatis:<br>
    📧 Mengirim file <b>.html</b> berisi seluruh riwayat chat ke <b>DM pelanggan</b><br>
    📋 Mengirim transcript yang sama ke <b>channel log ticket</b> untuk arsip admin</p>
  </div>\`;},
  announce(){return \`<h1>📢 Announcement</h1><p class="sub">Pengaturan channel pengumuman</p>
  <div class="card"><div class="card-title">📢 Channel Default</div>
    \${fld('Channel Announcement',chSel('announce_channel',cfg.announce_channel))}
    <p style="color:var(--muted);font-size:.82rem">Gunakan <code>/announce</code> di Discord untuk mengirim pengumuman.</p>
  </div>\`;},
  automod(){return \`<h1>🛡️ Auto-Moderation</h1><p class="sub">Filter kata dan spam otomatis</p>
  <div class="card"><div class="card-title">⚙️ Pengaturan</div>
    \${fld('',tgl('automod_enabled',cfg.automod_enabled,'Aktifkan AutoMod'))}
    \${fld('Channel Log AutoMod',chSel('automod_log_ch',cfg.automod_log_ch))}
    \${fld('',tgl('automod_antispam',cfg.automod_antispam,'Aktifkan Anti-Spam'))}
    \${fld('Batas pesan spam (per 5 detik)',\`<input type="number" value="\${cfg.automod_spam_limit||5}" min="2" max="20" onblur="save('automod_spam_limit',this.value)" style="width:100px">\`)}
  </div>
  <div class="card"><div class="card-title">🚫 Kata Terlarang</div>
    <div id="words"></div>
    <div style="display:flex;gap:.5rem;margin-top:.75rem">
      <input type="text" id="nw" placeholder="Tambah kata..." style="flex:1">
      <button class="btn btn-p btn-sm" onclick="addWord()">+ Tambah</button>
    </div>
  </div>\`;},
  logging(){return \`<h1>📊 Logging</h1><p class="sub">Catat aktivitas server</p>
  <div class="card"><div class="card-title">⚙️ Pengaturan</div>
    \${fld('',tgl('log_enabled',cfg.log_enabled,'Aktifkan Logging'))}
    \${fld('Channel Log',chSel('log_channel',cfg.log_channel))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;margin-top:.5rem">
      \${tgl('log_joins',cfg.log_joins,'📥 Member Join')}
      \${tgl('log_leaves',cfg.log_leaves,'📤 Member Leave')}
      \${tgl('log_deletes',cfg.log_deletes,'🗑️ Pesan Dihapus')}
      \${tgl('log_edits',cfg.log_edits,'✏️ Pesan Diedit')}
    </div>
  </div>\`;},
  async jobs(){
    const res = await fetchJson('/api/jobs');
    const jobs = Array.isArray(res) ? res : [];
    window._jobsCache = jobs;
    const cols = [
      { id: 'queue', title: '⏳ Antrian', color: '#60a5fa' },
      { id: 'take',  title: '🎬 Take Video', color: '#fb923c' },
      { id: 'edit',  title: '✂️ Process Edit', color: '#f59e0b' },
      { id: 'done',  title: '✅ Selesai', color: '#4ade80' }
    ];

    let kanbanColsHtml = '';
    for (let c = 0; c < cols.length; c++) {
      const col = cols[c];
      const colJobs = jobs.filter(j => j.status === col.id);
      let cardsHtml = '';

      if (colJobs.length === 0) {
        cardsHtml = '<div class="empty-col">Belum ada pekerjaan</div>';
      } else {
        for (let i = 0; i < colJobs.length; i++) {
          const j = colJobs[i];
          cardsHtml += '<div class="job-card" id="job-card-' + j.id + '">'
            + '<div class="job-card-header">'
            + '<span class="job-id">#' + j.id + '</span>'
            + '<div class="job-actions">'
            + '<button onclick="openJobModal(' + j.id + ')" title="Edit Job" class="btn-icon">✏️</button>'
            + '<button onclick="deleteJob(' + j.id + ')" title="Hapus Job" class="btn-icon">🗑️</button>'
            + '</div></div>'
            + '<div class="job-title">' + (j.judul||'') + '</div>'
            + '<div class="job-meta">👤 <b>Client:</b> ' + (j.client||'') + '</div>'
            + (j.assigned_to ? '<div class="job-meta">👷 <b>Worker:</b> ' + j.assigned_to + '</div>' : '')
            + (j.deadline ? '<div class="job-meta">📅 <b>Tenggat:</b> ' + j.deadline + '</div>' : '')
            + (j.price ? '<div class="job-meta">💰 <b>Biaya:</b> ' + j.price + '</div>' : '')
            + (j.deskripsi ? '<div class="job-desc">' + j.deskripsi + '</div>' : '')
            + '<div class="job-move-bar">'
            + (col.id !== 'queue' ? '<button onclick="moveJobStatus(' + j.id + ', \\\'queue\\\')" class="btn btn-sm" title="Pindah ke Antrian">⏳</button>' : '')
            + (col.id !== 'take'  ? '<button onclick="moveJobStatus(' + j.id + ', \\\'take\\\')" class="btn btn-sm" title="Pindah ke Take Video">🎬</button>' : '')
            + (col.id !== 'edit'  ? '<button onclick="moveJobStatus(' + j.id + ', \\\'edit\\\')" class="btn btn-sm" title="Pindah ke Process Edit">✂️</button>' : '')
            + (col.id !== 'done'  ? '<button onclick="moveJobStatus(' + j.id + ', \\\'done\\\')" class="btn btn-sm" title="Pindah ke Selesai">✅</button>' : '')
            + '</div></div>';
        }
      }

      kanbanColsHtml += '<div class="kanban-col">'
        + '<div class="kanban-col-head" style="border-top:3px solid ' + col.color + '">'
        + '<span>' + col.title + '</span>'
        + '<span class="col-count">' + colJobs.length + '</span>'
        + '</div>'
        + '<div class="kanban-col-body">' + cardsHtml + '</div>'
        + '</div>';
    }

    return '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem">'
      + '<div><h1 style="margin:0">⚙️ Job Tracker Studio</h1><p class="sub" style="margin:0">Pekerjaan terdaftar: <b>' + jobs.length + ' Job</b></p></div>'
      + '<button class="btn btn-p" onclick="openJobModal(0)">➕ Tambah Job Baru</button>'
      + '</div>'
      + '<div class="kanban-board">' + kanbanColsHtml + '</div>'
      + '<div id="jobModal" class="modal-overlay" style="display:none">'
      + '<div class="modal-card">'
      + '<h3 id="jobModalTitle" style="margin-bottom:1rem;font-size:1.1rem">Tambah Pekerjaan Baru</h3>'
      + '<input type="hidden" id="jm_id" value="0">'
      + '<div class="fr">'
      + '<div class="fg"><label>Nama Client</label><input type="text" id="jm_client" placeholder="Nama pelanggan/client"></div>'
      + '<div class="fg"><label>Judul Proyek / Video</label><input type="text" id="jm_judul" placeholder="Judul proyek"></div>'
      + '</div>'
      + '<div class="fr">'
      + '<div class="fg"><label>Status Pekerjaan</label>'
      + '<select id="jm_status">'
      + '<option value="queue">⏳ Antrian (Queue)</option>'
      + '<option value="take">🎬 Take Video</option>'
      + '<option value="edit">✂️ Process Edit</option>'
      + '<option value="done">✅ Selesai (Done)</option>'
      + '</select></div>'
      + '<div class="fg"><label>Worker / Penanggung Jawab</label><input type="text" id="jm_worker" placeholder="ID Discord / Nama Worker"></div>'
      + '</div>'
      + '<div class="fr">'
      + '<div class="fg"><label>Tenggat Waktu (Deadline)</label><input type="text" id="jm_deadline" placeholder="Contoh: 25 Juli 2026"></div>'
      + '<div class="fg"><label>Biaya / Budget</label><input type="text" id="jm_price" placeholder="Contoh: Rp 500.000"></div>'
      + '</div>'
      + '<div class="fg"><label>Deskripsi Pekerjaan</label><textarea id="jm_deskripsi" rows="3" placeholder="Instruksi / detail tambahan..."></textarea></div>'
      + '<div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">'
      + '<button class="btn btn-sm" onclick="closeJobModal()">Batal</button>'
      + '<button class="btn btn-p btn-sm" onclick="saveJob()">💾 Simpan Pekerjaan</button>'
      + '</div></div></div>';
  },
  async botstatus() {
    const b = await fetchJson('/api/botstatus');
    const uptimeStr = (b && b.uptime > 0)
      ? \`\${Math.floor(b.uptime/3600)}j \${Math.floor((b.uptime%3600)/60)}m \${b.uptime%60}s\`
      : '0 detik';
    const guildsList = (b && Array.isArray(b.guilds)) ? b.guilds : [];

    const guildsHtml = guildsList.length ? guildsList.map(g => \`
      <tr>
        <td style="display:flex;align-items:center;gap:.6rem">
          \${g.icon ? \`<img src="\${g.icon}" style="width:28px;height:28px;border-radius:50%">\` : \`<div style="width:28px;height:28px;border-radius:50%;background:#2d2d4e;display:flex;align-items:center;justify-content:center;font-size:.75rem">🌐</div>\`}
          <b>\${g.name}</b>
        </td>
        <td><code>\${g.id}</code></td>
        <td>👥 \${g.memberCount} member</td>
        <td>\${g.isCurrent ? '<span class="badge bo">📌 Terpilih</span>' : '<span class="badge bx">Terhubung</span>'}</td>
      </tr>
    \`).join('') : \`<tr><td colspan="4" style="color:var(--muted);text-align:center;padding:1.2rem">Belum ada server terhubung. Konekkan bot dengan token valid di <code>.env</code>.</td></tr>\`;

    return \`<h1>🤖 Status Bot & Server</h1><p class="sub">Informasi koneksi Discord Bot & server terhubung</p>
    <div class="stats">
      <div class="stat"><div class="stat-n" style="color:\${(b&&b.online)?'#4ade80':'#f87171'}">\${(b&&b.online)?'🟢 ONLINE':'🔴 OFFLINE'}</div><div class="stat-l">Status Bot</div></div>
      <div class="stat"><div class="stat-n" style="color:#60a5fa">\${(b&&b.ping)||0} ms</div><div class="stat-l">⚡ Latency Ping</div></div>
      <div class="stat"><div class="stat-n" style="color:#c4b5fd">\${(b&&b.totalGuilds)||0}</div><div class="stat-l">🌐 Total Server</div></div>
      <div class="stat"><div class="stat-n" style="color:#f59e0b;font-size:1.2rem;margin-top:.4rem">\${uptimeStr}</div><div class="stat-l">⏱️ Uptime</div></div>
    </div>

    <div class="card">
      <div class="card-title">🤖 Detail Identitas Bot</div>
      <div style="display:flex;align-items:center;gap:1rem;margin-top:.5rem">
        \${(b&&b.user&&b.user.avatar) ? \`<img src="\${b.user.avatar}" style="width:52px;height:52px;border-radius:50%;border:2px solid var(--accent)">\` : \`<div style="width:52px;height:52px;border-radius:50%;background:#2d2d4e;display:flex;align-items:center;justify-content:center;font-size:1.5rem">🤖</div>\`}
        <div>
          <h3 style="font-size:1.1rem">\${(b&&b.user) ? b.user.tag : 'StudioBot (Tidak terhubung)'}</h3>
          <p style="color:var(--muted);font-size:.83rem">ID Bot: <code>\${(b&&b.user) ? b.user.id : 'N/A'}</code></p>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">🌐 Daftar Server Terhubung (\${(b&&b.totalGuilds)||0})</div>
      <table>
        <thead><tr><th>Nama Server</th><th>Guild ID</th><th>Jumlah Member</th><th>Status</th></tr></thead>
        <tbody>\${guildsHtml}</tbody>
      </table>
    </div>\`;
  },
  async tickets_list(){
    const tickets = await fetchJson('/api/tickets');
    const tList = Array.isArray(tickets) ? tickets : [];
    const bc={open:'bo',claimed:'bc',closed:'bx'}, sl={open:'Terbuka',claimed:'Di-claim',closed:'Ditutup'};
    return \`<h1>🗂️ Riwayat Ticket</h1><p class="sub">\${tList.length} ticket total • Transcript dikirim otomatis ke DM saat ticket ditutup</p>
    <div class="card"><table><thead><tr><th>ID</th><th>User ID</th><th>Subjek</th><th>Status</th><th>Tanggal</th></tr></thead><tbody>
    \${tList.map(t=>\`<tr><td><code>#\${t.id}</code></td><td><code>\${t.user_id}</code></td><td>\${t.subject}</td><td><span class="badge \${bc[t.status]}">\${sl[t.status]}</span></td><td>\${new Date(t.created_at*1000).toLocaleDateString('id-ID')}</td></tr>\`).join('')}
    </tbody></table></div>\`;
  },
  async backup(){
    return \`
      <h1>💾 Backup Database</h1>
      <p class="sub">Buat backup database yang berisi semua pengaturan dashboard dan data bot.</p>
      <div class="card">
        <div class="card-title">⚙️ Pengaturan Backup</div>
        \${fld('',tgl('auto_backup_db',cfg.auto_backup_db,'Aktifkan Auto Backup Database (saat ticket ditutup)'))}
        \${fld('Channel Backup DB',chSel('db_backup_ch',cfg.db_backup_ch))}
        <p style="color:var(--muted);font-size:.82rem;margin-top:.5rem">Pilih channel untuk menyimpan backup database otomatis.</p>
      </div>
      <div class="card">
        <div class="card-title">Backup Manual Sekarang</div>
        <p style="color:var(--muted);font-size:.9rem">Klik tombol di bawah untuk langsung mengirim backup database ke channel backup yang sudah diatur.</p>
        <div style="margin-top:1rem;display:flex;gap:.6rem;align-items:center">
          <button class="btn btn-p" onclick="triggerBackup()">🔄 Backup Sekarang</button>
          <span id="backupStatus" style="color:var(--muted)"></span>
        </div>
      </div>
      <div class="card">
        <div class="card-title">📥 Import / 📤 Export Backup</div>
        <p style="color:var(--muted);font-size:.9rem">Download backup database atau import backup sebelumnya untuk restore.</p>
        <div style="margin-top:1rem;display:flex;gap:.6rem;flex-wrap:wrap">
          <button class="btn btn-s" onclick="downloadBackup()">📤 Download Backup</button>
          <button class="btn btn-s" onclick="document.getElementById('importFile').click()">📥 Upload Backup</button>
          <input type="file" id="importFile" accept=".db" style="display:none" onchange="uploadBackup(this)">
          <span id="importStatus" style="color:var(--muted)"></span>
        </div>
      </div>\`;
  },

};

async function nav(page){
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.dataset.p===page));
  document.getElementById('main').innerHTML='<div style="color:var(--muted);padding:2rem">Memuat...</div>';
  const fn=pages[page];
  if(!fn) {
    document.getElementById('main').innerHTML='<div style="color:#f87171;padding:2rem">⚠️ Halaman tidak ditemukan.</div>';
    return;
  }
  try {
    const html = await fn();
    document.getElementById('main').innerHTML = html;
  } catch (err) {
    console.error('Nav error:', err);
    document.getElementById('main').innerHTML = '<div style="color:#f87171;padding:2rem">⚠️ Gagal memuat halaman: ' + (err.message || err) + '</div>';
  }
  if (page==='automod') loadWords();
}


document.querySelectorAll('nav a').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();nav(a.dataset.p);}));

async function loadWords(){
  const words=await fetch('/api/bannedwords').then(r=>r.json());
  const el=document.getElementById('words'); if(!el) return;
  el.innerHTML=words.length?words.map(w=>\`<span class="pill">\${w}<button onclick="removeWord('\${w}')">×</button></span>\`).join(''):'<p style="color:var(--muted);font-size:.85rem">Belum ada kata terlarang.</p>';
}
async function addWord(){const i=document.getElementById('nw'),w=i.value.trim().toLowerCase();if(!w)return;await fetch('/api/bannedwords/add',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({word:w})});i.value='';toast('✅ Kata ditambahkan!');loadWords();}
async function removeWord(w){await fetch('/api/bannedwords/remove',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({word:w})});toast('🗑️ Dihapus');loadWords();}

function toggleStreamUrl(val){
  const el=document.getElementById('stream_url_box');
  if(el) el.style.display=(val==='streaming')?'block':'none';
}

async function updateBotProfile(){
  const name=document.getElementById('bp_name').value;
  const avatar=document.getElementById('bp_avatar').value;
  const status=document.getElementById('bp_status').value;
  const activityType=document.getElementById('bp_type').value;
  const activityText=document.getElementById('bp_text').value;
  const streamUrl=document.getElementById('bp_stream') ? document.getElementById('bp_stream').value : '';
  const r=await fetch('/api/botprofile',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({username:name,avatar:avatar,status:status,activityType:activityType,activityText:activityText,streamUrl:streamUrl})
  });
  const d=await r.json();
  if(d.ok) toast('✅ Profil & Status Bot berhasil diupdate!');
  else toast('❌ Gagal update: '+(d.error||'Error'),false);
}

function openJobModal(id){
  const m=document.getElementById('jobModal');
  if(!m) return;
  document.getElementById('jm_id').value=id;
  if(id===0){
    document.getElementById('jobModalTitle').innerText='Tambah Pekerjaan Baru';
    document.getElementById('jm_client').value='';
    document.getElementById('jm_judul').value='';
    document.getElementById('jm_status').value='queue';
    document.getElementById('jm_worker').value='';
    document.getElementById('jm_deadline').value='';
    document.getElementById('jm_price').value='';
    document.getElementById('jm_deskripsi').value='';
  } else {
    document.getElementById('jobModalTitle').innerText='Edit Pekerjaan #'+id;
    const j=(window._jobsCache||[]).find(x=>x.id===id);
    if(j){
      document.getElementById('jm_client').value=j.client||'';
      document.getElementById('jm_judul').value=j.judul||'';
      document.getElementById('jm_status').value=j.status||'queue';
      document.getElementById('jm_worker').value=j.assigned_to||'';
      document.getElementById('jm_deadline').value=j.deadline||'';
      document.getElementById('jm_price').value=j.price||'';
      document.getElementById('jm_deskripsi').value=j.deskripsi||'';
    }
  }
  m.style.display='flex';
}

function closeJobModal(){
  const m=document.getElementById('jobModal');
  if(m) m.style.display='none';
}

async function saveJob(){
  const id=parseInt(document.getElementById('jm_id').value,10);
  const client=document.getElementById('jm_client').value.trim();
  const judul=document.getElementById('jm_judul').value.trim();
  const status=document.getElementById('jm_status').value;
  const worker=document.getElementById('jm_worker').value.trim();
  const deadline=document.getElementById('jm_deadline').value.trim();
  const price=document.getElementById('jm_price').value.trim();
  const deskripsi=document.getElementById('jm_deskripsi').value.trim();

  if(!client || !judul){
    return toast('❌ Nama Client dan Judul wajib diisi!', false);
  }

  const endpoint = (id === 0) ? '/api/jobs/add' : '/api/jobs/update';
  const bodyData = { id, client, judul, status, assigned_to: worker, deadline, price, deskripsi };

  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(bodyData)
  });
  const res = await r.json();
  if(res.ok){
    toast('✅ Pekerjaan berhasil disimpan!');
    closeJobModal();
    nav('jobs');
  } else {
    toast('❌ Gagal menyimpan pekerjaan', false);
  }
}

async function moveJobStatus(id, newStatus){
  const r = await fetch('/api/jobs/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id, status: newStatus })
  });
  const res = await r.json();
  if(res.ok){
    toast('🔄 Status pekerjaan dipindahkan!');
    nav('jobs');
  }
}

async function deleteJob(id){
  if(!confirm('Apakah kamu yakin ingin menghapus Job #'+id+'?')) return;
  const r = await fetch('/api/jobs/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id })
  });
  const res = await r.json();
  if(res.ok){
    toast('🗑️ Pekerjaan dihapus!');
    nav('jobs');
  }
}



(async()=>{
  try {
    await load();
    await nav('home');
  } catch(e) {
    console.error('Dashboard init error:', e);
    const m = document.getElementById('main');
    if (m) m.innerHTML = '<div style="color:#f87171;padding:2rem">⚠️ Gagal memuat dashboard: ' + (e.message || e) + '</div>';
  }
})();

</script></body></html>`;
}
