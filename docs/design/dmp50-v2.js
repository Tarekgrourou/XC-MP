// XC-MP v4.3 · V2 screens (layout level): tag editor, batch tags, artist merge, saved views, duplicates, genres, V2 mini-player, source advanced.
// Mixed into Component after the V1 mixins; reuses V1 table/card/menu helpers. Nothing here writes files: every write is simulated.
(function () {
  const TYPES = ['Album', 'EP', 'Single', 'Live', 'Compilation'];
  const titleCase = s => s.replace(/\S+/g, (w, i) => (i > 0 && /^(of|the|and|in|on|a|an|to|for)$/i.test(w)) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase());
  const V2 = {
    v2Base() {
      return { tagEd: null, bt: null, tvDlg: false, tv: { active: 'v1', views: [{ id: 'v1', name: 'Default', ctx: 'All Music', cfg: null }, { id: 'v2', name: 'Listening', ctx: 'All Music', cfg: { cols: ['title', 'artist', 'album', 'rating', 'plays', 'last', 'dur'], colW: {}, sort: { k: 'last', d: 1 }, filter: '', density: 'compact' } }, { id: 'v3', name: 'Audit · formats', ctx: 'All Music', cfg: { cols: ['title', 'artist', 'album', 'format', 'rate', 'bitrate', 'size'], colW: {}, sort: { k: 'format', d: 1 }, filter: '', density: 'compact' } }, { id: 'v4', name: 'Track numbers', ctx: 'Album', cfg: { cols: ['num', 'title', 'artist', 'dur', 'format'], colW: {}, sort: null, filter: '', density: 'compact' } }], defaults: { 'All Music': 'v1', Album: 'v4' } },
        dupSt: 'empty', dupCrit: { ident: true, meta: true }, dupKeep: {}, dupIgn: {}, dupConfirm: false, mini2: null, miniV2: false, srcAdv: null, aliases: {}, v2ov: false, btShowFail: false };
    },
    v2Preset(st, p) {
      const D = this.D, a0 = D.albums[0], ws = w => { st.ws = w; st.hist = [w]; st.hi = 0; };
      st.miniV2 = true; st.cols = {}; st.colW = {};
      if (p.overview) { st.v2ov = true; return; }
      if (p.tag) {
        const id = a0.tracks[4]; ws({ t: 'album', id: a0.id }); st.sel = [id]; st.anchor = id;
        st.tagEd = { kind: 'track', ids: [id], vals: {}, step: 'edit', sec: { art: true, core: true, sort: false, ext: false, file: true }, patch: { artist: a0.artist.toLowerCase(), year: '', trackTot: '' } };
        if (p.tag !== 'untouched' && p.tag !== 'album') st.tagEd.vals = { artist: a0.artist, year: String(a0.year), trackTot: String(a0.tracks.length) };
        if (p.tag === 'review') st.tagEd.step = 'review';
        if (p.tag === 'error') st.tagEd.step = 'error';
        if (p.tag === 'album') { st.sel = []; st.tagEd = { kind: 'album', ids: a0.tracks.slice(), albumId: a0.id, vals: { albumArtist: a0.artist }, step: 'edit', sec: { art: true, core: true, sort: true, ext: false, file: true }, patch: { albumArtist: a0.artist.toLowerCase(), year: '' } }; }
      }
      if (p.batch) {
        const ids = this.batchSample(); ws({ t: 'batchtags' }); st.sel = [];
        st.bt = { ids, vals: {}, cap: false, renum: false, tool: null, find: { q: '', r: '', field: 'title' }, pattern: '%track% - %title%', step: 'edit', prog: 0 };
        if (p.batch === 'mixed') st.bt.vals = { genre: 'Drone' };
        if (p.batch === 'find') { st.bt.tool = 'find'; st.bt.find = { q: 'tim hecker', r: 'Tim Hecker', field: 'artist' }; }
        if (p.batch === 'review' || p.batch === 'writing' || p.batch === 'done') { st.bt.vals = { artist: 'Tim Hecker', albumArtist: 'Tim Hecker', genre: 'Drone' }; st.bt.cap = true; st.bt.renum = true; st.bt.step = p.batch; st.bt.prog = p.batch === 'writing' ? 14 : ids.length; }
      }
      if (p.merge) {
        const names = ['Tim Hecker', 'tim hecker', 'Hecker, Tim'];
        if (p.merge === 'merged') { ws({ t: 'artist', id: 'Tim Hecker' }); st.aliases = { 'Tim Hecker': ['tim hecker', 'Hecker, Tim'] }; }
        else { ws({ t: 'artists' }); st.modes = { albums: 'grid', artists: 'list' }; st.merge = { names, primary: p.merge === 'preview' ? 'Tim Hecker' : null }; }
      }
      if (p.views) {
        if (p.views === 'modified') { st.sorts = { all: { k: 'year', d: -1 } }; st.cols = { all: ['title', 'artist', 'album', 'year', 'genre', 'dur', 'format'] }; }
        if (p.views === 'menu') setTimeout(() => this.openViews(), 160);
        if (p.views === 'manage') st.tvDlg = true;
        st.shelfCollapsed = true;
      }
      if (p.dups) { ws({ t: 'dups' }); st.dupSt = p.dups === 'confirm' ? 'results' : p.dups; st.dupConfirm = p.dups === 'confirm'; }
      if (p.genre) ws(p.genre === 'dir' ? { t: 'genres' } : { t: 'genre', id: 'Drone' });
      if (p.mini) {
        st.mini2 = { mode: p.mini === 'art' ? 'art' : 'compact', hover: p.mini === 'hover', lock: true };
        if (p.mini === 'empty') Object.assign(st, { cur: null, ctx: null, upNext: [], sHist: [], playing: false });
      }
      if (p.src) {
        st.setOpen = true; st.setCat = 'library';
        st.srcAdv = { id: p.src === 'offline' ? 'archive' : 'music', adding: p.src === 'adding', addVal: p.src === 'adding' ? 'D:\\Music\\_Incoming' : '', rescan: p.src === 'rescan', watch: p.src !== 'offline', interval: 'daily', art: 'embedded', tag: 'id3', offline: 'dim',
          excl: ['D:\\Music\\_Podcasts', 'D:\\Music\\Audiobooks'], pats: ['*.tmp', '*_preview.mp3', 'Thumbs.db'], names: ['cover.jpg', 'folder.jpg', 'front.png', 'albumart.jpg'] };
        if (p.src === 'offline') st.appState = 'offline';
      }
    },

    // ---------- 1 · tag editor (right pane)
    tagOrig(t, patch) {
      const a = t.al, o = { title: t.title, artist: t.artist, album: t.album, albumArtist: a.artist, year: String(t.year), trackNo: String(t.no), trackTot: String(a.tracks.length), discNo: String(t.disc), discTot: String(a.discs || 1), genre: t.genre,
        artistSort: this.sortName(t.artist) !== t.artist ? this.sortName(t.artist) : '', albumArtistSort: '', albumSort: '', composer: '', type: a.type || '', comment: '', label: 'Northlight Records', catalog: 'NLR-' + String(100 + a.idx).padStart(4, '0') };
      return Object.assign(o, patch || {});
    },
    openTags(ids) {
      const s = this.state; ids = ids || (s.sel.length ? s.sel.slice() : s.cur ? [s.cur] : []);
      if (!ids.length) { if (s.ws.t === 'album') return this.openTagsAlbum(s.ws.id); return this.toastMsg('Select a track to edit its tags'); }
      if (ids.length > 1) return this.openBatch(ids);
      this.setState({ tagEd: { kind: 'track', ids, vals: {}, step: 'edit', sec: { art: true, core: true, sort: false, ext: false, file: true }, patch: {} }, menu: null });
    },
    openTagsAlbum(id) { const a = this.D.albumById[id]; this.setState({ tagEd: { kind: 'album', ids: a.tracks.slice(), albumId: id, vals: {}, step: 'edit', sec: { art: true, core: true, sort: true, ext: false, file: true }, patch: {} }, menu: null }); },
    closeTags(force) { const E = this.state.tagEd; if (!force && E && E.step !== 'review' && this.tagVm().hasChanges) return this.setState({ tagEd: { ...E, ask: true } }); this.setState({ tagEd: null }); },
    tagVm() {
      const s = this.state, E = s.tagEd; if (!E) return { open: false };
      const D = this.D, t = D.byId[E.ids[0]], a = t.al, album = E.kind === 'album', o = this.tagOrig(t, E.patch);
      const set = (k, v) => this.setState(st => ({ tagEd: { ...st.tagEd, vals: { ...st.tagEd.vals, [k]: v }, step: st.tagEd.step === 'error' ? 'edit' : st.tagEd.step } }));
      const val = k => E.vals[k] !== undefined ? E.vals[k] : o[k], chg = k => E.vals[k] !== undefined && E.vals[k] !== o[k];
      const LBL = { title: 'Title', artist: 'Artist', album: 'Album', albumArtist: 'Album artist', year: 'Year', trackNo: 'Track no.', trackTot: 'Track total', discNo: 'Disc no.', discTot: 'Disc total', genre: 'Genre', artistSort: 'Artist sort', albumArtistSort: 'Album artist sort', albumSort: 'Album sort', composer: 'Composer', type: 'Release type', comment: 'Comment', label: 'Label', catalog: 'Catalog no.' };
      const f = (k, k2, ph) => ({ k, label: LBL[k], val: val(k), dot: chg(k) || (k2 ? chg(k2) : false), change: e => set(k, e.target.value), pair: !!k2, single: !k2, val2: k2 ? val(k2) : '', change2: k2 ? (e => set(k2, e.target.value)) : null, ph: ph || (o[k] === '' ? 'Not set' : ''), ph2: k2 && o[k2] === '' ? 'Total' : 'of' });
      const core = album ? [f('album'), f('albumArtist'), f('year'), f('discNo', 'discTot'), f('genre')] : [f('title'), f('artist'), f('album'), f('albumArtist'), f('year'), f('trackNo', 'trackTot'), f('discNo', 'discTot'), f('genre')];
      const sort = album ? [f('albumArtistSort', null, 'Same as album artist'), f('albumSort', null, 'Same as album')] : [f('artistSort', null, 'Same as artist'), f('albumArtistSort', null, 'Same as album artist'), f('albumSort', null, 'Same as album')];
      const ext = [f('composer'), f('comment'), f('label'), f('catalog')];
      const typeOpts = [''].concat(TYPES).map(x => ({ v: x, l: x || 'Not set', sel: val('type') === x }));
      const keys = Object.keys(E.vals).filter(chg), n = keys.length;
      const src = this.SRC.find(x => x.id === a.src), path = src.path + '\\' + a.genreDir + '\\' + a.artist + '\\' + a.year + ' - ' + a.title;
      const file = album ? [['Folder', path], ['Files', a.tracks.length + ' tracks'], ['Total time', this.mins(a.minutes)], ['Audio', 'Not in library metadata · playback simulated']]
        : [['Path', path + '\\' + t.file], ['Duration', this.fmtT(t.dur)], ['Audio', 'Not in library metadata · playback simulated']];
      const sec = k => ({ open: !!E.sec[k], chev: E.sec[k] ? '90deg' : '0deg', exp: E.sec[k] ? 'true' : 'false', toggle: () => this.setState(st => ({ tagEd: { ...st.tagEd, sec: { ...st.tagEd.sec, [k]: !st.tagEd.sec[k] } } })) });
      const step = E.step, errFile = album ? a.tracks.length : 1;
      return {
        open: true, title: album ? 'Edit tags · album' : 'Edit tags', sub: album ? a.title + ' · ' + a.tracks.length + ' files' : t.title, art: a.art, artMeta: a.cover ? a.coverW + ' × ' + a.coverH + ' · JPEG · ' + a.coverKB + ' KB · local file' : 'No artwork',
        S: { art: sec('art'), core: sec('core'), sort: sec('sort'), ext: sec('ext'), file: sec('file') }, core, sort, ext, typeOpts, typeVal: val('type'), typeDot: chg('type'), typeChange: e => set('type', e.target.value),
        file: file.map(([k, v]) => ({ k, v })), isEdit: step === 'edit' || step === 'error', isReview: step === 'review', isError: step === 'error',
        err: 'Couldn’t write to ' + (album ? '05 - ' : '') + t.file.replace(/^\d+ - /, String(t.no).padStart(2, '0') + ' - ') + '. The file is marked read-only in Windows. ' + (album ? (errFile - 1) + ' other files were written; ' : '') + 'Your ' + n + (n === 1 ? ' change is' : ' changes are') + ' kept.',
        hasChanges: n > 0, noChanges: n === 0, nLabel: n + (n === 1 ? ' change' : ' changes'), files: album ? a.tracks.length : 1,
        diff: keys.map(k => ({ label: LBL[k], before: o[k] === '' ? '(empty)' : o[k], after: E.vals[k] === '' ? '(empty)' : E.vals[k] })),
        writeLabel: album ? 'Write to ' + a.tracks.length + ' files' : 'Write to file',
        ask: !!E.ask, keep: () => this.setState(st => ({ tagEd: { ...st.tagEd, ask: false } })), discardClose: () => this.closeTags(true), close: () => this.closeTags(), discard: () => this.setState(st => ({ tagEd: { ...st.tagEd, vals: {}, step: 'edit' } })), review: () => n && this.setState(st => ({ tagEd: { ...st.tagEd, step: 'review' } })), back: () => this.setState(st => ({ tagEd: { ...st.tagEd, step: 'edit' } })),
        write: () => { if (E.patch && E.patch.year === '' && !album && E.ids[0] === this.D.albums[0].tracks[4] && !this._wroteOnce) { this._wroteOnce = true; return this.setState(st => ({ tagEd: { ...st.tagEd, step: 'error' } })); } this.setState({ tagEd: null }); this.toastMsg('Tags written to ' + (album ? a.tracks.length + ' files' : '1 file')); },
        retry: () => { this.setState({ tagEd: null }); this.toastMsg('Tags written to ' + (album ? a.tracks.length + ' files' : '1 file')); },
        replace: () => this.toastMsg('Choose an image to embed'), remove: () => this.toastMsg('Artwork will be removed when you write'), useFolder: () => this.toastMsg('folder.jpg (1000 × 1000) will be embedded when you write')
      };
    },

    // ---------- 2 · batch tags (workspace view)
    batchSample() { const ar = this.artistBy['Tim Hecker'], ids = []; ar.albums.slice(0, 3).forEach(id => ids.push(...this.D.albumById[id].tracks)); return ids.slice(0, 24); },
    openBatch(ids) { this.go({ t: 'batchtags' }); this.setState({ sel: [], bt: { ids: ids.slice(), vals: {}, cap: false, renum: false, tool: null, find: { q: '', r: '', field: 'title' }, pattern: '%track% - %title%', step: 'edit', prog: 0 } }); },
    // Messy sample tags so the batch tools have something to fix.
    btOrig(id) {
      const t = this.D.byId[id], a = t.al, ai = this.artistBy['Tim Hecker'].albums.indexOf(a.id), o = this.tagOrig(t);
      if (ai === 1) Object.assign(o, { artist: 'Hecker, Tim', albumArtist: 'Hecker, Tim', genre: 'drone', title: o.title.toLowerCase() });
      if (ai === 2) Object.assign(o, { artist: 'tim hecker', albumArtist: '', year: '', trackNo: String(t.no === 3 ? 7 : t.no) });
      return o;
    },
    btNew(o, B) {
      const n = Object.assign({}, o); Object.keys(B.vals).forEach(k => { if (B.vals[k] !== '') n[k] = B.vals[k]; });
      if (B.cap) n.title = titleCase(n.title); if (B.renum && o._i != null) n.trackNo = String(o._i + 1);
      if (B.tool === 'find' && B.find.q) { const re = new RegExp(B.find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); n[B.find.field] = (n[B.find.field] || '').replace(re, B.find.r); }
      return n;
    },
    btCalc() {
      const B = this.state.bt, F = ['title', 'artist', 'albumArtist', 'album', 'year', 'trackNo', 'genre', 'composer', 'type'], byAlb = {};
      return B.ids.map(id => { const t = this.D.byId[id], o = this.btOrig(id); byAlb[t.albumId] = (byAlb[t.albumId] || 0); o._i = byAlb[t.albumId]++; const n = this.btNew(o, B); const ch = F.filter(k => (n[k] || '') !== (o[k] || '')); return { id, t, o, n, ch }; });
    },
    batchWs(W) {
      const s = this.state, B = s.bt; if (!B) { W.isBatch = true; W.btEmpty = true; return; }
      const rows = this.btCalc(), albums = new Set(rows.map(r => r.t.albumId)).size, nCh = rows.reduce((n, r) => n + r.ch.length, 0), nFiles = rows.filter(r => r.ch.length).length;
      const upd = p => this.setState(st => ({ bt: { ...st.bt, ...p } }));
      const LBL = { artist: 'Artist', albumArtist: 'Album artist', album: 'Album', year: 'Year', genre: 'Genre', composer: 'Composer', type: 'Release type', title: 'Title', trackNo: 'Track no.' };
      const field = k => { const vals = [...new Set(rows.map(r => r.o[k] || ''))], mixed = vals.length > 1, typed = B.vals[k] !== undefined && B.vals[k] !== '';
        return { k, label: LBL[k], val: B.vals[k] !== undefined ? B.vals[k] : mixed ? '' : vals[0], ph: mixed ? '‹Mixed — keep›' : vals[0] === '' ? 'Not set' : '', mixed: mixed && !typed, mixedN: vals.length + ' values', dot: typed && rows.some(r => (r.o[k] || '') !== B.vals[k]), change: e => upd({ vals: { ...B.vals, [k]: e.target.value } }) }; };
      const find = B.tool === 'find', matches = find && B.find.q ? rows.filter(r => (r.o[B.find.field] || '').toLowerCase().includes(B.find.q.toLowerCase())).length : 0;
      const colOf = { title: 'title', artist: 'artist', album: 'album', year: 'year', genre: 'genre', trackNo: 'num' };
      const items = rows.map(r => { const chg = {}; r.ch.forEach(k => { if (colOf[k]) chg[colOf[k]] = r.o[k]; }); return { id: r.id, chg, t: { ...r.t, title: r.n.title, artist: r.n.artist, album: r.n.album, year: r.n.year, genre: r.n.genre, no: r.n.trackNo } }; });
      if (!this.DEF.batch) this.DEF.batch = ['num', 'title', 'artist', 'album', 'year', 'genre', 'format'];
      const diff = ['artist', 'albumArtist', 'album', 'year', 'genre', 'title', 'trackNo', 'composer', 'type'].map(k => { const rs = rows.filter(r => r.ch.includes(k)); if (!rs.length) return null; const befores = [...new Set(rs.map(r => r.o[k] || '(empty)'))], afters = [...new Set(rs.map(r => r.n[k] || '(empty)'))];
        return { label: LBL[k], files: rs.length + (rs.length === 1 ? ' file' : ' files'), before: befores.length > 2 ? befores.length + ' different values' : befores.join(', '), after: afters.length > 2 ? afters.length + ' new values (per track)' : afters.join(', ') }; }).filter(Boolean);
      const step = B.step, failN = step === 'done' ? 2 : 0, wrote = nFiles - failN, cur = rows[Math.min(rows.length - 1, B.prog)];
      W.isBatch = true; W.hasTable = step === 'edit'; W.tableTitle = false;
      W.bt = {
        summary: 'Editing ' + rows.length + ' tracks from ' + albums + ' albums', fields: ['artist', 'albumArtist', 'album', 'year', 'genre', 'composer'].map(field),
        typeMixed: true, isEdit: step === 'edit', isReview: step === 'review', isWriting: step === 'writing', isDone: step === 'done',
        tools: [['find', 'Find & replace', '#i-search', find], ['cap', 'Fix capitalization', '#i-edit', B.cap], ['renum', 'Renumber tracks', '#i-list', B.renum], ['pattern', 'Fill from filename pattern', '#i-folder', B.tool === 'pattern']].map(([k, l, ic, on]) => ({ label: l, icon: ic, bg: on ? 'var(--accbg)' : 'transparent', pressed: on ? 'true' : 'false', click: () => k === 'cap' ? upd({ cap: !B.cap }) : k === 'renum' ? upd({ renum: !B.renum }) : upd({ tool: B.tool === k ? null : k }) })),
        isFind: find, findQ: B.find.q, findR: B.find.r, findField: LBL[B.find.field], matchLabel: matches + (matches === 1 ? ' match' : ' matches') + ' in ' + LBL[B.find.field] + ' · highlighted below',
        onFindQ: e => upd({ find: { ...B.find, q: e.target.value } }), onFindR: e => upd({ find: { ...B.find, r: e.target.value } }), closeTool: () => upd({ tool: null }),
        isPattern: B.tool === 'pattern', pattern: B.pattern, onPattern: e => upd({ pattern: e.target.value }), patternEx: '“05 - heavy focus” → Track 5 · Title “heavy focus”',
        footer: nCh + ' field changes across ' + nFiles + ' files', hasChanges: nCh > 0, noChanges: nCh === 0, discard: () => upd({ vals: {}, cap: false, renum: false, tool: null, step: 'edit' }), review: () => nCh && upd({ step: 'review' }), back: () => upd({ step: 'edit' }),
        diff, writeLabel: 'Write to ' + nFiles + ' files', write: () => { upd({ step: 'writing', prog: 0 }); clearInterval(this._btT); this._btT = setInterval(() => { const b = this.state.bt; if (!b || b.step !== 'writing') return clearInterval(this._btT); if (b.prog >= nFiles) { clearInterval(this._btT); return upd({ step: 'done' }); } upd({ prog: b.prog + 1 }); }, 160); },
        pct: Math.round(B.prog / Math.max(1, nFiles) * 100), progLabel: 'Writing ' + Math.min(B.prog + 1, nFiles) + ' of ' + nFiles + ' files', curFile: cur ? cur.t.file : '', cancel: () => { clearInterval(this._btT); upd({ step: 'done' }); this.toastMsg('Stopped. Files already written keep their new tags.'); },
        doneLabel: wrote + ' written, ' + failN + ' failed', showFail: s.btShowFail, toggleFail: () => this.setState({ btShowFail: !s.btShowFail }), failToggleLabel: s.btShowFail ? 'Hide' : 'Show',
        fails: [[rows[3], 'Read-only file'], [rows[rows.length - 2], 'File in use by another app']].filter(x => x[0]).map(([r, why]) => ({ file: r.t.file, album: r.t.album, why })), retry: () => { this.setState({ btShowFail: false }); upd({ step: 'edit', vals: {}, cap: false, renum: false }); this.toastMsg('2 files written'); }, finish: () => this.go({ t: 'all' })
      };
      W.btFoot = step !== 'writing';
      W.T = this.table('batch', items, { ctxName: 'Edit tags', noSort: true, static: true });
    },

    // ---------- 3 · artist merge
    openMerge(names) { const ex = names.length > 1 ? names : [names[0], names[0] + ' & The Tide', names[0].toLowerCase()]; this.setState({ merge: { names: ex, primary: null }, menu: null }); },
    mergeCounts(n) { const a = this.artistBy[n]; if (a) return { albums: a.albums.length, tracks: a.tracks }; return n.includes('&') ? { albums: 1, tracks: 9 } : { albums: 1, tracks: 11 }; },
    merge() {
      const s = this.state; if (!s.merge) return { open: false }; const M = s.merge;
      const opts = M.names.map(n => { const c = this.mergeCounts(n), on = M.primary === n; return { name: n, on, sub: c.albums + (c.albums === 1 ? ' album · ' : ' albums · ') + c.tracks + ' tracks', ring: on ? '0 0 0 1.5px var(--acc)' : '0 0 0 1.5px var(--border2)', dot: on ? 'var(--acc)' : 'transparent', bg: on ? 'var(--accbg)' : 'transparent', click: () => this.setState({ merge: { ...M, primary: n } }) }; });
      const tot = M.names.reduce((o, n) => { const c = this.mergeCounts(n); return { albums: o.albums + c.albums, tracks: o.tracks + c.tracks }; }, { albums: 0, tracks: 0 });
      return { open: true, opts, hasPrimary: !!M.primary, noPrimary: !M.primary, preview: M.primary ? tot.albums + ' albums and ' + tot.tracks + ' tracks will appear under ' + M.primary + '.' : '', others: M.primary ? 'Also listed as: ' + M.names.filter(n => n !== M.primary).join(', ') : '', dis: !M.primary,
        close: () => this.setState({ merge: null }), go: () => { if (!M.primary) return; this.setState({ merge: null, artSel: [], aliases: { ...s.aliases, [M.primary]: M.names.filter(n => n !== M.primary) } }); this.go({ t: 'artist', id: this.artistBy[M.primary] ? M.primary : 'Tim Hecker' }); this.toastMsg('Merged ' + M.names.length + ' names under ' + M.primary); } };
    },
    aliasVm(name) { const al = this.state.aliases[name]; return al && al.length ? { has: true, text: 'Also listed as: ' + al.join(', '), unmerge: () => { const a = { ...this.state.aliases }; delete a[name]; this.setState({ aliases: a }); this.toastMsg('Unmerged. ' + al.length + ' names are listed separately again.'); } } : { has: false, text: '', unmerge: null }; },

    // ---------- 4 · saved views
    tvCur() { const s = this.state; return { cols: (s.cols.all || this.DEF.all).slice(), colW: s.colW.all || {}, sort: s.sorts.all || null, filter: s.filter.all || '', density: s.density }; },
    tvCfg(v) { return v.cfg || { cols: this.DEF.all.slice(), colW: {}, sort: { k: 'artist', d: 1 }, filter: '', density: 'compact' }; },
    tvModified() { const s = this.state, v = s.tv.views.find(x => x.id === s.tv.active); return !!v && JSON.stringify(this.tvCur()) !== JSON.stringify(this.tvCfg(v)); },
    tvApply(v) { const c = this.tvCfg(v), s = this.state; this.setState({ tv: { ...s.tv, active: v.id }, cols: { ...s.cols, all: c.cols.slice() }, colW: { ...s.colW, all: { ...c.colW } }, sorts: { ...s.sorts, all: c.sort }, filter: { ...s.filter, all: c.filter }, density: c.density }); },
    openViews() { const b = this.rootRef.current && this.rootRef.current.querySelector('[data-views-btn]'); this._menuOpener = b; this.menuAt(b, 'views', 'all'); },
    viewsMenu(it, sep) {
      const s = this.state, act = s.tv.views.find(x => x.id === s.tv.active), mod = this.tvModified();
      const items = s.tv.views.filter(v => v.ctx === 'All Music').map(v => it(v.name, () => this.tvApply(v), { hasCheck: true, check: v.id === s.tv.active, sc: s.tv.defaults['All Music'] === v.id ? 'Default' : '' }))
        .concat([sep(), it('Save current as…', () => { const id = 'v' + (s.tv.views.length + 1); this.setState({ tv: { ...s.tv, active: id, views: s.tv.views.concat({ id, name: 'View ' + (s.tv.views.length + 1), ctx: 'All Music', cfg: this.tvCur() }) } }); this.toastMsg('Saved as “View ' + (s.tv.views.length + 1) + '”'); }),
          it('Update “' + act.name + '”', () => this.setState({ tv: { ...s.tv, views: s.tv.views.map(v => v.id === act.id ? { ...v, cfg: this.tvCur() } : v) } }), { disabled: !mod }), sep(), it('Manage views…', () => this.setState({ tvDlg: true }))]);
      return { items, title: 'Views · All Music' };
    },
    viewsBtn() { const s = this.state, act = s.tv.views.find(x => x.id === s.tv.active), mod = this.tvModified(); return { label: act ? act.name : 'Default', mod, modLabel: '• modified', open: e => { this._menuOpener = e.currentTarget; this.menuAt(e.currentTarget, 'views', 'all'); } }; },
    tvDlgVm() {
      const s = this.state; if (!s.tvDlg) return { open: false }; const T = s.tv, CTX = ['All Music', 'Album', 'Playlist', 'Folder'];
      const up = views => this.setState({ tv: { ...T, views } });
      return { open: true, close: () => this.setState({ tvDlg: false }), rows: T.views.map(v => ({ name: v.name, onName: e => up(T.views.map(x => x.id === v.id ? { ...x, name: e.target.value } : x)), ctx: v.ctx, ctxOpts: CTX.map(c => ({ v: c, l: c, sel: c === v.ctx })), onCtx: e => up(T.views.map(x => x.id === v.id ? { ...x, ctx: e.target.value } : x)),
        isDef: T.defaults[v.ctx] === v.id, defLabel: T.defaults[v.ctx] === v.id ? 'Default for ' + v.ctx : 'Set as default', defBg: T.defaults[v.ctx] === v.id ? 'var(--accbg)' : 'transparent', setDef: () => this.setState({ tv: { ...T, defaults: { ...T.defaults, [v.ctx]: v.id } } }),
        dup: () => up(T.views.concat({ ...v, id: 'v' + Date.now(), name: v.name + ' copy' })), del: () => v.id !== 'v1' && up(T.views.filter(x => x.id !== v.id)), delDis: v.id === 'v1', summary: (this.tvCfg(v).cols.length) + ' columns · sorted by ' + (this.tvCfg(v).sort ? this.COLS[this.tvCfg(v).sort.k].l : 'library order') })) };
    },

    // ---------- 5 · duplicates
    // No file-level data in the supplied library, so a duplicate scan finds nothing.
    dupGroups() { return []; },
    dupsWs(W) {
      const s = this.state, G = this.dupGroups(), st = s.dupSt === 'results' && !G.length ? 'none' : s.dupSt, vis = G.filter(g => !s.dupIgn[g.id]);
      const keepOf = g => s.dupKeep[g.id] != null ? s.dupKeep[g.id] : g.best;
      const rm = vis.reduce((n, g) => n + g.files.length - 1, 0), rmMb = vis.reduce((n, g) => n + g.files.reduce((m, f, i) => m + (i === keepOf(g) ? 0 : f.mb), 0), 0), files = vis.reduce((n, g) => n + g.files.length, 0);
      const crit = [['ident', 'Identical files', 'Byte-for-byte the same audio data'], ['meta', 'Same title + artist + duration (±2s)', 'Catches different formats and rips of one recording']].map(([k, l, sub]) => ({ label: l, sub, on: !!s.dupCrit[k], pressed: s.dupCrit[k] ? 'true' : 'false', bg: s.dupCrit[k] ? 'var(--accbg)' : 'transparent', ring: s.dupCrit[k] ? 'inset 0 0 0 1px var(--acc)' : 'inset 0 0 0 1px var(--border2)', click: () => this.setState({ dupCrit: { ...s.dupCrit, [k]: !s.dupCrit[k] } }) }));
      const scan = () => { this.setState({ dupSt: 'scanning' }); clearTimeout(this._dsT); this._dsT = setTimeout(() => this.state.dupSt === 'scanning' && this.setState({ dupSt: this.dupGroups().length ? 'results' : 'none' }), 1600); };
      Object.assign(W, { dirHead: true, title: 'Duplicates', v2: true, meta: st === 'results' ? vis.length + ' groups · ' + files + ' files · ' + (rmMb / 1024 >= 1 ? (rmMb / 1024).toFixed(1) + ' GB' : Math.round(rmMb) + ' MB') + ' removable' : '', isDups: true });
      W.du = {
        crit, scan, scanLabel: st === 'results' || st === 'none' ? 'Scan again' : 'Scan library', scanDis: st === 'scanning' || (!s.dupCrit.ident && !s.dupCrit.meta),
        isEmpty: st === 'empty', isScanning: st === 'scanning', isResults: st === 'results', isNone: st === 'none', cancel: () => this.setState({ dupSt: 'empty' }),
        scanPct: 47, scanLabel2: 'Scanning ' + Math.round(this.D.tracks.length * 0.47).toLocaleString() + ' of ' + this.LIB.tracks + ' files · comparing durations',
        groups: vis.map(g => ({ id: g.id, art: g.a.art, title: g.t.title, sub: g.t.artist + ' · ' + this.fmtT(g.t.dur) + ' · ' + g.files.length + ' copies', crit: g.crit,
          ignore: () => { this.setState({ dupIgn: { ...s.dupIgn, [g.id]: true } }); this.toastMsg('“' + g.t.title + '” marked as not a duplicate. It won’t be suggested again.', () => this.setState({ dupIgn: { ...this.state.dupIgn, [g.id]: false } })); },
          rows: g.files.map((f, i) => { const keep = i === keepOf(g); return { keep, fmt: f.fmt, q: f.fmt === 'DSD64' ? '1-bit / 2.8224 MHz' : f.bits ? f.bits + '-bit / ' + f.rate + ' kHz' : f.rate + ' kHz', kbps: f.kbps.toLocaleString() + ' kbps', size: f.mb.toFixed(1) + ' MB', path: f.path,
            ring: keep ? '0 0 0 1.5px var(--acc)' : '0 0 0 1.5px var(--border2)', dot: keep ? 'var(--acc)' : 'transparent', bg: keep ? 'var(--raised)' : 'transparent', state: keep ? (i === g.best ? 'Keep · best quality' : 'Keep') : 'Remove from library', stateC: keep ? 'var(--t1)' : 'var(--t2)', weight: keep ? 600 : 400, check: keep ? 'true' : 'false',
            pick: () => this.setState({ dupKeep: { ...s.dupKeep, [g.id]: i } }) }; }) })),
        rmLabel: 'Remove ' + rm + ' files from library', binLabel: 'Move ' + rm + ' files to Recycle Bin…', rmDis: !rm,
        remove: () => { this.setState({ dupSt: 'none' }); this.toastMsg(rm + ' files removed from the library. They’re still on disk.'); }, bin: () => this.setState({ dupConfirm: true }),
        noneSub: 'Checked ' + this.LIB.tracks + ' files for ' + [s.dupCrit.ident && 'identical files', s.dupCrit.meta && 'same title + artist + duration (±2s)'].filter(Boolean).join(' and ') + '.'
      };
      W.dupFoot = st === 'results';
      W.dupConfirm = s.dupConfirm ? { open: true, title: 'Move ' + rm + ' files to the Recycle Bin?', body: 'They’re removed from the library and moved to the Windows Recycle Bin (' + Math.round(rmMb) + ' MB). You can restore them from the Recycle Bin.', cancel: () => this.setState({ dupConfirm: false }), go: () => { this.setState({ dupConfirm: false, dupSt: 'none' }); this.toastMsg(rm + ' files moved to the Recycle Bin'); } } : { open: false };
    },

    // ---------- 6 · genres
    genreStats() {
      const vis = this.visAlbums(), G = {};
      vis.forEach(a => { const g = G[a.genre] || (G[a.genre] = { name: a.genre, albums: [], artists: new Set(), tracks: 0, sec: 0, plays: 0 }); g.albums.push(a); g.artists.add(a.artist); g.tracks += a.tracks.length; g.sec += a.minutes; g.plays += a.tracks.reduce((n, id) => n + this.D.byId[id].plays, 0); });
      return Object.values(G).sort((a, b) => a.name.localeCompare(b.name));
    },
    v2Ws(W, ws) {
      if (ws.t === 'batchtags') return this.batchWs(W);
      if (ws.t === 'dups') return this.dupsWs(W);
      const S = this.genreStats(), D = this.D;
      if (ws.t === 'genres') {
        Object.assign(W, { dirHead: true, title: 'Genres', v2: true, meta: S.length + ' genres', isGenres: true });
        W.gRows = S.map(g => ({ name: g.name, mosaic: g.albums.slice(0, 4).map(a => ({ art: a.art })), artists: g.artists.size, albums: g.albums.length, tracks: g.tracks.toLocaleString(), time: this.mins(g.sec), go: () => this.go({ t: 'genre', id: g.name }) }));
        return;
      }
      const g = S.find(x => x.name === ws.id) || S[0], allT = g.albums.flatMap(a => a.tracks);
      const mos = g.albums.slice(0, 4).map(a => ({ art: a.art })); while (mos.length < 4) mos.push({ art: 'var(--raised)' });
      const arts = [...g.artists].map(n => { const ar = this.artistBy[n], als = g.albums.filter(a => a.artist === n); return { name: n, img: ar && ar.img, mono: ar ? ar.mono : n.slice(0, 2), n: als.length, plays: als.reduce((m, a) => m + a.tracks.reduce((k, id) => k + D.byId[id].plays, 0), 0) }; }).sort((a, b) => b.plays - a.plays).slice(0, 8);
      Object.assign(W, { isGenre: true, hasTable: true, tableTitle: true });
      W.ge = { name: g.name, mosaic: mos, line: g.artists.size + ' artists · ' + g.albums.length + ' albums · ' + g.tracks.toLocaleString() + ' tracks · ' + this.mins(g.sec),
        play: () => this.playList(allT, 0, g.name), shuffle: () => { this.playList(this.shuf(allT), 0, g.name); this.setState({ shuffle: true }); },
        cards: g.albums.slice(0, 12).map(a => this.albumCard(a, { ns: 'ge', noPrev: true })), seeAll: () => { this.go({ t: 'albums' }); this.toastMsg('Showing all albums · Genre filter: ' + g.name); }, seeAllLabel: 'See all ' + g.albums.length,
        artists: arts.map(a => ({ ...a, hasImg: !!a.img, noImg: !a.img, img: a.img || '', sub: a.n + (a.n === 1 ? ' album' : ' albums') + ' · ' + a.plays.toLocaleString() + ' plays', go: () => this.go({ t: 'artist', id: a.name }) })) };
      W.T = this.table('genre', allT.map(id => ({ id })), { ctxName: g.name, limit: 12 });
    },

    // ---------- 7 · V2 mini-player window
    mini2Open() { this.setState({ mini2: { mode: 'compact', hover: false }, focusWin: 'mini' }); },
    mini2Vm() {
      const s = this.state, M = s.mini2; if (!M || s.quit) return { open: false };
      const t = s.cur && this.D.byId[s.cur], art = M.mode === 'art', w = art ? 320 : 360, h = art ? 380 : 88, sc = this.L ? this.L.scale : 1;
      const hov = art || M.hover || !t, dur = t ? t.dur : 0, pct = dur ? (s.pos / dur * 100).toFixed(2) : '0';
      return { open: true, compact: !art, art, w, h, x: Math.round(s.vw - w * sc - 28), y: Math.round(s.vh - h * sc - 28), scale: sc, has: !!t, none: !t, hov, idle: !hov, ctrlOp: hov ? 1 : 0, ctrlPe: hov ? 'auto' : 'none',
        cover: t ? t.al.art : 'var(--raised)', title: t ? t.title : 'Nothing playing', artist: t ? t.artist : 'Choose music in XC-MP', fmt: t ? t.al.fmtLabel : '', pct, elapsed: t ? this.fmtT(s.pos) : '', remain: t ? '−' + this.fmtT(dur - s.pos) : '',
        top: !!s.miniTop, topBg: s.miniTop ? 'var(--accbg)' : 'transparent', topC: s.miniTop ? 'var(--acc)' : 'var(--t2)',
        enter: () => !M.lock && !this.state.mini2.hover && this.setState({ mini2: { ...this.state.mini2, hover: true } }), leave: () => !M.lock && this.state.mini2 && this.setState({ mini2: { ...this.state.mini2, hover: false } }),
        modeTip: art ? 'Switch to compact' : 'Switch to artwork mode', toggleMode: () => this.setState({ mini2: { ...M, mode: art ? 'compact' : 'art', lock: false } }), toggleTop: () => this.setState({ miniTop: !s.miniTop }),
        restore: () => this.setState({ mini2: null, mainMin: false, focusWin: 'main' }), close: () => this.setState({ mini2: null }), vol: Math.round(s.vol * 100) };
    },

    // ---------- 8 · source advanced
    srcAdvVm() {
      const s = this.state, A = s.srcAdv; if (!A) return { open: false };
      const src = this.SRC.find(x => x.id === A.id), off = s.appState === 'offline' && A.id === 'archive', up = p => this.setState(st => ({ srcAdv: { ...st.srcAdv, ...p } }));
      const mv = (i, d) => { const n = A.names.slice(), j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; up({ names: n }); this.say(n[j] + ' moved to position ' + (j + 1)); };
      return { open: true, name: src.name, path: src.path, kind: src.kind, off, on: !off, back: () => this.setState({ srcAdv: null }),
        watch: this.tog(A.watch && !off, () => !off && up({ watch: !A.watch })), interval: this.seg([['off', 'Off'], ['hourly', 'Hourly'], ['daily', 'Daily'], ['weekly', 'Weekly']], A.interval, k => up({ interval: k })),
        rescanning: A.rescan, notRescanning: !A.rescan, rescanDis: off, rescan: () => { up({ rescan: true }); clearTimeout(this._saT); this._saT = setTimeout(() => up({ rescan: false }), 2400); }, cancelRescan: () => up({ rescan: false }),
        last: off ? 'Last scanned 3 days ago · drive not connected' : 'Last scanned today at 09:12 · 12,880 files', scanProg: 'Scanning 4,210 of 12,880 files · 33%',
        excl: A.excl.map((p, i) => ({ p, rm: () => up({ excl: A.excl.filter((_, j) => j !== i) }) })), adding: A.adding, notAdding: !A.adding, addVal: A.addVal, onAdd: e => up({ addVal: e.target.value }),
        startAdd: () => up({ adding: true, addVal: src.path + '\\' }), confirmAdd: () => up({ adding: false, excl: A.addVal ? A.excl.concat(A.addVal) : A.excl, addVal: '' }), cancelAdd: () => up({ adding: false, addVal: '' }),
        pats: A.pats.map((p, i) => ({ p, rm: () => up({ pats: A.pats.filter((_, j) => j !== i) }) })), addPat: () => up({ pats: A.pats.concat('*.part') }),
        art: this.seg([['embedded', 'Embedded first'], ['folder', 'Folder file first']], A.art, k => up({ art: k })),
        names: A.names.map((n, i) => ({ n, pos: i + 1, up: () => mv(i, -1), down: () => mv(i, 1), upDis: i === 0, downDis: i === A.names.length - 1 })),
        tag: this.seg([['id3', 'ID3v2'], ['vorbis', 'Vorbis'], ['ape', 'APE']], A.tag, k => up({ tag: k })), offline: this.seg([['dim', 'Keep visible, dimmed'], ['hide', 'Hide']], A.offline, k => up({ offline: k })),
        remove: () => this.setState({ confirm: { src: A.id } }) };
    },

    // ---------- entry-point overview frame
    overviewVm() {
      const E = [
        ['07d', 'Track context menu', 'Edit tags…  Ctrl I', 'Tag editor in the right pane', '20a', 'V1 item “Edit metadata…” renamed'],
        ['07e', 'Album context menu', 'Edit tags…', 'Album tag editor in the right pane', '20e', 'New item at the end of the menu'],
        ['—', 'Keyboard, anywhere', 'Ctrl I', 'Tag editor for the selection (batch view for 2+ tracks)', '20a', 'New shortcut'],
        ['09g', 'Track batch action bar', 'Edit tags…', 'Batch tag editing view', '21a', 'V1 button “Edit metadata” renamed'],
        ['04e', 'Artists batch action bar', 'Merge artists…', 'Merge dialog', '22a', 'V1 button “Merge artists” now opens the dialog'],
        ['03c', 'Artist detail ⋯ menu', 'Merge artists…', 'Merge dialog', '22a', 'V1 item “Merge with…” renamed'],
        ['02a', 'All Music table toolbar', 'View: Default ▾', 'Saved views menu', '23a', 'New button between Sort and Columns'],
        ['05a', 'Sidebar · Browse', 'Genres', 'Genres directory (was: genre detail)', '25a', 'Destination changed'],
        ['05a', 'Sidebar · Browse', 'Duplicates', 'Duplicate detection', '24a', 'New item, V2 badge'],
        ['07b', 'Command palette', '> Find duplicates', 'Duplicate detection', '24a', 'Existing command'],
        ['12d', 'Settings › Library & Sources', 'Advanced (per source)', 'Source advanced settings', '27a', 'New button on each source row; “Advanced settings V2” chip removed'],
        ['08a', 'Playback bar', 'Mini-player button', 'V2 mini-player window', '26a', 'Same button; opens the V2 window in V2 frames']
      ];
      return { rows: E.map(([code, where, entry, opens, to, change]) => ({ code, where, entry, opens, to, change, showV1: () => code !== '—' && this.applyPreset(code), hasV1: code !== '—', go: () => this.applyPreset(to) })) };
    },

    batch() { if (this.state.ws.t === 'batchtags') return { open: false }; return window.XC4X.batch.call(this); },
    v2Vals() {
      const s = this.state;
      return { TG: this.tagVm(), VB: this.viewsBtn(), TVD: this.tvDlgVm(), MN2: this.mini2Vm(), SA: this.srcAdvVm(), AL: s.ws.t === 'artist' ? this.aliasVm(s.ws.id) : { has: false, text: '', unmerge: null } };
    }
  };
  window.XC4V2 = V2;
})();
