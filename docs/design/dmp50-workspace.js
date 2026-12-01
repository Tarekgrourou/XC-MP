// XC-MP v4 — workspace, queue, playback bar, overlays, sheet; assembles renderVals.
(function () {
  const W0 = () => ({ isHome: false, isFav: false, H: { cont: {}, unfinished: [], rot: [], favs: [], added: [], redis: [], artists: [], browse: [] }, FV: { tabs: [], recent: [], most: [], albCards: [], artCards: [] }, dirHead: false, title: '', meta: '', v2: false, hasModes: false, modes: [], hasMenus: false, menus: [], hasFilter: false, isAll: false, empty: false, hasShelf: false, isAlbum: false, isArtist: false, isPlaylist: false, isFolder: false, albumsList: false, albumsSplit: false, artistsGrid: false, artistsList: false, artistsSplit: false, hasSections: false, sections: [], isSettings: false, isDups: false, hasTable: false, banner: false, overflow: 'auto', hasAz: false, az: [], tableTitle: false, scanNote: false, loading: false, tableEmpty: false, tblBar: false, emptyTitle: '', emptySub: '', isGenre: false, isGenres: false, isBatch: false, hasViews: false, dupFoot: false, btFoot: false, dupConfirm: { open: false } });
  const X = {
    menuBtn(label, val, type) { return { label, val, click: e => this.openMenu(e, type, null, { anchorBtn: true }) }; },
    modesSeg(key) {
      const s = this.state, cur = s.modes[key];
      return [['grid', '#i-grid', 'Grid'], ['list', '#i-list', 'List'], ['split', '#i-split', 'Split']].map(([k, ic, l]) => ({ icon: ic, tip: l + ' view', on: cur === k ? 'true' : 'false', bg: cur === k ? 'var(--panel)' : 'transparent', color: cur === k ? 'var(--t1)' : 'var(--t2)', shadow: cur === k ? '0 0 0 1px var(--border2)' : 'none', click: () => this.setState({ modes: { ...this.state.modes, [key]: k }, artSel: [] }) }));
    },
    azFor(list, fld) { const used = new Set(list.map(x => x[fld])); return ['#'].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')).concat(['…']).map(l => ({ l, color: used.has(l) ? 'var(--t2)' : 'var(--border2)', go: () => used.has(l) && this.jump(this.wsRef, l) })); },
    sortedAlbums() {
      const s = this.state, D = this.D; let A = this.visAlbums();
      if (s.fmtF !== 'all') A = A.filter(a => s.fmtF === 'FLAC' ? (a.fmt === 'CD' || a.fmt === 'Hi-Res' || a.fmt === 'Lossless' || (!a.fmt && a.fmtLabel === 'FLAC')) : a.fmt === s.fmtF);
      if (s.srcF !== 'all') A = A.filter(a => a.src === s.srcF);
      const k = s.dirSort.albums, pl = a => a.tracks.reduce((n, id) => n + D.byId[id].plays, 0);
      const f = { artist: (a, b) => this.sortName(a.artist).localeCompare(this.sortName(b.artist)) || a.year - b.year, title: (a, b) => a.title.localeCompare(b.title), year: (a, b) => b.year - a.year, added: (a, b) => a.added - b.added, last: (a, b) => a.daysAgo - b.daysAgo, plays: (a, b) => pl(b) - pl(a) }[k];
      return A.slice().sort(f);
    },
    banner() {
      const s = this.state;
      if (s.devLost) return { title: this.D.devices[s.dev] + ' is disconnected', text: 'Playback is paused. XC-MP won’t switch to another output without asking.', retryLabel: 'Check again', actLabel: 'Choose output', retry: () => this.toastMsg(this.D.devices[s.dev] + ' still not found. Check the cable, then try again.'), act: () => this.setState({ pop: 'audio', notif: false, menu: null }) };
      const n = this.fold.archive ? this.fold.archive.n.toLocaleString() : '';
      return { title: 'Archive Drive (E:) is offline', text: n + ' tracks can’t play until it’s connected. Their metadata, ratings and playlist entries are kept.',
        retryLabel: 'Check again', actLabel: 'Show source', retry: () => this.toastMsg('Archive Drive still not found. Connect the drive, then try again.'), act: () => this.setState({ navTab: 'sources', railOpen: this.L.rail, srcExp: { ...this.state.srcExp, archive: false } }) };
    },

    workspace() {
      const s = this.state, D = this.D, ws = s.ws, W = W0(), L = this.L, vis = this.visAlbums(), offline = s.appState === 'offline';
      const trItems = ids => ids.map(id => ({ id }));
      W.loading = s.appState === 'loading';
      if (ws.t === 'home') {
        W.isHome = true; W.overflow = 'auto';
        if (s.appState === 'firstrun') { W.dirHead = true; W.title = 'Home'; W.empty = true; W.isHome = false; return W; }
        W.H = this.homeVm();
      }
      else if (ws.t === 'fav') {
        const FV = this.favVm(); W.FV = FV; W.isFav = true;
        Object.assign(W, { dirHead: true, title: 'Favorites', meta: FV.meta });
        if (s.favTab === 'tracks' && s.favs.length) { W.hasTable = true; W.T = this.table('fav', trItems(s.favs.slice().reverse()), { ctxName: 'Favorites' }); }
        if (s.favTab === 'albums' && s.favAlb.length) { W.hasSections = true; W.sections = [{ hasLabel: false, label: '', cards: s.favAlb.slice().reverse().map(id => D.albumById[id]).filter(Boolean).map(a => this.albumCard(a, { ns: 'fav' })), min: 152 }]; }
        if (s.favTab === 'artists' && s.favArt.length) { W.artistsGrid = true; W.arCards = s.favArt.slice().reverse().map(n => this.artistBy[n]).filter(Boolean).map(a => this.favArtistCard(a)); }
      }
      else if (ws.t === 'all') {
        Object.assign(W, { dirHead: true, title: 'All Music', meta: s.appState === 'firstrun' ? '' : s.appState === 'scanning' ? 'Scan in progress' : this.LIB.tracks + ' tracks · ' + this.LIB.hours + ' · ' + D.albums.length + ' albums · ' + this.artists.length + ' artists', hasFilter: false, isAll: true, banner: offline });
        if (s.appState === 'firstrun') { W.empty = true; return W; }
        W.hasShelf = false; W.hasTable = true; W.scanNote = s.appState === 'scanning';
        const vset = new Set(vis.map(a => a.id));
        W.T = this.table('all', trItems(this.allIds.filter(id => vset.has(D.byId[id].albumId))), { ctxName: 'All Music', hoverStars: true });
        const so = s.sorts.all; W.tblBar = true;
        const T = W.T; W.tb = { sortLabel: so ? this.COLS[so.k].l : 'Library order', sortArrow: so ? (so.d > 0 ? '↑' : '↓') : '', openSort: e => this.openMenu(e, 'sortTracks', 'all'), openCols: e => this.openMenu(e, 'cols', 'all'),
          count: s.appState === 'loading' ? 'Loading tracks…' : T.filtered ? T.count.toLocaleString() + ' of ' + T.total.toLocaleString() + ' tracks match “' + T.fq + '”' : s.appState === 'scanning' ? T.total.toLocaleString() + ' tracks indexed so far' : 'Showing all ' + T.total.toLocaleString() + ' tracks',
          colsLabel: T.hiddenN ? 'Columns · ' + T.hiddenN + ' hidden' : 'Columns', colsTip: T.hiddenN ? 'Hidden at this width: ' + T.hiddenLabels.join(', ') : 'Choose columns',
          filterOn: T.filtered, filterOff: !T.filtered, filterRing: T.filtered ? 'inset 0 0 0 1.5px var(--acc)' : 'inset 0 0 0 1px var(--border2)', filterIcon: T.filtered ? 'var(--acc)' : 'var(--t3)', clearFilter: T.clearFilter,
          filterKey: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (T.filtered) T.clearFilter(); else e.currentTarget.blur(); } if (e.key === 'Enter' && T.count) { e.preventDefault(); const w2 = this.wsRef.current; if (w2) w2.focus(); this.setState({ sel: [this.lastIds[0]], anchor: this.lastIds[0], kbRow: this.lastIds[0] }); } },
          matchN: T.count.toLocaleString(), totalN: T.total.toLocaleString(), fq: T.fq, noMatch: T.filtered && T.empty, searchLib: () => this.setState({ palette: { q: T.fq }, palIdx: 0, menu: null }),
          selN: s.sel.length, hasSel: s.sel.length > 1, selLabel: s.sel.length.toLocaleString() + ' selected', clearSel: () => this.setState({ sel: [], anchor: null, kbRow: null }),
          dens: [['compact', 'Compact rows', 'M5 6h14M5 10h14M5 14h14M5 18h14'], ['balanced', 'Balanced rows', 'M5 6.5h14M5 12h14M5 17.5h14'], ['comfortable', 'Comfortable rows', 'M5 8h14M5 16h14']].map(([k, tip, d]) => { const on = (s.density || 'balanced') === k; return { tip, d, on: on ? 'true' : 'false', bg: on ? 'var(--panel)' : 'transparent', color: on ? 'var(--t1)' : 'var(--t3)', shadow: on ? '0 0 0 1px var(--border2)' : 'none', click: () => this.setState({ density: k }, () => this.savePrefs({ density: k })) }; }) };
      }
      else if (ws.t === 'albums') {
        const A = this.sortedAlbums(), mode = s.modes.albums, byName = s.dirSort.albums === 'artist' || s.dirSort.albums === 'title', fld = s.dirSort.albums === 'title' ? 'letter' : 'aLetter';
        const sortL = { artist: 'Album artist', title: 'Title', year: 'Year', added: 'Date added', last: 'Last played', plays: 'Play count' }[s.dirSort.albums];
        Object.assign(W, { dirHead: true, title: 'Albums', meta: s.appState === 'scanning' ? '1,204 albums so far' : this.LIB.albums + ' albums', hasModes: true, modes: this.modesSeg('albums'), hasMenus: true, banner: offline,
          menus: [this.menuBtn('Sort', sortL, 'sortAlbums'), this.menuBtn('Format', s.fmtF === 'all' ? 'All' : s.fmtF, 'fmtF'), this.menuBtn('Source', s.srcF === 'all' ? 'All' : this.SRC.find(x => x.id === s.srcF).name, 'srcF')] });
        // The index follows the active sort: letters for name sorts, decades for Year, none for count/date sorts.
        const idx = byName ? 'letter' : s.dirSort.albums === 'year' ? 'decade' : null, gk = a => idx === 'letter' ? a[fld] : idx === 'decade' ? Math.floor(a.year / 10) * 10 + 's' : '';
        const seen = new Set(); const firstL = a => { const l = gk(a); if (!idx || seen.has(l)) return ''; seen.add(l); return l; };
        const azX = () => idx === 'letter' ? this.azFor(A, fld) : [...new Set(A.map(gk))].map(l => ({ l: l.slice(2), color: 'var(--t2)', go: () => this.jump(this.wsRef, l) }));
        W.azNote = idx === 'decade' ? 'Decades' : '';
        if (mode === 'grid') { W.hasSections = true; W.sections = [{ hasLabel: false, label: '', cards: A.map(a => this.albumCard(a, { letter: firstL(a) })), min: 152 }]; W.hasAz = !!idx; W.az = azX(); }
        if (mode === 'list') { W.albumsList = true; W.hasAz = !!idx; W.az = azX(); W.alRows = A.map(a => this.albumRow(a, firstL(a))); }
        if (mode === 'split') { W.albumsSplit = true; W.overflow = 'hidden'; const sel = s.splitSel.albums; W.alRows = A.map(a => ({ ...this.albumRow(a, ''), bg: a.id === sel ? 'var(--accbg)' : 'transparent', cur: a.id === sel ? 'true' : 'false', click: () => this.setState({ splitSel: { ...this.state.splitSel, albums: a.id }, splitAway: false }) })); W.sd = this.albumHead(D.albumById[sel]); W.sdT = this.table('album', D.albumById[sel].tracks.map(id => ({ id })), { width: L.ww - s.splitW - 1, ctxName: D.albumById[sel].title, noSort: true });
          W.splitAway = s.splitAway; W.reveal = () => this.revealSplit(); W.splitScroll = e => this.splitScroll(e); }
        if (!A.length && s.appState === 'loading') { W.hasSections = true; W.sections = [{ hasLabel: false, label: '', cards: [], min: 152, skel: true }]; }
      }
      else if (ws.t === 'artists') {
        const sortK = s.dirSort.artists, vset = new Set(vis.map(a => a.id));
        let AR = this.artists.filter(a => a.albums.some(id => vset.has(id)));
        if (sortK === 'plays') AR = AR.slice().sort((a, b) => b.plays - a.plays); if (sortK === 'added') AR = AR.slice().sort((a, b) => a.added - b.added); if (sortK === 'recent') AR = AR.slice().sort((a, b) => (a.plays % 17) - (b.plays % 17));
        const fq = (s.filter.artists || '').toLowerCase(); if (fq) AR = AR.filter(a => a.name.toLowerCase().includes(fq));
        const mode = s.modes.artists, seen = new Set(), fl = a => (sortK !== 'name' || seen.has(a.letter)) ? '' : (seen.add(a.letter), a.letter);
        Object.assign(W, { dirHead: true, title: 'Artists', meta: this.LIB.artists + ' artists', hasModes: true, modes: this.modesSeg('artists'), hasMenus: true, hasFilter: true, filterKey: 'artists',
          menus: [this.menuBtn('Sort', { name: 'Name', plays: 'Play count', recent: 'Recently played', added: 'Date added' }[sortK], 'sortArtists')], hasAz: sortK === 'name' && mode !== 'split', az: this.azFor(AR, 'letter') });
        const allNames = AR.map(a => a.name);
        const sel = name => e => {
          if (e.ctrlKey || e.metaKey) { const cur = this.state.artSel; return this.setState({ artSel: cur.includes(name) ? cur.filter(x => x !== name) : cur.concat(name), sel: [] }); }
          if (e.shiftKey && this.state.artSel.length) { const a = allNames.indexOf(this.state.artSel[0]), b = allNames.indexOf(name); return this.setState({ artSel: allNames.slice(Math.min(a, b), Math.max(a, b) + 1) }); }
          if (mode === 'split') return this.setState({ splitSel: { ...this.state.splitSel, artists: name }, artSel: [name], splitAway: false });
          this.go({ t: 'artist', id: name });
        };
        const card = a => ({ sid: a.name, cur: s.splitSel.artists === a.name || s.artSel.includes(a.name) ? 'true' : 'false', name: a.name, letter: fl(a), hasImg: !!a.img, noImg: !a.img, monoRing: s.artSel.includes(a.name) ? '0 0 0 2px var(--panel), 0 0 0 4px var(--acc)' : 'inset 0 0 0 1px var(--border)', img: a.img || '', mono: a.mono, sub: a.albums.length + (a.albums.length === 1 ? ' album' : ' albums'), ring: s.artSel.includes(a.name) ? '0 0 0 2px var(--panel), 0 0 0 4px var(--acc)' : 'none', bg: s.artSel.includes(a.name) || (mode === 'split' && s.splitSel.artists === a.name) ? 'var(--accbg)' : 'transparent',
          click: sel(a.name), dbl: () => this.go({ t: 'artist', id: a.name }), ctx: e => this.openMenu(e, 'artist', a.name), dragS: e => this.dragStart(e, [a.name], 'artist'), dragE: () => this.dragEnd(),
          tracks: a.tracks, plays: a.plays.toLocaleString(), added: this.dstr(a.added), albumsN: a.albums.length });
        if (mode === 'grid') { W.artistsGrid = true; W.arCards = AR.map(card); }
        if (mode === 'list') { W.artistsList = true; W.arCards = AR.map(card); }
        if (mode === 'split' && s.artSel.length > 1) {
          W.artistsSplit = true; W.overflow = 'hidden'; W.arCards = AR.map(card); W.splitAway = s.splitAway; W.reveal = () => this.revealSplit(); W.splitScroll = e => this.splitScroll(e);
          const names = s.artSel.slice(), als = names.flatMap(n => this.artistBy[n] ? this.artistBy[n].albums : []), nT = als.reduce((n, id) => n + D.albumById[id].tracks.length, 0);
          W.sa = { multi: true, single: false, name: names.length + ' artists selected', names: names.join(', '), line: als.length + ' albums · ' + nT + ' tracks · play and queue from the bar below', hasImg: false, noImg: false, img: '', mono: '', open: null, play: null,
            cards: als.slice(0, 36).map(id => this.albumCard(D.albumById[id], { ns: 'sa', sub: D.albumById[id].artist + ' · ' + D.albumById[id].year, noPrev: true })) };
        } else if (mode === 'split') { W.artistsSplit = true; W.overflow = 'hidden'; W.arCards = AR.map(card); W.splitAway = s.splitAway; W.reveal = () => this.revealSplit(); W.splitScroll = e => this.splitScroll(e); const a = this.artistBy[s.splitSel.artists]; W.sa = { multi: false, single: true, names: '', name: a.name, hasImg: !!a.img, noImg: !a.img, img: a.img || '', mono: a.mono, line: a.albums.length + ' albums · ' + a.tracks + ' tracks · ' + this.mins(a.sec), open: () => this.go({ t: 'artist', id: a.name }), play: () => this.playList(a.albums.flatMap(id => D.albumById[id].tracks), 0, a.name), cards: a.albums.map(id => this.albumCard(D.albumById[id], { ns: 'sa', sub: String(D.albumById[id].year), noPrev: true })) }; }
      }
      else if (ws.t === 'album') {
        const a = D.albumById[ws.id]; W.isAlbum = true; W.hasTable = true; W.banner = this.offA(a); W.al = this.albumHead(a);
        let items = []; if (a.discs > 1) { let d = 0; a.tracks.forEach(id => { const t = D.byId[id]; if (t.disc !== d) { d = t.disc; items.push({ g: 'Disc ' + d, meta: a.tracks.filter(x => D.byId[x].disc === d).length + ' tracks' }); } items.push({ id }); }); } else items = a.tracks.map(id => ({ id }));
        W.T = this.table('album', items, { ctxName: a.title, noSort: a.discs > 1 });
      }
      else if (ws.t === 'artist') {
        const ar = this.artistBy[ws.id], als = ar.albums.map(id => D.albumById[id]); W.isArtist = true; W.hasTable = true; W.tableTitle = true; W.banner = offline && als.some(a => a.src === 'archive');
        const allT = als.flatMap(a => a.tracks), sec = als.reduce((n, a) => n + a.minutes, 0);
        W.ar = { name: ar.name, hasImg: !!ar.img, noImg: !ar.img, img: ar.img || '', mono: ar.mono, line: als.length + (als.length === 1 ? ' album · ' : ' albums · ') + allT.length + ' tracks · ' + this.mins(sec),
          play: () => this.playList(allT, 0, ar.name), shuffle: () => { this.playList(this.shuf(allT), 0, ar.name); this.setState({ shuffle: true }); }, addQ: () => this.addQ(allT), playNext: () => this.playNext(allT.slice()), qLabel: 'Add ' + allT.length + ' tracks to queue',
          hasGroup: !als.some(a => !a.type), groupSeg: this.seg([['type', 'Release type'], ['year', 'Year']], s.artGroup, k => this.setState({ artGroup: k })), groupHelp: s.artGroup === 'type' ? 'Uses each album’s release type tag: Album, EP, Single, Live or Compilation.' : 'All releases, newest first.',
          favIcon: s.favArt.includes(ar.name) ? '#i-heartf' : '#i-heart', favC: s.favArt.includes(ar.name) ? 'var(--fav)' : 'var(--t2)', favTip: s.favArt.includes(ar.name) ? 'Remove artist from Favorites' : 'Add artist to Favorites', favOn: s.favArt.includes(ar.name) ? 'true' : 'false', fav: () => this.toggleFav('artist', ar.name),
          pin: () => { this.setState({ pins: this.state.pins.concat({ type: 'artist', id: ar.name }) }); this.toastMsg('Pinned ' + ar.name); }, more: e => this.openMenu(e, 'artist', ar.name) };
        const untagged = als.some(a => !a.type);
        const order = ['Album', 'EP', 'Single', 'Live', 'Compilation'], label = { Album: 'Albums', EP: 'EPs', Single: 'Singles', Live: 'Live', Compilation: 'Compilations' };
        const groups = untagged || s.artGroup === 'year' ? [{ hasLabel: true, label: untagged ? 'Releases' : 'All releases', note: untagged ? 'Release types aren’t tagged for this artist, so grouping by type is unavailable' : '', hasNote: untagged, cards: als.sort((a, b) => b.year - a.year).map(a => this.albumCard(a, { sub: String(a.year) })), min: 140 }]
          : order.filter(t => als.some(a => a.type === t)).map(t => ({ hasLabel: true, label: label[t], hasNote: false, note: '', cards: als.filter(a => a.type === t).map(a => this.albumCard(a, { sub: String(a.year) })), min: 140 }));
        const appears = D.tracks.filter(t => t.artist !== t.al.artist && t.artist.includes(ar.name)).map(t => t.al).filter((a, i, arr) => arr.indexOf(a) === i);
        if (appears.length) groups.push({ hasLabel: true, label: 'Appears on', hasNote: false, note: '', cards: appears.map(a => this.albumCard(a, { ns: 'ap' })), min: 140 });
        W.hasSections = true; W.sections = groups;
        const extra = D.tracks.filter(t => t.artist !== t.al.artist && t.artist.includes(ar.name)).map(t => t.id);
        W.T = this.table('artist', allT.concat(extra).map(id => ({ id })), { ctxName: ar.name, limit: 10 });
      }
      else if (ws.t === 'playlist') {
        const p = D.playlists.find(x => x.id === ws.id), sec = p.tracks.reduce((n, id) => n + D.byId[id].dur, 0); W.isPlaylist = true;
        const mos = p.tracks.slice(0, 4).map(id => D.byId[id].al.art); while (mos.length < 4) mos.push('var(--raised)');
        W.pl = { mosaic: mos.map(m => ({ art: m })), name: this.plName(p.id), desc: s.plDescs[p.id] ?? p.desc, line: p.tracks.length + ' tracks · ' + this.mins(sec), onName: e => this.setState({ plNames: { ...s.plNames, [p.id]: e.target.value } }), onDesc: e => this.setState({ plDescs: { ...s.plDescs, [p.id]: e.target.value } }),
          play: () => this.playList(p.tracks, 0, this.plName(p.id)), shuffle: () => { this.playList(this.shuf(p.tracks), 0, this.plName(p.id)); this.setState({ shuffle: true }); }, addQ: () => this.addQ(p.tracks), qLabel: 'Queue ' + p.tracks.length + ' tracks', hint: 'Drag the handle or press Ctrl ↑ / Ctrl ↓ to reorder. # is the playlist position; Album # is the original track number.', more: e => this.openMenu(e, 'playlist', p.id), dis: !p.tracks.length };
        if (!p.tracks.length) { W.tableEmpty = true; W.emptyTitle = 'This playlist is empty'; W.emptySub = 'Drag tracks here, or choose Add to playlist from any track’s menu.'; W.plDropOver = this.over('pl:' + p.id, ['tracks']); W.plDrop = this.dropTo('playlist', p.id); W.plDropBg = s.dropT === 'pl:' + p.id ? 'var(--accbg)' : 'transparent'; }
        else { W.hasTable = true; W.T = this.table('playlist', p.tracks.map((id, i) => ({ id, pos: i + 1, addedS: this.dstr(3 + i * 9) })), { ctxName: this.plName(p.id), reorder: p.id }); }
      }
      else if (ws.t === 'folder') {
        const f = this.fold[ws.id], src = this.SRC.find(x => x.id === f.src); W.isFolder = true;
        const segs = []; let g = f; while (g && g.parent) { segs.unshift(g.name); g = this.fold[g.parent]; }
        const path = [src.path].concat(segs).join('\\'); const isOff = offline && f.src === 'archive'; W.banner = isOff;
        const perm = src.id === 'archive' ? 'read-only drive' : 'read & write';
        W.fo = { access: 'Source permission: ' + perm, roTip: 'Read-only view: this browser lists files as they are on disk and can’t move, rename or delete them. Source permission (' + perm + ') controls whether tag edits can be written back.', name: f.name, path, rows: f.kids.map(k => { const c = this.fold[k]; return { name: c.name, meta: c.albumId ? D.albumById[c.albumId].tracks.length + 3 + ' items' : c.kids.length + (c.kids.length === 1 ? ' folder' : ' folders'), size: c.mb > 1024 ? (c.mb / 1024).toFixed(1) + ' GB' : Math.round(c.mb) + ' MB', go: () => this.go({ t: 'folder', id: k }), ctx: e => this.openMenu(e, 'folder', k) }; }),
          play: () => { const ids = this.folderTracks(f); this.playList(ids, 0, f.name); }, addQ: () => this.addQ(this.folderTracks(f)), rescan: () => this.toastMsg('Rescanning ' + f.name), open: () => this.toastMsg('Opened ' + path + ' in Windows File Explorer'), more: e => this.openMenu(e, 'folder', f.id) };
        W.fo.hasRows = W.fo.rows.length > 0;
        if (f.albumId) {
          const a = D.albumById[f.albumId]; W.hasTable = true;
          const items = a.tracks.map(id => ({ id, path })).concat([{ unsup: true, id: 'u1', status: 'Used as artwork', t: { id: 'u1', title: '—', file: 'cover.jpg', dur: 0, al: {}, fmtLabel: 'JPEG image', size: '1.8 MB', mb: 1.8 } }, { unsup: true, id: 'u2', status: 'Not indexed', t: { id: 'u2', title: '—', file: a.title + '.cue', dur: 0, al: {}, fmtLabel: 'CUE sheet', size: '2 KB', mb: 0 } }]);
          W.T = this.table('folder', items, { ctxName: f.name });
        } else W.fo.noFiles = true;
      }
      else if (ws.t === 'history') {
        const nPlays = D.history.reduce((n, d) => n + d.rows.length, 0);
        Object.assign(W, { dirHead: true, title: 'History', meta: nPlays.toLocaleString() + ' plays · history is kept for 30 days', hasFilter: true, hasTable: true });
        const items = [], at = {}; D.history.forEach(d => { at[d.day] = items.length; items.push({ g: d.day < 2 ? d.label + ' · ' + this.dstr(d.day) : d.label + ' ' + this.dstr(d.day).slice(-4), meta: d.rows.length + (d.rows.length === 1 ? ' play' : ' plays'), jk: 'd' + d.day }); d.rows.forEach(r => items.push({ id: r.tid, time: r.time })); });
        W.T = this.table('history', items, { ctxName: 'History', noSort: true });
        const rh = W.T.rh, jumpTo = day => { const i = Object.keys(at).map(Number).filter(d => d >= day).sort((a, b) => a - b)[0]; const w = this.wsRef.current; if (w == null || i == null) return; w.scrollTop = (s.tblTop || 0) + 32 + at[i] * rh; this.setState({ scroll: w.scrollTop }); };
        W.hasJump = true; W.jumps = [['Today', 0], ['Yesterday', 1], ['Earlier this week', 2], ['Last week', 7], ['2 weeks ago', 14], ['3–4 weeks ago', 21]].map(([l, d]) => ({ label: l, go: () => jumpTo(d) }));
      }
      else if (ws.t === 'genre' || ws.t === 'genres' || ws.t === 'dups' || ws.t === 'batchtags') this.v2Ws(W, ws);
      else if (ws.t === 'settings') { Object.assign(W, { dirHead: true, title: 'Settings', isSettings: true }); W.st = this.settings(); }
      if (s.albPrev && W.hasSections) {
        const w = L.ww - 44 - 10;
        W.sections = W.sections.map(sec => { const i = sec.cards.findIndex(c => c.key === s.albPrev.key); if (i < 0) return sec;
          const cols = Math.max(1, Math.floor((w + 12) / (sec.min + 12))), at = Math.min(sec.cards.length, (Math.floor(i / cols) + 1) * cols);
          const cards = sec.cards.slice(); cards.splice(at, 0, { key: 'prev', isCard: false, isPrev: true }); return { ...sec, cards }; });
      }
      W.hasToolbar = W.hasFilter || W.hasModes || W.hasMenus;
      if (s.devLost) W.banner = true;
      // Workspace A–Z rail fits the visible pane height; letters shrink (20→12px) instead of running off the bottom.
      if (W.hasAz) { const el = this.wsRef && this.wsRef.current, ph = el ? el.clientHeight : 600, rp = el && el.querySelector('[data-azwrap]'); if (rp && el.scrollTop === 0) this._azOff = rp.offsetTop; W.azH = Math.max(160, ph - (this._azOff != null ? this._azOff : 72) - 8); const n = W.az.length || 1, rowH = Math.max(12, Math.min(20, Math.floor((W.azH - 16) / n))); W.azFs = rowH < 14 ? 10 : 11; W.azRowH = rowH; if (!this._azObs && el && window.ResizeObserver) { this._azObs = new ResizeObserver(() => { if (Math.abs(el.clientHeight - (this._azLast || 0)) > 2) { this._azLast = el.clientHeight; this.forceUpdate(); } }); this._azObs.observe(el); } }
      if (W.T) W.filterVal = W.T.filterVal, W.onFilter = W.T.onFilter;
      if (W.filterKey === 'artists') { W.filterVal = s.filter.artists || ''; W.onFilter = e => this.setState({ filter: { ...s.filter, artists: e.target.value } }); }
      return W;
    },
    albPreview() {
      const s = this.state, D = this.D, p = s.albPrev; if (!p || !D.albumById[p.id]) return { open: false };
      const a = D.albumById[p.id], h = this.albumHead(a), inShelf = p.key.startsWith('c:sh');
      const w = inShelf ? this.L.ww - 32 - 10 : this.L.ww - 44 - 10;
      const base = { open: true, inShelf, inGrid: !inShelf, art: a.art, title: a.title, artist: a.artist, goArtist: h.goArtist, line: h.line, quality: h.quality, dis: h.dis,
        play: h.play, shuffle: h.shuffle, addQ: h.addQ, playNext: h.playNext, open: () => this.go({ t: 'album', id: a.id }), close: () => this.setState({ albPrev: null }),
        fav: h.fav, favIcon: h.favIcon, favC: h.favC, favTip: h.favTip, favOn: h.favOn };
      // Two balanced columns when the album is long enough and the row is wide enough.
      const split = a.tracks.length > 6 && w >= 760, T = this.table('prev', a.tracks.map(id => ({ id })), { width: split ? Math.floor((w - 40 - 28) / 2) : w - 40, ctxName: a.title, noSort: true, active: false }), half = split ? Math.ceil(T.rows.length / 2) : T.rows.length;
      return Object.assign(base, { T, cols: split ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)', rowsA: T.rows.slice(0, half), rowsB: T.rows.slice(half) });
    },
    settingsDlg() {
      const s = this.state; if (!s.setOpen) return { open: false };
      const cats = [['general', 'General', '#i-settings'], ['appearance', 'Appearance', '#i-theme'], ['playback', 'Playback & Audio', '#i-speaker'], ['library', 'Library & Sources', '#i-drive'], ['keyboard', 'Keyboard', '#i-command'], ['about', 'About', '#i-note']];
      const cur = s.setCat || 'general', on = k => cur === k;
      const top = !!s.miniTop;
      return { open: true, title: cats.find(c => c[0] === cur)[1], cats: cats.map(([k, l, ic]) => ({ label: l, icon: ic, bg: on(k) ? 'var(--accbg)' : 'transparent', color: on(k) ? 'var(--t1)' : 'var(--t2)', iconC: on(k) ? 'var(--acc)' : 'var(--t3)', weight: on(k) ? 600 : 400, cur: on(k) ? 'page' : 'false', go: () => this.setState({ setCat: k }) })),
        isGeneral: on('general'), isAppearance: on('appearance'), isPlayback: on('playback'), isLibrary: on('library'), isLibMain: on('library') && !s.srcAdv, isSrcAdv: on('library') && !!s.srcAdv, isKeyboard: on('keyboard'), isAbout: on('about'),
        miniTop: this.tog(top, () => { this.setState({ miniTop: !top }); this.miniSave && this.miniSave({ top: !top }); }),
        lib: this.LIB, close: () => this.setState({ setOpen: false }), stop: e => e.stopPropagation(),
        scrimDown: e => { this._scrimDown = e.target === e.currentTarget; }, scrimClick: e => { if (this._scrimDown && e.target === e.currentTarget) this.setState({ setOpen: false }); this._scrimDown = false; } };
    },
    folderTracks(f) { const out = []; const walk = id => { const x = this.fold[id]; if (x.albumId) out.push(...this.D.albumById[x.albumId].tracks); x.kids.forEach(walk); }; walk(f.id); return out; },
    albumRow(a, letter) { return { key: a.id, sid: a.id, cur: 'false', letter, art: a.art, title: a.title, artist: a.artist, year: a.year, badge: a.badge, n: a.tracks.length + ' tracks', dur: this.mins(a.minutes), op: this.offA(a) ? 0.45 : 1, bg: 'transparent', click: () => this.go({ t: 'album', id: a.id }), dbl: () => this.playAlbum(a.id), ctx: e => this.openMenu(e, 'album', a.id), dragS: e => this.dragStart(e, a.tracks.slice()), dragE: () => this.dragEnd() }; },
    albumHead(a) {
      const D = this.D, gb = a.mb / 1024, s = this.state;
      const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], dp = (a.date || '').split('-'), rel = dp.length === 3 ? (+dp[2]) + ' ' + MON[+dp[1] - 1] + ' ' + dp[0] : (a.date || String(a.year || ''));
      const q = !a.fmt ? 'Audio format not in library metadata · playback is simulated' : a.fmt === 'DSD' ? 'DSD64 · 1-bit / 2.8224 MHz' : 'FLAC · ' + a.bits + '-bit / ' + a.rate + ' kHz';
      return { art: a.art, title: a.title, artist: a.artist, goArtist: () => this.go({ t: 'artist', id: a.artist }), line: [a.year, a.label, a.tracks.length + ' tracks', this.mins(a.minutes)].concat(a.discs > 1 ? [a.discs + ' discs'] : []).filter(Boolean).join(' · '),
        quality: a.mb ? q + ' · ' + (gb >= 1 ? gb.toFixed(1) + ' GB' : Math.round(a.mb) + ' MB') : q, genre: a.genre, band: s.band, dis: this.offA(a),
        facts: [rel && { k: 'Released ', v: rel }, a.label && { k: 'Label ', v: a.label }, { k: '', v: a.tracks.length + ' tracks · ' + this.mins(a.minutes) + (a.discs > 1 ? ' · ' + a.discs + ' discs' : '') }].filter(Boolean),
        foot: a.tracks.length + ' tracks · ' + this.mins(a.minutes) + (rel ? ' · Released ' + rel : '') + (a.label ? ' · ' + a.label : ''), footNote: a.fmt ? '' : 'Audio format not in library metadata',
        playLabel: 'Play', playTip: s.cur && a.tracks.includes(s.cur) ? 'This album is playing. Play restarts it from track 1; your Up next entries are kept.' : 'Play this album. Your Up next entries are kept and play first.',
        play: () => this.playAlbum(a.id), shuffle: () => this.playAlbum(a.id, true), addQ: () => this.addQ(a.tracks.slice()), playNext: () => this.playNext(a.tracks.slice()),
        favIcon: s.favAlb.includes(a.id) ? '#i-heartf' : '#i-heart', favC: s.favAlb.includes(a.id) ? 'var(--fav)' : 'var(--t2)', favTip: s.favAlb.includes(a.id) ? 'Remove album from Favorites' : 'Add album to Favorites', favOn: s.favAlb.includes(a.id) ? 'true' : 'false', fav: () => this.toggleFav('album', a.id),
        pin: () => { this.setState({ pins: s.pins.concat({ type: 'album', id: a.id }) }); this.toastMsg('Pinned ' + a.title); }, more: e => this.openMenu(e, 'album', a.id) };
    },
    // Home is computed from the shared library, history and favourites on every render; nothing is copied.
    homeVm() {
      const s = this.state, D = this.D, fmt = this.fmtT ? (x => this.fmtT(x)) : (x => Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'));
      const rel = d => d === 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? d + ' days ago' : d < 60 ? Math.round(d / 7) + ' weeks ago' : d < 365 ? Math.round(d / 30) + ' months ago' : Math.round(d / 365) + (Math.round(d / 365) === 1 ? ' year ago' : ' years ago');
      const albPlays = {}, artPlays = {}; let plays = 0;
      D.history.forEach(d => d.rows.forEach(r => { const t = D.byId[r.tid]; if (!t) return; albPlays[t.albumId] = (albPlays[t.albumId] || 0) + 1; const an = t.al ? t.al.artist : t.artist; artPlays[an] = (artPlays[an] || 0) + 1; plays++; }));
      const curA = s.cur && D.byId[s.cur] ? D.byId[s.cur].albumId : null, used = new Set(curA ? [curA] : []);
      const take = (list, n) => { const out = []; for (const a of list) { if (out.length >= n) break; if (used.has(a.id) || this.offA(a)) continue; used.add(a.id); out.push(a); } return out; };
      const unf = D.albums.filter(a => a.daysAgo <= 6 && a.stopAt > 1 && a.stopAt < a.tracks.length).sort((a, b) => a.daysAgo - b.daysAgo);
      const contA = take(unf, 1)[0];
      const cont = contA ? (() => { const tr = D.byId[contA.tracks[contA.stopAt - 1]]; return { has: true, art: contA.art, title: contA.title, artist: contA.artist, year: contA.year, when: 'Played ' + rel(contA.daysAgo), at: contA.stopAt, n: contA.tracks.length, track: tr ? tr.title : '', pct: Math.round((contA.stopAt - 1) / contA.tracks.length * 100),
        resume: () => this.playList(contA.tracks.slice(), contA.stopAt - 1, contA.title), start: () => this.playAlbum(contA.id), open: () => this.go({ t: 'album', id: contA.id }), goArtist: () => this.go({ t: 'artist', id: contA.artist }), ctx: e => this.openMenu(e, 'album', contA.id) }; })() : { has: false };
      const unfinished = take(unf, 3).map(a => ({ title: a.title, artist: a.artist, art: a.art, line: a.artist + ' · track ' + a.stopAt + ' of ' + a.tracks.length, pct: Math.round((a.stopAt - 1) / a.tracks.length * 100), open: () => this.go({ t: 'album', id: a.id }), resume: e => { e.stopPropagation(); this.playList(a.tracks.slice(), a.stopAt - 1, a.title); }, ctx: e => this.openMenu(e, 'album', a.id) }));
      const rot = take(D.albums.filter(a => albPlays[a.id]).sort((a, b) => albPlays[b.id] - albPlays[a.id]), 8).map((a, i) => ({ ...this.albumCard(a, { noPrev: true, ns: 'hr', sub: a.artist + ' · ' + albPlays[a.id] + (albPlays[a.id] === 1 ? ' play' : ' plays') }), rank: i + 1 }));
      const recent = D.albums.filter(a => a.added <= 30).sort((a, b) => a.added - b.added), added = take(recent, 8).map(a => this.albumCard(a, { noPrev: true, ns: 'na', sub: a.artist + ' · added ' + rel(a.added) }));
      const redis = take(D.albums.filter(a => a.daysAgo >= 180).sort((a, b) => b.daysAgo - a.daysAgo), 5).map(a => ({ title: a.title, artist: a.artist, year: a.year, art: a.art, last: 'Last played ' + rel(a.daysAgo), open: () => this.go({ t: 'album', id: a.id }), play: e => { e.stopPropagation(); this.playAlbum(a.id); }, ctx: e => this.openMenu(e, 'album', a.id), playTip: 'Play ' + a.title }));
      const favIds = s.favs.slice().reverse(), favs = favIds.slice(0, 5).map(id => D.byId[id]).filter(Boolean).map(t => ({ title: t.title, artist: t.artist, dur: fmt(t.dur), art: t.al.art, playing: t.id === s.cur, tc: t.id === s.cur ? 'var(--acc)' : 'var(--t1)',
        play: () => this.playList(favIds, favIds.indexOf(t.id), 'Favorites'), toggle: e => { e.stopPropagation(); this.toggleFav('track', t.id); }, ctx: e => this.openMenu(e, 'track', t.id), playTip: 'Play ' + t.title }));
      const artTop = Object.keys(artPlays).filter(n => this.artistBy[n]).sort((a, b) => artPlays[b] - artPlays[a]).slice(0, 5), artMax = artTop.length ? artPlays[artTop[0]] : 1;
      const artists = artTop.map(n => { const ar = this.artistBy[n]; return { name: n, hasImg: !!ar.img, noImg: !ar.img, img: ar.img || '', mono: ar.mono || n[0], line: artPlays[n] + (artPlays[n] === 1 ? ' play' : ' plays') + ' · ' + ar.albums.length + (ar.albums.length === 1 ? ' album' : ' albums'), pct: Math.round(artPlays[n] / artMax * 100), open: () => this.go({ t: 'artist', id: n }), ctx: e => this.openMenu(e, 'artist', n) }; });
      return { sub: D.albums.length + ' albums · ' + this.artists.length + ' artists · ' + this.LIB.tracks + ' tracks', plays30: plays + ' plays in the last 30 days',
        allMusic: () => this.go({ t: 'all' }), shuffleAll: () => this.playList(this.shuf(this.allIds.slice()), 0, 'Library shuffle'),
        cont, hasUnf: unfinished.length > 0, unfinished, rot, hasRot: rot.length > 0, seeHist: () => this.go({ t: 'history' }),
        favs, hasFavs: favs.length > 0, noFavs: !favs.length, favSub: s.favs.length + (s.favs.length === 1 ? ' track' : ' tracks'), seeFavs: () => this.openFav('tracks'), playFavs: () => favIds.length && this.playList(favIds, 0, 'Favorites'), shufFavs: () => favIds.length && this.playList(this.shuf(favIds), 0, 'Favorites'),
        added, hasAdded: added.length > 0, noAdded: !added.length, addedSub: recent.length + (recent.length === 1 ? ' album' : ' albums') + ' added in the last 30 days', seeAdded: () => this.goAllSorted('added', 1),
        redis, hasRedis: redis.length > 0, artists, hasArtists: artists.length > 0,
        browse: [['#i-note', 'All Music', this.LIB.tracks + ' tracks', () => this.go({ t: 'all' })], ['#i-disc', 'Albums', D.albums.length + ' albums', () => this.go({ t: 'albums' })], ['#i-user', 'Artists', this.artists.length + ' artists', () => this.go({ t: 'artists' })], ['#i-tag', 'Genres', 'By genre tag', () => this.go({ t: 'genres' })], ['#i-history', 'History', 'Last 30 days', () => this.go({ t: 'history' })], ['#i-heart', 'Favorites', (s.favs.length + s.favAlb.length + s.favArt.length) + ' items', () => this.openFav('overview')]].map(([icon, label, n, go]) => ({ icon, label, n, go })) };
    },
    favArtistCard(a) { return { sid: a.name, cur: 'false', name: a.name, letter: '', hasImg: !!a.img, noImg: !a.img, monoRing: 'inset 0 0 0 1px var(--border)', img: a.img || '', mono: a.mono, sub: a.albums.length + (a.albums.length === 1 ? ' album' : ' albums'), ring: 'none', bg: 'transparent',
      click: () => this.go({ t: 'artist', id: a.name }), dbl: () => this.go({ t: 'artist', id: a.name }), ctx: e => this.openMenu(e, 'artist', a.name), dragS: e => this.dragStart(e, [a.name], 'artist'), dragE: () => this.dragEnd() }; },
    favVm() {
      const s = this.state, D = this.D, tab = s.favTab || 'overview', fmt = x => Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0');
      const T = s.favs.map(id => D.byId[id]).filter(Boolean), A = s.favAlb.map(id => D.albumById[id]).filter(Boolean), R = s.favArt.map(n => this.artistBy[n]).filter(Boolean);
      const total = T.length + A.length + R.length, sec = T.reduce((n, t) => n + t.dur, 0), tIds = s.favs.slice().reverse();
      const tabs = [['overview', 'Overview', ''], ['tracks', 'Tracks', T.length], ['albums', 'Albums', A.length], ['artists', 'Artists', R.length]].map(([k, l, n]) => ({ k, l, n: String(n), sel: tab === k ? 'true' : 'false', tab: tab === k ? 0 : -1, c: tab === k ? 'var(--t1)' : 'var(--t2)', w: tab === k ? 600 : 400, bar: tab === k ? 'var(--acc)' : 'transparent', click: () => this.setState({ favTab: k }, () => this.saveSession()) }));
      const tabKey = e => { const K = ['overview', 'tracks', 'albums', 'artists'], i = K.indexOf(tab); const j = e.key === 'ArrowRight' ? (i + 1) % 4 : e.key === 'ArrowLeft' ? (i + 3) % 4 : null; if (j == null) return; e.preventDefault(); this.setState({ favTab: K[j] }, () => { const el = this.rootRef.current && this.rootRef.current.querySelector('[data-favtab="' + K[j] + '"]'); if (el) el.focus(); }); };
      const art = x => x.type === 'track' ? (D.byId[x.id] && D.byId[x.id].al.art) : x.type === 'album' ? (D.albumById[x.id] && D.albumById[x.id].art) : (this.artistBy[x.id] && D.albumById[this.artistBy[x.id].albums[0]].art);
      const recent = s.favLog.slice().reverse().filter(x => x.type === 'track' ? s.favs.includes(x.id) : x.type === 'album' ? s.favAlb.includes(x.id) : s.favArt.includes(x.id)).slice(0, 6).map(x => {
        if (x.type === 'track') { const t = D.byId[x.id]; return { title: t.title, line: 'Track · ' + t.artist, art: t.al.art, rad: '4px', open: () => this.playList(tIds, tIds.indexOf(t.id), 'Favorites'), openTip: 'Double-click to play', ctx: e => this.openMenu(e, 'track', t.id) }; }
        if (x.type === 'album') { const a = D.albumById[x.id]; return { title: a.title, line: 'Album · ' + a.artist, art: a.art, rad: '4px', open: () => this.go({ t: 'album', id: a.id }), openTip: 'Open album', ctx: e => this.openMenu(e, 'album', a.id) }; }
        const r = this.artistBy[x.id]; return { title: r.name, line: 'Artist · ' + r.albums.length + (r.albums.length === 1 ? ' album' : ' albums'), art: art(x), rad: '20px', open: () => this.go({ t: 'artist', id: r.name }), openTip: 'Open artist', ctx: e => this.openMenu(e, 'artist', r.name) };
      });
      const most = T.slice().sort((a, b) => b.plays - a.plays).slice(0, 5).map((t, i) => ({ rank: i + 1, title: t.title, artist: t.artist, art: t.al.art, plays: t.plays + (t.plays === 1 ? ' play' : ' plays'), dur: fmt(t.dur), play: () => this.playList(tIds, tIds.indexOf(t.id), 'Favorites'), ctx: e => this.openMenu(e, 'track', t.id), toggle: e => { e.stopPropagation(); this.toggleFav('track', t.id); } }));
      const albCards = A.slice().reverse().slice(0, 8).map(a => this.albumCard(a, { noPrev: true, ns: 'fo' }));
      const artCards = R.slice().reverse().slice(0, 6).map(r => ({ name: r.name, hasImg: !!r.img, noImg: !r.img, img: r.img || '', mono: r.mono || r.name[0], line: r.albums.length + (r.albums.length === 1 ? ' album' : ' albums') + ' · ' + r.tracks + ' tracks', open: () => this.go({ t: 'artist', id: r.name }), ctx: e => this.openMenu(e, 'artist', r.name) }));
      const E = { tracks: ['No favourite tracks yet', 'Click the heart in the playback bar, or choose Add to Favorites on any track.', 'Go to All Music', () => this.go({ t: 'all' })], albums: ['No favourite albums yet', 'Choose Add album to Favorites on an album card or album page. It does not favourite every track on the album.', 'Browse albums', () => this.go({ t: 'albums' })], artists: ['No favourite artists yet', 'Choose Add artist to Favorites on an artist page. Their albums and tracks stay as they are.', 'Browse artists', () => this.go({ t: 'artists' })] };
      const allEmpty = !total, ov = tab === 'overview', tabEmpty = !ov && !{ tracks: T.length, albums: A.length, artists: R.length }[tab], e = E[tab] || E.tracks;
      const meta = total ? T.length + ' tracks · ' + A.length + ' albums · ' + R.length + ' artists' + (T.length ? ' · ' + Math.round(sec / 60) + ' min of tracks' : '') : 'Nothing here yet';
      return { meta, tabs, tabKey, isOverview: ov && !allEmpty, allEmpty: ov && allEmpty, tabEmpty, emptyTitle: e[0], emptySub: e[1], emptyAct: e[2], emptyGo: e[3], browseAll: () => this.go({ t: 'all' }), browseAlbums: () => this.go({ t: 'albums' }),
        canPlay: T.length > 0, noPlay: !T.length, playAll: () => T.length && this.playList(tIds, 0, 'Favorites'), shuffle: () => T.length && this.playList(this.shuf(tIds), 0, 'Favorites'), addQ: () => T.length && this.addQ(tIds), showActs: !allEmpty,
        recent, hasRecent: recent.length > 0, most, hasMost: most.length > 0, mostSub: 'all-time plays from your library', seeTracks: () => this.setState({ favTab: 'tracks' }), seeAlbums: () => this.setState({ favTab: 'albums' }), seeArtists: () => this.setState({ favTab: 'artists' }),
        albCards, hasAlb: albCards.length > 0, noAlb: !albCards.length, albSub: A.length + (A.length === 1 ? ' album' : ' albums'), artCards, hasArt: artCards.length > 0, noArt: !artCards.length, artSub: R.length + (R.length === 1 ? ' artist' : ' artists'), trkSub: T.length + (T.length === 1 ? ' track' : ' tracks') };
    },
    settings() {
      const s = this.state, dark = s.theme === 'dark';
      return { sig: this.sigVm(),
        theme: this.seg([['light', 'Light'], ['dark', 'Dark'], ['system', 'System']], s.theme, k => { this._vk = null; this.setState({ theme: k === 'system' ? 'light' : k }); }),
        motion: this.seg([['system', 'System'], ['reduce', 'Reduced'], ['full', 'Full']], s.motion || 'system', k => this.setState({ motion: k }, () => this.savePrefs({ motion: k }))),
        density: this.seg([['compact', 'Compact'], ['balanced', 'Balanced'], ['comfortable', 'Comfortable']], s.density || 'balanced', k => this.setState({ density: k }, () => this.savePrefs({ density: k }))),
        rg: this.seg([['off', 'Off'], ['track', 'Track'], ['album', 'Album']], s.rg, k => this.setState({ rg: k })),
        swatches: Object.keys(this.ACC).map(k => ({ label: k[0].toUpperCase() + k.slice(1), color: this.ACC[k][dark ? 1 : 0], ring: s.accent === k ? '0 0 0 2px var(--panel), 0 0 0 4px ' + this.ACC[k][dark ? 1 : 0] : '0 0 0 1px var(--border2)', weight: s.accent === k ? 600 : 400, click: () => { this._vk = null; this.setState({ accent: k }); } })),
        band: this.tog(s.band, () => this.setState({ band: !s.band })), timeline: this.seg([['line', 'Progress bar'], ['wave', 'Waveform']], s.timeline, k => this.setState({ timeline: k })), gapless: this.tog(s.gapless, () => this.setState({ gapless: !s.gapless })), excl: this.tog(s.excl, () => this.setState({ excl: !s.excl })),
        sources: this.SRC.map(x => { const off = s.appState === 'offline' && x.id === 'archive'; return { name: x.name, path: x.path, kind: x.kind, status: off ? 'Offline · metadata kept' : 'Available · ' + this.fold[x.id].n.toLocaleString() + ' tracks', dot: off ? 'transparent' : 'var(--ok)', dotB: off ? '1.5px solid var(--t3)' : 'none', rescan: () => this.toastMsg('Rescanning ' + x.name), remove: () => this.setState({ confirm: { src: x.id } }), adv: () => this.setState({ srcAdv: { id: x.id, adding: false, addVal: '', rescan: false, watch: !off, interval: 'daily', art: 'embedded', tag: 'id3', offline: 'dim', excl: ['D:\\Music\\_Podcasts'], pats: ['*.tmp', 'Thumbs.db'], names: ['cover.jpg', 'folder.jpg', 'front.png'] } }) }; }),
        keys: [['Search / commands', 'Ctrl K'], ['Play / pause', 'Space'], ['Play selected', 'Enter'], ['Previous / next track', 'Ctrl ← / Ctrl →'], ['Show playing track', 'Ctrl L'], ['All Music', 'Ctrl Shift L'], ['New playlist', 'Ctrl N'], ['Add music source', 'Ctrl O'], ['Filter current view', 'Ctrl F'], ['Back / forward', 'Alt ← / Alt →'], ['Close overlay', 'Esc'], ['Move between panes', 'F6 / Shift F6'], ['Context menu for selection', 'Shift F10'], ['Reorder in Up next or a playlist', 'Ctrl ↑ / Ctrl ↓'], ['Remove from Up next', 'Delete'], ['Resize focused column', 'Shift ← / →'], ['Move focused column', 'Ctrl Shift ← / →']].map(([a, b]) => ({ a, b }))
      };
    },
    // The supplied library has no file-level data, so there are no duplicate files to report.
    dups() { return []; },

    queue() {
      const s = this.state, D = this.D, sig = s.upNext.join(','), multi = s.qMulti && s.qMulti.sig === sig ? s.qMulti.idx : [];
      const qr = (id, kind, i) => {
        const t = D.byId[id], ok = this.playable(id), k = kind + ':' + i, rem = kind === 'up' || kind === 'from';
        const sel = rem && ((!!s.qSel && s.qSel.kind === kind && s.qSel.i === i && s.qSel.id === id && !multi.length) || (kind === 'up' && multi.includes(i)));
        const hov = rem && s.hovQ === k && !s.drag, act = hov || (sel && !multi.length && rem);
        const cz = this.trackCause(t), qf = s.qFocus, foc = !!qf && qf.kind === kind && qf.i === i, first = !qf && kind === 'now';
        const pick = e => {
          const anc = s.qSel && s.qSel.kind === 'up' ? s.qSel.i : null; let set = multi.length ? multi.slice() : anc != null ? [anc] : [];
          if (e.shiftKey && anc != null) { set = []; for (let j = Math.min(anc, i); j <= Math.max(anc, i); j++) set.push(j); return this.setState({ qMulti: set.length > 1 ? { sig, idx: set } : null }); }
          set = set.includes(i) ? set.filter(j => j !== i) : set.concat(i); this.setState({ qMulti: set.length > 1 ? { sig, idx: set } : null, qSel: { kind: 'up', i, id } });
        };
        return { key: k, qkey: k, tab: foc || first ? 0 : -1, aria: t.title + ' by ' + t.artist + (kind === 'up' ? ', Up next position ' + (i + 1) + ' of ' + s.upNext.length : kind === 'from' ? ', from ' + (s.ctx ? s.ctx.name : '') + ', position ' + (i + 1) : kind === 'now' ? (s.playing ? ', now playing' : ', paused') : '') + (sel ? ', selected' : '') + (cz ? ', ' + cz.note : ''),
          focusIn: () => { const f = this.state.qFocus; if (!f || f.kind !== kind || f.i !== i) this.setState({ qFocus: { kind, i } }); },
          warnTip: cz ? cz.tip : '', title: t.title, titleC: ok ? 'var(--t1)' : 'var(--t2)', artist: cz ? cz.note : t.artist, artistC: cz ? 'var(--warn)' : 'var(--t2)', album: t.album, art: t.al.art, dur: this.fmtT(t.dur), warn: !ok,
          tip: t.title + ' — ' + t.artist + ' · ' + t.album,
          ring: [foc ? 'inset 0 0 0 2px var(--acc)' : '', kind === 'up' && s.dropT === 'up:' + i ? 'inset 0 2px 0 var(--acc)' : ''].filter(Boolean).join(',') || 'none',
          bg: sel ? 'var(--accbg)' : 'transparent', hovBg: sel ? 'var(--accbg)' : 'var(--hover)', gripOp: kind === 'up' && hov ? 1 : 0,
          showX: act, noX: !act, enter: () => rem && this.state.hovQ !== k && this.setState({ hovQ: k }), leave: () => rem && this.state.hovQ === k && this.setState({ hovQ: null }),
          click: e => { if (!rem) return; if (kind === 'up' && (e.ctrlKey || e.metaKey || e.shiftKey)) return pick(e); this.setState({ qSel: { kind, i, id }, qMulti: null }); },
          remove: e => { e.stopPropagation(); this.removeQ(kind, i, id); }, more: e => { e.stopPropagation(); if (e.detail === 0) return this.menuAt(e.currentTarget, 'qrow', id, { kind, i }); this.openMenu(e, 'qrow', id, { kind, i }); },
          dbl: () => this.qPlay({ kind, i, id }),
          ctx: e => this.openMenu(e, 'qrow', id, { kind, i }), dragS: e => this.dragStart(e, [id], 'tracks', rem ? { kind, i, id } : null), dragE: () => this.dragEnd(),
          over: kind === 'up' ? this.qOver('up:' + i) : kind === 'from' ? this.qBlock() : (e => {}), drop: kind === 'up' ? this.dropTo('uprow', i) : (e => {}) };
      };
      const from = s.ctx ? s.ctx.ids.slice(s.ctx.i + 1) : [], t = s.cur && D.byId[s.cur];
      const all = s.upNext.map((id, i) => [id, i]), okUp = all.filter(([id]) => this.playable(id)), bad = all.filter(([id]) => !this.playable(id));
      const upcoming = okUp.length + from.length, secs = okUp.reduce((n, [id]) => n + D.byId[id].dur, 0) + from.reduce((n, id) => n + (D.byId[id].dur || 0), 0);
      const TABS = [['queue', 'Queue'], ['info', 'Info'], ['lyrics', 'Lyrics']], TICON = { queue: '#i-queue', info: '#i-info', lyrics: '#i-lyrics' };
      const setTab = (k, focus) => this.setState({ queueTab: k }, () => { this.savePrefs({ queueTab: k }); if (focus) { const el = this.qRef.current && this.qRef.current.querySelector('[data-qtab="' + k + '"]'); if (el) el.focus(); } });
      const tabs = TABS.map(([k, l]) => { const on = s.queueTab === k; return { k, label: l, icon: TICON[k], ic: on ? 'var(--acc)' : 'var(--t3)', count: k === 'queue' && upcoming ? String(upcoming) : '', hasCount: k === 'queue' && upcoming > 0, sel: on ? 'true' : 'false', tab: on ? 0 : -1, color: on ? 'var(--t1)' : 'var(--t2)', weight: on ? 600 : 500, bg: on ? 'var(--panel)' : 'transparent', hov: on ? 'var(--panel)' : 'var(--hover2)', shadow: on ? '0 0 0 1px var(--border2), 0 1px 2px rgba(0,0,0,.06)' : 'none', click: () => setTab(k) }; });
      const tabKey = e => { const i = TABS.findIndex(x => x[0] === this.state.queueTab); const j = e.key === 'ArrowRight' ? (i + 1) % 3 : e.key === 'ArrowLeft' ? (i + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : null; if (j == null) return; e.preventDefault(); e.stopPropagation(); setTab(TABS[j][0], true); };
      // Info: playing track by default; a single selected track that differs can be inspected without touching playback.
      const selId = s.sel.length === 1 && D.byId[s.sel[0]] ? s.sel[0] : null, canSel = !!selId && selId !== s.cur, useSel = canSel && (s.infoSrc === 'sel' || !t), it = useSel ? D.byId[selId] : t;
      const path = x => this.SRC.find(y => y.id === x.al.src).path + '\\' + x.al.genreDir + '\\' + x.al.artist + '\\' + x.al.year + ' - ' + x.al.title + '\\' + x.file;
      const TIP = { 'Sample rate': 'Samples per second stored in the file. 44.1 kHz is the CD standard.', 'Bit depth': 'Bits per sample stored in the file. 16-bit is the CD standard.', 'Bitrate': 'Average data rate of the encoded file. For lossless files it varies with the music.', 'Device mode': 'Exclusive mode sends audio straight to the DAC, bypassing the Windows mixer.', 'Sent to device': 'The format XC-MP sends to the output device, after any processing.' };
      const closedSet = s.infoClosed || ['Output'], copied = s.pathCopied && Date.now() - s.pathCopied < 2000;
      const G = (h, rows, summary, status) => { const closed = closedSet.includes(h); return { h, closed, open: !closed, rot: closed ? '0deg' : '90deg', summary: closed ? (summary || '') : '', hasSummary: closed && !!summary, status: status || '', hasStatus: !!status, expanded: closed ? 'false' : 'true', toggle: () => { const cur = this.state.infoClosed || ['Output'], nx = cur.includes(h) ? cur.filter(x => x !== h) : cur.concat(h); this.setState({ infoClosed: nx }); this.savePrefs({ infoClosed: nx }); },
        rows: rows.filter(r => r[1] != null && r[1] !== '').map(([k, v, st]) => { const isPath = k === 'Path'; return { k, v: String(v), state: st || '', vc: st === 'Unknown' ? 'var(--t3)' : 'var(--t1)', vs: st === 'Unknown' ? 'italic' : 'normal', sc: st === 'Simulated' ? 'var(--warn)' : 'var(--t3)', hasTip: !!TIP[k], tip: TIP[k] || '', copy: isPath, copyIcon: isPath && copied ? '#i-check' : '#i-dup', copyTip: isPath && copied ? 'Path copied' : 'Copy path', copyC: isPath && copied ? 'var(--ok)' : 'var(--t2)', doCopy: e => { e.stopPropagation(); try { navigator.clipboard && navigator.clipboard.writeText(String(v)); } catch (er) {} this.setState({ pathCopied: Date.now() }); this.toastMsg('Path copied to clipboard'); setTimeout(() => this.forceUpdate(), 2100); } }; }) }; };
      const TK = this.tech();
      const infoGroups = it ? [G('Track', [['Title', it.title], ['Artist', it.artist], ['Album', it.album], ['Track', it.no + ' of ' + it.al.tracks.length], ['Disc', it.al.discs > 1 ? it.disc + ' of ' + it.al.discs : ''], ['Duration', this.fmtT(it.dur)], ['Year', it.year], ['Genre', it.genre], ['Label', it.al.label], ['Released', it.al.date]], it.no + ' of ' + it.al.tracks.length + ' · ' + it.year + (it.genre ? ' · ' + it.genre : '')),
        G('Source audio', it.kbps ? [['Format', it.al.fmtLabel], ['Sample rate', it.rateS], ['Bit depth', it.bitsS], ['Bitrate', it.kbps.toLocaleString() + ' kbps']] : [['Format', 'Not in library metadata', 'Unknown'], ['Audio file', 'None linked', 'Unknown']], it.kbps ? it.al.fmtLabel + ' · ' + it.kbps.toLocaleString() + ' kbps' : 'Unknown'),
        G('File', [['Path', path(it), 'Simulated'], ['MusicBrainz recording', it.mbid]], 'No audio file linked')].concat(!useSel && t ? [G('Output', TK.rows.map(r => [r.k, r.v, 'Simulated']), 'Simulated', '')] : []) : [];
      this._infoIsSel = useSel;
      const infoSeg = [['now', 'Now playing'], ['sel', 'Selected']].map(([k, l]) => { const on = (useSel ? 'sel' : 'now') === k; return { label: l, bg: on ? 'var(--panel)' : 'transparent', color: on ? 'var(--t1)' : 'var(--t2)', weight: on ? 600 : 500, shadow: on ? '0 0 0 1px var(--border2)' : 'none', pressed: on ? 'true' : 'false', click: () => this.setState({ infoSrc: k }) }; });
      const lyr = t && t.lyrics ? t.lyrics.map((l, i) => { const nx = t.lyrics[i + 1], on = s.pos >= l[0] && (!nx || s.pos < nx[0]), past = !on && s.pos >= l[0]; return { text: l[1] || ' ', on: on ? '1' : '0', color: on ? 'var(--t1)' : past ? 'var(--t3)' : 'var(--t2)', weight: on ? 600 : 400, size: on ? 15 : 14, gap: l[1] ? 0 : 10 }; }) : [];
      const lyrI = lyr.findIndex(l => l.on === '1');
      if (lyrI !== this._lyrI) { this._lyrI = lyrI; if (lyrI >= 0) requestAnimationFrame(() => { const c = this._lyrEl; if (!c || Date.now() - (this._lyrUser || 0) < 4000) return; const el = c.querySelector('[data-lyr-on="1"]'); if (el) c.scrollTo({ top: Math.max(0, el.offsetTop - c.clientHeight * 0.38), behavior: this.scrollBehavior() }); }); }
      if (!this._lyrRef) this._lyrRef = el => { this._lyrEl = el; };
      const multiN = multi.length, upB = s.upNext.slice();
      const removeMulti = () => { const set = new Set(multi), up = s.upNext.filter((_, j) => !set.has(j)); this.setState({ upNext: up, qMulti: null, qSel: null }); this.toastMsg('Removed ' + multiN + ' tracks from Up next', () => this.setState({ upNext: upB })); };
      const topMulti = () => { const set = new Set(multi), up = multi.slice().sort((x, y) => x - y).map(j => s.upNext[j]).concat(s.upNext.filter((_, j) => !set.has(j))); this.setState({ upNext: up, qMulti: null, qSel: null }); this.say('Moved ' + multiN + ' tracks to the top of Up next'); };
      return {
        key: e => this.qKey(e), rowH: s.density === 'compact' ? 40 : s.density === 'comfortable' ? 48 : 44, tabs, tabKey, isQ: s.queueTab === 'queue', isInfo: s.queueTab === 'info', isLyr: s.queueTab === 'lyrics', has: !!t, none: !t,
        now: t ? { ...qr(s.cur, 'now', 0), sub: t.artist + ' · ' + t.album, state: s.playing ? 'Playing' : 'Paused', eqD: s.playing ? 'flex' : 'none', pauseD: s.playing ? 'none' : 'block', stateC: s.playing ? 'var(--acc)' : 'var(--t2)', pct: t.dur ? Math.min(100, Math.round(s.pos / t.dur * 1000) / 10) : 0, time: this.fmtT(Math.floor(s.pos)) + ' / ' + this.fmtT(t.dur), shadow: s.qFocus && s.qFocus.kind === 'now' ? 'inset 0 0 0 2px var(--acc)' : 'none' } : null,
        up: okUp.map(([id, i]) => qr(id, 'up', i)), upN: okUp.length, upEmpty: !okUp.length, hasUp: okUp.length > 0, upCaption: 'Added by you · plays before ' + (s.ctx ? 'the rest of ' + s.ctx.name : 'anything else'),
        hasMulti: multiN > 1, multiLabel: multiN + ' selected', removeMulti, topMulti, clearMulti: () => this.setState({ qMulti: null }),
        hasSkip: bad.length > 0, skipN: bad.length, skipMany: bad.length > 1,
        skip: bad.map(([id, i]) => { const tr = D.byId[id], cz = this.trackCause(tr); return { key: 'sk:' + i, title: tr.title, artist: tr.artist, art: tr.al.art, cause: cz ? cz.note.replace(' · skipped', '') : 'Unavailable', fixLabel: cz && cz.kind !== 'missing' ? 'Reconnect…' : 'Locate…', warnTip: cz ? cz.tip : '', aria: tr.title + ', skipped: ' + (cz ? cz.note : 'unavailable'), retry: () => this.fixTrack(tr), remove: () => this.removeQ('up', i, id), more: e => { e.stopPropagation(); if (e.detail === 0) return this.menuAt(e.currentTarget, 'qskip', id, { i }); this.openMenu(e, 'qskip', id, { i }); } }; }),
        locateAll: () => this.toastMsg('Choose a folder to search — XC-MP matches the ' + bad.length + ' missing files by name and duration'), removeSkipped: () => { const set = new Set(bad.map(x => x[1])); this.setState({ upNext: s.upNext.filter((_, j) => !set.has(j)) }); this.toastMsg('Removed ' + bad.length + ' unavailable tracks from Up next', () => this.setState({ upNext: upB })); },
        from: from.slice(0, 60).map((id, i) => qr(id, 'from', i)), fromN: from.length, hasFrom: from.length > 0, fromLabel: s.ctx ? s.ctx.name : '', fromTip: 'The rest of what you started playing. Removing tracks here doesn’t change the album or playlist, and playing something else replaces this list but keeps Up next.',
        hist: s.sHist.slice().reverse().map((id, i) => qr(id, 'hist', i)), histN: s.sHist.length, histOpen: s.histOpen, histChev: s.histOpen ? '90deg' : '0deg', toggleHist: () => this.setState({ histOpen: !s.histOpen }), histExp: s.histOpen ? 'true' : 'false',
        more: e => this.openMenu(e, 'qfoot', null), clearUp: () => { this.setState({ upNext: [], qMulti: null }); this.toastMsg('Cleared Up next', () => this.setState({ upNext: upB })); }, save: () => this.toastMsg('Saved queue as playlist “Queue · 24 Oct”'),
        noSave: upcoming === 0, summary: upcoming ? upcoming + (upcoming === 1 ? ' track · ' : ' tracks · ') + this.mins(secs) : 'Queue is empty', canSave: upcoming > 0,
        info: infoGroups, hasInfo: !!it, noInfo: !it, infoTitle: it ? it.title : '', infoArtist: it ? it.artist + ' · ' + it.album : '', infoArt: it ? it.al.art : '', infoIsSel: !!useSel, infoBadge: useSel ? 'Selected track' : 'Now playing', infoBadgeC: useSel ? 'var(--t2)' : 'var(--acc)', infoSwitch: canSel && !!t, infoSeg,
        infoNote: useSel ? 'Output details appear for the playing track only.' : '', hasInfoNote: useSel,
        lyr, hasLyr: lyr.length > 0, noLyr: !!t && !lyr.length, lyrRef: this._lyrRef, lyrWheel: () => { this._lyrUser = Date.now(); }, lyrTitle: t ? t.title : '',
        endH: s.drag && s.drag.kind === 'tracks' ? 14 : 0, endLine: s.dropT === 'up:end' ? 'var(--acc)' : 'transparent', endOver: this.qOver('up:end'), endDrop: this.dropTo('upend'),
        close: () => this.setQ(false), over: this.over('queue', ['tracks']), drop: this.dropTo('queue'), border: s.dropT === 'queue' ? 'var(--acc)' : 'var(--border)'
      };
    },

    bar() {
      const s = this.state, D = this.D, t = s.cur && D.byId[s.cur];
      const dev = D.devices[s.dev], G = this.sig();
      return {
        has: !!t, none: !t, title: t ? t.title : 'Nothing playing', artist: t ? t.artist : '', art: t ? t.al.art : 'var(--raised)', fmt: t ? t.al.fmtLabel : '',
        fav: !!t && s.favs.includes(t.id), favIcon: t && s.favs.includes(t.id) ? '#i-heartf' : '#i-heart', favColor: t && s.favs.includes(t.id) ? 'var(--fav)' : 'var(--t2)',
        favTip: t && s.favs.includes(t.id) ? 'Remove from favorites' : 'Add to favorites', toggleFav: () => t && this.toggleFav('track', t.id, true),
        playIcon: s.playing ? '#i-pause' : '#i-play', isPlaying: !!s.playing && !!t, isPaused: !s.playing || !t, playLabel: !t ? 'Nothing to play' : s.playing ? 'Pause (Space)' : 'Play (Space)', ctlOp: t ? 1 : 0.4, playState: !t ? 'stopped' : s.playing ? 'playing' : 'paused',
        shufC: s.shuffle ? 'var(--acc)' : 'var(--t2)', shufDot: s.shuffle ? 1 : 0, repC: s.repeat !== 'off' ? 'var(--acc)' : 'var(--t2)', repDot: s.repeat !== 'off' ? 1 : 0, repOne: s.repeat === 'one', repLabel: 'Repeat: ' + s.repeat,
        elapsed: t ? this.fmtT(s.pos) : '0:00', remain: t ? '−' + this.fmtT(t.dur - s.pos) : '0:00',
        devName: dev, devState: G.label, devDot: G.color,
        vol: Math.round((s.muted ? 0 : s.vol) * 100), volIcon: s.muted || s.vol === 0 ? '#i-mute' : '#i-vol', volText: (s.muted ? 'Muted' : Math.round(s.vol * 100) + '%') + (G.hwVol ? ', device volume' : ', app volume'), volTip: G.hwVol ? 'Volume · controls the device’s hardware volume (signal unchanged)' : 'Volume · app gain (digital — changes the signal below 100%)',
        volKey: e => { const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.2, PageDown: -0.2 }[e.key]; if (d == null && e.key !== 'Home' && e.key !== 'End') return; e.preventDefault(); e.stopPropagation(); const v = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : Math.max(0, Math.min(1, this.state.vol + d)); this.setState({ vol: Math.round(v * 100) / 100, muted: false }); },
        qOn: this.qOpen() ? 'true' : 'false', mutedS: s.muted ? 'true' : 'false', qBg: this.qOpen() ? 'var(--accbg)' : 'transparent', qC: this.qOpen() ? 'var(--acc)' : 'var(--t2)',
        ...this.barX(t), goArtist: e => { e.stopPropagation(); t && this.go({ t: 'artist', id: t.al.artist }); },
        toggle: () => this.toggle(), next: () => this.next(true), prev: () => this.prev(), shuffle: () => this.toggleShuffle(), repeat: () => this.setState({ repeat: { off: 'all', all: 'one', one: 'off' }[s.repeat] }),
        seek: e => { if (!t) return; const r = e.currentTarget.getBoundingClientRect(); this.setState({ pos: Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * t.dur) }); },
        ...(() => {
          const L = this.L || {}, W = L.W || 1440, compact = s => s.replace(/-bit \/ /, '/').replace(/ kHz.*$/, '');
          const outShort = G.t && /^\d+-bit \/ [\d.]+ kHz$/.test(G.out) ? compact(G.out) : '';
          const vol = Math.round(s.vol * 100), setVol = v => this.setState({ vol: Math.round(Math.max(0, Math.min(1, v)) * 100) / 100, muted: false });
          return {
            goNow: () => this.revealNow(),
            nowTip: t ? 'Show “' + t.title + '” in the library (Ctrl L)' : '', srcChip: t ? (t.al.fmt || 'SIM') : '', hasSrc: !!t && W >= 1180, srcTip: t ? 'Source file: ' + G.src : '',
            shufLabel: s.shuffle ? 'Shuffle: on' : 'Shuffle: off', repPressed: s.repeat !== 'off' ? 'true' : 'false', repLabel: { off: 'Repeat: off', all: 'Repeat: all', one: 'Repeat: this track' }[s.repeat] + ' (click to change)', repBadge: s.repeat === 'one' ? '1' : s.repeat === 'all' ? 'all' : '', hasRepBadge: s.repeat !== 'off',
            remain: t ? (s.timeMode === 'total' ? this.fmtT(t.dur) : '−' + this.fmtT(Math.max(0, t.dur - s.pos))) : '0:00', timeTip: s.timeMode === 'total' ? 'Showing track length · click for time remaining' : 'Showing time remaining · click for track length', toggleTime: () => this.setState({ timeMode: s.timeMode === 'total' ? 'remain' : 'total' }),
            devLine2: G.t ? G.label + (outShort ? ' · ' + outShort : '') : 'Ready', devWide: W >= 1280, devNarrow: W < 1280,
            volShow: vol, volFill: s.muted ? 'var(--t3)' : 'var(--t1)', volFillW: s.muted ? 0 : vol, volGhost: s.muted ? vol : 0, muteC: s.muted ? 'var(--warn)' : 'var(--t2)', muteLabel: s.muted ? 'Unmute' : 'Mute',
            volW: W < 1100 ? 64 : 96, narrow: W < 1100, wideBar: W >= 1100, barCols: W < 1100 ? 'minmax(140px,180px) auto minmax(220px,1fr) auto' : W < 1280 ? 'minmax(150px,220px) auto minmax(260px,1fr) auto' : 'minmax(160px,260px) auto minmax(280px,1fr) auto', barGap: W < 1100 ? 12 : 20, tGap: W < 1100 ? 4 : 6, volTipOn: !!s.volHov, volTipT: s.muted ? 'Muted · ' + vol + '%' : vol + '%', volTipX: s.muted ? 50 : vol, volThumbOp: s.volHov ? 1 : 0,
            volEnter: () => !this.state.volHov && this.setState({ volHov: true }), volLeave: () => !this._volDrag && this.state.volHov && this.setState({ volHov: false }),
            volWheel: e => { setVol(this.state.vol + (e.deltaY < 0 ? 0.05 : -0.05)); },
            volDown: e => { const el = e.currentTarget; this._volDrag = true; const set = ev => { const r = el.getBoundingClientRect(); setVol((ev.clientX - r.left - 6) / (r.width - 12)); }; set(e); this.setState({ volHov: true }); const mv = ev => set(ev), up = () => { this._volDrag = false; this.setState({ volHov: false }); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }
          };
        })(),
        mute: () => this.setState({ muted: !s.muted }), openAudio: () => this.setState({ pop: s.pop === 'audio' ? null : 'audio', notif: false, menu: null }), toggleQueue: () => this.setQ(!this.qOpen())
      };
    },
    audio() {
      const s = this.state, D = this.D, G = this.sig();
      return {
        sig: this.sigVm(),
        devs: D.devices.map((d, i) => { const on = s.dev === i, cap = this.CAPS[i], lost = on && !!s.devLost; return { name: d + (lost ? ' · disconnected' : ''), sub: lost ? 'Not connected. Reconnect it, or pick another output below.' : cap.label, active: on && G.t ? 'Active now: ' + G.out + ' · ' + G.mode : '', hasActive: on && !!G.t, note: on ? G.modeNote : '', hasNote: on && !!G.modeNote, on, dot: on ? 'var(--acc)' : 'transparent', ring: on ? '0 0 0 1.5px var(--acc)' : '0 0 0 1.5px var(--border2)', click: () => this.setState({ dev: i, excl: cap.excl ? s.excl : false, devLost: s.devLost && i === s.dev }, () => { if (s.devLost && i !== s.dev) this.toastMsg('Output switched to ' + d + '. Press Play to continue.'); }) }; }),
        excl: this.tog(s.excl && this.CAPS[s.dev].excl, () => this.CAPS[s.dev].excl && this.setState({ excl: !s.excl })), exclDis: !this.CAPS[s.dev].excl,
        sr: this.seg([['match', 'Match source'], ['fixed', 'Fixed 96 kHz'], ['max', 'Device max']], s.srMode, k => this.setState({ srMode: k })),
        rg: this.seg([['off', 'Off'], ['track', 'Track'], ['album', 'Album']], s.rg, k => this.setState({ rg: k })),
        eq: this.tog(s.eq, () => this.setState({ eq: !s.eq })),
        volMode: this.seg([['hw', 'Device (hardware)'], ['app', 'App (digital)']], s.volMode, k => this.setState({ volMode: k })), volDis: !this.CAPS[s.dev].hw, volNote: !this.CAPS[s.dev].hw ? 'This device has no hardware volume; the app applies digital gain.' : s.volMode === 'hw' ? 'The volume slider changes the device’s own volume. Samples are untouched.' : 'The volume slider scales samples in the app. Below 100% the signal is modified.',
        fix: this.seg([['live', 'Engine report'], ['unverified', 'No report'], ['fallback', 'Device busy']], s.sigFix, k => this.setState({ sigFix: k }))
      };
    },
    menu() {
      const s = this.state, m = s.menu, D = this.D; if (!m) return { open: false };
      const it = (label, act, o) => Object.assign({ sep: false, item: true, label, act: () => { this.setState({ menu: null }); act && act(); }, sc: '', v2: false, hasSub: false, color: 'var(--t1)', bg: 'transparent', check: false, hasCheck: false, disabled: false, hover: () => this.state.menu && this.state.menu.sub && this.setState({ menu: { ...this.state.menu, sub: null } }) }, o || {});
      const sep = () => ({ sep: true, item: false });
      const sub = (label, items) => it(label, null, { hasSub: true, act: () => {}, hover: e => { const r = e.currentTarget.getBoundingClientRect(), ar = this.appRef.current.getBoundingClientRect(); this.setState({ menu: { ...this.state.menu, sub: { items, y: (r.top - ar.top) / this.L.scale - 4 } } }); } });
      const plSub = ids => D.playlists.map(p => it(this.plName(p.id), () => { p.tracks = p.tracks.concat(ids); this.toastMsg('Added to ' + this.plName(p.id)); })).concat([sep(), it('New playlist…', () => this.toastMsg('New playlist with ' + ids.length + ' tracks'))]);
      let items = [], w = 232, title = '';
      if (m.type === 'track' || m.type === 'qrow') {
        const t = D.byId[m.id], ids = m.type === 'track' && s.sel.length > 1 && s.sel.includes(m.id) ? s.sel.slice() : [m.id], cz = this.trackCause(t);
        title = ids.length > 1 ? ids.length + ' tracks selected' : '“' + t.title + '”';
        const ctxIds = m.type === 'track' && ids.length === 1 && this.lastIds && this.lastIds.includes(t.id) ? this.lastIds : ids;
        items = [it(ids.length > 1 ? 'Play ' + ids.length + ' tracks' : 'Play', () => this.playList(ctxIds, ctxIds.indexOf(ids[0]), ids.length > 1 ? 'Selection' : this.lastName || t.album), { sc: 'Enter', disabled: ids.length === 1 && !!cz }), it('Play next', () => this.playNext(ids)), it('Add to queue', () => this.addQ(ids)), sub('Add to playlist', plSub(ids)), it(ids.every(id => s.favs.includes(id)) ? 'Remove from Favorites' : 'Add to Favorites', () => this.toggleFav('track', ids)), sep()];
        if (cz && ids.length === 1) items.push(it(cz.kind === 'missing' ? 'Locate file…' : 'Reconnect drive…', () => this.fixTrack(t)), sep());
        const info = () => this.setState({ sel: [t.id], anchor: t.id }, () => this.setQ(true, { queueTab: 'info', infoSrc: t.id === this.state.cur ? 'now' : 'sel' }));
        items = items.concat([it('Go to album', () => this.go({ t: 'album', id: t.albumId })), it('Go to artist', () => this.go({ t: 'artist', id: t.al.artist })), it('Track information', info, { disabled: ids.length > 1 }), sep(),
          it('Show in Sources', () => this.go({ t: 'folder', id: t.al.folder }), { sc: 'in XC-MP' }), it('Show in File Explorer', () => this.toastMsg('Opened the file’s folder in Windows File Explorer'), { sc: 'Windows' }), sep(),
          it('Edit tags…', () => this.openTags(ids), { v2: true, sc: 'Ctrl I' }), sep(), it(ids.length > 1 ? 'Remove ' + ids.length + ' from library…' : 'Remove from library…', () => this.setState({ confirm: { lib: ids.slice() } }), { color: 'var(--danger)', sc: 'Asks first' })]);
        if (m.key === 'playlist') items.push(sep(), it(ids.length > 1 ? 'Remove ' + ids.length + ' from playlist' : 'Remove from playlist', () => { const p = D.playlists.find(x => x.id === s.ws.id), before = p.tracks.slice(); p.tracks = p.tracks.filter(x => !ids.includes(x)); this.setState({ sel: [] }); this.toastMsg(ids.length > 1 ? ids.length + ' tracks removed from playlist' : 'Removed from playlist', () => { p.tracks = before; this.forceUpdate(); }); }, { color: 'var(--danger)', sc: 'Files untouched' }));
        if (m.type === 'qrow') { const up = m.kind === 'up'; title = '“' + t.title + '”'; items = [it('Play now', () => this.qPlay({ kind: m.kind, i: m.i, id: m.id }), { sc: 'Enter', disabled: m.kind === 'now' || !!cz }), it('Play next', () => this.playNext([m.id])), it(s.favs.includes(m.id) ? 'Remove from Favorites' : 'Add to Favorites', () => this.toggleFav('track', m.id)), sep(),
          it('Move up', () => this.qShift(m.i, -1), { sc: 'Ctrl ↑', disabled: !up || m.i === 0 }), it('Move down', () => this.qShift(m.i, 1), { sc: 'Ctrl ↓', disabled: !up || m.i >= s.upNext.length - 1 }), it('Move to top', () => this.qTop(m.i), { disabled: !up || m.i === 0 }),
          it('Remove from queue', () => this.removeQ(m.kind, m.i, m.id), { sc: 'Del', disabled: m.kind !== 'up' && m.kind !== 'from' }), sep(), it('Show in library', () => this.revealTrack(m.id), { sc: m.kind === 'now' ? 'Ctrl L' : '' }), it('Go to album', () => this.go({ t: 'album', id: t.albumId })), it('Go to artist', () => this.go({ t: 'artist', id: t.al.artist })), it('Track information', () => this.setQ(true, { queueTab: 'info', infoSrc: 'now' }), { disabled: m.kind !== 'now' })]; }
      } else if (m.type === 'album') {
        const a = D.albumById[m.id], pinned = s.pins.some(p => p.type === 'album' && p.id === a.id);
        items = [it('Play', () => this.playAlbum(a.id)), it('Shuffle', () => this.playAlbum(a.id, true)), it('Play next', () => this.playNext(a.tracks.slice())), it('Add to queue', () => this.addQ(a.tracks.slice())), sub('Add to playlist', plSub(a.tracks.slice())), it(s.favAlb.includes(a.id) ? 'Remove album from Favorites' : 'Add album to Favorites', () => this.toggleFav('album', a.id)), sep(),
          it(pinned ? 'Unpin' : 'Pin', () => this.setState({ pins: pinned ? s.pins.filter(p => !(p.type === 'album' && p.id === a.id)) : s.pins.concat({ type: 'album', id: a.id }) })), it('Go to artist', () => this.go({ t: 'artist', id: a.artist })), it('Show in Sources', () => this.go({ t: 'folder', id: a.folder }), { sc: 'in XC-MP' }), it('Open in Explorer', () => this.toastMsg('Opened the album folder in Windows File Explorer'), { sc: 'Windows' }), sep(), it('Edit tags…', () => this.openTagsAlbum(a.id), { v2: true })];
        title = '“' + a.title + '”';
      } else if (m.type === 'artist') {
        const ar = this.artistBy[m.id] || this.artists[0], ids = ar.albums.flatMap(id => D.albumById[id].tracks);
        title = ar.name; items = [it('Play', () => this.playList(ids, 0, ar.name)), it('Shuffle', () => this.playList(this.shuf(ids), 0, ar.name)), it('Queue ' + ids.length + ' tracks', () => this.addQ(ids)), it(s.favArt.includes(ar.name) ? 'Remove artist from Favorites' : 'Add artist to Favorites', () => this.toggleFav('artist', ar.name)), it('Pin', () => this.setState({ pins: s.pins.concat({ type: 'artist', id: ar.name }) })), sep(), it('Merge artists…', () => this.openMerge(s.artSel.length > 1 ? s.artSel.slice() : [ar.name]), { v2: true })];
      } else if (m.type === 'playlist') {
        const pid = m.id;
        items = [it('Play', () => { const p = D.playlists.find(x => x.id === pid); this.playList(p.tracks, 0, p.name); }), it('Rename', () => this.go({ t: 'playlist', id: pid })), it('Duplicate', () => this.toastMsg('Duplicated')), sub('Move to folder', this.plFolders.map(f => it(f.name, () => { this.plFolders.forEach(x => x.kids = x.kids.filter(k => k !== pid)); this.plRoot = this.plRoot.filter(k => k !== pid); f.kids.push(pid); this.forceUpdate(); }))), it('Pin', () => this.setState({ pins: s.pins.concat({ type: 'playlist', id: pid }) })), it('Export…', () => this.toastMsg('Exported as .m3u8')), sep(), it('Delete', () => this.toastMsg('Playlist deleted'), { color: 'var(--danger)' })];
      } else if (m.type === 'folder') {
        const f = this.fold[m.id];
        items = [it('Play folder', () => this.playList(this.folderTracks(f), 0, f.name)), it('Add to queue', () => this.addQ(this.folderTracks(f))), it('Rescan', () => this.toastMsg('Rescanning ' + f.name)), it('Open in Explorer', () => this.toastMsg('Opened in Explorer'))];
      } else if (m.type === 'source') {
        const src = this.SRC.find(x => x.id === m.id);
        items = [it('Rescan', () => this.toastMsg('Rescanning ' + src.name)), it('Open in Explorer', () => this.toastMsg('Opened ' + src.path)), sep(), it('Remove source…', () => this.setState({ confirm: { src: src.id } }), { color: 'var(--danger)' })];
      } else if (m.type === 'cols') {
        const key = m.id, cur = this.colsOf(key), order = Object.keys(this.COLS), T = this._lastT && this._lastT[key], hid = T ? T.hidden : []; title = 'Columns';
        const opts = order.filter(k => !['handle', 'played'].includes(k) && !(k === 'num' && (key === 'all' || key === 'playlist')) && !(k === 'pos' && key !== 'playlist') && !(k === 'trk' && key !== 'playlist') && !(k === 'status' && key !== 'folder'));
        items = opts.map(k => it(this.colLabel(key, k), () => { if (k === 'title' || k === 'dur') return; const on = cur.includes(k); let n; if (on) n = cur.filter(x => x !== k); else { n = cur.slice(); const ai = order.indexOf(k), at = n.findIndex(x => order.indexOf(x) > ai); n.splice(at < 0 ? n.length : at, 0, k); } this.setCols(key, n); },
          { hasCheck: true, check: cur.includes(k), disabled: k === 'title' || k === 'dur', sc: k === 'title' || k === 'dur' ? 'Always' : hid.includes(k) ? 'Hidden at this width' : '' }));
        if (hid.length) items = items.concat([sep(), it('Hidden at this width: ' + hid.map(k => this.colLabel(key, k)).join(', '), null, { disabled: true }), it('They return when the window is wider', null, { disabled: true })]);
        items = items.concat([sep(), it('Reset columns', () => { const c = { ...s.cols }, w = { ...s.colW }; delete c[key]; delete w[key]; this.setState({ cols: c, colW: w }, () => this.savePrefs()); this.toastMsg('Columns reset: order, widths and visibility'); }), it('Headers: drag edge to resize, double-click to fit', null, { disabled: true }), it('Focused header: Shift ←/→ size, Ctrl Shift ←/→ move', null, { disabled: true })]);
        w = 320;
      } else if (m.type === 'sortTracks') {
        const key = m.id, cur = (s.cols[key] || this.DEF[key]).filter(k => k !== 'handle'), so = s.sorts[key]; title = 'Sort tracks by';
        const setD = d => () => so && this.setState({ sorts: { ...s.sorts, [key]: { ...so, d } } });
        items = cur.map(k => it(this.COLS[k].l || '#', () => this.setState({ sorts: { ...s.sorts, [key]: { k, d: so && so.k === k ? so.d : 1 } } }), { hasCheck: true, check: !!so && so.k === k }))
          .concat([sep(), it('Ascending', setD(1), { hasCheck: true, check: !!so && so.d === 1, disabled: !so }), it('Descending', setD(-1), { hasCheck: true, check: !!so && so.d === -1, disabled: !so }), sep(), it('Library order', () => { const n = { ...s.sorts }; delete n[key]; this.setState({ sorts: n }); }, { hasCheck: true, check: !so })]);
        w = 210;
      } else if (m.type === 'views') { const r = this.viewsMenu(it, sep); items = r.items; title = r.title; w = 280;
      } else if (m.type === 'newMenu') {
        title = 'New'; items = [it('Playlist', () => this.toastMsg('New playlist created in Playlists'), { sc: 'Ctrl N' }), it('Playlist folder', () => this.toastMsg('New folder created in Playlists'))]; w = 200;
      } else if (m.type === 'qskip') {
        const t = D.byId[m.id], cz = this.trackCause(t); title = '“' + t.title + '”';
        items = [it(cz && cz.kind !== 'missing' ? 'Reconnect drive…' : 'Locate file…', () => this.fixTrack(t)), it('Remove from queue', () => this.removeQ('up', m.i, m.id), { sc: 'Keeps it in library' }), sep(),
          it('Relink folder…', () => this.relinkFolder(t)), sep(), it('Remove from library…', () => this.setState({ confirm: { lib: [m.id] } }), { color: 'var(--danger)' })];
        w = 260;
      } else if (m.type === 'qfoot') {
        const bu = s.upNext.slice(), bc = s.ctx; items = [it('Clear Up next', () => { this.setState({ upNext: [] }); this.toastMsg('Cleared Up next', () => this.setState({ upNext: bu })); }, { disabled: !s.upNext.length }), it('Clear queue', () => { this.setState({ upNext: [], ctx: s.ctx ? { ...s.ctx, ids: s.ctx.ids.slice(0, s.ctx.i + 1) } : null }); this.toastMsg('Cleared the queue', () => this.setState({ upNext: bu, ctx: bc })); }, { color: 'var(--danger)' })];
        w = 180;
      } else if (m.type === 'sortAlbums' || m.type === 'sortArtists' || m.type === 'fmtF' || m.type === 'srcF') {
        const opts = { sortAlbums: [['artist', 'Album artist'], ['title', 'Title'], ['year', 'Year'], ['added', 'Date added'], ['last', 'Last played'], ['plays', 'Play count']], sortArtists: [['name', 'Name'], ['plays', 'Play count'], ['recent', 'Recently played'], ['added', 'Date added']], fmtF: [['all', 'All formats'], ['FLAC', 'FLAC'], ['DSD', 'DSD'], ['Hi-Res', 'Hi-Res'], ['Lossy', 'Lossy']], srcF: [['all', 'All sources']].concat(this.SRC.map(x => [x.id, x.name])) }[m.type];
        const cur = m.type === 'sortAlbums' ? s.dirSort.albums : m.type === 'sortArtists' ? s.dirSort.artists : s[m.type];
        items = opts.map(([k, l]) => it(l, () => { if (m.type === 'sortAlbums') this.setState({ dirSort: { ...s.dirSort, albums: k } }); else if (m.type === 'sortArtists') this.setState({ dirSort: { ...s.dirSort, artists: k } }); else this.setState({ [m.type]: k }); }, { hasCheck: true, check: cur === k }));
        w = 200;
      }
      const n = items.reduce((h, x) => h + (x.sep ? 9 : 28), 0) + 8 + (title ? 26 : 0); if (title.length > 34) title = title.slice(0, 32) + '…”';
      const x = Math.min(m.x, this.L.W - w - 8), y = Math.min(m.y, this.L.H - n - 8);
      const sb = m.sub; const subH = sb ? sb.items.reduce((h, x) => h + (x.sep ? 9 : 28), 0) + 8 : 0;
      return { open: true, x, y, w, items, hasTitle: !!title, title, hasSub: !!sb, subItems: sb ? sb.items : [], sx: x + w + 220 > this.L.W ? x - 204 : x + w - 4, sy: sb ? Math.min(sb.y, this.L.H - subH - 8) : 0 };
    },
    palette() {
      const s = this.state, D = this.D, p = s.palette; if (!p) { this.palFlat = []; return { open: false }; }
      const q = p.q, cmd = q.startsWith('>'), qq = (cmd ? q.slice(1) : q).trim().toLowerCase(), close = () => this.setState({ palette: null });
      const groups = [];
      const C = [['Add music source', 'Ctrl O', '#i-plus', () => this.toastMsg('Add music source — choose a folder')], ['New playlist', 'Ctrl N', '#i-playlists', () => this.toastMsg('New playlist created')], ['Rescan library', '', '#i-refresh', () => this.toastMsg('Rescanning library')], ['Toggle queue', '', '#i-queue', () => this.setQ(!this.qOpen())], [s.miniOpen ? 'Close mini player' : 'Open mini player', '', '#i-miniwin', () => s.miniOpen ? this.miniClose() : this.miniOpen()], ['Switch theme', '', '#i-theme', () => { this._vk = null; this.setState({ theme: s.theme === 'dark' ? 'light' : 'dark' }); }], ['Change density', '', '#i-list', () => this.setState({ density: s.density === 'compact' ? 'comfortable' : 'compact' })], ['Show playing track', 'Ctrl L', '#i-disc', () => this.revealNow()], ['Go to All Music', 'Ctrl Shift L', '#i-note', () => this.go({ t: 'all' })], ['Open settings', '', '#i-settings', () => this.go({ t: 'settings' })], ['Filter current view', 'Ctrl F', '#i-filter', () => this.filterRef.current && this.filterRef.current.focus()], ['Find duplicates', '', '#i-dup', () => this.go({ t: 'dups' }), true]];
      const mk = (o) => Object.assign({ hasArt: false, art: '', r: '4px', hasIcon: false, icon: '', sub: '', sc: '', v2: false, play: null, queue: null }, o);
      if (cmd) groups.push({ label: 'Commands', items: C.filter(c => c[0].toLowerCase().includes(qq)).map(c => mk({ label: c[0], sc: c[1], hasIcon: true, icon: c[2], v2: !!c[4], open: () => { close(); c[3](); } })) });
      else if (!qq) {
        groups.push({ label: 'Recent searches', items: ['mara venn', 'carbon garden', 'dsd'].map(r => mk({ label: r, hasIcon: true, icon: '#i-clock', open: () => this.setState({ palette: { q: r }, palIdx: 0 }) })) });
        groups.push({ label: 'Suggested commands', items: C.slice(0, 4).map(c => mk({ label: c[0], sc: c[1], hasIcon: true, icon: c[2], open: () => { close(); c[3](); } })) });
      } else {
        // Ranking: name starts with the query (0), a word starts with it (1), then any substring (2). Ties keep library order.
        const esc = qq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), wre = new RegExp('(^|[\\s\\-&(.,/])' + esc);
        const sc = str => { const l = (str || '').toLowerCase(); return l.startsWith(qq) ? 0 : wre.test(l) ? 1 : l.includes(qq) ? 2 : 9; };
        const rank = (list, f) => list.map((x, i) => ({ x, r: f(x), i })).filter(o => o.r < 9).sort((a, b) => a.r - b.r || a.i - b.i);
        const arR = rank(this.artists, a => sc(a.name)), alR = rank(D.albums, a => Math.min(sc(a.title), sc(a.artist) + 0.5)), trR = rank(D.tracks, t => sc(t.title));
        this._palTot = arR.length + alR.length + trR.length; this._palMore = arR.length > 3 || alR.length > 4 || trR.length > 5;
        const ar = arR.slice(0, 3).map(o => o.x), al = alR.slice(0, 4).map(o => o.x), tr = trR.slice(0, 5).map(o => o.x);
        const pl = rank(D.playlists, x => sc(x.name)).slice(0, 2).map(o => o.x), fo = rank(Object.values(this.fold).filter(f => !f.albumId), f => sc(f.name)).slice(0, 2).map(o => o.x);
        const why = r => r === 0 ? 'name starts with “' + qq + '”' : r < 2 ? 'a word starts with “' + qq + '”' : 'contains “' + qq + '”';
        const arI = a => mk({ label: a.name, sub: 'Artist · ' + a.albums.length + ' albums', hasArt: !!a.img, art: a.img || '', r: '50%', hasIcon: !a.img, icon: '#i-user', open: () => { close(); this.go({ t: 'artist', id: a.name }); }, play: () => { close(); this.playList(a.albums.flatMap(id => D.albumById[id].tracks), 0, a.name); } });
        const alI = a => mk({ label: a.title, sub: 'Album · ' + a.artist + ' · ' + a.year, hasArt: true, art: a.art, open: () => { close(); this.go({ t: 'album', id: a.id }); }, play: () => { close(); this.playAlbum(a.id); }, queue: () => { close(); this.addQ(a.tracks.slice()); } });
        const trI = t => mk({ label: t.title, sub: t.artist + ' · ' + t.album, hasArt: true, art: t.al.art, sc: this.fmtT(t.dur), open: () => { close(); this.revealTrack(t.id); }, play: () => { close(); this.playList(t.al.tracks, t.al.tracks.indexOf(t.id), t.album); }, queue: () => { close(); this.addQ([t.id]); } });
        const cand = [arR[0] && { k: 'ar', r: arR[0].r, o: 0 }, alR[0] && { k: 'al', r: alR[0].r, o: 1 }, trR[0] && { k: 'tr', r: trR[0].r, o: 2 }].filter(Boolean).sort((a, b) => a.r - b.r || a.o - b.o)[0];
        let top = null; if (cand) { top = cand.k === 'ar' ? arI(ar[0]) : cand.k === 'al' ? alI(al[0]) : trI(tr[0]); top = { ...top, sub: top.sub + ' · ' + why(cand.r) }; groups.push({ label: 'Top result', items: [top] }); }
        const skip = k => cand && cand.k === k ? 1 : 0;
        if (ar.length > skip('ar')) groups.push({ label: 'Artists', items: ar.slice(skip('ar')).map(arI) });
        if (al.length > skip('al')) groups.push({ label: 'Albums', items: al.slice(skip('al')).map(alI) });
        if (tr.length > skip('tr')) groups.push({ label: 'Tracks', items: tr.slice(skip('tr')).map(trI) });
        if (pl.length) groups.push({ label: 'Playlists', items: pl.map(x => mk({ label: x.name, sub: 'Playlist · ' + x.tracks.length + ' tracks', hasIcon: true, icon: '#i-playlists', open: () => { close(); this.go({ t: 'playlist', id: x.id }); } })) });
        if (fo.length) groups.push({ label: 'Folders', items: fo.map(f => mk({ label: f.name, sub: 'Folder · ' + this.SRC.find(x => x.id === f.src).name, hasIcon: true, icon: '#i-folder', open: () => { close(); this.go({ t: 'folder', id: f.id }); } })) });
      }
      const G = groups.filter(g => g.items.length); let n = 0; const flat = [];
      const hl = lab => { const l = (lab || '').toLowerCase(); if (!qq || cmd) return { pre: lab, hit: '', post: '' }; let i = -1; if (l.startsWith(qq)) i = 0; else { const m = l.match(new RegExp('(^|[\\s\\-&(.,/])' + qq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); i = m ? m.index + m[1].length : l.indexOf(qq); } return i < 0 ? { pre: lab, hit: '', post: '' } : { pre: lab.slice(0, i), hit: lab.slice(i, i + qq.length), post: lab.slice(i + qq.length) }; };
      G.forEach(g => g.items = g.items.map(itm => { const idx = n++; flat.push(itm); const act = idx === s.palIdx; return { ...itm, ...hl(itm.label), bg: act ? 'var(--accbg)' : 'transparent', active: act, hasHints: act && !cmd && !!itm.play, h: itm.hasArt || g.label === 'Top result' ? 44 : 36, hover: () => this.state.palIdx !== idx && this.setState({ palIdx: idx }), queueBtn: e => { e.stopPropagation(); itm.queue && itm.queue(); }, hasQueue: act && !!itm.queue }; }));
      this.palFlat = flat;
      return { open: true, rankNote: !cmd && qq ? 'Ranked: name starts → word starts → contains' : '> commands', q, cmd, groups: G, palMore: !cmd && !!qq && !!this._palMore && G.length > 0, palMoreText: 'Showing the best matches of ' + (this._palTot || 0).toLocaleString() + ' found · keep typing to narrow', none: !G.length, noneQ: (cmd ? q.slice(1) : q), ph: cmd ? 'Type a command' : 'Search artists, albums, tracks, playlists, folders — or type > for commands', icon: cmd ? '#i-command' : '#i-search', onQ: e => this.setState({ palette: { q: e.target.value }, palIdx: 0 }), maxH: Math.min(560, this.L.H - 160) };
    },
    toast() {
      const s = this.state, t = s.toast; if (!t) return { open: false };
      if (t.kind === 'missing') { const tr = t.id === 'MISS' ? this.MISS : this.D.byId[t.id], cz = t.id === 'MISS' ? null : this.trackCause(tr), offl = !!cz && cz.kind !== 'missing'; return { open: true, missing: true, msg: false, title: offl ? '“' + tr.title + '” is on an offline drive' : 'Can’t find “' + tr.title + '”', sub: offl ? 'Skipped to the next playable track. It plays again when the drive is connected.' : (tr.file && tr.file.includes('\\') ? tr.file : 'The file was moved or deleted. Skipped to the next playable track.'), locLabel: offl ? 'Show source' : 'Locate…', skip: () => { this.setState({ toast: null }); }, locate: () => { if (offl) { this.setState({ toast: null, navTab: 'sources' }); return; } this.setState({ toast: { kind: 'msg', text: 'Locate file — choose the new location. It’s checked before the library updates.' } }); }, close: () => this.setState({ toast: null }) }; }
      return { open: true, missing: false, msg: true, text: t.text, hasUndo: !!t.undo, undo: () => { t.undo && t.undo(); this.setState({ toast: { kind: 'msg', text: 'Undone' } }); clearTimeout(this._tt); this._tt = setTimeout(() => this.setState({ toast: null }), 1800); }, close: () => this.setState({ toast: null }) };
    },
    batch() {
      const s = this.state;
      if (s.sel.length > 1) { const ids = s.sel.slice(); return { open: true, label: ids.length + ' tracks selected', items: [{ label: 'Play ' + ids.length, icon: '#i-play', go: () => this.playList(ids, 0, 'Selection'), v2: false }, { label: 'Play next', icon: '#i-pnext', go: () => this.playNext(ids), v2: false }, { label: 'Add to queue', icon: '#i-addq', go: () => this.addQ(ids), v2: false }, { label: 'Add to playlist', icon: '#i-playlists', go: e => this.openMenu(e, 'track', ids[0]), v2: false }, { label: ids.every(id => s.favs.includes(id)) ? 'Remove from Favorites' : 'Add to Favorites', icon: ids.every(id => s.favs.includes(id)) ? '#i-heartf' : '#i-heart', go: () => this.toggleFav('track', ids), v2: false }, { label: 'Edit tags…', icon: '#i-edit', go: () => this.openTags(ids), v2: true }, { label: 'Remove from library…', icon: '#i-close', go: () => this.setState({ confirm: { lib: ids } }), v2: false, danger: true }], clear: () => this.setState({ sel: [] }) }; }
      if (s.artSel.length > 1) { const names = s.artSel.slice(), ids = names.flatMap(n => (this.artistBy[n] ? this.artistBy[n].albums : []).flatMap(id => this.D.albumById[id].tracks)); return { open: true, label: names.length + ' artists selected', items: [{ label: 'Play', icon: '#i-play', go: () => this.playList(ids, 0, names.join(', ')), v2: false }, { label: 'Queue ' + ids.length + ' tracks', icon: '#i-addq', go: () => this.addQ(ids), v2: false }, { label: 'Add to playlist', icon: '#i-playlists', go: e => this.toastMsg('Added to playlist'), v2: false }, { label: 'Pin', icon: '#i-pin', go: () => this.setState({ pins: s.pins.concat(names.map(n => ({ type: 'artist', id: n }))) }), v2: false }, { label: 'Merge artists…', icon: '#i-merge', go: () => this.openMerge(names), v2: true }], clear: () => this.setState({ artSel: [] }) }; }
      return { open: false };
    },
    np() {
      const s = this.state, t = s.cur && this.D.byId[s.cur]; if (!t || !s.npOpen) return { open: false };
      const a = t.al, L = this.L, size = Math.max(220, Math.min(L.wh - 150, (L.ww - 120) * (s.npLyrics ? 0.36 : 0.46), 460));
      const g = s.npGrad, r = s.ratings[t.id] ?? t.rating;
      return { open: true, grad: g, art: a.art, scrim: a.bgAfter + 'D9', size, title: t.title, artist: a.artist, album: a.title, tech: a.fmtLabel + ' · ' + t.kbps.toLocaleString() + ' kbps · ' + t.rateS + ' · ' + t.bitsS + ' · ' + t.size,
        ctxLine: 'Track ' + t.no + ' of ' + a.tracks.length + (s.ctx ? ' · playing from ' + s.ctx.name : ''), c1: g ? '#FFFFFF' : 'var(--t1)', c2: g ? 'rgba(255,255,255,.84)' : 'var(--t2)', c3: g ? 'rgba(255,255,255,.72)' : 'var(--t3)', line: g ? 'rgba(255,255,255,.22)' : 'var(--border)',
        stars: [1, 2, 3, 4, 5].map(n => ({ n, on: n <= r ? 'true' : 'false', color: n <= r ? (g ? '#FFFFFF' : 'var(--t1)') : (g ? 'rgba(255,255,255,.35)' : 'var(--border2)'), set: () => this.setState({ ratings: { ...s.ratings, [t.id]: n } }) })),
        lyrOn: s.npLyrics, lyrBg: s.npLyrics ? (g ? 'rgba(255,255,255,.2)' : 'var(--accbg)') : 'transparent', lyrC: s.npLyrics ? (g ? '#FFFFFF' : 'var(--acc)') : (g ? 'rgba(255,255,255,.84)' : 'var(--t2)'),
        lyr: (t.lyrics || []).map((l, i) => { const nx = t.lyrics[i + 1], on = s.pos >= l[0] && (!nx || s.pos < nx[0]); return { text: l[1] || ' ', color: on ? (g ? '#FFFFFF' : 'var(--t1)') : (g ? 'rgba(255,255,255,.55)' : 'var(--t3)'), weight: on ? 600 : 400 }; }), hasLyr: !!t.lyrics, noLyr: !t.lyrics,
        toggleLyr: () => this.setState({ npLyrics: !s.npLyrics }), close: () => this.setState({ npOpen: false }), goArtist: () => this.go({ t: 'artist', id: a.artist }), goAlbum: () => this.go({ t: 'album', id: a.id }), gradToggle: () => this.setState({ npGrad: !s.npGrad }), gradLabel: g ? 'Plain background' : 'Artwork background' };
    },
    meta() {
      const s = this.state; if (!s.meta) return { open: false }; const D = this.D, T = s.meta.ids.map(id => D.byId[id]);
      const f = (label, get) => { const v = [...new Set(T.map(get))]; return { label, val: v.length > 1 ? '' : String(v[0]), ph: v.length > 1 ? 'Multiple values' : '', mixed: v.length > 1 }; };
      return { open: true, title: T.length > 1 ? 'Edit ' + T.length + ' tracks' : 'Edit track', art: T[0].al.art, fields: [f('Title', t => t.title), f('Artist', t => t.artist), f('Album artist', t => t.al.artist), f('Album', t => t.album), f('Year', t => t.year), f('Genre', t => t.genre), f('Track number', t => t.no), f('Disc', t => t.disc)], close: () => this.setState({ meta: null }), save: () => { this.setState({ meta: null }); this.toastMsg('Tags written to ' + T.length + ' files'); } };
    },
    merge() {
      const s = this.state; if (!s.merge) return { open: false }; const D = this.D;
      const opts = s.merge.names.map(n => ({ name: n, on: s.merge.primary === n, ring: s.merge.primary === n ? '0 0 0 1.5px var(--acc)' : '0 0 0 1.5px var(--border2)', dot: s.merge.primary === n ? 'var(--acc)' : 'transparent', n: this.artistBy[n] ? this.artistBy[n].albums.length + ' albums' : '1 album', click: () => this.setState({ merge: { ...s.merge, primary: n } }) }));
      const mp = s.merge.names[0], als = D.albums.filter(a => a.artist === mp);
      return { open: true, opts, albums: als.map(a => ({ art: a.art, title: a.title, from: a.artist, to: s.merge.primary })), close: () => this.setState({ merge: null }), go: () => { this.setState({ merge: null, artSel: [] }); this.toastMsg('Artists merged as an alias'); } };
    },
    confirm() {
      const s = this.state; if (!s.confirm) return { open: false };
      if (s.confirm.lib) { const ids = s.confirm.lib.filter(id => this.D.byId[id]), t = this.D.byId[ids[0]]; if (!t) return { open: false }; const n = ids.length;
        return { open: true, title: n > 1 ? 'Remove ' + n + ' tracks from the library?' : 'Remove “' + t.title + '” from the library?', body: 'It disappears from All Music, albums, playlists, the queue and history, and its play count and rating are forgotten. Rescanning the folder adds it back.', safe: 'The audio file on disk is not deleted.', goLabel: 'Remove from library', close: () => this.setState({ confirm: null }), go: () => { const set = new Set(ids); this.setState({ confirm: null, upNext: s.upNext.filter(x => !set.has(x)) }); this.toastMsg(n > 1 ? n + ' tracks removed from the library. Files on disk kept.' : '“' + t.title + '” removed from the library. File on disk kept.'); } }; }
      const src = this.SRC.find(x => x.id === s.confirm.src);
      return { open: true, title: 'Remove “' + src.name + '” from the library?', body: 'XC-MP will stop showing music from ' + src.path + ' and forget its play counts and ratings.', safe: 'Files on disk are not deleted.', goLabel: 'Remove source', close: () => this.setState({ confirm: null }), go: () => { this.setState({ confirm: null }); this.toastMsg(src.name + ' removed from library'); } };
    },

    sheet() {
      const D = this.D, A = D.albums, art = i => A[i].art;
      const row = (i, st) => { const t = D.byId[A[0].tracks[i]]; return { no: t.no, title: t.title, artist: t.artist, dur: this.fmtT(t.dur), fmt: A[0].fmtLabel, ...st }; };
      const base = { bg: 'transparent', shadow: 'none', op: 1, tc: 'var(--t1)', tw: 500, play: false, warn: false, label: '' };
      const dens = [['Compact · 32px (default)', 32], ['Comfortable · 40px', 40], ['Spacious · 48px', 48]].map(([l, h]) => ({ label: l, h, rows: [0, 1, 2, 3].map(i => row(i, { ...base, ...(i === 1 ? { shadow: 'inset 2px 0 0 var(--acc)', tc: 'var(--acc)', tw: 600, play: true } : {}) })) }));
      const states = [['Default', {}], ['Hover', { bg: 'var(--hover)' }], ['Pressed', { bg: 'var(--press)' }], ['Selected', { shadow: 'inset 0 0 0 100px var(--accbg)' }], ['Keyboard focus', { shadow: 'inset 0 0 0 2px var(--acc)' }], ['Playing', { shadow: 'inset 2px 0 0 var(--acc)', tc: 'var(--acc)', tw: 600, play: true }], ['Missing file', { op: 0.5, warn: true }], ['Offline drive', { op: 0.5, warn: true }], ['Drop target', { shadow: 'inset 0 2px 0 var(--acc)' }], ['Disabled', { tc: 'var(--dis)', tw: 400 }], ['Loading', { bg: 'var(--skel)', tc: 'var(--t3)', tw: 400 }]].map(([l, st], i) => ({ ...row(i % 4, { ...base, ...st }), label: l }));
      return {
        surfL: Object.entries({ window: this.LIGHT.window, panel: this.LIGHT.panel, raised: this.LIGHT.raised, hover: this.LIGHT.hover, border: this.LIGHT.border, t1: this.LIGHT.t1, t2: this.LIGHT.t2, t3: this.LIGHT.t3, dis: this.LIGHT.dis, press: this.LIGHT.press, warn: this.LIGHT.warn, danger: this.LIGHT.danger, ok: this.LIGHT.ok }).map(([k, v]) => ({ k, v })),
        surfD: Object.entries({ window: this.DARK.window, panel: this.DARK.panel, raised: this.DARK.raised, hover: this.DARK.hover, border: this.DARK.border, t1: this.DARK.t1, t2: this.DARK.t2, t3: this.DARK.t3, dis: this.DARK.dis, press: this.DARK.press, warn: this.DARK.warn, danger: this.DARK.danger, ok: this.DARK.ok }).map(([k, v]) => ({ k, v })),
        accents: Object.entries(this.ACC).map(([k, v]) => ({ name: k[0].toUpperCase() + k.slice(1), l: v[0], d: v[1], lbg: D.toHex(D.mix(D.hex(v[0]), [255, 255, 255], 0.89)), dbg: D.toHex(D.mix(D.hex(v[1]), D.hex('#19191C'), 0.8)) })),
        type: [['20–22 / 600', 'Page and album title', 22, 600], ['15 / 600', 'Section title', 15, 600], ['13 / 500', 'Track and album title in lists', 13, 500], ['13 / 400', 'Functional text, table cells', 13, 400], ['12 / 400', 'Supporting metadata', 12, 400], ['11 / 600', 'Technical labels, badges, A–Z', 11, 600]].map(([a, b, sz, w]) => ({ a, b, sz, w })),
        scripts: [['Latin', 'Tomorrow’s Harvest'], ['Diacritics', 'Ágætis byrjun'], ['Lowercase title', 'some kind of peace'], ['Punctuation', 'Allelujah! Don’t Bend! Ascend!']].map(([a, b]) => ({ a, b })),
        space: [4, 8, 12, 16, 24, 32].map(v => ({ v })), cards: [A[0], A[36], A[33], A[14], A[27]].map(a => ({ art: a.art, title: a.title, sub: a.artist + ' · ' + a.year, badge: a.badge })),
        contArt: art(3), mosaic: [art(1), art(16), art(39), art(31)].map(a => ({ a })), artistImg: art(0), dens, states, qArt: [art(0), art(3), art(12)]
      };
    },

    vals() {
      const s = this.state;
      if (!s.ready) return { ready: false };
      const L = this.L = this.layout();
      const P = this.PRESETS.find(p => p[0] === s.preset) || this.PRESETS[1];
      const common = {
        ready: true, rootRef: this.rootRef, appRef: this.appRef, wsRef: this.wsRef, qRef: this.qRef, barRef: this.barRef, splitRef: this.splitRef, live: s.live, menuKey: e => this.menuKey(e), tblRef: this.tblRef, treeRef: this.treeRef, palRef: this.palRef, filterRef: this.filterRef, noop: () => {},
        showApp: !s.sheet && !s.v2ov, showSheet: !!s.sheet && !s.v2ov, showV2ov: !!s.v2ov,
        review: { runSync: () => (s.sync && s.syncCol ? this.setState({ syncCol: false }) : this.runSync()), syncLabel: s.sync ? 'Sync test · ' + s.sync.steps.filter(x => x.st === 'pass').length + '/10' : 'Sync test', syncOn: !!(s.sync && !s.syncCol),  id: P[0], label: P[1], tag: P[2], v2: P[2] === 'V2', options: this.PRESETS.map(p => ({ sel: p[0] === s.preset, v: p[0], l: p[0] + ' · ' + p[1] + (p[2] === 'V2' ? '  [V2]' : '') })), onSel: e => this.applyPreset(e.target.value), prev: () => this.stepPreset(-1), next: () => this.stepPreset(1), size: (s.fit ? 'Fit window · ' : '') + this.frame().W + '×' + this.frame().H, fitLabel: s.fit ? 'Frame: fit window' : 'Frame: fixed', toggleFit: () => { const f = !s.fit; try { const sv = JSON.parse(localStorage.getItem('xc-mp-v50') || '{}'); sv.fit = f; localStorage.setItem('xc-mp-v50', JSON.stringify(sv)); } catch (e) {} this.setState(f ? { fit: true, fitPref: true } : { fit: false, fitPref: false, fw: this.frame().W, fh: this.frame().H }); }, theme: s.theme === 'dark' ? 'Dark' : 'Light', toggleTheme: () => { this._vk = null; this.setState({ theme: s.theme === 'dark' ? 'light' : 'dark' }); } }
      };
      if (s.v2ov) return { ...common, OV: this.overviewVm(), eq: this.eqEl() };
      if (s.sheet) return { ...common, SH: this.sheet(), eq: this.eqEl() };
      const bar = this.bar();
      return {
        ...common, L, win: { x: L.x, y: L.y, w: L.W, h: L.H, scale: L.scale }, crumbs: this.crumbs(), status: this.status(), notifs: this.notifs(), notifOpen: s.notif, statusGo: () => s.appState === 'offline' ? this.setState({ navTab: 'sources' }) : this.go({ t: 'albums' }), resizeCursor: s.resizing === 'pin' ? 'row-resize' : 'col-resize',
        nav: { noBack: s.hi === 0, noFwd: s.hi >= s.hist.length - 1, backC: s.hi === 0 ? 'var(--border2)' : 'var(--t1)', fwdC: s.hi >= s.hist.length - 1 ? 'var(--border2)' : 'var(--t1)' },
        dragHint: !!s.drag, dragText: s.drag ? (s.drag.kind === 'artist' ? 'Artist · drop on Pinned' : s.drag.kind === 'playlist' ? 'Playlist · drop on Pinned or a playlist folder' : s.drag.n + (s.drag.n === 1 ? ' track' : ' tracks') + ' · drop on the queue, a playlist or Pinned') : '',
        motionAttr: s.motion === 'reduce' ? 'reduce' : s.motion === 'full' ? 'full' : 'system', pageAnim: 'xc-page' + (s.hi % 2) + ' var(--m-std) var(--e-in)',
        HL: this.health(), notifExp: s.notif ? 'true' : 'false',
        back: () => this.back(), fwd: () => this.fwd(), openPal: () => this.setState({ palette: { q: '' }, palIdx: 0 }), closePal: () => this.setState({ palette: null }),
        toggleNotif: () => this.setState({ notif: !s.notif, pop: null }), closeNotif: () => this.setState({ notif: false }), goSettings: () => this.go({ t: 'settings' }),
        qTbBg: this.qOpen() ? 'var(--accbg)' : 'transparent', qTbC: this.qOpen() ? 'var(--acc)' : 'var(--t2)', setBg: s.setOpen ? 'var(--accbg)' : 'transparent', setC: s.setOpen ? 'var(--acc)' : 'var(--t2)',
        rail: [['#i-pin', 'Pinned', () => this.setState({ railOpen: true, pinnedOpen: true }), false], ['#i-home', 'Home', () => this.go({ t: 'home' }), s.ws.t === 'home'], [s.ws.t === 'fav' ? '#i-heartf' : '#i-heart', 'Favorites', () => this.go({ t: 'fav' }), s.ws.t === 'fav'], ['#i-note', 'All Music', () => this.go({ t: 'all' }), s.ws.t === 'all'], ['#i-disc', 'Albums', () => this.go({ t: 'albums' }), s.ws.t === 'albums'], ['#i-user', 'Artists', () => this.setState({ railOpen: true, navTab: 'artists' }), s.ws.t === 'artists' || s.ws.t === 'artist'], ['#i-playlists', 'Playlists', () => this.setState({ railOpen: true, navTab: 'playlists' }), s.ws.t === 'playlist'], ['#i-drive', 'Sources', () => this.setState({ railOpen: true, navTab: 'sources' }), s.ws.t === 'folder'], ['#i-history', 'History', () => this.go({ t: 'history' }), s.ws.t === 'history'], ['#i-settings', 'Settings', () => this.go({ t: 'settings' }), !!s.setOpen]].map(([icon, label, go, on]) => ({ icon, label, go, cur: on ? 'page' : 'false', bg: on ? 'var(--accbg)' : 'transparent', color: on ? 'var(--acc)' : 'var(--t2)' })),
        // Hover opens the labelled flyout after a short delay so crossing the rail doesn't pop it open; keyboard focus opens it at once.
        railEnter: () => { clearTimeout(this._rlT); this._rlT = setTimeout(() => !this.state.railOpen && this.setState({ railOpen: true }), 280); }, railFocus: () => !this.state.railOpen && this.setState({ railOpen: true }),
        railLeave: () => { clearTimeout(this._rlT); this.L.rail && this.state.railOpen && this.setState({ railOpen: false }); }, railOut: () => clearTimeout(this._rlT),
        sb: this.sidebar(), treeKey: e => this.treeKey(e), sbResize: this.resizeDown('sb'), qResize: this.resizeDown('q'), splitResize: this.resizeDown('split'), resizing: !!s.resizing,
        W: this.workspace(), shelf: this.shelf(), bannerV: this.banner(), splitW: s.splitW, skelRows: this.skel(14), skelCards: this.skel(8),
        onWsScroll: e => { const el = e.currentTarget; if (this._sr) return; this._sr = requestAnimationFrame(() => { this._sr = null; if (Math.abs(el.scrollTop - this.state.scroll) > 16) this.setState({ scroll: el.scrollTop, hovCard: null }); }); },
        addSource: () => this.toastMsg('Add music source — choose a folder'),
        ap: this.albPreview(), sd: this.settingsDlg(), ST: s.setOpen ? this.settings() : null,
        Q: this.queue(), b: bar, au: this.audio(), audioOpen: s.pop === 'audio', closePop: () => this.setState({ pop: null }),
        menu: this.menu(), closeMenu: e => { e.preventDefault(); this.setState({ menu: null }); }, pal: this.palette(), toast: this.toast(), batch: this.batch(), mini: this.miniVm(), winV: this.winVm(), sync: this.syncVm(), meta: this.meta(), merge: this.merge(), confirm: this.confirm(), eq: this.eqEl(), ...this.v2Vals()
      };
    },
    eqEl() {
      // Paused: the same bars, static and dimmed, so the current track keeps its marker.
      const on = !!this.state.playing, H = [0.45, 0.8, 0.6];
      return React.createElement('span', { 'aria-label': on ? 'Playing' : 'Paused', style: { display: 'flex', alignItems: 'flex-end', gap: 2, height: 12, width: 12, opacity: on ? 1 : 0.5 } }, [0, 1, 2].map(k => React.createElement('span', { key: k, style: { width: 2.5, borderRadius: 1, background: 'currentColor', height: on ? '100%' : H[k] * 12, transformOrigin: 'bottom', animation: on ? 'xc-eq ' + [0.9, 0.7, 1.1][k] + 's ease-in-out ' + [0, -0.3, -0.6][k] + 's infinite alternate' : 'none' } })));
    }
  };
  window.XC4X = X;
})();
