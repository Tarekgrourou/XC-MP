// XC-MP v4 · playback bar timeline, output details, floating mini-player, window state, sync test.
// One playback session: every view reads state.cur / pos / playing / vol; nothing here keeps its own copy.
(function () {
  const clamp = v => Math.max(0, Math.min(1, v));
  const MINI_W = 248, MINI_H = 348, MKEY = 'xc-mp-v50-mini';
  const SYNC = ['Play a track from All Music', 'Open the floating mini-player', 'Pause from the mini-player', 'Resume from the bottom bar', 'Skip to the next track',
    'Queue, bar and mini show the same track', 'Seek from the mini-player', 'Bar shows the same position', 'Close the mini-player', 'Main window restored, playback continues'];

  const P = {
    seekTo(f) { const s = this.state, t = s.cur && this.D.byId[s.cur]; if (t) this.setState({ pos: Math.round(clamp(f) * t.dur) }); },
    seekDown(k) {
      return e => {
        const s = this.state, t = s.cur && this.D.byId[s.cur]; if (!t || e.button > 0) return;
        e.preventDefault(); e.stopPropagation(); const el = e.currentTarget; try { el.focus({ preventScroll: true }); } catch (x) {}
        const set = ev => { const r = el.getBoundingClientRect(), f = clamp((ev.clientX - r.left) / r.width); this.setState({ pos: Math.round(f * t.dur), hov: { k, f }, seeking: k }); };
        set(e);
        const mv = ev => set(ev), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); this.setState({ seeking: null, hov: null }); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up);
      };
    },
    tl(k) {
      const s = this.state, t = s.cur && this.D.byId[s.cur], dur = t ? t.dur : 0, f = dur ? s.pos / dur : 0;
      const hv = s.hov && s.hov.k === k ? s.hov.f : null, active = !!t && (hv != null || s.seeking === k), shown = active || (!!t && s.seekFoc === k), wave = k === 'bar' && s.timeline === 'wave';
      const bars = wave ? this.D.viz(120, t ? parseInt(t.id.slice(1)) : 1).map((h, i) => ({ h: Math.round(h * 100) + '%', c: t && i / 120 < f ? 'var(--acc)' : 'var(--border2)' })) : [];
      return {
        isLine: !wave, isWave: wave, bars, pct: (f * 100).toFixed(2), th: active ? 5 : 4, thumbOp: shown ? 1 : 0, thumbS: s.seeking === k ? 'scale(1.15)' : 'scale(1)',
        focus: () => this.state.seekFoc !== k && this.setState({ seekFoc: k }), blur: () => this.state.seekFoc === k && this.setState({ seekFoc: null }),
        hovOn: hv != null && !!t, hovPct: hv != null ? (hv * 100).toFixed(2) : '0', hovT: hv != null ? this.fmtT(hv * dur) : '',
        max: dur, now: s.pos, vt: t ? this.fmtT(s.pos) + ' of ' + this.fmtT(dur) : 'Nothing playing', tab: t ? 0 : -1,
        down: this.seekDown(k),
        move: e => { if (!t || this.state.seeking) return; const r = e.currentTarget.getBoundingClientRect(); this.setState({ hov: { k, f: clamp((e.clientX - r.left) / r.width) } }); },
        leave: () => { if (!this.state.seeking) this.setState({ hov: null }); },
        key: e => {
          if (!t) return; const d0 = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5, PageDown: -30, PageUp: 30 }[e.key], d = d0 != null && e.shiftKey && Math.abs(d0) === 5 ? d0 / 5 : d0;
          if (d != null) { e.preventDefault(); e.stopPropagation(); return this.setState({ pos: Math.max(0, Math.min(dur - 1, this.state.pos + d)) }); }
          if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); this.setState({ pos: e.key === 'Home' ? 0 : dur - 1 }); }
        }
      };
    },
    // Device capabilities (what the device can do) are kept apart from the active format (what it is receiving now).
    CAPS: [{ label: 'Supports up to 32-bit / 384 kHz · DSD256 · exclusive', maxRate: 384, excl: true, hw: true }, { label: 'Supports up to 24-bit / 48 kHz · shared mode only', maxRate: 48, excl: false, hw: false, mix: '24-bit / 48 kHz' }, { label: 'Bluetooth AAC · 44.1 kHz · shared mode only', maxRate: 44.1, excl: false, hw: false, mix: 'AAC 256 kbps / 44.1 kHz' }],
    // One live signal-path model read by the output tooltip, the Advanced Audio popover and Settings. Simulated in this prototype.
    sig() {
      const s = this.state, D = this.D, t = s.cur && D.byId[s.cur], cap = this.CAPS[s.dev], dsd = t && t.al.fmt === 'DSD';
      const fallback = s.sigFix === 'fallback' && cap.excl && s.excl, exclusive = cap.excl && s.excl && !fallback;
      const srcRate = !t ? 0 : dsd ? 2822.4 : t.al.rate || 44.1, srcBits = !t ? 0 : t.al.bits || 16;
      const src = !t ? '—' : !t.al.fmt ? 'Prototype simulation · no audio file (modelled as 16-bit / 44.1 kHz)' : dsd ? 'DSD64 · 1-bit / 2.8224 MHz' : t.al.fmt === 'Lossy' ? t.al.fmtLabel + ' · decoded to 16-bit / 44.1 kHz' : 'FLAC · ' + srcBits + '-bit / ' + srcRate + ' kHz';
      if (s.devLost) return { t, src, out: '—', mode: 'Not connected', modeNote: D.devices[s.dev] + ' was disconnected. Playback is paused; XC-MP doesn’t switch outputs without asking.', stages: [], verdict: 'lost', label: 'Device disconnected', color: 'var(--warn)', sub: 'Reconnect ' + D.devices[s.dev] + ', or choose another output.', hwVol: false, cap: cap.label };
      const stages = []; let out = '—';
      if (t) {
        if (!exclusive) { out = cap.mix || '24-bit / 48 kHz'; stages.push({ k: 'Windows mixer', v: 'Shared mode · resamples to ' + (cap.mix || '48 kHz') + ' and mixes system sounds' }); }
        else if (dsd && s.srMode === 'match') out = 'DSD64 via DoP · 24-bit / 176.4 kHz frames';
        else { const tgt = s.srMode === 'fixed' ? 96 : s.srMode === 'max' ? cap.maxRate : Math.min(srcRate, cap.maxRate), bits = s.srMode === 'max' ? 32 : s.srMode === 'fixed' ? 24 : srcBits; out = bits + '-bit / ' + tgt + ' kHz'; if (dsd || tgt !== srcRate) stages.push({ k: 'Resampler', v: (dsd ? 'DSD → PCM ' : srcRate + ' → ') + tgt + ' kHz' + (s.srMode === 'match' ? ' (device limit)' : s.srMode === 'fixed' ? ' (fixed rate setting)' : ' (device max setting)') }); else if (bits !== srcBits) stages.push({ k: 'Bit depth', v: srcBits + ' → ' + bits + '-bit padding (lossless)' , lossless: true }); }
        if (s.rg !== 'off') stages.push({ k: 'ReplayGain', v: (s.rg === 'track' ? 'Track' : 'Album') + ' gain −6.2 dB' });
        if (s.eq) stages.push({ k: 'Equalizer', v: '5-band parametric · +3 dB at 80 Hz' });
        const hwVol = cap.hw && s.volMode === 'hw' && exclusive; if (!hwVol && (s.muted || s.vol < 1)) stages.push({ k: 'App volume', v: (s.muted ? 'Muted' : Math.round(s.vol * 100) + '%') + ' · digital gain' });
      }
      const changing = stages.filter(x => !x.lossless), hwVol = cap.hw && s.volMode === 'hw' && exclusive;
      const sim = !!t && !t.al.fmt, verdict = !t ? 'idle' : changing.length ? 'modified' : (s.sigFix === 'unverified' || sim) ? 'unverified' : 'bitperfect';
      const V = { idle: ['Nothing playing', 'var(--t3)', 'Start playback to see the signal path.'], modified: ['Signal modified', 'var(--warn)', 'Changed by ' + changing.map(x => x.k).join(', ') + '.'], unverified: ['Output unverified', 'var(--t2)', 'The driver didn’t report the format reaching ' + D.devices[s.dev] + ', so bit-perfect output can’t be confirmed.'], bitperfect: ['Bit-perfect', 'var(--ok)', 'Engine report: ' + D.devices[s.dev] + ' is receiving ' + out + ' in WASAPI exclusive mode, matching the source.'] }[verdict];
      if (sim && verdict === 'unverified') V.splice(0, 3, 'Simulated playback', 'var(--t2)', 'Prototype: the library has no audio files, so nothing is decoded. The signal path is modelled as 16-bit / 44.1 kHz.');
      const modeNote = fallback ? 'Exclusive mode requested, but another app is using this device. Playing in shared mode until it is free.' : !cap.excl ? 'This device only supports shared mode, so the Windows mixer always processes the signal.' : !s.excl ? 'Exclusive mode is off. Turn it on to bypass the Windows mixer.' : '';
      return { t, src, out, mode: exclusive ? 'Exclusive (WASAPI)' : fallback ? 'Shared (fallback)' : 'Shared (Windows mixer)', modeNote, stages, verdict, label: V[0], color: V[1], sub: V[2], hwVol, cap: cap.label };
    },
    sigVm() {
      const G = this.sig();
      return { label: G.label, color: G.color, sub: G.sub, rows: [['Source', G.src], ['Device mode', G.mode], ['Sent to device', G.out]].map(([k, v]) => ({ k, v })), stages: G.stages.map(x => ({ k: x.k, v: x.v, c: x.lossless ? 'var(--t2)' : 'var(--warn)' })), hasStages: G.stages.length > 0, noStages: !G.stages.length && !!G.t, hasNote: !!G.modeNote, note: G.modeNote };
    },
    tech() {
      const s = this.state, G = this.sig();
      return { bp: G.verdict === 'bitperfect', label: G.label, color: G.color, sub: G.sub, note: G.modeNote, hasNote: !!G.modeNote,
        rows: [['Output device', this.D.devices[s.dev]], ['Device mode', G.mode], ['Source', G.src], ['Sent to device', G.out], ['Processing', G.stages.length ? G.stages.map(x => x.k).join(', ') : G.t ? 'None' : '—'], ['Volume', G.hwVol ? 'Device (hardware)' : 'App (digital gain)']].map(([k, v]) => ({ k, v, c: 'var(--t1)' })) };
    },
    barX(t) {
      const s = this.state, L = this.L;
      return {
        tl: this.tl('bar'), tech: this.tech(), tipOn: !!s.outTip && s.pop !== 'audio', devShow: L.W >= 1280, outBg: s.pop === 'audio' ? 'var(--hover)' : 'transparent',
        outEnter: () => !this.state.outTip && this.setState({ outTip: true }), outLeave: () => this.state.outTip && this.setState({ outTip: false }),
        goAlbum: () => t && this.go({ t: 'album', id: t.albumId }),
        playState: s.playing ? 'playing' : 'paused',
        miniBg: s.miniOpen ? 'var(--accbg)' : 'transparent', miniC: s.miniOpen ? 'var(--acc)' : 'var(--t2)', miniTip: s.miniOpen ? 'Show mini player window' : 'Open mini player window',
        toggleMini: () => this.state.miniV2 ? this.mini2Open() : this.miniOpen()
      };
    },

    // ---------- floating mini-player window
    miniSaved() { try { return JSON.parse(localStorage.getItem(MKEY) || 'null'); } catch (e) { return null; } },
    miniSave(o) { try { localStorage.setItem(MKEY, JSON.stringify(Object.assign(this.miniSaved() || {}, o))); } catch (e) {} },
    miniDefault() { const sc = this.L.scale; return { x: Math.round(this.state.vw - (this.L.syncW || 0) - MINI_W * sc - 24), y: Math.round(this.state.vh - MINI_H * sc - 24) }; },
    // Off-screen positions (monitor disconnected, resolution changed) fall back to the default corner.
    miniPlace() {
      const s = this.state, sc = this.L.scale, p = s.miniPos, w = MINI_W * sc, h = MINI_H * sc;
      if (!p || p.x < -w + 80 || p.x > s.vw - 80 || p.y < 28 || p.y > s.vh - 40) return this.miniDefault();
      const sw = this.L.syncW || 0; return sw ? { x: Math.max(8, Math.min(p.x, s.vw - sw - w - 24)), y: p.y } : p;
    },
    // The bar button opens the mini window or raises it if it's already open; focus moves into the window, and its return control gives focus back.
    miniOpen() { const sv = this.miniSaved() || {}, was = this.state.miniOpen; this.setState({ miniOpen: true, miniPos: this.state.miniPos || sv.pos || null, miniTop: sv.top != null ? sv.top : this.state.miniTop, focusWin: 'mini', outTip: false }, () => setTimeout(() => { this.miniFocus('mini-play'); if (was) this.say('Mini player window raised'); }, 30)); },
    miniFocus(k) { const el = this.rootRef.current && this.rootRef.current.querySelector('[data-sync="' + k + '"]'); if (el) el.focus(); },
    miniClose() { this.setState({ miniOpen: false, mainMin: false, focusWin: 'main' }, () => setTimeout(() => this.miniFocus('bar-mini'), 30)); },
    miniRestore() { this.setState({ mainMin: false, focusWin: 'main' }, () => setTimeout(() => this.miniFocus('bar-mini'), 30)); },
    mainMinimize() { this.setState({ mainMin: true, focusWin: 'mini', menu: null, pop: null, palette: null }); },
    quitApp() { this.setState({ quit: true, miniOpen: false, mainMin: false, playing: false, menu: null, pop: null, palette: null }); },
    relaunch() { this.setState({ quit: false, focusWin: 'main' }); },
    miniDown(e) {
      if (e.target.closest && e.target.closest('button,[role="slider"]')) { if (this.state.focusWin !== 'mini') this.setState({ focusWin: 'mini' }); return; }
      e.preventDefault(); const p0 = this.miniPlace(), x0 = e.clientX, y0 = e.clientY;
      this.setState({ focusWin: 'mini', miniDrag: true });
      const mv = ev => this.setState({ miniPos: { x: Math.round(p0.x + ev.clientX - x0), y: Math.round(p0.y + ev.clientY - y0) } });
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); this.setState({ miniDrag: false }); this.miniSave({ pos: this.state.miniPos }); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    },
    miniVm() {
      const s = this.state, p = this.miniPlace(), top = !!s.miniTop;
      return {
        open: !!s.miniOpen && !s.quit, x: p.x, y: p.y, scale: this.L.scale, z: top || s.focusWin === 'mini' ? 30 : 5, cursor: s.miniDrag ? 'grabbing' : 'default',
        top, topBg: top ? 'var(--accbg)' : 'transparent', topC: top ? 'var(--acc)' : 'var(--t2)', topTip: top ? 'Always on top: on' : 'Always on top: off',
        toggleTop: () => { this.setState({ miniTop: !top }); this.miniSave({ top: !top }); },
        restore: () => this.miniRestore(), close: () => this.miniClose(), down: e => this.miniDown(e), tl: this.tl('mini')
      };
    },
    winVm() {
      const s = this.state, t = s.cur && this.D.byId[s.cur];
      return {
        disp: s.mainMin || s.quit ? 'none' : 'block', z: s.focusWin === 'main' && !s.miniTop ? 10 : 10,
        focus: () => { if (this.state.focusWin !== 'main') this.setState({ focusWin: 'main' }); },
        minimize: () => this.mainMinimize(), quit: () => this.quitApp(),
        task: { show: !!(s.mainMin || s.quit), art: t && !s.quit ? t.al.art : 'var(--raised)', title: s.quit ? 'XC-MP is closed' : 'XC-MP', sub: s.quit ? 'Playback stopped · click to relaunch' : (t ? (s.playing ? 'Playing · ' : 'Paused · ') + t.title : 'Minimized'),
          go: () => s.quit ? this.relaunch() : this.miniRestore() }
      };
    },

    // ---------- sync test: drives the real controls and reads what each surface renders
    async runSync() {
      if (this._syncRun) return; this._syncRun = true;
      const steps = SYNC.map(l => ({ l, st: 'wait', d: '' }));
      const upd = (i, st, d) => { steps[i] = { ...steps[i], st, d: d || '' }; this.setState({ sync: { steps: steps.slice() } }); };
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const q = k => this.rootRef.current && this.rootRef.current.querySelector('[data-sync="' + k + '"]');
      const txt = k => { const el = q(k); return el ? el.textContent.trim() : null; };
      const click = k => { const el = q(k); if (el) el.click(); return !!el; };
      const st = k => { const el = q(k); return el ? el.getAttribute('data-state') : null; };
      try {
        upd(0, 'run'); this.setState({ quit: false, mainMin: false, miniOpen: false, palette: null, menu: null, pop: null, queueTab: 'queue', sel: [], syncCol: false, ...(this.qMode() === 'dock' ? { queueOpen: true } : { qDrawer: true }) }); this.go({ t: 'all' }); await wait(350);
        const ids = this.allIds, id = ids.find((x, i) => i > 24 && this.playable(x) && this.playable(ids[i + 1])), t0 = this.D.byId[id];
        this.playList(ids, ids.indexOf(id), 'All Music'); await wait(450);
        upd(0, txt('bar-title') === t0.title ? 'pass' : 'fail', 'Bar: “' + txt('bar-title') + '”');
        upd(1, 'run'); await wait(300); click('bar-mini'); await wait(500);
        upd(1, txt('mini-title') === t0.title ? 'pass' : 'fail', q('mini-title') ? 'Mini window open, showing “' + txt('mini-title') + '”' : 'Mini window not found');
        upd(2, 'run'); await wait(400); click('mini-play'); await wait(450);
        upd(2, !this.state.playing && st('bar-play') === 'paused' && st('mini-play') === 'paused' ? 'pass' : 'fail', 'Engine paused · bar ' + st('bar-play') + ' · mini ' + st('mini-play'));
        upd(3, 'run'); await wait(400); click('bar-play'); await wait(450);
        upd(3, this.state.playing && st('bar-play') === 'playing' && st('mini-play') === 'playing' ? 'pass' : 'fail', 'Engine playing · bar ' + st('bar-play') + ' · mini ' + st('mini-play'));
        upd(4, 'run'); await wait(400); click('bar-next'); await wait(500);
        const t1 = this.D.byId[this.state.cur]; upd(4, t1.id !== t0.id ? 'pass' : 'fail', 'Now playing “' + t1.title + '”');
        upd(5, 'run'); await wait(300);
        const a = txt('bar-title'), b = txt('mini-title'), c = txt('q-now-title');
        upd(5, a === t1.title && b === t1.title && c === t1.title ? 'pass' : 'fail', 'Bar “' + a + '” · Mini “' + b + '” · Queue “' + c + '”');
        upd(6, 'run'); await wait(400);
        const el = q('mini-seek'); if (el) { const r = el.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + r.width * 0.6, clientY: r.top + r.height / 2, pointerId: 1, button: 0 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); window.dispatchEvent(new PointerEvent('pointerup', o)); }
        await wait(350); const target = Math.round(0.6 * t1.dur);
        upd(6, Math.abs(this.state.pos - target) <= 2 ? 'pass' : 'fail', 'Mini seek to 60% · ' + txt('mini-pos'));
        upd(7, 'run'); await wait(250);
        const bp = txt('bar-pos'), mp = txt('mini-pos'), bv = q('bar-seek') && q('bar-seek').getAttribute('aria-valuenow'), mv = q('mini-seek') && q('mini-seek').getAttribute('aria-valuenow');
        upd(7, bp === mp && bv === mv ? 'pass' : 'fail', 'Bar ' + bp + ' · Mini ' + mp);
        upd(8, 'run'); await wait(400); click('mini-close'); await wait(450);
        upd(8, !q('mini-title') && !this.state.miniOpen ? 'pass' : 'fail', q('mini-title') ? 'Mini still open' : 'Mini window closed');
        upd(9, 'run'); const p0 = this.state.pos; await wait(2200); const p1 = this.state.pos;
        upd(9, !this.state.mainMin && !!q('bar-title') && this.state.playing && p1 > p0 && this.state.cur === t1.id ? 'pass' : 'fail', 'Main window visible · ' + this.fmtT(p0) + ' → ' + this.fmtT(p1) + ' · same track');
      } catch (e) { console.error('sync test', e); }
      this._syncRun = false; this.forceUpdate();
    },
    syncVm() {
      const s = this.state; if (!s.sync || s.syncCol) return { open: false, steps: [] };
      const steps = s.sync.steps.map((x, i) => ({ n: i + 1, l: x.l, d: x.d, hasD: !!x.d, pass: x.st === 'pass', fail: x.st === 'fail', wait: x.st === 'wait', run: x.st === 'run',
        c: x.st === 'pass' ? 'var(--acc)' : x.st === 'fail' ? 'var(--warn)' : 'var(--t3)', tc: x.st === 'wait' ? 'var(--t3)' : 'var(--t1)' }));
      const done = steps.filter(x => x.pass).length, failed = steps.filter(x => x.fail).length, running = !!this._syncRun;
      return { open: true, collapse: () => this.setState({ syncCol: true }), steps, summary: running ? 'Running · ' + done + ' of 10 passed' : failed ? failed + ' failed · ' + done + ' of 10 passed' : done + ' of 10 passed', run: () => this.runSync(), close: () => !this._syncRun && this.setState({ sync: null }), runLabel: running ? 'Running…' : 'Run again' };
    }
  };
  window.XC4P = P;
})();
