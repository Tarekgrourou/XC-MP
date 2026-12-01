// XC-MP v4 — render view-models (mixed into Component alongside xc4-logic.js)
(function () {
  const V = {
    crumbs() {
      const s = this.state, D = this.D, ws = s.ws, C = [];
      const c = (label, go) => C.push({ label, go: go || (() => {}) });
      if (ws.t === 'all') c('All Music');
      else if (ws.t === 'albums') c('Albums');
      else if (ws.t === 'artists') c('Artists');
      else if (ws.t === 'artist') { c('Artists', () => this.go({ t: 'artists' })); c(ws.id); }
      else if (ws.t === 'album') { const a = D.albumById[ws.id]; c('Artists', () => this.go({ t: 'artists' })); c(a.artist, () => this.go({ t: 'artist', id: a.artist })); c(a.title); }
      else if (ws.t === 'playlist') { const f = this.plFolders.find(f => f.kids.includes(ws.id)); c('Playlists', () => this.setState({ navTab: 'playlists' })); if (f) c(f.name, () => this.setState({ navTab: 'playlists', plExp: { ...s.plExp, [f.id]: true } })); c(this.plName(ws.id)); }
      else if (ws.t === 'folder') { const segs = []; let f = this.fold[ws.id]; while (f) { segs.unshift(f); f = f.parent ? this.fold[f.parent] : null; } segs.forEach(f => c(f.name, () => this.go({ t: 'folder', id: f.id }))); }
      else if (ws.t === 'history') c('History');
      else if (ws.t === 'genre') { c('Genres', () => this.go({ t: 'genres' })); c(ws.id); }
      else if (ws.t === 'genres') c('Genres');
      else if (ws.t === 'batchtags') { c('Library tools'); c('Edit tags'); }
      else if (ws.t === 'settings') c('Settings');
      else if (ws.t === 'dups') { c('Library tools'); c('Duplicates'); }
      return C.map((x, i) => ({ ...x, sepBefore: i > 0, weight: i === C.length - 1 ? 600 : 400, color: i === C.length - 1 ? 'var(--t1)' : 'var(--t2)' }));
    },
    plName(id) { return this.state.plNames[id] ?? this.D.playlists.find(p => p.id === id).name; },
    status() {
      const s = this.state, w = this.frame().W >= 1280;
      if (s.appState === 'scanning') return { dot: 'var(--acc)', text: 'Scanning · 4,210 / 12,880', bar: true, pct: 33, link: null, hasLink: false };
      if (s.appState === 'firstrun') return { dot: 'var(--border2)', text: 'No music sources', bar: false, link: null, hasLink: false };
      if (s.appState === 'loading') return { dot: 'var(--border2)', text: 'Loading library…', bar: false, link: null, hasLink: false };
      const n = this.health().issues.length, iss = { issueN: String(n), hasIssues: n > 0 };
      if (s.devLost) return { dot: 'var(--warn)', text: 'Output disconnected', bar: false, link: null, hasLink: false, ...iss };
      if (s.appState === 'offline') return { dot: 'var(--warn)', text: 'Archive Drive offline', bar: false, link: null, hasLink: false, ...iss };
      return { dot: 'var(--ok)', text: w ? 'Library up to date · scanned 2 min ago' : 'Up to date', bar: false, link: null, hasLink: false, ...iss };
    },
    notifs() { return []; },
    health() {
      const s = this.state, D = this.D, scanning = s.appState === 'scanning', offline = s.appState === 'offline', first = s.appState === 'firstrun', loading = s.appState === 'loading';
      const miss = D.tracks.filter(t => t.missing);
      const scan = scanning ? { title: 'Scanning Music Drive', sub: Math.round(D.tracks.length * 0.33).toLocaleString() + ' of ' + D.tracks.length.toLocaleString() + ' tracks · about 1 min left. You can keep browsing and listening.', bar: true, pct: 33, act: 'Pause scan', go: () => this.toastMsg('Scan paused. Resume it from Library health.') }
        : first ? { title: 'No music sources yet', sub: 'Add a folder or drive to build your library.', act: 'Add music source', go: () => this.toastMsg('Add music source — choose a folder') }
        : loading ? { title: 'Loading library…', sub: 'Reading the library database.', act: '', go: null }
        : { title: 'Library up to date', sub: D.tracks.length.toLocaleString() + ' tracks · ' + D.albums.length + ' albums · imported from music-library.csv', act: 'Rescan', go: () => this.toastMsg('Rescanning in the background. Your view and playback won’t change.') };
      const sources = first ? [] : this.SRC.map(x => { const off = offline && x.id === 'archive', sc = scanning && x.id === 'music', n = this.fold[x.id] ? this.fold[x.id].n.toLocaleString() : '';
        return { name: x.name, path: x.path, state: off ? 'Offline' : sc ? 'Scanning' : 'Online', dot: off ? 'var(--warn)' : sc ? 'var(--acc)' : 'var(--ok)', note: off ? 'Not connected. ' + n + ' tracks keep their metadata, ratings and playlist places until the drive is back.' : n + ' tracks', hasAct: off, act: 'Check again', go: () => this.toastMsg(x.name + ' still not found. Connect the drive, then check again.') }; });
      const issues = [];
      if (s.devLost) issues.push({ title: D.devices[s.dev] + ' disconnected', sub: 'Playback is paused. Reconnect it, or choose another output.', act: 'Choose output', go: () => this.setState({ pop: 'audio', notif: false }) });
      if (miss.length && !first) issues.push({ title: miss.length === 1 ? '1 file missing' : miss.length + ' files missing', sub: (miss.length === 1 ? '“' + miss[0].title + '” · ' + miss[0].album : 'Across ' + new Set(miss.map(t => t.albumId)).size + ' albums') + '. Not at its last known path; kept in the library until you decide.', act: 'Locate…', go: () => this.fixTrack(miss[0]), act2: 'Relink folder…', go2: () => this.relinkFolder(miss[0]) });
      const nArt = D.albums.filter(a => a.noArt).length;
      if (!first && !loading && nArt) issues.push({ title: nArt + (nArt === 1 ? ' album' : ' albums') + ' missing artwork', sub: 'No embedded or folder image was found in the last scan.', act: 'Show albums', go: () => { this.setState({ notif: false }); this.go({ t: 'albums' }); } });
      return { scan, hasScanBar: !!scan.bar, hasScanAct: !!scan.act, sources, hasSources: sources.length > 0, issues: issues.map(x => ({ ...x, hasAct2: !!x.act2 })), hasIssues: issues.length > 0, noIssues: !issues.length && !first };
    },
    relinkFolder(t) { this.toastMsg('Choose the folder that now holds “' + t.album + '”. XC-MP matches files by name and duration and checks them before updating the library.'); },


    sidebar() {
      const s = this.state, D = this.D;
      const pins = s.pins.map(p => {
        if (p.type === 'artist') { const a = this.artistBy[p.id]; return { label: p.id, art: a && a.img, mono: a ? a.mono : '', r: '50%', icon: '#i-user', kind: 'Artist', go: () => this.go({ t: 'artist', id: p.id }) }; }
        if (p.type === 'album') { const a = D.albumById[p.id]; return { label: a.title, art: a.art, r: '3px', icon: '#i-disc', kind: 'Album', go: () => this.go({ t: 'album', id: p.id }) }; }
        if (p.type === 'playlist') return { label: this.plName(p.id), art: null, r: '4px', icon: '#i-playlists', kind: 'Playlist', go: () => this.go({ t: 'playlist', id: p.id }) };
        const f = this.plFolders.find(f => f.id === p.id); return { label: f.name, art: null, r: '4px', icon: '#i-folder', kind: 'Playlist folder', go: () => this.setState({ navTab: 'playlists', plExp: { ...s.plExp, [p.id]: true } }) };
      }).map(p => ({ ...p, tip: p.label + ' · ' + p.kind, hasArt: !!p.art, hasMono: !p.art && !!p.mono, hasIcon: !p.art && !p.mono }));
      const bk = s.ws.t === 'genre' ? 'genres' : s.ws.t;
      const browse = [['home', 'Home', '#i-home'], ['fav', 'Favorites', '#i-heart'], ['all', 'All Music', '#i-note'], ['albums', 'Albums', '#i-disc'], ['artists', 'Artists', '#i-user'], ['genres', 'Genres', '#i-tag'], ['history', 'History', '#i-history'], ['dups', 'Duplicates', '#i-dup']].map(([k, l, ic]) => {
        const on = bk === k; if (on && k === 'fav') ic = '#i-heartf';
        return { label: l, icon: ic, sepBefore: false, hasHead: k === 'home' || k === 'dups', head: k === 'home' ? 'Browse' : 'Manage', cur: on ? 'page' : 'false', bg: on ? 'var(--accbg)' : 'transparent', hov: on ? 'var(--accbg)' : 'var(--hover)', color: on ? 'var(--acc)' : 'var(--t1)', iconColor: on ? 'var(--acc)' : 'var(--t2)', weight: on ? 600 : 400, go: () => this.go({ t: k }) };
      });
      const TABS = [['artists', 'Artists'], ['playlists', 'Playlists'], ['sources', 'Sources']];
      const focusTab = k => { const el = this.rootRef.current && this.rootRef.current.querySelector('[data-navtab="' + k + '"]'); if (el) el.focus(); };
      const setTab = (k, focus) => {
        if (k === this.state.navTab) { if (focus) focusTab(k); return; }
        const c = this.treeRef.current; this._tabScroll = this._tabScroll || {}; if (c) this._tabScroll[this.state.navTab] = c.scrollTop;
        this.setState({ navTab: k, focusKey: null, azHov: null }, () => { const c2 = this.treeRef.current; if (c2) c2.scrollTop = this._tabScroll[k] || 0; this.azSync(); if (focus) focusTab(k); });
      };
      const NICON = { artists: '#i-user', playlists: '#i-playlists', sources: '#i-drive' };
      const tabs = TABS.map(([k, l]) => { const on = s.navTab === k; return { k, label: l, icon: NICON[k], ic: on ? 'var(--acc)' : 'var(--t3)', sel: on ? 'true' : 'false', tab: on ? 0 : -1, bg: on ? 'var(--panel)' : 'transparent', hov: on ? 'var(--panel)' : 'var(--hover2)', color: on ? 'var(--t1)' : 'var(--t2)', weight: on ? 600 : 500, shadow: on ? '0 0 0 1px var(--border2), 0 1px 2px rgba(0,0,0,.06)' : 'none', click: () => setTab(k) }; });
      const tabKey = e => { const i = TABS.findIndex(t => t[0] === this.state.navTab); const j = e.key === 'ArrowRight' ? (i + 1) % 3 : e.key === 'ArrowLeft' ? (i + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : null; if (j == null) return; e.preventDefault(); e.stopPropagation(); setTab(TABS[j][0], true); };
      const rows = this.tree();
      // Flat tree: aria-level + aria-setsize/posinset describe the hierarchy (WAI-ARIA allows this instead of nested groups).
      { const R = rows.filter(r => r.isRow); R.forEach((r, i) => { let p = -1; for (let j = i - 1; j >= 0; j--) if (R[j].level < r.level) { p = j; break; } r._p = p; }); const sib = {}; R.forEach(r => { (sib[r._p] = sib[r._p] || []).push(r); }); Object.values(sib).forEach(g => g.forEach((r, n) => { r.setsize = g.length; r.posinset = n + 1; })); }
      this.treeRows = rows;
      // A–Z rail: counts per letter, current position from tree scroll, adaptive density from measured rail height.
      const ORDER = ['#'].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')).concat(['…']), cnt = {}; let hl = null;
      rows.forEach(r => { if (r.isHead) hl = r.letter; else if (r.isRow && r.key.indexOf('ar:') === 0) cnt[hl] = (cnt[hl] || 0) + 1; });
      const avail = ORDER.filter(l => cnt[l]), cur = s.azCur && cnt[s.azCur] ? s.azCur : avail[0], H = s.azH || 0, SLOT = 14;
      let items, azMode = 'full';
      if (!H || H >= ORDER.length * SLOT) items = ORDER.map(l => ({ l }));
      else if (avail.length * SLOT <= H) { items = avail.map(l => ({ l })); azMode = 'available'; }
      else {
        azMode = 'condensed'; const m = Math.max(2, Math.ceil(Math.max(3, Math.floor(H / SLOT)) / 2)), pick = [];
        for (let i = 0; i < m; i++) pick.push(Math.round(i * (avail.length - 1) / (m - 1)));
        const uq = [...new Set(pick)]; items = [];
        uq.forEach((ix, n) => { if (n > 0 && ix - uq[n - 1] > 1) { const range = avail.slice(uq[n - 1] + 1, ix); items.push({ l: range[Math.floor((range.length - 1) / 2)], dot: true, range }); } items.push({ l: avail[ix] }); });
      }
      const lbl = l => l === '…' ? 'Other scripts' : l, nTxt = l => cnt[l] ? cnt[l] + (cnt[l] === 1 ? ' artist' : ' artists') : 'No artists';
      const azGo = (l, el) => { if (!cnt[l]) return; this.jump(this.treeRef, l); this.setState({ azCur: l, azHov: el ? { l, y: el.offsetTop + el.offsetHeight / 2 } : null }); };
      const az = items.map(it => {
        const has = !!cnt[it.l], on = it.dot ? it.range.includes(cur) : it.l === cur;
        return { l: it.l, txt: it.dot ? '•' : it.l, dis: has ? 'false' : 'true', aria: it.dot ? 'Jump to ' + it.range[0] + '–' + it.range[it.range.length - 1] : lbl(it.l) + ', ' + nTxt(it.l),
          color: on ? 'var(--acc)' : has ? 'var(--t2)' : 'var(--t3)', op: has ? 1 : 0.45, w: has ? 600 : 400, bg: on ? 'var(--accbg)' : 'transparent', hov: !has ? 'transparent' : on ? 'var(--accbg)' : 'var(--hover)', cur: has ? 'pointer' : 'default', fs: it.dot ? 8 : 11,
          down: e => { e.preventDefault(); azGo(it.l, e.currentTarget); } };
      });
      const azMove = e => {
        const pt = e.buttons & 1 ? document.elementFromPoint(e.clientX, e.clientY) : e.target, b = pt && pt.closest ? pt.closest('[data-az]') : null; if (!b) return;
        const l = b.getAttribute('data-az');
        if (e.buttons & 1) { if (l !== this.state.azCur) azGo(l, b); return; }
        const h = this.state.azHov; if (!h || h.l !== l) this.setState({ azHov: { l, y: b.offsetTop + b.offsetHeight / 2 } });
      };
      if (!this._azRef) this._azRef = el => { if (this._azRO) { this._azRO.disconnect(); this._azRO = null; } if (!el || !window.ResizeObserver) return; this._azRO = new ResizeObserver(en => { const h = Math.round(en[0].contentRect.height); if (Math.abs((this.state.azH || 0) - h) > 2) this.setState({ azH: h }); }); this._azRO.observe(el); };
      if (!this._treeScroll) this._treeScroll = () => { if (this._azRaf) return; this._azRaf = requestAnimationFrame(() => { this._azRaf = null; this.azSync(); }); };
      const hov = s.azHov && s.navTab === 'artists' ? s.azHov : null;
      const first = s.appState === 'firstrun';
      let actions = [];
      if (s.navTab === 'playlists') actions = [{ label: 'New', icon: '#i-plus', go: e => { this._menuOpener = e.currentTarget; this.openMenu(e, 'newMenu', null); } }];
      if (s.navTab === 'sources' && !first) actions = [{ label: 'Add music source', icon: '#i-plus', go: () => this.toastMsg('Add music source — choose a folder') }];
      const wh = (this.L && this.L.wh) || 700, pinMax = Math.max(60, Math.min(s.pinH || 150, Math.round(wh * 0.3)));
      return {
        pins, pinEmpty: !s.pins.length, pinsMore: s.pinnedOpen && s.pins.length * this.navH() > pinMax + 2, pinsN: s.pins.length, pinMax, pinsAll: s.pinsAll, navH: this.navH(), openAll: () => this.setState({ pinsAll: true }), closeAll: () => this.setState({ pinsAll: false }), pinResize: this.resizeDown('pin'), pinnedOpen: s.pinnedOpen, pinExp: s.pinnedOpen ? 'true' : 'false', pinChev: s.pinnedOpen ? '90deg' : '0deg', togglePinned: () => this.setState({ pinnedOpen: !s.pinnedOpen }),
        pinBg: s.dropT === 'pin' ? 'var(--accbg)' : 'transparent', pinRing: s.dropT === 'pin' ? 'inset 0 0 0 1px var(--acc)' : 'none',
        pinOver: this.over('pin'), pinDrop: this.dropTo('pin'), browse, navH: this.navH(), tabs, tabKey, tree: rows, treeActive: (() => { const f = rows.find(r => r.isRow && r.key === s.focusKey); return f ? f.tid : undefined; })(), treeScroll: this._treeScroll, az, azMode, azRef: this._azRef, azMove, azLeave: () => this.state.azHov && this.setState({ azHov: null }),
        azTip: !!hov, azTipY: hov ? Math.max(0, Math.round(hov.y - 16)) : 0, azTipL: hov ? lbl(hov.l) : '', azTipN: hov ? nTxt(hov.l) : '', azTipColor: hov && cnt[hov.l] ? 'var(--acc)' : 'var(--t3)',
        hasAz: s.navTab === 'artists' && !first, padR: 4,
        hasActions: actions.length > 0, actions, countNote: first ? '' : { artists: 'Albums per artist', playlists: 'Tracks per playlist', sources: 'Tracks per drive' }[s.navTab], hasCountNote: !first, hasRow: !first || actions.length > 0, prompt: first && s.navTab !== 'playlists', promptArtists: first && s.navTab === 'artists', emptyPl: false
      };
    },
    azSync() {
      const c = this.treeRef.current; if (!c) return;
      this._tabScroll = this._tabScroll || {}; this._tabScroll[this.state.navTab] = c.scrollTop;
      const hs = c.querySelectorAll('[data-letter]'); let cur = null;
      for (const h of hs) { if (h.offsetTop <= c.scrollTop + 8) cur = h.getAttribute('data-letter'); else break; }
      if (!cur && hs[0]) cur = hs[0].getAttribute('data-letter');
      if (cur !== this.state.azCur) this.setState({ azCur: cur });
    },
    trow(o) {
      const s = this.state, focus = s.focusKey === o.key, drop = s.dropT === o.key;
      return {
        key: o.key, tid: 'tn-' + String(o.key).replace(/[^A-Za-z0-9_-]/g, c => '_' + c.charCodeAt(0).toString(36)), ariaExp: o.canExp ? (o.isExp ? 'true' : 'false') : undefined, isHead: false, isRow: true, isNote: false, letter: o.letter || '', h: o.h || this.navH(), indent: 2 + (o.depth || 0) * 16, level: (o.depth || 0) + 1, sel: o.active ? 'true' : 'false', tip: o.tip || o.label,
        chevSlot: !o.noChev, chevVis: o.canExp ? 'visible' : 'hidden', chevRot: o.isExp ? '90deg' : '0deg', canExp: !!o.canExp, isExp: !!o.isExp, chevExp: o.isExp ? 'true' : 'false', chevTip: (o.isExp ? 'Collapse ' : 'Expand ') + o.label,
        hasArt: !!o.art, art: o.art || '', artR: o.artR || '3px', artS: o.artS || 20, hasIcon: !o.art && !!o.icon, icon: o.icon || '', iconColor: o.iconColor || 'var(--t2)',
        hasDot: !!o.dot, dot: o.dot || '', dotBorder: o.dotBorder || 'none', label: o.label, meta: o.meta == null ? '' : o.meta, typeName: o.typeName || null,
        color: 'var(--t1)', weight: o.active ? 600 : 400, metaC: o.active ? 'var(--t2)' : 'var(--t3)',
        bg: o.active || drop ? 'var(--accbg)' : 'transparent', hov: o.active || drop ? 'var(--accbg)' : 'var(--hover)', ring: drop ? 'inset 0 0 0 1px var(--acc)' : focus ? 'inset 0 0 0 1.5px var(--acc)' : 'none', op: o.dim ? 0.5 : 1,
        click: () => { this.setState({ focusKey: o.key }); o.click && o.click(); }, dbl: o.dbl || (() => {}),
        toggle: e => { e.stopPropagation(); this.setState({ focusKey: o.key }); o.expand && o.expand(!o.isExp); }, expand: v => o.expand && o.expand(v),
        ctx: o.ctx || (e => e.preventDefault()), over: o.over || this.bad(), drop: o.drop || (e => { e.preventDefault(); this.dragEnd(); }),
        draggable: o.drag ? 'true' : 'false', dragS: o.drag || (() => {}), dragE: () => this.dragEnd()
      };
    },
    tree() {
      const s = this.state, D = this.D, R = [];
      const note = (key, text, indent) => R.push({ key, isHead: false, isRow: false, isNote: true, text, indent: indent || 66 });
      if (s.appState === 'firstrun') return R;
      if (s.navTab === 'artists') {
        let last = null; const vis = new Set(this.visAlbums().map(a => a.id));
        this.artists.forEach(ar => {
          const als = ar.albums.filter(id => vis.has(id)); if (!als.length) return;
          if (ar.letter !== last) { R.push({ key: 'h' + ar.letter, isHead: true, isRow: false, isNote: false, letter: ar.letter, label: ar.letter === '…' ? 'Other scripts' : ar.letter }); last = ar.letter; }
          const exp = !!s.expanded[ar.name];
          R.push(this.trow({ key: 'ar:' + ar.name, typeName: ar.sort, label: ar.name, meta: als.length, tip: ar.name + ' · ' + als.length + (als.length === 1 ? ' album' : ' albums'), h: this.navH(), canExp: true, isExp: exp, active: s.ws.t === 'artist' && s.ws.id === ar.name,
            click: () => this.go({ t: 'artist', id: ar.name }), expand: v => this.setState({ expanded: { ...this.state.expanded, [ar.name]: v } }), ctx: e => this.openMenu(e, 'artist', ar.name),
            drag: e => this.dragStart(e, [ar.name], 'artist') }));
          if (exp) als.forEach(id => { const a = D.albumById[id]; R.push(this.trow({ key: 'al:' + id, depth: 1, h: this.navH() + 4, noChev: true, label: a.title, meta: a.year, tip: a.title + (a.year ? ' · ' + a.year : ''), art: a.art, artS: 24, active: s.ws.t === 'album' && s.ws.id === id, dim: this.offA(a), click: () => this.go({ t: 'album', id }), ctx: e => this.openMenu(e, 'album', id), drag: e => this.dragStart(e, a.tracks, 'tracks') })); });
        });
      } else if (s.navTab === 'playlists') {
        const pl = (id, depth) => { const p = D.playlists.find(x => x.id === id); R.push(this.trow({ key: 'pl:' + id, depth, typeName: p.name, label: this.plName(id), meta: p.tracks.length, icon: '#i-playlists', active: s.ws.t === 'playlist' && s.ws.id === id,
          click: () => this.go({ t: 'playlist', id }), ctx: e => this.openMenu(e, 'playlist', id), over: this.over('pl:' + id, ['tracks']), drop: this.dropTo('playlist', id), drag: e => this.dragStart(e, [id], 'playlist') })); };
        this.plFolders.forEach(f => {
          const exp = !!s.plExp[f.id];
          R.push(this.trow({ key: 'pf:' + f.id, typeName: f.name, label: f.name, meta: f.kids.length, icon: '#i-folder', canExp: true, isExp: exp, click: () => this.setState({ plExp: { ...this.state.plExp, [f.id]: !exp } }),
            expand: v => this.setState({ plExp: { ...this.state.plExp, [f.id]: v } }), ctx: e => e.preventDefault(), over: this.over('pf:' + f.id, ['playlist']), drop: this.dropTo('plfolder', f.id) }));
          if (exp) f.kids.forEach(id => pl(id, 1));
        });
        this.plRoot.forEach(id => pl(id, 0));
      } else {
        const walk = (id, depth) => {
          const f = this.fold[id], exp = !!s.srcExp[id], isAlbum = !!f.albumId, offline = s.appState === 'offline' && f.src === 'archive';
          const root = depth === 0, scanning = s.appState === 'scanning' && f.id === 'music';
          R.push(this.trow({ key: 'fo:' + id, depth, typeName: f.name, label: f.name, meta: root ? (scanning ? '33%' : f.n.toLocaleString()) : '', icon: root ? (f.src === 'archive' ? '#i-drive' : '#i-drive') : '#i-folder',
            dot: root ? (offline ? 'transparent' : scanning ? 'var(--acc)' : 'var(--ok)') : null, dotBorder: offline ? '1.5px solid var(--t3)' : 'none',
            canExp: !isAlbum && !offline, isExp: exp && !offline, dim: offline, active: s.ws.t === 'folder' && s.ws.id === id,
            click: () => this.go({ t: 'folder', id }), expand: v => this.setState({ srcExp: { ...this.state.srcExp, [id]: v } }), ctx: e => this.openMenu(e, root ? 'source' : 'folder', id) }));
          if (root && offline) note('n:' + id, 'Offline · metadata kept', 66);
          if (root && scanning) note('n:' + id, 'Scanning · 4,210 / 12,880 files', 66);
          if (exp && !offline) f.kids.forEach(k => walk(k, depth + 1));
        };
        this.SRC.forEach(x => walk(x.id, 0));
      }
      return R;
    },

    // ---------- track table
    // Column order + visibility live in state.cols[key]; widths in state.colW[key]. Width-hidden columns are computed per render,
    // so they come back as space returns, while columns the user turned off stay off.
    colsOf(key) { return (this.state.cols[key] || this.DEF[key]).slice(); },
    setCols(key, cols) { this.setState({ cols: { ...this.state.cols, [key]: cols } }, () => this.savePrefs()); },
    colLabel(key, k) { return key === 'history' && k === 'dur' ? 'Duration' : key === 'history' && k === 'played' ? 'Played at' : (this.COLS[k].l || '#'); },
    moveCol(key, k, d) { const c = this.colsOf(key), i = c.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; this.setCols(key, c); this.say(this.colLabel(key, k) + ' column moved to position ' + (j + 1)); setTimeout(() => { const el = this.rootRef.current && this.rootRef.current.querySelector('[data-colkey="' + key + ':' + k + '"]'); if (el) el.focus(); }, 30); },
    sizeCol(key, k, w) { const s = this.state, C = this.COLS[k], nw = Math.round(Math.max(C.min || Math.min(C.w, 40), Math.min(640, w))); this.setState({ colW: { ...s.colW, [key]: { ...(s.colW[key] || {}), [k]: nw } } }, () => this.savePrefs()); return nw; },
    fitCol(key, k, items) {
      const cv = this._cv || (this._cv = document.createElement('canvas')), g = cv.getContext('2d'); g.font = '13px "IBM Plex Sans", system-ui, sans-serif';
      let m = this.colLabel(key, k).length * 8 + 16; (items || []).slice(0, 600).forEach(x => { if (x.g) return; const tr = x.t || this.D.byId[x.id]; if (!tr) return; const c = this.cell(k, tr, x, {}); const txt = String(c.txt == null ? '' : c.txt); m = Math.max(m, g.measureText(txt).width + (k === 'title' ? 28 : 6)); });
      const w = this.sizeCol(key, k, Math.ceil(m)); this.say(this.colLabel(key, k) + ' column fitted to ' + w + ' pixels');
    },
    table(key, items, o) {
      o = o || {}; const s = this.state, C = this.COLS, D = this.D, L = this.L, CW = s.colW[key] || {};
      // Audio columns with no data anywhere in the library are hidden; the header states the gap once instead.
      const noAudio = !D.albums.some(al => al.fmt), order = this.colsOf(key).filter(k => !(noAudio && ['format', 'bitrate', 'rate', 'size'].includes(k))); let cols = order.slice();
      const cw = k => CW[k] || C[k].w || C[k].min;
      const need = cs => cs.reduce((n, k) => n + cw(k), 0) + 16 * (cs.length - 1);
      const avail = (o.width || L.ww) - 34;
      while (need(cols) > avail) { let lo = null; cols.forEach(k => { if (k === 'title' || k === 'dur') return; if (!lo || C[k].p < C[lo].p) lo = k; }); if (!lo) break; cols = cols.filter(k => k !== lo); }
      const hidden = order.filter(k => !cols.includes(k)); if (o.active !== false) { this._lastT = this._lastT || {}; this._lastT[key] = { hidden }; }
      if (s.sel.length > 1 && !cols.includes('handle')) cols = ['chk'].concat(cols);
      const grid = cols.map(k => CW[k] ? CW[k] + 'px' : C[k].w ? C[k].w + 'px' : 'minmax(' + C[k].min + 'px,' + C[k].f + 'fr)').join(' ');
      const so = s.sorts[key]; let rows = items;
      if (so && !o.noSort) { const flat = items.filter(x => !x.g); rows = flat.slice().sort((a, b) => { const ta = a.t || D.byId[a.id], tb = b.t || D.byId[b.id], va = this.sv(so.k, ta, a), vb = this.sv(so.k, tb, b); return (va < vb ? -1 : va > vb ? 1 : 0) * so.d; }); }
      const fq = (s.filter[key] || '').trim().toLowerCase(), total = items.filter(x => !x.g && !x.unsup).length;
      if (fq) rows = rows.filter(x => { if (x.g) return true; const t = x.t || D.byId[x.id]; return (t.title + ' ' + t.artist + ' ' + t.album + ' ' + (t.file || '')).toLowerCase().includes(fq); });
      const rh = this.rowH(key), selSet = new Set(s.sel);
      const ids = rows.filter(x => !x.g && !x.unsup).map(x => x.id);
      if (o.active !== false) { this.lastIds = ids; this.lastName = o.ctxName || ''; this.lastKey = key; }
      let start = 0, end = rows.length, bot = 0;
      if (o.limit && !s.showAll) end = Math.min(end, o.limit);
      else if (rows.length > 80) { const top = s.scroll - ((s.tblTop || 0) + 32); start = Math.max(0, Math.floor(top / rh) - 12); end = Math.min(rows.length, start + Math.ceil(L.wh / rh) + 24); bot = (rows.length - end) * rh; }
      const canEdit = o.active !== false && !o.static;
      const heads = cols.map((k, ci) => {
        const label = this.colLabel(key, k), sorted = so && so.k === k;
        return { col: k, ck: key + ':' + k, label: C[k].l === '' ? '' : label, aria: (label || 'Reorder') + ' column' + (sorted ? ', sorted ' + (so.d > 0 ? 'ascending' : 'descending') : ''), ariaSort: sorted ? (so.d > 0 ? 'ascending' : 'descending') : 'none',
          just: C[k].al === 'right' ? 'flex-end' : 'flex-start', arrow: '', hasSort: sorted, sortRot: sorted && so.d < 0 ? '90deg' : '-90deg', weight: sorted ? 600 : 500, color: sorted ? 'var(--t1)' : 'var(--t2)', canSize: canEdit && k !== 'handle', drop: s.dropT === 'col:' + key + ':' + k ? 'inset 2px 0 0 var(--acc)' : 'none',
          sort: () => o.noSort ? null : this.sortBy(key, k),
          key: e => { if (!canEdit || !e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return; e.preventDefault(); e.stopPropagation(); const d = e.key === 'ArrowRight' ? 1 : -1; if (e.ctrlKey || e.metaKey) return this.moveCol(key, k, d); const el = e.currentTarget.parentElement, w = el ? el.getBoundingClientRect().width / (this.L.scale || 1) : cw(k); const nw = this.sizeCol(key, k, w + d * 16); this.say(label + ' column ' + nw + ' pixels'); },
          edgeDown: e => { e.preventDefault(); e.stopPropagation(); const el = e.currentTarget.parentElement, w = el ? el.getBoundingClientRect().width / (this.L.scale || 1) : cw(k); this._rz = { kind: 'col', key, col: k, x: e.clientX, w, min: C[k].min || Math.min(C[k].w, 40) }; this.setState({ resizing: 'col' }); },
          edgeDbl: e => { e.stopPropagation(); this.fitCol(key, k, rows); }, edgeClick: e => e.stopPropagation(),
          dragS: e => { if (!canEdit) return e.preventDefault(); this._colDrag = { key, k }; try { e.dataTransfer.setData('text/x-col', k); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} },
          dragO: e => { if (!this._colDrag || this._colDrag.key !== key) return; e.preventDefault(); e.stopPropagation(); if (this.state.dropT !== 'col:' + key + ':' + k) this.setState({ dropT: 'col:' + key + ':' + k }); },
          dropC: e => { const d = this._colDrag; this._colDrag = null; if (!d || d.key !== key) return; e.preventDefault(); e.stopPropagation(); const c = this.colsOf(key).filter(x => x !== d.k); c.splice(c.indexOf(k), 0, d.k); this.setState({ dropT: null }); this.setCols(key, c); },
          dragE: () => { this._colDrag = null; if (this.state.dropT) this.setState({ dropT: null }); } };
      });
      const isSel = y => !!y && !y.g && selSet.has(y.id), oo = { ...o, hoverStars: o.hoverStars && cols.includes('rating') };
      const vis = rows.slice(start, end).map((x, j) => x.g ? { group: true, track: false, label: x.g, meta: x.meta || '', jk: x.jk || '' } : this.trackRow(x, cols, ids, key, oo, isSel(rows[start + j - 1]), isSel(rows[start + j + 1])));
      return {
        grid, gridR: grid + ' 32px', heads, rows: vis, rowCount: ids.length + 1, topPad: start * rh, botPad: bot, rh, count: ids.length, total, empty: !rows.filter(x => !x.g).length, filtered: !!fq, fq,
        hidden, hiddenN: hidden.length, hiddenLabels: hidden.map(k => this.colLabel(key, k)),
        more: !!o.limit && !s.showAll && rows.length > o.limit, moreLabel: 'Show all ' + ids.length + ' tracks', showMore: () => this.setState({ showAll: true }),
        headMenu: e => this.openMenu(e, 'cols', key), filterVal: s.filter[key] || '', onFilter: e => this.setState({ filter: { ...this.state.filter, [key]: e.target.value } }),
        clearFilter: () => { this.setState({ filter: { ...this.state.filter, [key]: '' } }); const f = this.filterRef.current; if (f) f.focus(); }
      };
    },
    navH() { const d = this.state.density; return d === 'compact' ? 26 : d === 'comfortable' ? 32 : 28; },
    rowH(key) { const d = this.state.density, i = d === 'compact' ? 0 : d === 'comfortable' ? 2 : 1, H = { album: [36, 40, 44], prev: [30, 32, 36] }; return (H[key] || [32, 36, 40])[i]; },
    trackRow(x, cols, ids, key, o, prevSel, nextSel) {
      const s = this.state, D = this.D, t = x.t || D.byId[x.id], playing = s.cur === t.id, sel = s.sel.includes(t.id), off = this.off(t), miss = !!t.missing, un = !!x.unsup;
      const drop = s.dropT === 'row:' + t.id;
      const hv = s.hovRow === t.id, kb0 = s.kbRow === t.id, multi = sel && s.sel.length > 1, playIt = () => this.playList(ids, ids.indexOf(t.id), o.ctxName || '');
      const glyph = playing && !cols.includes('num') && !cols.includes('pos'), cells = cols.map(k => this.cell(k, t, x, { playing, off, miss, un, glyph, sel, hv, multi, kb: kb0, playIt }));
      // Playback = glyph + accent bar, selection = fill, keyboard focus = outline; listed top-most first so all three stay visible together.
      const kb = s.kbRow === t.id, shadows = []; if (kb) shadows.push('inset 0 0 0 2px var(--acc)'); if (drop) shadows.push('inset 0 2px 0 var(--acc)');
      // Multi-selection reads as one band: inner corners square off where selected rows touch.
      // Album-row system (Refined Classic): flat hairline rows; only the keyboard-focus ring is rounded.
      const rad = kb ? '4px' : '0', dragging = !!s.drag && !!this.dragIds && this.dragIds.includes(t.id);
      const cause = this.trackCause(t);
      if (x.chg) cells.forEach((c, ci) => { const k = cols[ci], o = x.chg[k]; if (o !== undefined) { c.bg = 'color-mix(in srgb, var(--warn) 13%, transparent)'; c.tip = 'Was: ' + (o === '' ? '(empty)' : o); } });
      return {
        tid: t.id, ri: ids.indexOf(t.id) + 2, aria: t.title + (playing ? (s.playing ? ', now playing' : ', paused') : '') + (sel ? ', selected' : '') + (cause ? ', ' + cause.note : ''),
        group: false, track: true, bg: (key === 'album' && !sel && !kb ? 'linear-gradient(color-mix(in srgb, var(--border) 75%, transparent), color-mix(in srgb, var(--border) 75%, transparent)) no-repeat ' + (cols[0] === 'chk' ? 82 : 50) + 'px 100% / calc(100% - ' + (cols[0] === 'chk' ? 82 : 50) + 'px) 1px, ' : '') + (sel ? 'var(--accbg)' : hv ? (key === 'prev' ? 'var(--hover2)' : 'var(--hover)') : 'transparent'), line: sel || key === 'album' ? 'transparent' : 'color-mix(in srgb, var(--border) 75%, transparent)', moreOp: hv || kb ? 1 : 0,
        more: e => { e.stopPropagation(); if (un) return; if (!s.sel.includes(t.id)) this.setState({ sel: [t.id], anchor: t.id }); this.openMenu(e, 'track', t.id, { key }); },
        leave: () => this.state.hovRow === t.id && this.setState({ hovRow: null }), hov: sel ? 'color-mix(in srgb, var(--acc) 17%, var(--panel))' : 'var(--hover)', rad, sel: sel ? 'true' : 'false', cells, shadow: shadows.join(',') || 'none', op: dragging ? 0.45 : 1,
        click: e => { if (un) return; this.rowClick(e, t.id, ids); }, dbl: () => !un && this.playList(ids, ids.indexOf(t.id), o.ctxName || ''),
        ctx: e => { if (un) return e.preventDefault(); if (!s.sel.includes(t.id)) this.setState({ sel: [t.id], anchor: t.id }); this.openMenu(e, 'track', t.id, { key }); },
        enter: () => this.state.hovRow !== t.id && this.setState({ hovRow: t.id }),
        dragS: e => this.dragStart(e, s.sel.includes(t.id) ? s.sel.slice() : [t.id]), dragE: () => this.dragEnd(),
        over: o.reorder ? this.over('row:' + t.id, ['tracks']) : (e => {}), drop: o.reorder ? this.dropTo('plrow', { pid: o.reorder, before: t.id }) : (e => {})
      };
    },
    cell(k, t, x, st) {
      const C = this.COLS[k], a = t.al || {}, s = this.state;
      const b = { isText: true, isPlayBtn: false, isCheck: false, isQ: false, qN: 0, isPlay: false, isGrip: false, isWarn: false, isFix: false, isStars: false, isLink: false, txt: '', color: 'var(--t2)', weight: 400, just: C.al === 'right' ? 'flex-end' : 'flex-start', go: null, stars: [], op: 1, warnTip: '', fixNote: '', fixLabel: '', fix: null, bg: 'transparent', tip: '' };
      const txt = v => ({ ...b, txt: v == null ? '' : v, color: st.miss || st.off ? 'var(--t3)' : 'var(--t2)' });
      switch (k) {
        case 'num': case 'pos': {
          // Hover turns the number into Play (Pause on the current track); playing keeps the number beside the level bars; multi-select adds a check.
          const n = k === 'num' ? t.no : x.pos, live = st.playing && s.playing;
          if (st.hv && !st.un && !st.miss && !st.off) return { ...b, isText: false, isPlayBtn: true, playTip: (live ? 'Pause' : 'Play') + ' · track ' + n, pbIcon: live ? '#i-pause' : '#i-play', pbC: st.playing ? '#FFFFFF' : 'var(--t1)', pbBg: st.playing ? 'var(--acc)' : 'transparent', playT: e => { e.stopPropagation(); st.playing ? this.toggle() : st.playIt && st.playIt(); } };
          if (st.playing) return { ...b, txt: n, color: 'var(--acc)', weight: 600, isPlay: true };
          return { ...b, txt: n, color: st.sel ? 'var(--t2)' : 'var(--t3)' };
        }
        case 'chk': return { ...b, isText: false, isCheck: true, chkOn: !!st.sel, chkBg: st.sel ? 'var(--acc)' : 'transparent', chkSh: st.sel ? 'none' : 'inset 0 0 0 1.5px var(--strong)' };
        case 'trk': return { ...b, txt: t.no ? (t.disc > 1 ? t.disc + '-' : '') + t.no : '', color: st.sel ? 'var(--t2)' : 'var(--t3)' };
        case 'status': return { ...txt(x.status || 'Indexed'), color: x.status ? 'var(--t3)' : 'var(--t2)' };
        case 'handle': return { ...b, isText: false, isGrip: true };
        case 'title': { const cz = (st.miss || st.off) && this.trackCause(t), fv = this.state.favs.includes(t.id); return { ...b, isFav: true, favIcon: fv ? '#i-heartf' : '#i-heart', favOn: fv ? 'true' : 'false', favC: fv ? 'var(--fav)' : 'var(--t3)', favOp: fv || st.hv || st.kb ? 1 : 0, favTip: fv ? 'Remove from Favorites' : 'Add to Favorites', favT: e => { e.stopPropagation(); this.toggleFav('track', t.id); }, txt: t.title, color: st.playing ? (st.sel ? 'var(--t1)' : 'var(--acc)') : cz ? 'var(--t2)' : 'var(--t1)', weight: st.playing ? 600 : 400, isQ: s.upNext.includes(t.id), qN: s.upNext.indexOf(t.id) + 1, isPlay: !!st.glyph, isWarn: !!cz, warnTip: cz ? cz.tip : '', isFix: !!cz, fixNote: cz ? cz.note : '', fixLabel: cz ? cz.fix : '', fix: e => { e.stopPropagation(); this.fixTrack(t); } }; }
        case 'artist': return { ...b, isText: false, isLink: true, txt: t.artist, go: e => { e.stopPropagation(); this.go({ t: 'artist', id: a.artist }); } };
        case 'album': return { ...b, isText: false, isLink: true, txt: t.album, go: e => { e.stopPropagation(); this.go({ t: 'album', id: t.albumId }); } };
        case 'year': return txt(t.year); case 'genre': return txt(t.genre); case 'dur': return txt(t.dur ? this.fmtT(t.dur) : '—');
        case 'format': return st.miss ? { ...b, txt: 'Missing', color: 'var(--warn)', weight: 500 } : txt(a.fmtLabel || t.fmtLabel); case 'bitrate': return txt(t.kbps ? t.kbps.toLocaleString() + ' kbps' : ''); case 'rate': return txt(t.rateS);
        case 'plays': return txt(t.plays); case 'added': return txt(x.addedS || (a.added != null ? this.dstr(a.added) : '')); case 'last': return txt(t.lastD == null ? '—' : this.dstr(t.lastD));
        case 'filename': return { ...txt(t.file), color: 'var(--t1)' }; case 'path': return txt(x.path || ''); case 'size': return txt(t.size); case 'played': return { ...txt(x.time), color: st.sel ? 'var(--t2)' : 'var(--t3)' };
        case 'rating': { const r = s.ratings[t.id] ?? t.rating; return { ...b, isText: false, isStars: true, op: s.hovRow === t.id ? 1 : 0, stars: [1, 2, 3, 4, 5].map(n => ({ n, on: n <= r ? 'true' : 'false', color: n <= r ? 'var(--t1)' : 'var(--border2)', set: e => { e.stopPropagation(); this.setState({ ratings: { ...s.ratings, [t.id]: n } }); } })) }; }
      }
      return b;
    },
    skel(n) { return Array.from({ length: n }, (_, i) => ({ w1: 30 + (i * 37) % 40 + '%', w2: 20 + (i * 23) % 30 + '%' })); },

    // ---------- cards
    albumCard(a, o) {
      const s = this.state, off = this.offA(a), k = 'c:' + (o && o.ns || '') + a.id;
      return {
        key: k, title: a.title, sub: (o && o.sub) || (a.artist + ' · ' + a.year), art: a.art, badge: a.badge, op: off ? 0.45 : 1, showPlay: s.hovCard === k && !off, letter: (o && o.letter) || '',
        enter: () => this.setState({ hovCard: k }), leave: () => this.state.hovCard === k && this.setState({ hovCard: null }),
        isCard: true, isPrev: false, fav: s.favAlb.includes(a.id), expanded: !!(s.albPrev && s.albPrev.key === k), ariaExp: s.albPrev && s.albPrev.key === k ? 'true' : 'false',
        artRing: s.albPrev && s.albPrev.key === k ? '0 0 0 2px var(--panel), 0 0 0 4px var(--acc)' : 'inset 0 0 0 1px rgba(0,0,0,.06)',
        click: o && o.noPrev ? () => this.go({ t: 'album', id: a.id }) : e => { if (e.detail > 1) return; clearTimeout(this._cT); this._cT = setTimeout(() => this.togglePrev(k, a.id), 280); },
        dbl: () => { clearTimeout(this._cT); this.go({ t: 'album', id: a.id }); },
        onKey: e => { if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); if (e.ctrlKey || e.metaKey || (o && o.noPrev)) return this.go({ t: 'album', id: a.id }); this.togglePrev(k, a.id); },
        play: e => { e.stopPropagation(); this.playAlbum(a.id); }, ctx: e => this.openMenu(e, 'album', a.id),
        dragS: e => this.dragStart(e, a.tracks.slice()), dragE: () => this.dragEnd(), offline: off,
        addQ: e => { e.stopPropagation(); this.addQ(a.tracks.slice()); }, favT: e => { e.stopPropagation(); this.toggleFav('album', a.id); }, favIcon: s.favAlb.includes(a.id) ? '#i-heartf' : '#i-heart', favTip: s.favAlb.includes(a.id) ? 'Remove album from Favorites' : 'Add album to Favorites', playTip: 'Play ' + a.title, hasBadge: !!a.badge
      };
    },
    shelf() {
      const s = this.state, D = this.D, vis = this.visAlbums(), tab = s.shelfTab; let list = [];
      const plays = a => a.tracks.reduce((n, id) => n + D.byId[id].plays, 0);
      if (tab === 'recent') list = vis.slice().sort((a, b) => a.added - b.added);
      if (tab === 'continue') list = vis.filter(a => a.daysAgo < 6).sort((a, b) => a.daysAgo - b.daysAgo);
      if (tab === 'rediscover') list = vis.filter(a => a.daysAgo >= 120).sort((a, b) => b.daysAgo - a.daysAgo);
      if (tab === 'most') list = vis.slice().sort((a, b) => plays(b) - plays(a));
      const mode = s.shelfCollapsed ? 'collapsed' : s.shelfMode === 'compact' ? 'compact' : 'expanded', loading = s.appState === 'loading';
      // Quality badge comes from the album's own classification; it only reads "Mixed" when tracks actually carry different classes.
      const qual = a => { const f = new Map(); a.tracks.forEach(id => { const k = D.byId[id].fmt || a.fmt; if (k) f.set(k, (f.get(k) || 0) + 1); }); if (f.size > 1) return { badge: 'Mixed', tip: 'Mixed quality · ' + [...f].map(([k, n]) => k + ' ×' + n).join(', ') }; return { badge: a.badge || '', tip: a.fmtLabel || '' }; };
      const cards = list.slice(0, 14).map(a => {
        const c = this.albumCard(a, { ns: 'sh' }), cont = tab === 'continue', q = qual(a);
        const tr = D.byId[a.tracks[Math.min(a.stopAt, a.tracks.length) - 1]], left = Math.round(tr.dur * 0.42);
        const ctxLine = tab === 'recent' ? 'Added ' + (a.added < 2 ? 'today' : a.added < 7 ? a.added + ' days ago' : this.dstr(a.added)) : cont ? 'Track ' + a.stopAt + ' · ' + this.fmtT(left) + ' left' : tab === 'rediscover' ? 'Last played ' + Math.round(a.daysAgo / 30) + ' months ago' : plays(a).toLocaleString() + ' plays';
        const hov = s.hovCard === c.key, act = hov && !c.offline;
        return { ...c, cont, prog: Math.round(a.stopAt / a.tracks.length * 100), ctxLine, artist: a.artist, sub: a.artist + (a.year ? ' · ' + a.year : ''), compactLine: cont ? ctxLine : a.artist,
          tip: a.title + ' — ' + a.artist + (a.year ? ' (' + a.year + ')' : ''), hasArt: !!a.art, noArt: !a.art, hasBadge: !!q.badge, badge: q.badge, badgeTip: q.tip, badgeB: cont ? 9 : 6,
          scrim: hov ? 'rgba(0,0,0,.14)' : 'rgba(0,0,0,0)', tileBg: hov ? 'var(--hover)' : 'transparent', actOp: act ? 1 : 0, actPE: act ? 'auto' : 'none', playTip: cont ? 'Resume' : 'Play album',
          play: e => { e.stopPropagation(); clearTimeout(this._cT); if (cont) this.playList(a.tracks, a.stopAt - 1, a.title); else this.playAlbum(a.id); },
          addQ: e => { e.stopPropagation(); clearTimeout(this._cT); this.addQ(a.tracks.slice()); },
          more: e => { e.stopPropagation(); clearTimeout(this._cT); if (e.detail === 0) return this.menuAt(e.currentTarget, 'album', a.id); this.openMenu(e, 'album', a.id); },
          open: e => { e.stopPropagation(); clearTimeout(this._cT); this.go({ t: 'album', id: a.id }); },
          focus: () => this.state.hovCard !== c.key && this.setState({ hovCard: c.key }),
          blur: e => { if (!e.currentTarget.contains(e.relatedTarget) && this.state.hovCard === c.key) this.setState({ hovCard: null }); },
          key: e => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); const el = this._shelfEl, all = el ? [...el.querySelectorAll('[data-shelfcard]')] : [], i = all.indexOf(e.currentTarget), n = all[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (n) n.focus(); return; }
            c.onKey(e);
          } };
      });
      const TABS = [['recent', 'Recently added'], ['continue', 'Continue listening'], ['rediscover', 'Rediscover'], ['most', 'Most played']];
      const focusTab = k => { const el = this.rootRef.current && this.rootRef.current.querySelector('[data-shelftab="' + k + '"]'); if (el) el.focus(); };
      const setTab = (k, focus) => {
        const p = this.state.albPrev;
        this.setState({ shelfTab: k, shelfCollapsed: false, albPrev: p && p.key.indexOf('c:sh') === 0 ? null : p }, () => { this.savePrefs(); if (this._shelfEl) this._shelfEl.scrollLeft = 0; this.shelfEdges(); if (focus) focusTab(k); });
      };
      const tabs = TABS.map(([k, l]) => { const on = tab === k; return { k, label: l, sel: on ? 'true' : 'false', tab: on ? 0 : -1, color: on ? 'var(--t1)' : 'var(--t2)', weight: on ? 600 : 500, bar: on ? 'var(--acc)' : 'transparent', click: () => setTab(k) }; });
      const tabKey = e => { const i = TABS.findIndex(t => t[0] === this.state.shelfTab), n = TABS.length; const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null; if (j == null) return; e.preventDefault(); e.stopPropagation(); setTab(TABS[j][0], true); };
      const setMode = k => this.setState(k === 'collapsed' ? { shelfCollapsed: true } : { shelfCollapsed: false, shelfMode: k }, () => { this.savePrefs({ shelfMode: this.state.shelfMode }); this.shelfEdges(); this.say(k === 'collapsed' ? 'Discover shelf collapsed' : k === 'compact' ? 'Discover shelf compact' : 'Discover shelf expanded'); });
      const modes = [['expanded', 'Large artwork', '#i-grid'], ['compact', 'Compact', '#i-list'], ['collapsed', 'Collapse shelf', '#i-min']].map(([k, tip, icon]) => { const on = mode === k; return { tip, icon, on: on ? 'true' : 'false', bg: on ? 'var(--panel)' : 'transparent', color: on ? 'var(--t1)' : 'var(--t3)', shadow: on ? '0 0 0 1px var(--border2)' : 'none', click: () => setMode(k) }; });
      if (!this._shelfRef) this._shelfRef = el => { this._shelfEl = el; if (el) requestAnimationFrame(() => this.shelfEdges()); };
      if (!this._shelfScroll) this._shelfScroll = () => { if (this._seR) return; this._seR = requestAnimationFrame(() => { this._seR = null; this.shelfEdges(); }); };
      if (!this._seQ) this._seQ = requestAnimationFrame(() => { this._seQ = null; this.shelfEdges(); });
      const edge = s.shelfEdge || { st: true, en: false }, has = cards.length > 0, scrollable = !(edge.st && edge.en);
      const scrollBy = d => { const el = this._shelfEl; if (el) el.scrollBy({ left: d * Math.max(120, el.clientWidth - 72), behavior: this.scrollBehavior() }); };
      const isExp = mode === 'expanded', isCompact = mode === 'compact';
      return {
        anim: 'xc-fade' + (TABS.findIndex(x => x[0] === tab) % 2) + ' var(--m-std) var(--e-in)',
        tabs, tabKey, modes, mode, open: mode !== 'collapsed', isExp, isCompact, padB: mode === 'collapsed' ? 0 : 2,
        cards, showExp: isExp && has && !loading, showCompact: isCompact && has && !loading, loadExp: isExp && loading, loadCompact: isCompact && loading,
        isEmpty: mode !== 'collapsed' && !has && !loading, contentH: isExp ? 190 : 126,
        emptyText: { continue: 'Nothing in progress. Albums you stop partway through appear here.', rediscover: 'Nothing to rediscover yet. Albums you haven’t played in four months appear here.', recent: 'No albums added yet.', most: 'No plays yet.' }[tab],
        ref: this._shelfRef, onScroll: this._shelfScroll, hasNav: mode !== 'collapsed' && has && scrollable,
        prev: () => scrollBy(-1), next: () => scrollBy(1), prevDis: edge.st, nextDis: edge.en, prevOp: edge.st ? 0.4 : 1, nextOp: edge.en ? 0.4 : 1
      };
    },
    shelfEdges() {
      const el = this._shelfEl; if (!el || !el.isConnected) return;
      const st = el.scrollLeft <= 2, en = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2, cur = this.state.shelfEdge || {};
      if (cur.st !== st || cur.en !== en) this.setState({ shelfEdge: { st, en } });
    }
  };
  window.XC4V = V;
})();
