// XC-MP v4 — view-model + behaviour for the workstation prototype. Mixed into the DC's Component class.
(function () {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const LIGHT = { window: '#ECECEF', panel: '#FFFFFF', raised: '#F6F6F8', hover: '#F1F1F4', border: '#E3E3E8', border2: '#D0D0D7', strong: '#8A8E97', t1: '#202124', t2: '#555B66', t3: '#646A74', dis: '#A2A6AD', press: '#E6E7EB', hover2: '#ECECEF', press2: '#E3E3E8', desk: '#D3D3D9', skel: '#ECECEF', warn: '#A35407', danger: '#C42B1C', ok: '#27794A', fav: '#D23F5B', shadow: '0 12px 32px rgba(20,20,30,.16), 0 0 0 1px rgba(0,0,0,.05)', scrim: 'rgba(16,16,22,.24)' };
  const DARK = { window: '#0F0F11', panel: '#19191C', raised: '#202024', hover: '#26262B', border: '#2A2A30', border2: '#3B3B43', strong: '#6B6B75', t1: '#F3F3F5', t2: '#ADADB7', t3: '#93939D', dis: '#5F6069', press: '#2D2D33', hover2: '#2D2D33', press2: '#33333A', desk: '#060607', skel: '#26262B', warn: '#F0A44B', danger: '#FF7A6B', ok: '#4CC27F', fav: '#F2788F', shadow: '0 12px 32px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.06)', scrim: 'rgba(0,0,0,.5)' };
  const ACC = { cobalt: ['#315BD6', '#86A0F5'], ember: ['#BF5219', '#F2935B'], jade: ['#0F7F69', '#4CC7A7'], violet: ['#6B47C6', '#AC93F5'] };
  const COLS = {
    chk: { l: '', w: 20, p: 99 }, handle: { l: '', w: 20, p: 99 }, num: { l: '#', w: 28, p: 98, al: 'right' }, title: { l: 'Title', f: 2, min: 180, p: 100 },
    artist: { l: 'Artist', f: 1.2, min: 110, p: 90 }, album: { l: 'Album', f: 1.2, min: 110, p: 80 }, year: { l: 'Year', w: 52, min: 44, p: 50, al: 'right' },
    genre: { l: 'Genre', w: 96, p: 40 }, dur: { l: 'Time', w: 56, min: 48, p: 100, al: 'right' }, format: { l: 'Format', w: 104, min: 80, p: 70 },
    bitrate: { l: 'Bitrate', w: 84, p: 35, al: 'right' }, rate: { l: 'Sample rate', w: 92, p: 34, al: 'right' }, rating: { l: 'Rating', w: 76, p: 30 },
    plays: { l: 'Plays', w: 48, p: 33, al: 'right' }, added: { l: 'Date added', w: 96, p: 55 }, last: { l: 'Last played', w: 96, p: 32 },
    filename: { l: 'Filename', f: 1.4, min: 170, p: 96 }, path: { l: 'Path', f: 1.4, min: 160, p: 31 }, size: { l: 'Size', w: 72, p: 60, al: 'right' },
    played: { l: 'Played at', w: 72, p: 97 }, pos: { l: '#', w: 32, p: 99, al: 'right' }, trk: { l: 'Album #', w: 68, p: 20, al: 'right' }, status: { l: 'Status', w: 132, p: 65 }
  };
  const DEF = {
    fav: ['title', 'artist', 'album', 'year', 'dur', 'format'], all: ['title', 'artist', 'album', 'year', 'dur', 'format'], album: ['num', 'title', 'dur', 'format'], playlist: ['handle', 'pos', 'title', 'artist', 'album', 'trk', 'dur', 'added'],
    folder: ['filename', 'title', 'dur', 'format', 'status', 'size'], history: ['played', 'title', 'artist', 'album', 'dur'], artist: ['title', 'album', 'year', 'dur', 'format'], genre: ['title', 'artist', 'album', 'year', 'dur'], prev: ['num', 'title', 'dur', 'format']
  };
  const SRC = [
    { id: 'music', name: 'Music Drive', path: 'D:\\Music', kind: 'Local disk' },
    { id: 'vinyl', name: 'Vinyl Rips', path: 'D:\\Vinyl Rips', kind: 'Local disk' },
    { id: 'archive', name: 'Archive Drive', path: 'E:\\Archive', kind: 'External drive' }
  ];
  const LIB = (() => { const S = (window.XCD && window.XCD.stats) || { albums: 0, artists: 0, tracks: 0, seconds: 0 }; return { albums: S.albums.toLocaleString(), artists: S.artists.toLocaleString(), tracks: S.tracks.toLocaleString(), hours: Math.round(S.seconds / 3600).toLocaleString() + ' h' }; })();
  const LYR = null; // no lyrics are supplied with the library

  const PRESETS = [
    ['01', 'Component sheet', 'V1', { sheet: true }],
    ['30a', 'v5.0 · Home · top', 'V1', { ws: { t: 'home' }, fit: false, fw: 1440, fh: 900 }],
    ['30b', 'v5.0 · Home · lower sections', 'V1', { ws: { t: 'home' }, fit: false, fw: 1440, fh: 900, wsScroll: 640 }],
    ['30c', 'v5.0 · Home · right panel closed', 'V1', { ws: { t: 'home' }, fit: false, fw: 1440, fh: 900, queueOpen: false }],
    ['30d', 'v5.0 · All Music · full-height table', 'V1', { ws: { t: 'all' } }],
    ['30e', 'v5.0 · Favorites · Overview', 'V1', { ws: { t: 'fav' }, favDemo: true }],
    ['30f', 'v5.0 · Favorites · Tracks', 'V1', { ws: { t: 'fav' }, favDemo: true, favTab: 'tracks' }],
    ['30g', 'v5.0 · Favorites · Albums', 'V1', { ws: { t: 'fav' }, favDemo: true, favTab: 'albums' }],
    ['30h', 'v5.0 · Favorites · Artists', 'V1', { ws: { t: 'fav' }, favDemo: true, favTab: 'artists' }],
    ['30i', 'v5.0 · Favorites · empty', 'V1', { ws: { t: 'fav' }, favs: [], favAlb: [], favArt: [], favLog: [] }],
    ['30j', 'v5.0 · Dark · Home', 'V1', { ws: { t: 'home' }, theme: 'dark' }],
    ['30k', 'v5.0 · Dark · Favorites Overview', 'V1', { ws: { t: 'fav' }, favDemo: true, theme: 'dark' }],
    ['02a', 'Shell · All Music · fits window', 'V1', {}],
    ['02b', 'Shell · 1280×800 · queue as drawer', 'V1', { fw: 1280, fh: 800, qDrawer: true }],
    ['02c', 'Shell · 1050×700 · icon rail', 'V1', { fw: 1050, fh: 700 }],
    ['02i', 'Breakpoint · 1349×845 · queue drawer (closed)', 'V1', { fw: 1349, fh: 845 }],
    ['02j', 'Breakpoint · 1440×900 · fixed frame', 'V1', { fw: 1440, fh: 900 }],
    ['02f', 'Breakpoint · 1341×845 · queue drawer (closed)', 'V1', { fw: 1341, fh: 845 }],
    ['02g', 'Breakpoint · 1340×845 · queue drawer (closed)', 'V1', { fw: 1340, fh: 845 }],
    ['02h', 'Breakpoint · 1100×700 · last full sidebar', 'V1', { fw: 1100, fh: 700 }],
    ['02d', 'Shell · 1920×1080', 'V1', { fw: 1920, fh: 1080 }],
    ['02e', 'Track table · row states', 'V1', { tblStates: true }],
    ['03a', 'Album detail', 'V1', { ws: { t: 'album', id: 'a0' } }],
    ['03b', 'Album detail · header band on', 'V1', { ws: { t: 'album', id: 'a14' }, band: true }],
    ['03c', 'Artist detail · release types', 'V1', { ws: { t: 'artist', id: 'Tim Hecker' } }],
    ['03d', 'Artist detail · no release tags', 'V1', { ws: { t: 'artist', id: 'Burial' } }],
    ['03e', 'Playlist detail', 'V1', { ws: { t: 'playlist', id: 'p1' }, navTab: 'playlists' }],
    ['03f', 'Playlist detail · empty', 'V1', { ws: { t: 'playlist', id: 'p4' }, navTab: 'playlists' }],
    ['04a', 'Albums · Grid', 'V1', { ws: { t: 'albums' } }],
    ['04b', 'Albums · List', 'V1', { ws: { t: 'albums' }, modes: { albums: 'list', artists: 'grid' } }],
    ['04c', 'Albums · Split', 'V1', { ws: { t: 'albums' }, modes: { albums: 'split', artists: 'grid' } }],
    ['04d', 'Artists · Grid', 'V1', { ws: { t: 'artists' } }],
    ['04e', 'Artists · Split + multi-select', 'V1', { ws: { t: 'artists' }, modes: { albums: 'grid', artists: 'split' }, artSel: ['Bon Iver', 'Fleet Foxes', 'Tim Hecker'] }],
    ['05a', 'Sidebar · Artists tree + A–Z', 'V1', { expanded: { 'Bon Iver': true, 'Fleet Foxes': true }, focusKey: 'ar:Fleet Foxes' }],
    ['05b', 'Sidebar · Playlists', 'V1', { navTab: 'playlists', plExp: { f1: true, f2: true } }],
    ['05c', 'Sidebar · Sources · offline drive', 'V1', { navTab: 'sources', appState: 'offline', srcExp: { music: true, archive: false } }],
    ['05d', 'Sidebar · 8 pins, scrolling', 'V1', { pins8: true }],
    ['06a', 'Folder browser', 'V1', { navTab: 'sources', ws: { t: 'folder', id: 'music/Indie folk/Adrianne Lenker/2020 - songs' } }],
    ['06b', 'History', 'V1', { ws: { t: 'history' } }],
    ['07a', 'Search palette', 'V1', { palette: { q: 'ma' } }],
    ['07b', 'Command palette (>)', 'V1', { palette: { q: '>' } }],
    ['07c', 'Search · no results', 'V1', { palette: { q: 'qwzx' } }],
    ['07d', 'Context menu · track', 'V1', { menuPreset: 'track' }],
    ['07e', 'Context menu · album', 'V1', { ws: { t: 'albums' }, menuPreset: 'album' }],
    ['07f', 'Advanced Audio popover', 'V1', { pop: 'audio' }],
    ['07g', 'Remove source · confirm', 'V1', { navTab: 'sources', confirm: { src: 'archive' } }],
    ['08a', 'Floating mini-player · over main window', 'V1', { miniOpen: true }],
    ['08b', 'Mini-player · main window minimized', 'V1', { miniOpen: true, mainMin: true }],
    ['08c', 'Playback bar · output details on hover', 'V1', { outTip: true }],
    ['08d', 'Playback bar · waveform timeline (optional)', 'V1', { timeline: 'wave' }],
    ['08e', 'Playback bar · long title and artist', 'V1', { curLong: true }],
    ['08f', 'Playback bar · 1050 wide', 'V1', { fw: 1050, fh: 700, miniOpen: true }],
    ['09a', 'First run · no sources', 'V1', { appState: 'firstrun', navTab: 'sources', cur: null, ctx: null, upNext: [], sHist: [], playing: false }],
    ['09b', 'Initial scan in progress', 'V1', { appState: 'scanning', navTab: 'sources', cur: null, ctx: null, upNext: [], sHist: [], playing: false }],
    ['09c', 'Offline source', 'V1', { appState: 'offline', ws: { t: 'albums' } }],
    ['09d', 'Missing file during playback', 'V1', { toast: { kind: 'missing', id: 'MISS' } }],
    ['09i', 'Missing artwork · fallbacks', 'V1', { artMiss: true, ws: { t: 'albums' } }],
    ['09j', 'Output device disconnected', 'V1', { devLost: true, playing: false }],
    ['09k', 'Library health panel', 'V1', { notif: true, appState: 'offline' }],
    ['09l', 'Remove from library · confirm', 'V1', { confLib: true }],
    ['09e', 'Empty queue', 'V1', { cur: null, ctx: null, upNext: [], sHist: [], playing: false }],
    ['09f', 'Loading skeletons', 'V1', { appState: 'loading' }],
    ['09g', 'Track multi-select · batch bar', 'V1', { selPreset: true }],
    ['09h', 'Queue · empty Up Next + no lyrics', 'V1', { upNext: [], queueTab: 'lyrics', curPreset: 'a3' }],
    ['10a', 'Dark · shell + All Music', 'V1', { theme: 'dark' }],
    ['10b', 'Dark · Album detail', 'V1', { theme: 'dark', ws: { t: 'album', id: 'a36' } }],
    ['10c', 'Dark · mini-player + output details', 'V1', { theme: 'dark', miniOpen: true, outTip: true }],
    ['11f', 'Settings dialog · Appearance', 'V1', { ws: { t: 'settings' } }],
    ['12a', 'Albums · inline album preview', 'V1', { ws: { t: 'albums' }, albPrev: { key: 'c:a8', id: 'a8' } }],
    ['12b', 'All Music · shelf album preview', 'V1', { albPrev: { key: 'c:sha3', id: 'a3' } }],
    ['12c', 'Settings dialog · Playback & Audio', 'V1', { ws: { t: 'settings' }, setCat: 'playback' }],
    ['12d', 'Settings dialog · Library & Sources', 'V1', { ws: { t: 'settings' }, setCat: 'library', appState: 'offline' }],
    ['12e', 'Dark · album preview', 'V1', { theme: 'dark', ws: { t: 'albums' }, albPrev: { key: 'c:a8', id: 'a8' } }],
    ['12f', 'Dark · Settings dialog', 'V1', { theme: 'dark', ws: { t: 'settings' }, setCat: 'playback' }],
    ['13a', 'v4.2 · Audio · EQ on · signal modified', 'V1', { pop: 'audio', eq: true }],
    ['13b', 'v4.2 · Audio · output unverified (fixture)', 'V1', { pop: 'audio', sigFix: 'unverified' }],
    ['13c', 'v4.2 · Audio · shared-mode fallback (fixture)', 'V1', { pop: 'audio', sigFix: 'fallback' }],
    ['13d', 'v4.2 · Album on offline drive · readable rows', 'V1', { appState: 'offline', ws: { t: 'album', id: 'a5' } }],
    ['13e', 'v4.2 · Album with a missing file', 'V1', { ws: { t: 'album', id: 'a12' } }],
    ['13f', 'v4.2 · Queue drawer · keyboard focus', 'V1', { fw: 1280, fh: 800, qDrawer: true, kbQueue: true }],
    ['13g', 'v4.2 · Playlist · positions + album #', 'V1', { ws: { t: 'playlist', id: 'p1' }, navTab: 'playlists', plSel: true }],
    ['13h', 'v4.2 · Settings · signal path readout', 'V1', { ws: { t: 'settings' }, setCat: 'playback', rg: 'track' }],
    ['20', 'V2 · Entry points added to V1 screens', 'V2', { v2: { overview: true } }],
    ['20a', 'V2 · Tag editor · untouched', 'V2', { v2: { tag: 'untouched' } }],
    ['20b', 'V2 · Tag editor · edited (3 changes)', 'V2', { v2: { tag: 'edited' } }],
    ['20c', 'V2 · Tag editor · review', 'V2', { v2: { tag: 'review' } }],
    ['20d', 'V2 · Tag editor · write error', 'V2', { v2: { tag: 'error' } }],
    ['20e', 'V2 · Tag editor · album', 'V2', { v2: { tag: 'album' } }],
    ['21a', 'V2 · Batch tags · mixed values', 'V2', { v2: { batch: 'mixed' } }],
    ['21b', 'V2 · Batch tags · find & replace preview', 'V2', { v2: { batch: 'find' } }],
    ['21c', 'V2 · Batch tags · review', 'V2', { v2: { batch: 'review' } }],
    ['21d', 'V2 · Batch tags · writing', 'V2', { v2: { batch: 'writing' } }],
    ['21e', 'V2 · Batch tags · partial failure', 'V2', { v2: { batch: 'done' } }],
    ['22a', 'V2 · Artist merge · dialog', 'V2', { v2: { merge: 'dialog' } }],
    ['22b', 'V2 · Artist merge · preview', 'V2', { v2: { merge: 'preview' } }],
    ['22c', 'V2 · Artist merge · merged artist detail', 'V2', { v2: { merge: 'merged' } }],
    ['23a', 'V2 · Views · menu open', 'V2', { v2: { views: 'menu' } }],
    ['23b', 'V2 · Views · modified', 'V2', { v2: { views: 'modified' } }],
    ['23c', 'V2 · Views · manage dialog', 'V2', { v2: { views: 'manage' } }],
    ['24a', 'V2 · Duplicates · before scan', 'V2', { v2: { dups: 'empty' } }],
    ['24b', 'V2 · Duplicates · scanning', 'V2', { v2: { dups: 'scanning' } }],
    ['24c', 'V2 · Duplicates · results', 'V2', { v2: { dups: 'results' } }],
    ['24d', 'V2 · Duplicates · Recycle Bin confirmation', 'V2', { v2: { dups: 'confirm' } }],
    ['24e', 'V2 · Duplicates · none found', 'V2', { v2: { dups: 'none' } }],
    ['25a', 'V2 · Genres directory', 'V2', { v2: { genre: 'dir' } }],
    ['25b', 'V2 · Genre detail', 'V2', { v2: { genre: 'detail' } }],
    ['26a', 'V2 · Mini-player · compact idle', 'V2', { v2: { mini: 'idle' } }],
    ['26b', 'V2 · Mini-player · compact hover', 'V2', { v2: { mini: 'hover' } }],
    ['26c', 'V2 · Mini-player · artwork mode', 'V2', { v2: { mini: 'art' } }],
    ['26d', 'V2 · Mini-player · nothing playing', 'V2', { v2: { mini: 'empty' } }],
    ['27a', 'V2 · Source advanced · default', 'V2', { v2: { src: 'default' } }],
    ['27b', 'V2 · Source advanced · adding an exclusion', 'V2', { v2: { src: 'adding' } }],
    ['27c', 'V2 · Source advanced · rescan in progress', 'V2', { v2: { src: 'rescan' } }],
    ['27d', 'V2 · Source advanced · source offline', 'V2', { v2: { src: 'offline' } }]
  ];
  // v5.0 review frames: same app, staged states (Stage 7).
  (() => { const P = id => Object.assign({}, (PRESETS.find(x => x[0] === id) || [0, 0, 0, {}])[3]);
    const R = [
      ['50a', 'v5.0 review · 01 Home', P('30a')],
      ['50b', 'v5.0 review · 02 All Music', P('30d')],
      ['50c', 'v5.0 review · 03 Albums · grid', P('04a')],
      ['50d', 'v5.0 review · 04 Albums · expanded preview', P('12a')],
      ['50e', 'v5.0 review · 05 Album detail', P('03a')],
      ['50f', 'v5.0 review · 06 Artists', P('04d')],
      ['50g', 'v5.0 review · 07 Artist detail', P('03c')],
      ['50h', 'v5.0 review · 08 Favorites · tracks', P('30f')],
      ['50i', 'v5.0 review · 09 Playlist detail', P('03e')],
      ['50j', 'v5.0 review · 10 Queue + Now Playing', Object.assign(P('30d'), { queueTab: 'queue' })],
      ['50k', 'v5.0 review · 11 Info panel', Object.assign(P('03a'), { queueTab: 'info' })],
      ['50l', 'v5.0 review · 12 Settings', P('11f')],
      ['50m', 'v5.0 review · 13 Global search', P('07a')],
      ['50n', 'v5.0 review · 14 Dark · album detail', Object.assign(P('10b'), { theme: 'dark' })],
      ['50o', 'v5.0 review · 15 Compact workspace 1100×700', Object.assign(P('02h'), { density: 'compact' })],
      ['50p', 'v5.0 review · 16 States · missing file in album', P('13e')]
    ].map(r => [r[0], r[1], 'V1', r[2]]);
    PRESETS.splice(1, 0, ...R); })();

  const M = {
    LIGHT, DARK, ACC, COLS, DEF, SRC, LIB, PRESETS,

    xcMount() {
      window.__xc = this;
      const go = () => {
        if (!window.XCD) return setTimeout(go, 30);
        this.prep();
        let saved = {}; try { saved = JSON.parse(localStorage.getItem('xc-mp-v50') || '{}'); } catch (e) {}
        try { this._prefs = JSON.parse(localStorage.getItem('xc-mp-v50-prefs') || '{}'); } catch (e) { this._prefs = {}; }
        const st0 = this.preset(saved.preset || '02a'), R = this._neutral ? this.restoreSession() : null;
        this.setState({ ready: true, vw: innerWidth, vh: innerHeight, sw: Math.max(200, Math.min(360, saved.sw || 248)), qw: Math.max(280, Math.min(440, saved.qw || 320)), fitPref: saved.fit !== false, pinH: saved.pinH || 150, splitW: 320, ...st0, ...(R ? R.patch : {}) }, () => { if (R) { this.toastMsg(R.notes.length ? R.notes[0] : 'Restored your last session from this browser’s storage · playback is paused'); R.notes.slice(1).forEach(n => this.say(n)); } });
        this._ph = () => this.saveSession(); addEventListener('pagehide', this._ph);
      };
      go();
      this._rs = () => this.setState({ vw: innerWidth, vh: innerHeight }); addEventListener('resize', this._rs);
      this._kd = e => this.key(e); addEventListener('keydown', this._kd);
      this._qpd = e => { if (this.state.qSel && !(e.target.closest && e.target.closest('[data-qrow]'))) this.setState({ qSel: null }); }; addEventListener('pointerdown', this._qpd, true);
      this._pm = e => this.dragMove(e); this._pu = () => { if (this._rz) { const col = this._rz.kind === 'col'; this._rz = null; this.setState({ resizing: null }); if (col) this.savePrefs(); } };
      addEventListener('pointermove', this._pm); addEventListener('pointerup', this._pu);
      this.timer = setInterval(() => this.tick(), 1000);
    },
    xcUnmount() { if (this._ph) removeEventListener('pagehide', this._ph); clearTimeout(this._sessT); removeEventListener('pointerdown', this._qpd, true); removeEventListener('resize', this._rs); removeEventListener('keydown', this._kd); removeEventListener('pointermove', this._pm); removeEventListener('pointerup', this._pu); clearInterval(this.timer); },
    xcUpdate() {
      const s = this.state, ps = this._prev || {}; this._prev = s; if (!s.ready) return;
      this.applyVars();
      const el = this.tblRef.current; if (el && Math.abs(el.offsetTop - (s.tblTop || 0)) > 1) this.setState({ tblTop: el.offsetTop });
      if (s.ws.t === 'albums' || s.ws.t === 'artists') { const mk = s.ws.t, sel = s.splitSel[mk], was = ps.ws && ps.ws.t === mk && ps.modes && ps.modes[mk] === 'split'; if (s.modes[mk] === 'split' && (!was || (ps.splitSel && ps.splitSel[mk] !== sel && this._revealNext))) { this._revealNext = false; setTimeout(() => this.revealSplit(), 30); } }
      if (s.palette && (!ps.palette || ps.preset !== s.preset) && this.palRef.current) setTimeout(() => this.palRef.current && this.palRef.current.focus(), 0);
      if (s.albPrev && (!ps.albPrev || ps.albPrev.key !== s.albPrev.key)) setTimeout(() => { const c = this.wsRef.current, el = c && c.querySelector('[data-albprev]'); if (!el) return; const sc = this.L.scale || 1, cr = c.getBoundingClientRect(), er = el.getBoundingClientRect(), top = (er.top - cr.top) / sc, bot = (er.bottom - cr.top) / sc, h = c.clientHeight; if (bot > h) c.scrollTop += Math.min(top - 8, bot - h + 16); else if (top < 0) c.scrollTop += top - 8; }, 40);
      // Focus returns to the control that opened an overlay when the overlay closes and focus would otherwise be lost.
      ['menu', 'palette', 'pop', 'setOpen', 'confirm', 'tvDlg', 'notif'].forEach(k => { const was = !!ps[k], is = !!s[k]; this._ovr = this._ovr || {}; if (!was && is) this._ovr[k] = document.activeElement; if (was && !is) { const op = this._ovr[k]; this._ovr[k] = null; setTimeout(() => { const a = document.activeElement; if (op && document.contains(op) && op.focus && (!a || a === document.body || !document.contains(a))) op.focus({ preventScroll: true }); }, 0); } });
      if (this._neutral && !this._sessT) this._sessT = setTimeout(() => { this._sessT = null; this.saveSession(); }, 1500);
      if (ps.preset !== s.preset || ps.sw !== s.sw || ps.qw !== s.qw || ps.pinH !== s.pinH) { try { localStorage.setItem('xc-mp-v50', JSON.stringify({ fit: s.fitPref !== false, preset: s.preset, sw: s.sw, qw: s.qw, pinH: s.pinH })); } catch (e) {} }
    },

    applyVars() {
      const el = this.rootRef.current; if (!el) return;
      const s = this.state, dark = s.theme === 'dark', T = dark ? DARK : LIGHT, acc = ACC[s.accent][dark ? 1 : 0], key = s.theme + s.accent;
      if (this._vk === key) return; this._vk = key;
      const D = this.D;
      Object.entries(T).forEach(([k, v]) => el.style.setProperty('--' + k, v));
      el.style.setProperty('--acc', acc);
      el.style.setProperty('--accbg', D.toHex(D.mix(D.hex(acc), D.hex(T.panel), dark ? 0.8 : 0.89)));
      el.style.setProperty('--onacc', dark ? '#111114' : '#FFFFFF');
      el.style.colorScheme = dark ? 'dark' : 'light';
    },

    sortName: n => n.replace(/^The\s+/i, ''),
    letter(n) { const c = (n || '').normalize('NFD')[0] || ''; if (/[A-Za-z]/.test(c)) return c.toUpperCase(); if (/[0-9]/.test(c)) return '#'; return '…'; },
    fmtT(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
    dstr(days) { const d = new Date(2026, 9, 24 - days); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); },
    mins(sec) { const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; },

    prep() {
      const D = window.XCD; this.D = D;
      D.albums.forEach((a, i) => {
        // genre comes from the library; src assigns each album to one of the prototype's three source folders.
        a.src = i % 7 === 5 ? 'archive' : (i % 4 === 3 ? 'vinyl' : 'music'); a.genreDir = String(a.genre || 'Unknown genre').replace(/\s*\/\s*/g, ', ');
        // The supplied metadata has no file format, bitrate or sample rate; these stay empty rather than invented.
        a.fmt = null; a.fmtLabel = '—'; a.badge = ''; a.type = 'Album';
        a.letter = this.letter(a.title); a.aLetter = this.letter(this.sortName(a.artist));
      });
      D.tracks.forEach(t => {
        const a = D.albumById[t.albumId]; t.al = a; t.year = a.year; t.genre = a.genre;
        t.ext = ''; t.file = String(t.no).padStart(2, '0') + ' - ' + t.title;
        t.kbps = 0; t.mb = 0; t.size = '—'; t.rateS = '—'; t.bitsS = '—';
        t.lastD = t.plays ? (t.plays * 7) % 60 : null; t.rating = t.plays > 70 ? 4 : t.plays > 40 ? 3 : 0;
      });
      const ord = D.tracks.slice().sort((x, y) => this.sortName(x.al.artist).localeCompare(this.sortName(y.al.artist)) || x.al.year - y.al.year || x.disc - y.disc || x.no - y.no);
      this.allIds = ord.map(t => t.id);
      this.artists = D.artists.map(ar => {
        const als = ar.albums.map(id => D.albumById[id]);
        const plays = als.reduce((n, a) => n + a.tracks.reduce((m, id) => m + D.byId[id].plays, 0), 0);
        const sec = als.reduce((n, a) => n + a.minutes, 0);
        return { name: ar.name, sort: this.sortName(ar.name), letter: this.letter(this.sortName(ar.name)), albums: ar.albums, tracks: ar.tracks, plays, sec, added: Math.min(...als.map(a => a.added)), img: (() => { const f = als.reduce((m, a) => a.idx < m.idx ? a : m); return f.idx % 3 === 0 ? f.art : null; })(), mono: ar.name.split(/\s+/).filter(w => w !== '&').map(w => w[0]).slice(0, 2).join('').toUpperCase() };
      }).sort((a, b) => { const o = x => x.letter === '…' ? 2 : x.letter === '#' ? 0 : 1; return o(a) - o(b) || a.sort.localeCompare(b.sort); });
      this.artistBy = {}; this.artists.forEach(a => this.artistBy[a.name] = a);
      // Library totals come from the loaded data so the header, table count and settings agree.
      const secAll = D.tracks.reduce((n, t) => n + t.dur, 0);
      this.LIB = { albums: D.albums.length.toLocaleString(), artists: this.artists.length.toLocaleString(), tracks: D.tracks.length.toLocaleString(), hours: Math.round(secAll / 3600).toLocaleString() + ' h' };
      this.fold = {};
      const add = (id, name, parent, src) => { if (!this.fold[id]) { this.fold[id] = { id, name, parent, src, kids: [], albumId: null, mb: 0, n: 0 }; if (parent) this.fold[parent].kids.push(id); } return this.fold[id]; };
      SRC.forEach(s => add(s.id, s.name, null, s.id));
      D.albums.forEach(a => {
        const g = add(a.src + '/' + a.genreDir, a.genreDir, a.src, a.src), ar = add(g.id + '/' + a.artist, a.artist, g.id, a.src);
        const al = add(ar.id + '/' + a.year + ' - ' + a.title, a.year + ' - ' + a.title, ar.id, a.src); al.albumId = a.id; a.folder = al.id;
        const mb = a.tracks.reduce((n, id) => n + D.byId[id].mb, 0); a.mb = mb;
        let f = al; while (f) { f.mb += mb; f.n += a.tracks.length; f = f.parent ? this.fold[f.parent] : null; }
      });
      Object.values(this.fold).forEach(f => f.kids.sort((x, y) => this.fold[x].name.localeCompare(this.fold[y].name)));
      this.plFolders = [{ id: 'f1', name: 'Moods', kids: ['p1', 'p2'] }, { id: 'f2', name: 'Archive', kids: ['p3'] }];
      this.plRoot = ['p4'];
      D.playlists.forEach(p => { p.desc = p.id === 'p1' ? 'Long, low records for the motorway after dark.' : ''; });
      { const mt = D.byId[D.albums[0].tracks[4]], ma = mt.al; this.MISS = { id: 'MISS', title: mt.title, file: SRC.find(x => x.id === ma.src).path + '\\' + ma.genreDir + '\\' + ma.artist + '\\' + ma.year + ' - ' + ma.title + '\\' + mt.file }; }
    },

    base() {
      const D = this.D, a0 = D.albums[0];
      return {
        preset: '02a', sheet: false, mini: false, fw: 1440, fh: 900, theme: 'light', accent: 'cobalt', devLost: false, motion: (this._prefs && this._prefs.motion) || 'system', panelAnim: false, density: (this._prefs && this._prefs.density) || 'balanced', appState: 'normal',
        ws: { t: 'home' }, hist: [{ t: 'home' }], hi: 0, navTab: 'artists', expanded: { 'Adrianne Lenker': true, 'Beach House': true }, pinsAll: false, hoverId: null, offIds: [], plExp: { f1: true, f2: false }, srcExp: { music: true, 'music/Indie folk': true, 'music/Indie folk/Adrianne Lenker': true }, focusKey: null,
        queueOpen: true, setOpen: false, setCat: 'general', albPrev: null, qDrawer: false, qSel: null, hovQ: null, syncCol: false, queueTab: (this._prefs && this._prefs.queueTab) || 'queue', qMulti: null, infoSrc: 'now', histOpen: false, railOpen: false, npOpen: false, npGrad: false, npLyrics: false, band: false,
        palette: null, palIdx: 0, menu: null, pop: null, notif: false, confirm: null, toast: null, sel: [], anchor: null, artSel: [], hovCard: null, hovRow: null,
        shelfTab: 'recent', shelfCollapsed: !!(this._prefs && this._prefs.shelfCollapsed), shelfMode: (this._prefs && this._prefs.shelfMode) || 'expanded', shelfEdge: null, modes: { albums: 'grid', artists: 'grid' }, splitSel: { albums: 'a0', artists: 'Adrianne Lenker' }, sorts: { all: { k: 'artist', d: 1 } }, dirSort: { albums: 'artist', artists: 'name' }, fmtF: 'all', srcF: 'all', filter: {}, cols: (this._prefs && this._prefs.cols) || {}, showAll: false,
        meta: null, merge: null, pinnedOpen: true, scroll: 0, tblTop: 0, dropT: null, drag: null,
        pins: [{ type: 'artist', id: 'Tim Hecker' }, { type: 'album', id: 'a36' }, { type: 'playlist', id: 'p1' }, { type: 'plfolder', id: 'f1' }, { type: 'album', id: 'a33' }],
        cur: a0.tracks[3], ctx: { name: a0.title, ids: a0.tracks.slice(), i: 3 }, upNext: [D.albums[3].tracks[2], D.albums[12].tracks[3], D.albums[16].tracks[1]], sHist: [],
        pos: 102, playing: true, shuffle: false, repeat: 'off', vol: 0.72, muted: false, favs: D.favs.slice(), favAlb: [], favArt: [], favLog: D.favs.map(id => ({ type: 'track', id })), favTab: 'overview', dev: 0, excl: true, srMode: 'match', rg: 'off', gapless: true, ratings: {}, plOrder: {}, plNames: {}, plDescs: {}, gradDefault: false, bandDefault: false,
        miniOpen: false, mainMin: false, quit: false, miniTop: true, focusWin: 'main', miniPos: null, miniDrag: false, outTip: false, hov: null, seeking: null, timeline: 'line', sync: null,
        ...(this.v2Base ? this.v2Base() : {}),
        colW: (this._prefs && this._prefs.colW) || {}, kbRow: null, qFocus: null, live: '', volMode: 'hw', eq: false, sigFix: 'live', artGroup: 'type', splitAway: false
      };
    },
    preset(id) {
      const p = PRESETS.find(x => x[0] === id) || PRESETS[1];
      const o = Object.assign({}, p[3]);
      const st = Object.assign(this.base(), o, { preset: p[0] });
      // Session persistence only runs on neutral review frames (size-only); frames that stage a specific state are never overwritten.
      this._neutral = Object.keys(o).every(k => k === 'fw' || k === 'fh');
      st.fit = o.fw ? false : (this.state.fitPref !== false); st.fitPref = this.state.fitPref;
      if (o.ws && o.ws.t === 'settings') { st.ws = { t: 'all' }; st.setOpen = true; st.setCat = o.setCat || 'appearance'; }
      if (st.ws && st.ws.t !== 'all') { st.hist = [st.ws]; st.hi = 0; }
      if (o.curPreset) { const a = this.D.albumById[o.curPreset]; st.cur = a.tracks[0]; st.ctx = { name: a.title, ids: a.tracks.slice(), i: 0 }; st.pos = 41; }
      // Missing-artwork frame swaps 12 albums to the shared placeholder; every other frame restores the real artwork.
      const PH = 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%27-10 -10 44 44%27 fill=%27none%27 stroke=%27%239A9FA8%27 stroke-width=%271.1%27%3E%3Ccircle cx=%2712%27 cy=%2712%27 r=%278.5%27/%3E%3Ccircle cx=%2712%27 cy=%2712%27 r=%272.5%27/%3E%3C/svg%3E") center / cover no-repeat var(--raised)';
      const byArtist = this.D.albums.slice().sort((x, y) => (this.sortName(x.artist) + x.title).localeCompare(this.sortName(y.artist) + y.title)), byAdded = this.D.albums.slice().sort((x, y) => x.added - y.added);
      const pick = new Set(); [1, 4].forEach(k => byAdded[k] && pick.add(byAdded[k].id)); [0, 2, 3, 6, 8, 11, 13, 16, 19, 22, 25, 28].forEach(k => { if (pick.size < 12 && byArtist[k]) pick.add(byArtist[k].id); });
      this.D.albums.forEach(a => { if (a._art === undefined) a._art = a.art; const m = !!o.artMiss && pick.has(a.id); a.art = m ? PH : a._art; a.noArt = m; });
      if (o.confLib) { const id = this.D.albums[12].tracks[3]; st.confirm = { lib: [id] }; }
      // Review-frame demo favourites: albums and artists picked from the demo library (fresh installs start with none).
      if (o.favDemo) { const A = this.D.albums, ids = [18, 11, 23, 2, 31].map(i => A[i] && A[i].id).filter(Boolean), arts = [...new Set([26, 9, 4, 39].map(i => A[i] && A[i].artist).filter(Boolean))]; st.favAlb = ids; st.favArt = arts; st.favLog = st.favLog.concat(ids.map(id => ({ type: 'album', id })), arts.map(id => ({ type: 'artist', id }))); }
      if (o.selPreset) { st.sel = this.allIds.slice(6, 10); st.anchor = st.sel[0]; }
      if (o.tblStates) { const ids = this.allIds; st.cur = ids[1]; st.ctx = { name: 'All Music', ids: ids.slice(), i: 1 }; st.pos = 64; st.sel = ids.slice(4, 7); st.anchor = ids[4]; st.hoverId = ids[8]; st.offIds = [ids[10]]; st.shelfCollapsed = true; }
      if (o.curLong) { const t = this.D.tracks.filter(x => this.playable(x.id)).reduce((m, x) => (x.title.length + x.artist.length > m.title.length + m.artist.length ? x : m)); const a = t.al; st.cur = t.id; st.ctx = { name: a.title, ids: a.tracks.slice(), i: Math.max(0, a.tracks.indexOf(t.id)) }; st.pos = 37; }
      if (st.miniOpen) { const sv = this.miniSaved && this.miniSaved(); if (sv) { st.miniPos = sv.pos || null; if (sv.top != null) st.miniTop = sv.top; } }
      if (o.pins8) st.pins = st.pins.concat([{ type: 'artist', id: 'Mogwai' }, { type: 'album', id: 'a14' }, { type: 'playlist', id: 'p2' }]);
      if (o.metaPreset) st.meta = { ids: this.D.albums[0].tracks.slice(2, 5) };
      if (o.menuPreset === 'track') st.menu = { x: 560, y: 330, type: 'track', id: this.allIds[8], key: 'all' };
      if (o.menuPreset === 'album') st.menu = { x: 520, y: 260, type: 'album', id: 'a3' };
      if (o.kbQueue) { st.qFocus = { kind: 'up', i: 1 }; st.qSel = { kind: 'up', i: 1, id: st.upNext[1] }; setTimeout(() => this.qFocusRow('up', 1), 120); }
      if (o.plSel) { const p = this.D.playlists.find(x => x.id === 'p1'); st.sel = [p.tracks[2]]; st.anchor = p.tracks[2]; st.kbRow = p.tracks[2]; }
      if (o.v2 && this.v2Preset) this.v2Preset(st, o.v2); if (st.appState === 'firstrun') st.pins = [];
      ['v2', 'kbQueue', 'plSel', 'curPreset', 'selPreset', 'metaPreset', 'menuPreset', 'tblStates', 'pins8', 'curLong'].forEach(k => delete st[k]);
      if (st.palette) st.palIdx = 0;
      return st;
    },
    applyPreset(id) { this._vk = null; const p = PRESETS.find(x => x[0] === id), y = p && p[3].wsScroll || 0; this.setState(this.preset(id), () => { if (this.wsRef.current) this.wsRef.current.scrollTop = y; setTimeout(() => { if (this.wsRef.current) this.wsRef.current.scrollTop = y; }, 60); }); },
    stepPreset(d) { const i = PRESETS.findIndex(p => p[0] === this.state.preset); const n = PRESETS[(i + d + PRESETS.length) % PRESETS.length]; this.applyPreset(n[0]); },

    // ---------- state helpers
    off(t) { return !!t && ((this.state.offIds || []).includes(t.id) || (this.state.appState === 'offline' && t.al && t.al.src === 'archive')); },
    offA(a) { return this.state.appState === 'offline' && a.src === 'archive'; },
    playable(id) { const t = this.D.byId[id]; return !!t && !t.missing && !this.off(t); },
    visAlbums() { const s = this.state, A = this.D.albums; if (s.appState === 'firstrun' || s.appState === 'loading') return []; if (s.appState === 'scanning') return A.filter(a => a.idx < 22); return A; },
    toastMsg(text, undo) { clearTimeout(this._tt); this.setState({ toast: { kind: 'msg', text, undo: undo || null } }); this._tt = setTimeout(() => this.setState(s => s.toast && s.toast.kind === 'msg' ? { toast: null } : null), undo ? 6000 : 3200); },
    savePrefs(patch) { const s = this.state; this._prefs = Object.assign({}, this._prefs, { cols: s.cols, colW: s.colW, shelfCollapsed: s.shelfCollapsed }, patch || {}); try { localStorage.setItem('xc-mp-v50-prefs', JSON.stringify(this._prefs)); } catch (e) {} },
    // Screen-reader announcement; the zero-width toggle makes a repeated message announce once more.
    say(text) { this._sayT = !this._sayT; this.setState({ live: text + (this._sayT ? '\u200B' : '') }); },
    trackCause(t) { if (!t) return null; if (t.missing) return { kind: 'missing', note: 'File missing · skipped', tip: 'The file isn’t at its last known path on a mounted drive. Playback skips it until you locate it.', fix: 'Locate…' }; if (this.off(t)) return { kind: 'offline', note: 'Drive offline · skipped', tip: (this.SRC.find(x => x.id === t.al.src) || {}).name + ' isn’t connected. Playback skips this track; reconnect the drive to play it.', fix: 'Reconnect' }; return null; },
    fixTrack(t) { const c = this.trackCause(t); if (!c) return; if (c.kind === 'missing') return this.toastMsg('Locate “' + t.title + '” — choose the file’s new location'); this.toastMsg('Archive Drive (E:) still not found. Connect it, then choose Check again.'); },

    // Favourites: tracks, albums and artists are independent lists; favLog keeps the order they were added.
    toggleFav(type, ids, quiet) {
      const s = this.state, key = type === 'track' ? 'favs' : type === 'album' ? 'favAlb' : 'favArt'; ids = [].concat(ids);
      const cur = s[key], allOn = ids.every(id => cur.includes(id)), set = new Set(ids), add = ids.filter(id => !cur.includes(id));
      const next = allOn ? cur.filter(x => !set.has(x)) : cur.concat(add);
      const log = allOn ? s.favLog.filter(x => !(x.type === type && set.has(x.id))) : s.favLog.concat(add.map(id => ({ type, id })));
      this.setState({ [key]: next, favLog: log }, () => this.saveSession());
      const D = this.D, nm = ids.length > 1 ? ids.length + (type === 'track' ? ' tracks' : type === 'album' ? ' albums' : ' artists') : type === 'track' ? '“' + D.byId[ids[0]].title + '”' : type === 'album' ? '“' + D.albumById[ids[0]].title + '”' : ids[0];
      if (!quiet) this.toastMsg(allOn ? nm + ' removed from Favorites. Still in your library, playlists and queue.' : nm + ' added to Favorites');
      else this.say(allOn ? nm + ' removed from Favorites' : nm + ' added to Favorites');
    },
    openFav(tab) { if (this.state.ws.t === 'fav') return this.setState({ favTab: tab }); this.setState({ favTab: tab }, () => this.go({ t: 'fav' })); },
    goAllSorted(k, d) { this.setState({ sorts: { ...this.state.sorts, all: { k, d } } }, () => { this.go({ t: 'all' }); this.toastMsg('All Music sorted by ' + this.COLS[k].l + '. Use Sort to return to library order.'); }); },
    go(ws) {
      if (ws.t === 'settings') return this.openSettings();
      clearTimeout(this._cT);
      const s = this.state;
      // Re-selecting the current destination is not navigation: no new history entry, local state kept.
      if (JSON.stringify(ws) === JSON.stringify(s.ws)) return this.setState({ menu: null, palette: null, pinsAll: false, railOpen: false });
      this.histSnap(); const hist = s.hist.slice(0, s.hi + 1); hist.push(ws); this._hs = (this._hs || []).slice(0, s.hi + 1);
      // Returning to a destination visited earlier (not via Back) brings back its scroll and selection too.
      const mem = (this._vm || {})[JSON.stringify(ws)], sc = mem ? mem.scroll : 0;
      this.setState({ ws, hist, hi: hist.length - 1, albPrev: null, pinsAll: false, npOpen: false, sel: mem ? mem.sel : [], anchor: mem ? mem.anchor : null, artSel: mem ? mem.artSel : [], railOpen: false, menu: null, palette: null, scroll: sc, showAll: mem ? mem.showAll : false, meta: null, kbRow: null }, () => requestAnimationFrame(() => { if (this.wsRef.current) this.wsRef.current.scrollTop = sc; }));
    },
    // Each history entry keeps its own scroll, selection and preview; filters, sorts, columns and tree expansion are already per-view state.
    histSnap() { const s = this.state, w = this.wsRef.current; this._hs = this._hs || []; this._hs[s.hi] = { scroll: w ? w.scrollTop : 0, sel: s.sel.slice(), anchor: s.anchor, albPrev: s.albPrev, artSel: s.artSel.slice(), showAll: s.showAll }; this._vm = this._vm || {}; this._vm[JSON.stringify(s.ws)] = this._hs[s.hi]; },
    // ---------- session persistence (browser localStorage in this prototype; a desktop build would write the same record to its settings file)
    saveSession() {
      const s = this.state; if (!s.ready || !this._neutral) return;
      const S = { v: 1, savedAt: Date.now(), ws: s.ws, navTab: s.navTab, expanded: s.expanded, plExp: s.plExp, srcExp: s.srcExp, queueOpen: s.queueOpen, shelfTab: s.shelfTab, sorts: s.sorts,
        cur: s.cur, pos: Math.floor(s.pos || 0), ctx: s.ctx, upNext: s.upNext, sHist: s.sHist.slice(-50), shuffle: s.shuffle, repeat: s.repeat, vol: s.vol, muted: s.muted, dev: s.dev, excl: s.excl, srMode: s.srMode, favs: s.favs, favAlb: s.favAlb, favArt: s.favArt, favLog: s.favLog, favTab: s.favTab };
      try { localStorage.setItem('xc-mp-v50-session-lib1', JSON.stringify(S)); } catch (e) {}
    },
    // Every stored reference is checked against the current library before use. Playback always comes back paused.
    restoreSession() {
      let S = null; try { S = JSON.parse(localStorage.getItem('xc-mp-v50-session-lib1') || 'null'); } catch (e) { S = null; }
      if (!S || S.v !== 1) return null;
      const D = this.D, ok = id => typeof id === 'string' && !!D.byId[id], P = { playing: false }, notes = [];
      const wsOk = w => !!w && (['home', 'fav', 'all', 'albums', 'artists', 'history', 'genres', 'dups'].includes(w.t) || (w.t === 'album' && !!D.albumById[w.id]) || (w.t === 'artist' && !!this.artistBy[w.id]) || (w.t === 'playlist' && D.playlists.some(p => p.id === w.id)) || (w.t === 'folder' && !!this.fold[w.id]) || (w.t === 'genre' && D.albums.some(a => a.genre === w.id)));
      // Favourites: keep only references that still exist in the library.
      if (Array.isArray(S.favs)) P.favs = S.favs.filter(ok); if (Array.isArray(S.favAlb)) P.favAlb = S.favAlb.filter(id => !!D.albumById[id]); if (Array.isArray(S.favArt)) P.favArt = S.favArt.filter(n => !!this.artistBy[n]);
      if (Array.isArray(S.favLog)) P.favLog = S.favLog.filter(x => x && (x.type === 'track' ? ok(x.id) : x.type === 'album' ? !!D.albumById[x.id] : !!this.artistBy[x.id])); if (['overview', 'tracks', 'albums', 'artists'].includes(S.favTab)) P.favTab = S.favTab;
      if (S.ws) { if (wsOk(S.ws)) { P.ws = S.ws; P.hist = [S.ws]; P.hi = 0; } else notes.push('The page you had open is no longer in the library, so All Music is open instead.'); }
      if (S.cur && ok(S.cur) && this.playable(S.cur)) {
        P.cur = S.cur; P.pos = Math.max(0, Math.min(D.byId[S.cur].dur - 1, S.pos || 0));
        const ids = S.ctx && Array.isArray(S.ctx.ids) ? S.ctx.ids.filter(ok) : [], i = ids.indexOf(S.cur);
        P.ctx = i >= 0 ? { name: S.ctx.name || '', ids, i } : { name: (S.ctx && S.ctx.name) || D.byId[S.cur].album, ids: [S.cur].concat(ids), i: 0 };
      } else { P.cur = null; P.ctx = null; P.pos = 0; if (S.cur) notes.push('The track you were playing is unavailable, so nothing is loaded. Your queue was kept.'); }
      if (Array.isArray(S.upNext)) { const u = S.upNext.filter(ok); if (u.length < S.upNext.length) notes.push((S.upNext.length - u.length) + ' queued tracks are no longer in the library and were left out.'); P.upNext = u; }
      if (Array.isArray(S.sHist)) P.sHist = S.sHist.filter(ok);
      if (typeof S.shuffle === 'boolean') P.shuffle = S.shuffle; if (['off', 'all', 'one'].includes(S.repeat)) P.repeat = S.repeat;
      if (typeof S.vol === 'number') P.vol = Math.max(0, Math.min(1, S.vol)); if (typeof S.muted === 'boolean') P.muted = S.muted;
      if (Number.isInteger(S.dev) && S.dev >= 0 && S.dev < D.devices.length) { P.dev = S.dev; if (typeof S.excl === 'boolean') P.excl = S.excl && !!this.CAPS[S.dev].excl; }
      else if (S.dev != null) { P.dev = 0; notes.push('Your preferred output device wasn’t found, so ' + D.devices[0] + ' is used.'); }
      if (['match', 'fixed', 'max'].includes(S.srMode)) P.srMode = S.srMode;
      if (['artists', 'playlists', 'sources'].includes(S.navTab)) P.navTab = S.navTab;
      if (S.expanded && typeof S.expanded === 'object') { P.expanded = {}; Object.keys(S.expanded).forEach(k => { if (this.artistBy[k]) P.expanded[k] = !!S.expanded[k]; }); }
      if (S.plExp && typeof S.plExp === 'object') P.plExp = S.plExp; if (S.srcExp && typeof S.srcExp === 'object') P.srcExp = S.srcExp;
      if (typeof S.queueOpen === 'boolean') P.queueOpen = S.queueOpen; if (['recent', 'continue', 'rediscover', 'most'].includes(S.shelfTab)) P.shelfTab = S.shelfTab;
      if (S.sorts && typeof S.sorts === 'object') { P.sorts = {}; Object.keys(S.sorts).forEach(k => { const o = S.sorts[k]; if (o === null || (o && this.COLS[o.k] && (o.d === 1 || o.d === -1))) P.sorts[k] = o; }); }
      return { patch: P, notes };
    },
    histGo(i) {
      const s = this.state; if (i < 0 || i >= s.hist.length || i === s.hi) return; this.histSnap();
      const snap = (this._hs || [])[i] || { scroll: 0, sel: [], anchor: null, albPrev: null, artSel: [], showAll: false };
      this.setState({ hi: i, ws: s.hist[i], npOpen: false, menu: null, palette: null, sel: snap.sel, anchor: snap.anchor, albPrev: snap.albPrev, artSel: snap.artSel, showAll: snap.showAll, scroll: snap.scroll, kbRow: null }, () => requestAnimationFrame(() => { if (this.wsRef.current) this.wsRef.current.scrollTop = snap.scroll; }));
    },
    back() { this.histGo(this.state.hi - 1); },
    fwd() { this.histGo(this.state.hi + 1); },
    // Reveal never touches playback or the queue: it scrolls the current list if the track is in it, otherwise opens its album.
    revealTrack(id) {
      const t = this.D.byId[id]; if (!t) return;
      const place = () => { const w = this.wsRef.current, ids = this.lastIds || [], i = ids.indexOf(id); if (!w || i < 0) return false; w.scrollTop = Math.max(0, (this.state.tblTop || 0) + 32 + i * this.rowH() - w.clientHeight / 2); this.setState({ kbRow: id, scroll: w.scrollTop }, () => requestAnimationFrame(() => { const el = w.querySelector('[data-tid="' + id + '"]'); if (el) { w.scrollTop = Math.max(0, el.offsetTop - w.clientHeight / 2); this.setState({ scroll: w.scrollTop }); } })); return true; };
      if (place()) return this.say('Showing ' + t.title + ' in this list');
      this.go({ t: 'album', id: t.albumId }); setTimeout(() => { place(); this.say('Showing ' + t.title + ' in ' + t.album); }, 80);
    },
    motionReduced() { const m = this.state.motion; return m === 'reduce' || (m !== 'full' && !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); },
    scrollBehavior() { return this.motionReduced() ? 'auto' : 'smooth'; },
    revealNow() { if (this.state.cur) this.revealTrack(this.state.cur); },

    playList(ids, i, name) {
      if (!ids.length) return; i = Math.max(0, i);
      const s = this.state, id = ids[i];
      if (!this.playable(id)) { const t = this.D.byId[id]; return this.toastMsg(t && t.missing ? 'File not found — this track is skipped' : 'This file is on an offline drive'); }
      this.setState({ cur: id, ctx: { name, ids: ids.slice(), i }, sHist: s.cur ? s.sHist.concat(s.cur) : s.sHist, pos: 0, playing: true, shuffle: false }); this.logPlay(id);
    },
    // History and play counts start empty (none supplied) and fill from this session's simulated playback.
    logPlay(id) { const D = this.D, t = id && D.byId[id]; if (!t) return; let d = D.history[0]; if (!d || d.day !== 0) { d = { day: 0, label: 'Today', rows: [] }; D.history.unshift(d); } const n = new Date(); d.rows.unshift({ tid: id, time: String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0') }); t.plays = (t.plays || 0) + 1; t.lastD = 0; },
    playAlbum(id, shuffle) { const a = this.D.albumById[id]; let ids = a.tracks.slice(); if (shuffle) ids = this.shuf(ids); this.playList(ids.filter(x => this.playable(x)).length ? ids : ids, Math.max(0, ids.findIndex(x => this.playable(x))), a.title); if (shuffle) this.setState({ shuffle: true }); },
    shuf(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    // Queue policy (no documented policy existed, so this is the default): Play starts the chosen track now, keeps manual Up next entries,
    // then continues the new context. Play next inserts at the front of Up next. Add to queue appends to Up next, before the context continuation.
    addQ(ids) { const s = this.state, before = s.upNext.slice(); this.setState({ upNext: s.upNext.concat(ids) }); this.toastMsg(ids.length === 1 ? 'Added to Up next' : 'Added ' + ids.length + ' tracks to Up next', () => this.setState({ upNext: before })); },
    playNext(ids) { const s = this.state, before = s.upNext.slice(); this.setState({ upNext: ids.concat(s.upNext) }); this.toastMsg(ids.length === 1 ? 'Playing next' : ids.length + ' tracks will play next', () => this.setState({ upNext: before })); },
    toggle() { const s = this.state; if (s.devLost && !s.playing) return this.toastMsg('Can’t play: ' + this.D.devices[s.dev] + ' is disconnected. Reconnect it or choose another output.'); if (!s.cur) { if (this.lastIds && this.lastIds.length) this.playList(this.lastIds, 0, this.lastName || 'All Music'); return; } this.setState({ playing: !s.playing }); },
    next(manual) {
      const s = this.state; let up = s.upNext.slice(), cur = null, ctx = s.ctx, toast = null;
      while (up.length) { const id = up.shift(); if (this.playable(id)) { cur = id; break; } toast = { kind: 'missing', id }; }
      if (!cur && ctx) { let j = ctx.i + 1; while (j < ctx.ids.length && !this.playable(ctx.ids[j])) { toast = { kind: 'missing', id: ctx.ids[j] }; j++; } if (j < ctx.ids.length) { cur = ctx.ids[j]; ctx = { ...ctx, i: j }; } else if (s.repeat === 'all') { cur = ctx.ids[0]; ctx = { ...ctx, i: 0 }; } }
      if (!cur) return this.setState({ playing: false, pos: 0, upNext: up, toast: { kind: 'msg', text: 'End of queue' } });
      this.setState({ cur, ctx, upNext: up, sHist: s.sHist.concat(s.cur), pos: 0, toast: toast || s.toast }); this.logPlay(cur);
    },
    prev() { const s = this.state; if (!s.cur) return; if (s.pos > 3 || !s.ctx || s.ctx.i === 0) return this.setState({ pos: 0 }); const i = s.ctx.i - 1; this.setState({ cur: s.ctx.ids[i], ctx: { ...s.ctx, i }, pos: 0 }); },
    tick() { const s = this.state; if (!s.ready || !s.playing || !s.cur) return; const t = this.D.byId[s.cur]; if (s.pos + 1 >= t.dur) { if (s.repeat === 'one') return this.setState({ pos: 0 }); return this.next(); } this.setState({ pos: s.pos + 1 }); },
    toggleShuffle() {
      const s = this.state; if (!s.ctx) return this.setState({ shuffle: !s.shuffle });
      if (!s.shuffle) { const done = s.ctx.ids.slice(0, s.ctx.i + 1), rest = this.shuf(s.ctx.ids.slice(s.ctx.i + 1)); this.setState({ shuffle: true, ctx: { ...s.ctx, orig: s.ctx.ids, ids: done.concat(rest) } }); }
      else { const o = s.ctx.orig || s.ctx.ids; this.setState({ shuffle: false, ctx: { ...s.ctx, ids: o, i: Math.max(0, o.indexOf(s.cur)) } }); }
    },

    openSettings(cat) { this.setState({ setOpen: true, setCat: cat || this.state.setCat || 'general', menu: null, palette: null, pop: null, notif: false }); },
    togglePrev(key, id) { const p = this.state.albPrev; this.setState({ albPrev: p && p.key === key ? null : { key, id }, hovCard: null }); },
    rowClick(e, id, ids) {
      const s = this.state; this.lastIds = ids;
      if (e.shiftKey && s.anchor) { const a = ids.indexOf(s.anchor), b = ids.indexOf(id); if (a > -1 && b > -1) { const r = ids.slice(Math.min(a, b), Math.max(a, b) + 1); return this.setState({ sel: e.ctrlKey || e.metaKey ? [...new Set(s.sel.concat(r))] : r, kbRow: null }); } }
      if (e.ctrlKey || e.metaKey) { const sel = s.sel.includes(id) ? s.sel.filter(x => x !== id) : s.sel.concat(id); return this.setState({ sel, anchor: id, kbRow: null }); }
      this.setState({ sel: [id], anchor: id, artSel: [], kbRow: null });
    },
    openMenu(e, type, id, extra) {
      e.preventDefault(); e.stopPropagation();
      const r = this.appRef.current.getBoundingClientRect(), sc = this.L.scale;
      this._menuKb = false;
      this.setState({ menu: Object.assign({ x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc, type, id, sub: null }, extra || {}), pop: null, notif: false });
    },
    // Opens a menu next to an element, from the keyboard (Shift+F10 / Menu key); focus moves to the first item.
    menuAt(el, type, id, extra) {
      const r = this.appRef.current.getBoundingClientRect(), sc = this.L.scale; let x = 240, y = 200;
      if (el) { const er = el.getBoundingClientRect(); x = (er.left - r.left) / sc + 48; y = (er.bottom - r.top) / sc - 4; }
      this._menuKb = true; this.setState({ menu: Object.assign({ x, y, type, id, sub: null }, extra || {}), pop: null, notif: false }, () => this.menuFocus(0));
    },
    menuFocus(d) { const m = this.rootRef.current && this.rootRef.current.querySelector('[data-menu="main"]'); if (!m) return; const b = [...m.querySelectorAll('button:not(:disabled)')]; if (!b.length) return; let i = b.indexOf(document.activeElement); i = d === 0 ? 0 : (i + d + b.length) % b.length; b[i].focus(); },
    menuKey(e) { const k = e.key; if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); return this.menuFocus(k === 'ArrowDown' ? 1 : -1); } if (k === 'Escape' || k === 'Tab') { e.preventDefault(); e.stopPropagation(); this.setState({ menu: null }); if (this._menuOpener && this._menuOpener.focus) this._menuOpener.focus(); } },
    kbMenu() {
      const s = this.state, a = document.activeElement; this._menuOpener = a;
      const q = a && a.closest && a.closest('[data-qkey]'); if (q && s.qFocus) { const r = this.qRows().find(x => x.kind === s.qFocus.kind && x.i === s.qFocus.i); if (r) return this.menuAt(q, 'qrow', r.id, { kind: r.kind, i: r.i }); }
      if (!s.sel.length) return; const id = s.kbRow && s.sel.includes(s.kbRow) ? s.kbRow : s.sel[s.sel.length - 1];
      const el = this.wsRef.current && this.wsRef.current.querySelector('[data-tid="' + id + '"]'); this.menuAt(el, 'track', id, { key: this.lastKey });
    },
    sortBy(key, k) { const s = this.state, o = s.sorts[key]; let n; if (!o || o.k !== k) n = { k, d: 1 }; else if (o.d === 1) n = { k, d: -1 }; else n = null; this.setState({ sorts: { ...s.sorts, [key]: n } }); },
    sv(k, t, x) {
      switch (k) { case 'num': return t.disc * 100 + t.no; case 'dur': return t.dur; case 'year': return t.year; case 'plays': return t.plays; case 'added': return -t.al.added; case 'last': return t.lastD == null ? 1e9 : t.lastD; case 'size': return t.mb; case 'bitrate': return t.kbps; case 'rating': return -(this.state.ratings[t.id] ?? t.rating);
        case 'artist': return this.sortName(t.artist).toLowerCase(); case 'album': return t.album.toLowerCase(); case 'format': return t.al.fmtLabel; case 'rate': return t.al.rate; case 'filename': return t.file; case 'played': return x.time || ''; default: return (t[k] || '').toString().toLowerCase(); }
    },

    // ---------- drag
    dragStart(e, ids, kind, src) { this.dragSrc = src || null; this.dragIds = ids; this.dragKind = kind || 'tracks'; try { e.dataTransfer.setData('text/plain', ids.join(',')); e.dataTransfer.effectAllowed = 'copyMove'; } catch (x) {} this.setState({ drag: { kind: this.dragKind, n: ids.length } }); },
    dragEnd() { this.dragIds = null; this.dragSrc = null; this.setState({ drag: null, dropT: null }); },
    over(key, kinds) { return e => { if (!this.dragIds || (kinds && !kinds.includes(this.dragKind))) { e.dataTransfer.dropEffect = 'none'; return; } e.preventDefault(); e.dataTransfer.dropEffect = this.dragSrc ? 'move' : 'copy'; if (this.state.dropT !== key) this.setState({ dropT: key }); }; },
    bad() { return e => { e.dataTransfer.dropEffect = 'none'; if (this.state.dropT !== 'x') this.setState({ dropT: 'x' }); }; },
    dropTo(target, arg) {
      return e => {
        e.preventDefault(); e.stopPropagation(); const ids = this.dragIds || [], kind = this.dragKind, src = this.dragSrc, s = this.state; this.dragEnd();
        if (target === 'queue') { if (src && src.kind === 'from') return this.qMove(src, ids, null); if (src) return; return this.addQ(ids); }
        if (target === 'uprow') return this.qMove(src, ids, arg);
        if (target === 'upend') return this.qMove(src, ids, null);
        if (target === 'pin') { const pin = kind === 'playlist' ? { type: 'playlist', id: ids[0] } : kind === 'artist' ? { type: 'artist', id: ids[0] } : { type: 'album', id: this.D.byId[ids[0]].albumId }; if (!s.pins.some(p => p.type === pin.type && p.id === pin.id)) this.setState({ pins: s.pins.concat(pin) }); return this.toastMsg('Pinned'); }
        if (target === 'playlist') { const p = this.D.playlists.find(x => x.id === arg); p.tracks = p.tracks.concat(ids); this.forceUpdate(); return this.toastMsg('Added ' + ids.length + (ids.length === 1 ? ' track' : ' tracks') + ' to ' + p.name); }
        if (target === 'plfolder') { const pid = ids[0]; this.plFolders.forEach(f => f.kids = f.kids.filter(k => k !== pid)); this.plRoot = this.plRoot.filter(k => k !== pid); this.plFolders.find(f => f.id === arg).kids.push(pid); this.setState({ plExp: { ...s.plExp, [arg]: true } }); return this.toastMsg('Moved to ' + this.plFolders.find(f => f.id === arg).name); }
        if (target === 'plrow') { const p = this.D.playlists.find(x => x.id === arg.pid); let order = p.tracks.filter(x => !ids.includes(x)); const at = order.indexOf(arg.before); order.splice(at < 0 ? order.length : at, 0, ...ids); p.tracks = order; return this.forceUpdate(); }
      };
    },
    // ---------- queue: move/remove (current track is never touched)
    qOver(key) { return e => { e.stopPropagation(); if (!this.dragIds || this.dragKind !== 'tracks') { e.dataTransfer.dropEffect = 'none'; return; } e.preventDefault(); e.dataTransfer.dropEffect = this.dragSrc ? 'move' : 'copy'; if (this.state.dropT !== key) this.setState({ dropT: key }); }; },
    qBlock() { return e => { if (!this.dragSrc) return; e.stopPropagation(); e.dataTransfer.dropEffect = 'none'; if (this.state.dropT) this.setState({ dropT: null }); }; },
    qMove(src, ids, at) {
      const s = this.state; let arr = s.upNext.map((id, j) => ({ id, j })), ctx = s.ctx; const lim = at == null ? Infinity : at;
      if (src && src.kind === 'up') { if (s.upNext[src.i] !== src.id) return; arr = arr.filter(x => x.j !== src.i); ids = [src.id]; }
      else { arr = arr.filter(x => !ids.includes(x.id)); if (src && src.kind === 'from') { if (!ctx) return; const ci = ctx.ids.slice(), p = ctx.i + 1 + src.i; if (ci[p] !== src.id) return; ci.splice(p, 1); ctx = { ...ctx, ids: ci }; } }
      const up = arr.map(x => x.id); up.splice(arr.filter(x => x.j < lim).length, 0, ...ids);
      this.setState({ upNext: up, ctx, qSel: null });
    },
    qList(kind) { const s = this.state; return kind === 'up' ? s.upNext : kind === 'from' && s.ctx ? s.ctx.ids.slice(s.ctx.i + 1) : []; },
    removeQ(kind, i, id) {
      const s = this.state, list = this.qList(kind); if (id != null && list[i] !== id) return this.setState({ qSel: null });
      if (kind === 'up') { const up = s.upNext.slice(); up.splice(i, 1); const j = Math.min(i, up.length - 1); return this.setState({ upNext: up, hovQ: null, qSel: s.qSel && j >= 0 ? { kind, i: j, id: up[j] } : null }); }
      if (kind === 'from' && s.ctx) { const ids = s.ctx.ids.slice(); ids.splice(s.ctx.i + 1 + i, 1); const rest = ids.slice(s.ctx.i + 1), j = Math.min(i, rest.length - 1); this.setState({ ctx: { ...s.ctx, ids }, hovQ: null, qSel: s.qSel && j >= 0 ? { kind, i: j, id: rest[j] } : null }); }
    },
    qRows() { const s = this.state, r = []; if (s.cur) r.push({ kind: 'now', i: 0, id: s.cur }); s.upNext.forEach((id, i) => r.push({ kind: 'up', i, id })); if (s.ctx) s.ctx.ids.slice(s.ctx.i + 1, s.ctx.i + 61).forEach((id, i) => r.push({ kind: 'from', i, id })); return r; },
    qFocusRow(kind, i) {
      const r = this.qRows().find(x => x.kind === kind && x.i === i); if (!r) return;
      this.setState({ qFocus: { kind, i }, qSel: kind === 'now' ? null : { kind, i, id: r.id } }, () => { const el = this.qRef && this.qRef.current && this.qRef.current.querySelector('[data-qkey="' + kind + ':' + i + '"]'); if (el) el.focus(); });
    },
    qFocusInit() { const s = this.state; if (s.queueTab !== 'queue') return; const f = s.qFocus, rows = this.qRows(), ok = f && rows.some(r => r.kind === f.kind && r.i === f.i); const r = ok ? f : rows[0]; if (r) this.qFocusRow(r.kind, r.i); },
    qShift(i, d) {
      const s = this.state, up = s.upNext.slice(), j = i + d; if (j < 0 || j >= up.length) return this.say(j < 0 ? 'Already first in Up next' : 'Already last in Up next');
      [up[i], up[j]] = [up[j], up[i]]; const t = this.D.byId[up[j]];
      this.setState({ upNext: up }, () => this.qFocusRow('up', j)); this.say(t.title + ', moved to position ' + (j + 1) + ' of ' + up.length + ' in Up next');
    },
    qTop(i) { const s = this.state, up = s.upNext.slice(), id = up.splice(i, 1)[0]; up.unshift(id); this.setState({ upNext: up, qFocus: { kind: 'up', i: 0 } }); this.say(this.D.byId[id].title + ', moved to position 1 of ' + up.length + ' in Up next'); },
    qKey(e) {
      const s = this.state, k = e.key, c = e.ctrlKey || e.metaKey, rows = this.qRows(), f = s.qFocus;
      let idx = f ? rows.findIndex(r => r.kind === f.kind && r.i === f.i) : -1; const cur = rows[idx];
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); const d = k === 'ArrowDown' ? 1 : -1; if (c) { if (cur && cur.kind === 'up') return this.qShift(cur.i, d); return this.say('Only manual Up next entries can be reordered'); } const n = rows[Math.max(0, Math.min(rows.length - 1, idx + d))]; if (n) this.qFocusRow(n.kind, n.i); return; }
      if (k === 'Home' || k === 'End') { stop(); const n = k === 'Home' ? rows[0] : rows[rows.length - 1]; if (n) this.qFocusRow(n.kind, n.i); return; }
      if ((k === 'Delete' || k === 'Backspace') && s.qMulti && s.qMulti.sig === s.upNext.join(',') && s.qMulti.idx.length > 1) { stop(); const set = new Set(s.qMulti.idx), b = s.upNext.slice(); this.setState({ upNext: s.upNext.filter((_, j) => !set.has(j)), qMulti: null, qSel: null }); return this.toastMsg('Removed ' + set.size + ' tracks from Up next', () => this.setState({ upNext: b })); }
      if ((k === 'Delete' || k === 'Backspace') && cur) { stop(); if (cur.kind !== 'up' && cur.kind !== 'from') return; const t = this.D.byId[cur.id]; this.removeQ(cur.kind, cur.i, cur.id); this.say('Removed ' + t.title); setTimeout(() => { const r = this.qRows(), n = r.find(x => x.kind === cur.kind && x.i === cur.i) || r[r.length - 1]; if (n) this.qFocusRow(n.kind, n.i); }, 0); return; }
      if (k === 'Enter' && cur) { stop(); return this.qPlay(cur); }
      if ((k === 'F10' && e.shiftKey) || k === 'ContextMenu') { stop(); return this.kbMenu(); }
      if (k === 'Escape') { stop(); return this.closeQ(); }
    },
    qPlay(r) { const s = this.state; if (r.kind === 'now') return; if (!this.playable(r.id)) return this.toastMsg('This track can’t play: ' + this.trackCause(this.D.byId[r.id]).note.toLowerCase()); if (r.kind === 'up') { const up = s.upNext.slice(); up.splice(r.i, 1); this.setState({ cur: r.id, upNext: up, sHist: s.sHist.concat(s.cur || []), pos: 0, playing: true, qFocus: { kind: 'now', i: 0 } }); } else if (r.kind === 'from') this.setState({ cur: r.id, ctx: { ...s.ctx, i: s.ctx.i + 1 + r.i }, sHist: s.sHist.concat(s.cur || []), pos: 0, playing: true, qFocus: { kind: 'now', i: 0 } }); },
    closeQ() { const op = this._qOpener; if (this.qMode() !== 'dock') this.setState({ qDrawer: false }); this._qOpener = null; setTimeout(() => { const el = op && document.contains(op) ? op : this.wsRef.current; if (el && el.focus) el.focus(); }, 0); },
    plShift(pid, id, d) {
      const s = this.state; if (s.sorts.playlist) return this.say('Clear the column sort to reorder the playlist'), this.toastMsg('Clear the column sort to reorder this playlist');
      const p = this.D.playlists.find(x => x.id === pid), i = p.tracks.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= p.tracks.length) return this.say(j < 0 ? 'Already first' : 'Already last');
      const tr = p.tracks.slice(); [tr[i], tr[j]] = [tr[j], tr[i]]; p.tracks = tr; this.setState({ kbRow: id, sel: [id], anchor: id }); this.say(this.D.byId[id].title + ', position ' + (j + 1) + ' of ' + tr.length);
    },
    // F6 cycles panes: sidebar → workspace → queue → playback bar.
    cyclePane(back) {
      const panes = [this.L.sbDisp !== 'none' ? this.treeRef.current : null, this.wsRef.current, this.qOpen() ? this.qRef.current : null, this.barRef.current].filter(Boolean);
      const a = document.activeElement; let i = panes.findIndex(p => p.contains(a)); i = (i + (back ? -1 : 1) + panes.length) % panes.length; const p = panes[i];
      if (p === this.qRef.current) { this._qOpener = this._qOpener || a; return this.qFocusInit(); }
      if (p === this.barRef.current) { const b = p.querySelector('[data-sync="bar-play"]'); return b && b.focus(); }
      p.focus();
    },
    revealSplit() { const c = this.splitRef && this.splitRef.current, s = this.state; if (!c) return; const k = s.ws.t, el = c.querySelector('[data-sid="' + CSS.escape(String(s.splitSel[k])) + '"]'); if (!el) return; c.scrollTop = Math.max(0, el.offsetTop - c.clientHeight / 2 + 22); this.setState({ splitAway: false }); },
    splitScroll(e) { const c = e.currentTarget, s = this.state, el = c.querySelector('[data-sid="' + CSS.escape(String(s.splitSel[s.ws.t])) + '"]'); const away = !el || el.offsetTop + el.offsetHeight < c.scrollTop || el.offsetTop > c.scrollTop + c.clientHeight; if (away !== s.splitAway) this.setState({ splitAway: away }); },
    qMode() { const W = this.frame().W; return W >= 1440 ? 'dock' : W >= 1100 ? 'drawer' : 'rail'; },
    qOpen() { return this.qMode() === 'dock' ? this.state.queueOpen : this.state.qDrawer; },
    setQ(v, extra) {
      const was = this.qOpen(); if (v && !was) this._qOpener = document.activeElement;
      clearTimeout(this._paT); this._paT = setTimeout(() => this.state.panelAnim && this.setState({ panelAnim: false }), 220);
      this.setState(Object.assign(this.qMode() === 'dock' ? { queueOpen: v } : { qDrawer: v }, { panelAnim: v !== was }, extra || {}), () => { if (v && !was) setTimeout(() => this.qFocusInit(), 0); if (!v && was) { const op = this._qOpener; this._qOpener = null; if (op && document.contains(op) && op.focus) op.focus(); } });
    },
    resizeDown(kind) { return e => { e.preventDefault(); const s = this.state; this._rz = { kind, x: e.clientX, y: e.clientY, h: s.pinH, w: kind === 'sb' ? s.sw : kind === 'q' ? s.qw : s.splitW }; this.setState({ resizing: kind }); }; },
    dragMove(e) {
      if (!this._rz) return; const dx = (e.clientX - this._rz.x) / this.L.scale, k = this._rz.kind;
      const Lx = this.L, ws0 = 560, mr = Lx.qDock ? 16 + Lx.qw : 8, ml = Lx.rail ? 56 : 16 + Lx.sw;
      if (k === 'sb') this.setState({ sw: Math.round(Math.max(200, Math.min(360, Lx.W - mr - 16 - ws0, this._rz.w + dx))) });
      if (k === 'q') this.setState({ qw: Math.round(Math.max(280, Math.min(440, Lx.W - ml - 16 - ws0, this._rz.w - dx))) });
      if (k === 'pin') this.setState({ pinH: Math.round(Math.max(30, Math.min(Math.max(60, this.L.wh - 330), this._rz.h + (e.clientY - this._rz.y) / this.L.scale))) });
      if (k === 'split') this.setState({ splitW: Math.round(Math.max(260, Math.min(480, this._rz.w + dx))) });
      if (k === 'col') { const z = this._rz, s = this.state, w = Math.round(Math.max(z.min, Math.min(640, z.w + dx))); this.setState({ colW: { ...s.colW, [z.key]: { ...(s.colW[z.key] || {}), [z.col]: w } } }); }
    },

    // ---------- keyboard
    key(e) {
      const s = this.state; if (!s.ready || s.sheet || s.mini) return;
      const tag = (e.target.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea', k = e.key, c = e.ctrlKey || e.metaKey;
      if (c && k.toLowerCase() === 'k') { e.preventDefault(); return this.setState({ palette: { q: '' }, palIdx: 0, menu: null }); }
      if (k === 'F6') { e.preventDefault(); return this.cyclePane(e.shiftKey); }
      if (k === 'Escape') { if (s.setOpen && !s.menu && !s.pop) return this.setState({ setOpen: false }); if (s.palette) return this.setState({ palette: null }); if (s.menu) return this.setState({ menu: null }); if (s.pop || s.notif) return this.setState({ pop: null, notif: false }); if (s.confirm || s.meta || s.merge) return this.setState({ confirm: null, meta: null, merge: null }); if (s.tvDlg || s.dupConfirm) return this.setState({ tvDlg: false, dupConfirm: false }); if (s.tagEd) return s.tagEd.ask ? this.setState({ tagEd: { ...s.tagEd, ask: false } }) : this.closeTags(); if (s.npOpen) return this.setState({ npOpen: false }); if (s.railOpen) return this.setState({ railOpen: false }); if (this.qMode() !== 'dock' && s.qDrawer) return this.closeQ(); if (s.qSel) return this.setState({ qSel: null }); if (s.albPrev) return this.setState({ albPrev: null }); if (s.sel.length || s.artSel.length) return this.setState({ sel: [], artSel: [] }); return; }
      if (s.palette) {
        const n = (this.palFlat || []).length;
        if ((k === 'ArrowDown' || k === 'ArrowUp') && n) { e.preventDefault(); return this.setState({ palIdx: (s.palIdx + (k === 'ArrowDown' ? 1 : -1) + n) % n }); }
        if (k === 'Enter') { e.preventDefault(); const it = this.palFlat && this.palFlat[s.palIdx]; if (!it) return; if (c && it.queue) return it.queue(); if (e.shiftKey && it.play) return it.play(); return it.open(); }
        return;
      }
      if (typing) return;
      if ((k === 'F10' && e.shiftKey) || k === 'ContextMenu') { e.preventDefault(); return this.kbMenu(); }
      if (c && (k === 'ArrowUp' || k === 'ArrowDown') && s.ws.t === 'playlist' && s.sel.length === 1) { e.preventDefault(); return this.plShift(s.ws.id, s.sel[0], k === 'ArrowDown' ? 1 : -1); }
      if ((k === 'Delete' || k === 'Backspace') && s.qSel) { e.preventDefault(); return this.removeQ(s.qSel.kind, s.qSel.i, s.qSel.id); }
      // Space and Enter belong to the focused control first (buttons, tabs, switches, links); only otherwise do they drive playback.
      const ctl = e.target.closest && e.target.closest('button, a, select, [role=button], [role=tab], [role=switch], [role=menuitem], [role=menuitemcheckbox], [role=treeitem], [role=slider]');
      if (k === ' ') { if (ctl) return; e.preventDefault(); return this.toggle(); }
      if (c && k === 'ArrowLeft') { e.preventDefault(); return this.prev(); }
      if (c && k === 'ArrowRight') { e.preventDefault(); return this.next(true); }
      if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); return this.back(); }
      if (e.altKey && k === 'ArrowRight') { e.preventDefault(); return this.fwd(); }
      if (c && k.toLowerCase() === 'i') { e.preventDefault(); return this.openTags(); }
      if (c && e.shiftKey && k.toLowerCase() === 'l') { e.preventDefault(); return this.go({ t: 'all' }); }
      if (c && k.toLowerCase() === 'l') { e.preventDefault(); return this.revealNow(); }
      if (c && k.toLowerCase() === 'n') { e.preventDefault(); return this.toastMsg('New playlist created in Playlists'); }
      if (c && k.toLowerCase() === 'o') { e.preventDefault(); return this.toastMsg('Add music source — choose a folder'); }
      if (c && k.toLowerCase() === 'f') { e.preventDefault(); const f = this.filterRef.current; if (f) f.focus(); return; }
      const inQ = this.qRef.current && this.qRef.current.contains(e.target), inTree = this.treeRef.current && this.treeRef.current.contains(e.target);
      if (c && k.toLowerCase() === 'a') { if (inQ) { e.preventDefault(); const idx = s.upNext.map((_, j) => j).filter(j => this.playable(s.upNext[j])); if (idx.length > 1) this.setState({ qMulti: { sig: s.upNext.join(','), idx } }); return this.say(idx.length + ' Up next tracks selected'); } if (inTree) return; if (this.lastIds) { e.preventDefault(); this.setState({ sel: this.lastIds.slice() }); return this.say(this.lastIds.length + ' tracks selected'); } return; }
      if (k === 'Enter' && ctl) return;
      if (k === 'Enter' && s.sel.length && this.lastIds) { e.preventDefault(); return this.playList(this.lastIds, this.lastIds.indexOf(s.sel[0]), this.lastName || ''); }
      const inWs = this.wsRef.current && this.wsRef.current.contains(e.target);
      if ((k === 'ArrowDown' || k === 'ArrowUp') && this.lastIds && this.lastIds.length && (s.sel.length || inWs)) {
        e.preventDefault(); const ids = this.lastIds, from = s.kbRow && ids.includes(s.kbRow) ? s.kbRow : s.sel[s.sel.length - 1]; let i = from ? ids.indexOf(from) + (k === 'ArrowDown' ? 1 : -1) : 0; i = Math.max(0, Math.min(ids.length - 1, i));
        const id = ids[i], sel = e.shiftKey && s.anchor ? ids.slice(Math.min(ids.indexOf(s.anchor), i), Math.max(ids.indexOf(s.anchor), i) + 1) : [id];
        this.setState({ sel, anchor: e.shiftKey ? s.anchor : id, kbRow: id }, () => { const w = this.wsRef.current, el = w && w.querySelector('[data-tid="' + id + '"]'); if (el) { const sc = this.L.scale || 1, wr = w.getBoundingClientRect(), er = el.getBoundingClientRect(); if (er.bottom > wr.bottom - 8) w.scrollTop += (er.bottom - wr.bottom) / sc + 48; else if (er.top < wr.top + 40 * sc) w.scrollTop -= (wr.top - er.top) / sc + 72; } else if (w) { const rh = this.rowH(); w.scrollTop = (this.state.tblTop || 0) + 32 + i * rh - this.L.wh / 2; } });
      }
    },
    treeKey(e) {
      const rows = (this.treeRows || []).filter(r => r.isRow), s = this.state, k = e.key;
      let i = rows.findIndex(r => r.key === s.focusKey);
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); i = Math.max(0, Math.min(rows.length - 1, i + (k === 'ArrowDown' ? 1 : -1))); return this.focusRow(rows[i]); }
      if ((k === 'Home' || k === 'End') && rows.length) { e.preventDefault(); e.stopPropagation(); return this.focusRow(rows[k === 'Home' ? 0 : rows.length - 1]); }
      if (i < 0 && rows.length && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); return this.focusRow(rows[0]); }
      if (k === 'ArrowRight' && rows[i]) { e.preventDefault(); e.stopPropagation(); if (rows[i].canExp && !rows[i].isExp) return rows[i].expand(true); if (rows[i].canExp && rows[i + 1] && rows[i + 1].level > rows[i].level) return this.focusRow(rows[i + 1]); return; }
      if (k === 'ArrowLeft' && rows[i]) { e.preventDefault(); e.stopPropagation(); if (rows[i].canExp && rows[i].isExp) return rows[i].expand(false); for (let j = i - 1; j >= 0; j--) if (rows[j].level < rows[i].level) return this.focusRow(rows[j]); return; }
      if (k === 'Enter' && rows[i]) { e.preventDefault(); return rows[i].click(); }
      if (k.length === 1 && /\S/.test(k) && !e.ctrlKey && !e.metaKey) {
        e.stopPropagation(); clearTimeout(this._ta); this._tq = (this._tq || '') + k.toLowerCase(); this._ta = setTimeout(() => this._tq = '', 800);
        const hit = rows.find(r => r.typeName && r.typeName.toLowerCase().startsWith(this._tq)); if (hit) this.focusRow(hit);
        else if (this._tq.length === 1 && this.state.navTab === 'artists') { const ORD = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ…', q = k.toUpperCase(), all = this.treeRows || [], hi = all.findIndex(r => r.isHead && ORD.indexOf(r.letter) >= ORD.indexOf(q)); const nx = hi >= 0 ? all.slice(hi).find(r => r.isRow) : null; if (nx) this.focusRow(nx); }
      }
    },
    focusRow(r) { if (!r) return; this.setState({ focusKey: r.key }, () => { const el = this.treeRef.current && this.treeRef.current.querySelector('[data-key="' + CSS.escape(r.key) + '"]'); if (el) { const p = this.treeRef.current; if (el.offsetTop < p.scrollTop || el.offsetTop > p.scrollTop + p.clientHeight - 40) p.scrollTop = el.offsetTop - 60; } }); },
    jump(container, letter) { const c = container.current; if (!c) return; const el = c.querySelector('[data-letter="' + CSS.escape(letter) + '"]'); if (el) c.scrollTop = el.offsetTop - (container === this.wsRef ? 60 : 4); },

    // ---------- view models
    seg(opts, val, fn) { return opts.map(([k, l]) => ({ label: l, bg: k === val ? 'var(--panel)' : 'transparent', color: k === val ? 'var(--t1)' : 'var(--t2)', shadow: k === val ? '0 0 0 1px var(--border2)' : 'none', weight: k === val ? 600 : 500, click: () => fn(k) })); },
    tog(on, fn) { return { on, click: fn, bg: on ? 'var(--acc)' : 'var(--strong)', x: on ? '14px' : '2px' }; },

    // Fit window: the frame IS the browser window, so breakpoints follow its real width. Preset sizes stay fixed and scale to fit.
    frame() { const s = this.state, syncW = s.sync && !s.syncCol ? 364 : 0; return s.fit ? { fit: true, syncW, W: Math.max(960, s.vw - syncW), H: Math.max(600, s.vh - 28) } : { fit: false, syncW, W: s.fw, H: s.fh }; },
    // Remembered widths are kept as preferences; the effective width yields so the workspace never drops below WS_MIN.
    panelW(W, mode, qDock) {
      const s = this.state, cl = (v, a, b) => Math.max(a, Math.min(b, v)), WS_MIN = 560;
      let sw = cl(s.sw || 248, 200, 360), qw = cl(s.qw || 320, 280, 440);
      const room = () => W - (mode === 'rail' ? 56 : 16 + sw) - (qDock ? 16 + qw : 8);
      if (room() < WS_MIN && qDock) qw = Math.max(280, qw - (WS_MIN - room()));
      if (room() < WS_MIN && mode !== 'rail') sw = Math.max(200, sw - (WS_MIN - room()));
      return { sw, qw };
    },
    layout() {
      const s = this.state, F = this.frame(), W = F.W, H = F.H, syncW = F.syncW;
      const mode = W >= 1440 ? 'dock' : W >= 1100 ? 'drawer' : 'rail';
      const availW = s.vw - 48 - syncW, availH = s.vh - 96, scale = F.fit ? Math.min(1, (s.vw - syncW) / W, (s.vh - 28) / H) : Math.min(1, availW / W, availH / H);
      const qDock = mode === 'dock' && (s.queueOpen || !!s.tagEd), P = this.panelW(W, mode, qDock), sw = P.sw, qw = P.qw;
      const mx = mode === 'rail' ? 56 : 8 + sw + 8, mr = qDock ? 8 + qw + 8 : 8, ww = W - mx - mr;
      const sbShow = mode !== 'rail' || s.railOpen, qShow = !s.tagEd && (qDock || (mode !== 'dock' && s.qDrawer));
      return {
        W, H, mode, scale, qDock, syncW, barW: W >= 1280 ? 480 : 400, x: F.fit ? 0 : Math.round((s.vw - syncW - W * scale) / 2), y: F.fit ? 28 : Math.round(28 + (availH + 12 - H * scale) / 2), sw, qw, mx, ww, wh: H - 44 - 76,
        rail: mode === 'rail', sbX: mode === 'rail' ? 56 : 8, sbDisp: sbShow ? 'flex' : 'none', sbZ: mode === 'rail' ? 40 : 2, sbShadow: mode === 'rail' ? 'var(--shadow)' : 'none',
        tagOn: !!s.tagEd, tagZ: qDock ? 2 : 35, tagShadow: qDock ? 'none' : 'var(--shadow)', qDisp: qShow ? 'flex' : 'none', wsTr: s.panelAnim && !s.resizing ? 'left var(--m-panel) var(--e-std), width var(--m-panel) var(--e-std)' : 'none', qAnim: s.panelAnim && qShow ? 'xc-fade var(--m-panel) var(--e-in)' : 'none', sbAnim: mode === 'rail' && s.railOpen ? 'xc-fade var(--m-panel) var(--e-in)' : 'none', qZ: qDock ? 2 : 35, qShadow: qDock ? 'none' : 'var(--shadow)', drawer: !qDock && qShow,
        tbLeft: mode === 'rail' ? 104 : Math.max(104, mx - 12), sbHandle: mode !== 'rail', qHandle: true
      };
    }
  };
  window.XC4 = M;
})();
