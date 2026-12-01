// XC-MP v4.6 · Listening modes (Concept 1d): Listening modes menu, artwork-card mini player, immersive full screen.
(function () {
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const LKEY = 'xc-mp-v50-lm';
  const M = {
    lmPrefs() { try { return JSON.parse(localStorage.getItem(LKEY) || '{}'); } catch (e) { return {}; } },
    lmSave(o) { try { localStorage.setItem(LKEY, JSON.stringify(Object.assign(this.lmPrefs(), o))); } catch (e) {} },
    lmMini() { const s = this.state; this.setState({ lmMenu: false, fsOpen: false }); this.lmSave({ last: 'mini' }); if (!s.miniOpen) (s.miniV2 ? this.mini2Open() : this.miniOpen()); },
    lmFs() { this.setState({ lmMenu: false, fsOpen: true, fsPanel: this.state.fsPanel || null, fsIdle: false }); this.lmSave({ last: 'fs' }); this.lmIdle(); },
    lmExit() { this.setState({ fsOpen: false }); },
    lmArt() { const p = this.lmPrefs(); if (p.lastOnArt !== false && p.last === 'mini') this.lmMini(); else this.lmFs(); },
    lmIdle() { clearTimeout(this._lmT); if (this.state.fsIdle) this.setState({ fsIdle: false }); this._lmT = setTimeout(() => { if (this.state.fsOpen && !this.state.fsPanel) this.setState({ fsIdle: true }); }, 3000); },
    lmKey(e) {
      const s = this.state, tag = e.target && e.target.tagName, typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'F11') { e.preventDefault(); e.stopPropagation(); return s.fsOpen ? this.lmExit() : this.lmFs(); }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); e.stopPropagation(); return s.miniOpen ? this.miniRestore() : this.lmMini(); }
      if (s.lmMenu && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return this.setState({ lmMenu: false }); }
      if (!s.fsOpen || typing) return;
      this.lmIdle();
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (s.fsPanel) return this.setState({ fsPanel: null }); return this.lmExit(); }
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); e.stopPropagation(); return this.lmMini(); }
      if (e.key === 'l' || e.key === 'L') { e.preventDefault(); return this.setState({ fsPanel: s.fsPanel === 'lyr' ? null : 'lyr' }); }
      if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); return this.setState({ fsPanel: s.fsPanel === 'que' ? null : 'que' }); }
    },
    lmQueue(t) {
      let rows = [];
      try { rows = (this.qRows() || []).filter(r => r && r.kind !== 'now' && r.kind !== 'hist' && (r.t || r.id || r.title)).map(r => { const x = r.t || (r.id && this.D.byId[r.id]) || r; const al = x.al || (x.albumId && this.D.albumById[x.albumId]) || {}; return { title: x.title, artist: x.artist || al.artist || '', art: al.art || 'var(--raised)', dur: fmt(x.dur) }; }).filter(r => r.title); } catch (e) { rows = []; }
      if (!rows.length && t) rows = t.al.tracks.map(id => this.D.byId[id]).filter(x => x && x.no > t.no).map(x => ({ title: x.title, artist: t.al.artist, art: t.al.art, dur: fmt(x.dur) }));
      return rows.slice(0, 8);
    },
    lmVals() {
      const s = this.state, t = s.cur && this.D.byId[s.cur], p = this.lmPrefs(), lastOnArt = p.lastOnArt !== false;
      const menu = { open: !!s.lmMenu, toggle: () => this.setState({ lmMenu: !s.lmMenu }), close: () => this.setState({ lmMenu: false }), mini: () => this.lmMini(), fs: () => this.lmFs(),
        btnBg: s.lmMenu || s.miniOpen ? 'var(--accbg)' : 'transparent', btnC: s.lmMenu || s.miniOpen ? 'var(--acc)' : 'var(--t2)', expanded: s.lmMenu ? 'true' : 'false',
        miniOn: s.miniOpen ? 'true' : 'false', miniBg: s.miniOpen ? 'var(--accbg)' : 'transparent', miniSub: s.miniOpen ? 'Open · click to focus' : 'Artwork card, stays on top',
        lastOn: lastOnArt ? 'true' : 'false', lastBg: lastOnArt ? 'var(--acc)' : 'var(--border2)', lastX: lastOnArt ? '14px' : '2px',
        toggleLast: () => { this.lmSave({ lastOnArt: !lastOnArt }); this.forceUpdate(); },
        artTip: t ? 'Full screen player (F11)' : 'Nothing playing' };
      const mh = !!s.lmMiniHov;
      const mini = { hov: mh, noHov: !mh, enter: () => this.setState({ lmMiniHov: true }), leave: () => this.setState({ lmMiniHov: false }), fs: () => { this.miniClose(); this.lmFs(); }, label: s.playing ? 'Playing' : 'Paused', labelC: s.playing ? 'var(--acc)' : 'var(--t2)' };
      if (!s.fsOpen || !t) return { menu, mini, fs: { open: false } };
      const a = t.al, pos = s.pos || 0, pct = t.dur ? Math.min(100, pos / t.dur * 100) : 0, panel = s.fsPanel || null, side = !!panel, idle = !!s.fsIdle && !side;
      const lyrics = t.lyrics || [];
      let cur = -1; lyrics.forEach((l, i) => { if (pos >= l[0] && l[1]) cur = i; });
      const start = Math.max(0, cur - 3);
      const lyr = lyrics.slice(start, start + 12).map((l, j) => { const i = start + j, on = i === cur; return { t: l[1] || ' ', s: on ? '30px' : '24px', w: on ? 600 : 400, c: on ? 'var(--t1)' : i < cur ? 'var(--t3)' : 'var(--t2)' }; });
      const pal = (a.pal && a.pal[0]) || '#8A8E97';
      const fs = {
        open: true, art: a.art, title: t.title, artist: a.artist, album: a.title, year: String(a.year || ''),
        bg: 'radial-gradient(120% 90% at 20% 30%, color-mix(in oklab, ' + pal + ' 22%, var(--window)) 0%, var(--window) 70%)',
        label: s.playing ? 'Playing' : 'Paused', labelC: s.playing ? 'var(--acc)' : 'var(--t2)', isPlaying: !!s.playing, isPaused: !s.playing,
        eqD: s.playing ? 'flex' : 'none', pauseD: s.playing ? 'none' : 'block', playIcon: s.playing ? '#i-pause' : '#i-play', playLabel: s.playing ? 'Pause (Space)' : 'Play (Space)',
        quality: a.fmt ? a.fmtLabel : 'Simulated playback', bp: a.fmt && s.playing ? ' · Bit-perfect' : '',
        el: fmt(pos), tot: fmt(t.dur), pct: Math.round(pct * 10) / 10,
        seek: e => { const r = e.currentTarget.getBoundingClientRect(); this.seekTo((e.clientX - r.left) / r.width); },
        toggle: () => this.toggle ? this.toggle() : this.setState({ playing: !s.playing }),
        side, lyrOpen: panel === 'lyr', queOpen: panel === 'que', noSide: !side,
        lyrBg: panel === 'lyr' ? 'var(--press)' : 'transparent', lyrC: panel === 'lyr' ? 'var(--t1)' : 'var(--t2)', lyrPressed: panel === 'lyr' ? 'true' : 'false',
        queBg: panel === 'que' ? 'var(--press)' : 'transparent', queC: panel === 'que' ? 'var(--t1)' : 'var(--t2)', quePressed: panel === 'que' ? 'true' : 'false',
        toggleLyr: () => this.setState({ fsPanel: panel === 'lyr' ? null : 'lyr' }), toggleQue: () => this.setState({ fsPanel: panel === 'que' ? null : 'que' }),
        lyr, hasLyr: lyrics.length > 0, noLyr: !lyrics.length, que: side && panel === 'que' ? this.lmQueue(t) : [],
        dir: side ? 'column' : 'row', gap: side ? '28px' : '72px', align: side ? 'flex-start' : 'center', artS: side ? 'max(120px, min(36vh, 26vw, calc(100vh - 470px)))' : 'max(160px, min(58vh, 38vw, calc(100vh - 200px)))', metaW: side ? 'min(36vw, 460px)' : 'min(36vw, 540px)',
        titleS: side ? '30px' : 'clamp(30px, 3.2vw, 46px)', boxW: side ? '44%' : '100%', boxJ: side ? 'flex-start' : 'center', boxPad: side ? '0 0 0 7vw' : '0 6vw',
        chromeOp: idle ? 0 : 1, cursor: idle ? 'none' : 'default', move: () => this.lmIdle(), exit: () => this.lmExit(), toMini: () => this.lmMini()
      };
      return { menu, mini, fs };
    }
  };
  window.XC4M = M;
})();
