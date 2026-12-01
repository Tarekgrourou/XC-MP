// XC-MP v4.6 · Settings, Concept C (Modular Configuration Workspace) with screens 1d–1k.
(function () {
  const NA = 'Needs native app', NEW = 'New';
  const CATS = [
    ['Application', [['general', 'General', '#i-settings', 'Start-up, session restore, windows and system integration.'], ['appearance', 'Appearance', '#i-theme', 'Theme, accent, typography, density and visual style.'], ['layout', 'Layout & Workspace', '#i-layout', 'Sidebar, toolbar, playback bar and right panel.'], ['home', 'Home', '#i-home', 'Which sections Home shows, and in which order.']]],
    ['Music', [['playback', 'Playback & Queue', '#i-play', 'How tracks start, stop and follow each other. Device options are in Audio & Output.'], ['audio', 'Audio & Output', '#i-speaker', 'Output device, exclusive mode, sample rate and volume.'], ['library', 'Library & Browsing', '#i-drive', 'Music folders, track tables, album and artist views, sorting rules.']]],
    ['Controls', [['keyboard', 'Keyboard', '#i-command', 'Shortcuts available inside XC-MP.']]],
    ['System', [['profiles', 'Profiles & Backup', '#i-layout', 'Saved sets of settings. Switching a profile applies all of its values at once.'], ['about', 'About', '#i-note', '']]]
  ];
  const CAT = {}; CATS.forEach(([g, items]) => items.forEach(([k, l, ic, d]) => { CAT[k] = { k, l, ic, d, g }; }));
  const LAYOUT = {
    general: [['G', 'Start-up'], ['G', 'Restore session'], ['G', 'Window'], ['G', 'System'], ['G', 'Language & region']],
    appearance: [['C', 'Theme', 'themes'], ['G', 'Accent colour'], ['G', 'Typography'], ['C', 'Text preview', 'typo'], ['G', 'Density'], ['G', 'Visual style'], ['G', 'Motion']],
    layout: [['G', 'Sidebar'], ['C', 'Sidebar destinations', 'order', 'sbDest'], ['G', 'Sidebar content'], ['C', 'Toolbar', 'order', 'tbItems'], ['G', 'Workspace'], ['G', 'Playback bar'], ['G', 'Right panel']],
    home: [['C', 'Sections', 'order', 'homeSec'], ['G', 'Home']],
    playback: [['G', 'Playback'], ['G', 'Queue']],
    audio: [['C', 'Output device', 'devices'], ['G', 'Mode'], ['G', 'Format & volume'], ['C', 'Signal path', 'signal']],
    library: [['C', 'Music sources', 'sources'], ['G', 'Track table'], ['G', 'Albums'], ['G', 'Artists'], ['G', 'Display rules']],
    keyboard: [['C', 'Shortcuts', 'keys']],
    profiles: [['C', 'Profiles', 'profiles'], ['C', 'Backup', 'backup']],
    about: [['C', 'About', 'about']]
  };
  const ORD = {
    sbDest: { title: 'Sidebar destinations', note: 'Drag the handle or use the arrows to reorder. Hidden destinations stay reachable from search (Ctrl K).', items: [['home', 'Home', '#i-home', true], ['fav', 'Favorites', '#i-heart'], ['all', 'All Music', '#i-note'], ['albums', 'Albums', '#i-disc'], ['artists', 'Artists', '#i-user'], ['genres', 'Genres', '#i-tag'], ['history', 'History', '#i-history'], ['dups', 'Duplicates', '#i-dup']] },
    tbItems: { title: 'Toolbar', note: 'Back, Forward and window controls are always shown.', fixed: true, items: [['status', 'Library status', '#i-drive'], ['search', 'Search', '#i-search'], ['queue', 'Queue button', '#i-queue'], ['settings', 'Settings', '#i-settings', true]] },
    homeSec: { title: 'Sections', note: 'Sections with nothing to show are skipped automatically.', items: [['cont', 'Continue listening', '#i-play'], ['unf', 'Unfinished albums · beside Continue listening', '#i-clock'], ['rot', 'Heavy rotation', '#i-history'], ['favs', 'From your Favorites', '#i-heart'], ['artists', 'Artists you came back to', '#i-user'], ['added', 'New in your library', '#i-plus'], ['redis', 'Rediscover', '#i-shuffle'], ['browse', 'Your whole library', '#i-grid']] }
  };
  const ordDef = k => ORD[k].items.map(it => [it[0], true]);
  const T = (k, cat, grp, label, kind, def, o) => Object.assign({ k, cat, grp, label, kind, def }, o || {});
  const sg = a => a.map(x => Array.isArray(x) ? x : [x, x]);
  const S = [
    // 1d General
    T('openOn', 'general', 'Start-up', 'Open on start', 'seg', 'home', { opts: [['home', 'Home'], ['last', 'Last visited page'], ['all', 'All Music']], desc: 'Fresh installs open Home.' }),
    T('launchLogin', 'general', 'Start-up', 'Launch XC-MP when you sign in', 'tog', false, { tag: NA }),
    T('startTray', 'general', 'Start-up', 'Start minimized to the tray', 'tog', false, { tag: NA, adv: true, desc: 'Available when Launch at sign-in is on.', needs: 'launchLogin' }),
    T('restoreQueue', 'general', 'Restore session', 'Restore the playback queue', 'tog', true),
    T('restorePos', 'general', 'Restore session', 'Restore the playback position', 'tog', true),
    T('autoPlay', 'general', 'Restore session', 'Start playing automatically', 'tog', false, { desc: 'Off by default. XC-MP restores the queue paused, so music never starts unexpectedly.' }),
    T('rememberWin', 'general', 'Window', 'Remember window size and position', 'tog', true, { tag: NA }),
    T('closeBtn', 'general', 'Window', 'Close button', 'seg', 'quit', { opts: [['quit', 'Quit XC-MP'], ['tray', 'Minimize to tray'], ['ask', 'Ask']], tag: NA }),
    T('singleWin', 'general', 'Window', 'Allow only one XC-MP window', 'tog', true, { tag: NA, adv: true, desc: 'Opening a file while XC-MP runs adds it to the existing window.' }),
    T('miniTop', 'general', 'Window', 'Keep the mini-player on top', 'tog', true, { desc: 'Same setting as the pin button in the mini-player.' }),
    T('mediaKeys', 'general', 'System', 'Media keys and system media controls', 'tog', true, { tag: NA, desc: 'Play, pause and skip from the keyboard, lock screen and taskbar.' }),
    T('notif', 'general', 'System', 'Notifications', 'seg', 'errors', { opts: [['off', 'Off'], ['errors', 'Errors only'], ['tracks', 'Track changes']], tag: NA }),
    T('lang', 'general', 'Language & region', 'Language', 'sel', 'en-GB', { opts: [['en-GB', 'English (United Kingdom)'], ['en-US', 'English (United States)'], ['de', 'Deutsch'], ['fr', 'Français'], ['ja', '日本語'], ['ar', 'العربية']], desc: 'Metadata is always shown in its own language and direction.' }),
    T('dates', 'general', 'Language & region', 'Dates', 'sel', 'dmy', { opts: [['dmy', '24 Oct 2026'], ['mdy', 'Oct 24, 2026'], ['iso', '2026-10-24']] }),
    T('times', 'general', 'Language & region', 'Times', 'seg', '24', { opts: [['24', '24-hour'], ['12', '12-hour']] }),
    // 1e Theme & accent
    T('themeStyle', 'appearance', 'Theme', 'Theme', 'theme', 'light'),
    T('accent', 'appearance', 'Accent colour', 'Preset', 'sw', 'cobalt', { desc: 'Used only for state: playing, selection, focus, progress and toggles.' }),
    T('accHex', 'appearance', 'Accent colour', 'Custom colour', 'hex', '#315BD6', { desc: 'Pick any colour; it replaces the preset.' }),
    T('accContrast', 'appearance', 'Accent colour', 'Adjust for contrast automatically', 'tog', true, { desc: 'Lightens or darkens the accent until text and icons on it reach 4.5 : 1 in every theme.' }),
    T('accArt', 'appearance', 'Accent colour', 'Take the accent from the current album artwork', 'tog', false, { tag: NEW, desc: 'Muted to a safe range and changed only between tracks, never during playback.' }),
    T('accReset', 'appearance', 'Accent colour', 'Reset to Cobalt', 'btn', null, { btn: 'Reset', act: 'accReset' }),
    // 1f Typography, density, style
    T('font', 'appearance', 'Typography', 'Interface font', 'sel', 'plex', { opts: [['plex', 'IBM Plex Sans (default)'], ['system', 'System UI']], desc: 'Fonts without tabular numbers or Japanese glyphs are not listed.' }),
    T('textSize', 'appearance', 'Typography', 'Text size', 'rng', 13, { min: 12, max: 15, step: 1, unit: 'px', desc: '12 to 15 px. Metadata follows one step smaller, never below 11 px.' }),
    T('titleW', 'appearance', 'Typography', 'Weight', 'seg', 'medium', { opts: [['regular', 'Regular'], ['medium', 'Medium titles']] }),
    T('uiScale', 'appearance', 'Typography', 'Interface scale', 'seg', '100', { opts: [['90', '90 %'], ['100', '100 %'], ['110', '110 %'], ['125', '125 %']], adv: true, desc: 'Scales text, icons and targets together. Separate from the operating system’s display scaling.' }),
    T('density', 'appearance', 'Density', 'Row density', 'seg', 'balanced', { opts: [['compact', 'Compact'], ['balanced', 'Balanced'], ['comfortable', 'Comfortable']], desc: 'Library rows 32 / 36 / 40 px, album rows 36 / 40 / 44 px. Buttons and text keep their size.' }),
    T('corners', 'appearance', 'Visual style', 'Corners', 'seg', 'standard', { opts: sg([['square', 'Square'], ['standard', 'Standard'], ['round', 'Round']]) }),
    T('artCorners', 'appearance', 'Visual style', 'Artwork corners', 'seg', '6', { opts: [['0', 'Square'], ['4', '4 px'], ['6', '6 px']] }),
    T('panelSep', 'appearance', 'Visual style', 'Panel separation', 'seg', 'gaps', { opts: [['gaps', 'Gaps'], ['lines', 'Lines'], ['flush', 'Flush']], adv: true }),
    T('contrast', 'appearance', 'Visual style', 'Surface contrast', 'seg', 'standard', { opts: [['low', 'Low'], ['standard', 'Standard'], ['high', 'High']], desc: 'High darkens borders and separators for low-contrast displays.' }),
    T('shadows', 'appearance', 'Visual style', 'Shadows', 'seg', 'subtle', { opts: [['none', 'None'], ['subtle', 'Subtle']], desc: 'None replaces menu and dialog shadows with a 1 px outline.' }),
    T('translucent', 'appearance', 'Visual style', 'Translucent sidebar', 'tog', false, { tag: NA, adv: true }),
    T('icons', 'appearance', 'Visual style', 'Icons', 'seg', 'active', { opts: [['outline', 'Outline'], ['active', 'Filled when active']], adv: true }),
    T('motion', 'appearance', 'Motion', 'Motion', 'seg', 'system', { opts: [['system', 'System'], ['reduce', 'Reduced'], ['full', 'Full']], desc: 'Reduced turns off fades and panel transitions. State changes still show instantly. System follows Windows.' }),
    T('band', 'appearance', 'Motion', 'Blurred artwork band on album pages', 'tog', false, { adv: true }),
    // 1g–1i Layout & workspace
    T('sw', 'layout', 'Sidebar', 'Width', 'rng', 248, { min: 200, max: 320, step: 4, unit: 'px', desc: 'Same as dragging the sidebar edge.' }),
    T('sbPres', 'layout', 'Sidebar', 'Presentation', 'seg', 'expanded', { opts: [['expanded', 'Expanded'], ['compact', 'Compact'], ['icons', 'Icons only']], desc: 'Below 1100 px the sidebar becomes icons only regardless.' }),
    T('sbDest', 'layout', 'Sidebar destinations', 'Sidebar destinations', 'ord', null),
    T('pinnedSec', 'layout', 'Sidebar content', 'Pinned section', 'tog', true),
    T('treeArt', 'layout', 'Sidebar content', 'Album artwork in the tree', 'tog', true),
    T('albCounts', 'layout', 'Sidebar content', 'Album counts and years', 'seg', 'both', { opts: [['both', 'Both'], ['counts', 'Counts'], ['years', 'Years'], ['none', 'None']] }),
    T('azIndex', 'layout', 'Sidebar content', 'A–Z index', 'seg', 'auto', { opts: [['auto', 'Auto'], ['always', 'Always'], ['off', 'Off']] }),
    T('treeRows', 'layout', 'Sidebar content', 'Tree rows', 'seg', 'standard', { opts: [['compact', 'Compact'], ['standard', 'Standard']], adv: true }),
    T('sbTab', 'layout', 'Sidebar content', 'Open with tab', 'seg', 'last', { opts: [['artists', 'Artists'], ['playlists', 'Playlists'], ['sources', 'Sources'], ['last', 'Last used']] }),
    T('tbItems', 'layout', 'Toolbar', 'Toolbar', 'ord', null),
    T('contentPad', 'layout', 'Workspace', 'Content padding', 'seg', 'standard', { opts: [['tight', 'Tight'], ['standard', 'Standard'], ['roomy', 'Roomy']] }),
    T('pageHead', 'layout', 'Workspace', 'Page headers', 'seg', 'standard', { opts: [['compact', 'Compact'], ['standard', 'Standard']] }),
    T('viewMem', 'layout', 'Workspace', 'Remember view settings for each page', 'tog', true),
    T('barTitle', 'layout', 'Playback bar', 'Track title and artist', 'tog', true),
    T('barFav', 'layout', 'Playback bar', 'Favourite button', 'tog', true),
    T('timeMode', 'layout', 'Playback bar', 'Time on the right', 'seg', 'remain', { opts: [['remain', 'Remaining'], ['total', 'Total']], desc: 'Clicking the time in the playback bar switches it too.' }),
    T('barFmt', 'layout', 'Playback bar', 'File format chip', 'tog', true),
    T('barOut', 'layout', 'Playback bar', 'Output device and rate', 'tog', true),
    T('barVol', 'layout', 'Playback bar', 'Volume', 'tog', true),
    T('barCtl', 'layout', 'Playback bar', 'Shuffle, Previous, Play, Next, Repeat', 'txt', null, { txt: 'Always shown' }),
    T('rpStart', 'layout', 'Right panel', 'At start', 'seg', 'last', { opts: [['open', 'Open'], ['closed', 'Closed'], ['last', 'As last time']] }),
    T('qw', 'layout', 'Right panel', 'Width', 'rng', 320, { min: 280, max: 420, step: 4, unit: 'px', desc: 'Same as dragging the panel edge.' }),
    T('rpTab', 'layout', 'Right panel', 'Open with tab', 'seg', 'last', { opts: [['queue', 'Queue'], ['info', 'Info'], ['lyrics', 'Lyrics'], ['last', 'Last used']] }),
    T('rpTabs', 'layout', 'Right panel', 'Tabs', 'seg', 'all', { opts: [['all', 'Queue + Info + Lyrics'], ['ql', 'Queue + Info']] }),
    T('queueArt', 'layout', 'Right panel', 'Queue artwork', 'tog', true, { adv: true }),
    // 1j Home
    T('homeSec', 'home', 'Sections', 'Sections', 'ord', null),
    T('homeArt', 'home', 'Home', 'Artwork size', 'seg', 'standard', { opts: [['small', 'Small'], ['standard', 'Standard'], ['large', 'Large']] }),
    T('homeCust', 'home', 'Home', 'Show Customize Home on the Home page', 'tog', true),
    // Playback & audio (unchanged from Concept C)
    T('gapless', 'playback', 'Playback', 'Gapless playback', 'tog', true),
    T('timeline', 'playback', 'Playback', 'Timeline', 'seg', 'line', { opts: [['line', 'Progress bar'], ['wave', 'Waveform']], desc: 'Waveform replaces the progress bar in the playback bar.' }),
    T('rg', 'playback', 'Playback', 'ReplayGain', 'seg', 'off', { opts: [['off', 'Off'], ['track', 'Track'], ['album', 'Album']], desc: 'Track evens loudness between songs. Album keeps each album’s own dynamics.' }),
    T('crossfade', 'playback', 'Queue', 'Crossfade', 'seg', '0', { opts: [['0', 'Off'], ['2', '2 s'], ['5', '5 s']], adv: true, desc: 'Never applied between tracks of the same album when Gapless is on.' }),
    T('queueEnd', 'playback', 'Queue', 'When the queue ends', 'seg', 'stop', { opts: [['stop', 'Stop'], ['repeat', 'Repeat queue']] }),
    T('excl', 'audio', 'Mode', 'Exclusive mode (WASAPI)', 'tog', true, { desc: 'Gives XC-MP sole use of the device so the file’s rate and depth reach it unchanged.' }),
    T('srMode', 'audio', 'Format & volume', 'Sample rate', 'seg', 'match', { opts: [['match', 'Match source'], ['fixed', 'Fixed 96 kHz'], ['max', 'Device max']], adv: true, desc: 'Match source sends each file at its own rate.' }),
    T('volMode', 'audio', 'Format & volume', 'Volume control', 'seg', 'hw', { opts: [['hw', 'Device'], ['app', 'App (digital)']] }),
    T('eq', 'audio', 'Format & volume', 'Equalizer', 'tog', false, { desc: 'Any active EQ marks the signal as modified.' }),
    // 1k Library & browsing
    T('defCols', 'library', 'Track table', 'Default columns', 'btn', null, { btn: 'Title, Artist, Album, Year, Time, Format · Edit…', act: 'cols' }),
    T('rowH', 'library', 'Track table', 'Row height', 'btn', null, { btn: 'Appearance › Density', act: 'density' }),
    T('rowArt', 'library', 'Track table', 'Artwork in rows', 'tog', false),
    T('groupBy', 'library', 'Track table', 'Group rows by', 'seg', 'none', { opts: [['none', 'None'], ['album', 'Album'], ['artist', 'Artist']] }),
    T('defSort', 'library', 'Track table', 'Default sort', 'sel', 'artistYear', { opts: [['artistYear', 'Artist, then Year'], ['title', 'Title'], ['added', 'Date added, newest first'], ['album', 'Album, then track']] }),
    T('npMarker', 'library', 'Track table', 'Now-playing marker', 'seg', 'iconTitle', { opts: [['iconTitle', 'Icon and accent title'], ['icon', 'Icon only']] }),
    T('fmtCol', 'library', 'Track table', 'Format column shows', 'seg', 'spec', { opts: [['spec', 'FLAC 24/96'], ['class', 'Hi-Res'], ['both', 'Both']] }),
    T('colMem', 'library', 'Track table', 'Remember columns and sort for each view', 'tog', true),
    T('albView', 'library', 'Albums', 'View', 'seg', 'grid', { opts: [['grid', 'Grid'], ['list', 'List']] }),
    T('albArt', 'library', 'Albums', 'Artwork size', 'rng', 168, { min: 132, max: 220, step: 4, unit: 'px' }),
    T('qBadges', 'library', 'Albums', 'Quality badges', 'seg', 'all', { opts: [['all', 'All'], ['hires', 'Hi-Res and DSD only'], ['off', 'Off']] }),
    T('albYear', 'library', 'Albums', 'Show release year', 'tog', true),
    T('missArt', 'library', 'Albums', 'Missing artwork', 'seg', 'ph', { opts: [['ph', 'Placeholder'], ['init', 'Initials']] }),
    T('artView', 'library', 'Artists', 'View', 'seg', 'grid', { opts: [['grid', 'Grid'], ['list', 'List'], ['disco', 'Discography']] }),
    T('artCounts', 'library', 'Artists', 'Show counts', 'seg', 'albums', { opts: [['albums', 'Albums'], ['both', 'Albums and tracks'], ['none', 'None']] }),
    T('compil', 'library', 'Artists', 'Compilations', 'seg', 'va', { opts: [['va', 'Under Various Artists'], ['each', 'Under each artist'], ['hide', 'Hide']] }),
    T('ignoreThe', 'library', 'Display rules', 'Ignore “The”, “A” and “An” when sorting', 'tog', true),
    T('groupArtist', 'library', 'Display rules', 'Group and sort by', 'seg', 'album', { opts: [['album', 'Album artist'], ['track', 'Track artist']] }),
    T('yearShown', 'library', 'Display rules', 'Year shown', 'seg', 'orig', { opts: [['orig', 'Original release'], ['ed', 'This edition']] }),
    T('unavail', 'library', 'Display rules', 'Unavailable tracks', 'seg', 'dim', { opts: [['dim', 'Show dimmed'], ['hide', 'Hide']] }),
    T('multiDisc', 'library', 'Display rules', 'Multi-disc albums', 'seg', 'one', { opts: [['one', 'One list with disc headers'], ['sep', 'Separate albums']], adv: true })
  ];
  const VAL = S.filter(x => !['btn', 'txt'].includes(x.kind));
  const BY = {}; S.forEach(x => { BY[x.k] = x; });
  const DEF = {}; VAL.forEach(x => { DEF[x.k] = x.kind === 'ord' ? ordDef(x.k) : x.def; });
  const PROF = [
    ['default', 'Default', 'XC-MP as installed.', {}],
    ['audiophile', 'Audiophile', 'Unprocessed output, waveform timeline, no crossfade.', { excl: true, rg: 'off', eq: false, volMode: 'hw', srMode: 'match', crossfade: '0', timeline: 'wave', fmtCol: 'both' }],
    ['room', 'Listening room', 'Charcoal, roomier rows and album artwork for the big screen.', { themeStyle: 'charcoal', accent: 'violet', density: 'comfortable', band: true, rg: 'album', homeArt: 'large' }],
    ['focus', 'Focus', 'No motion, opens straight to All Music.', { motion: 'reduce', band: false, openOn: 'all', autoPlay: false, homeCust: false }]
  ];
  const THEMES = [
    ['light', 'Light', 'Default', false, {}],
    ['dark', 'Dark', '', true, {}],
    ['system', 'Follow system', 'Light / Dark', null, {}],
    ['graphite', 'Graphite', 'Mid-grey', true, { window: '#2B2D31', panel: '#34363B', raised: '#3B3D43', hover: '#42454B', border: '#45484F', border2: '#52565E', t1: '#EEF0F3', t2: '#BDC1C9', t3: '#A9AEB7', press: '#484B52', desk: '#202124', skel: '#3B3D43' }],
    ['charcoal', 'Charcoal', 'Low glare', true, { window: '#18191B', panel: '#202124', raised: '#27282C', hover: '#2D2F33', border: '#33353A', border2: '#3F4248', t1: '#EDEEF0', t2: '#B1B5BD', t3: '#9EA3AC', press: '#323439', desk: '#0E0F10', skel: '#27282C' }],
    ['black', 'Pure Black', 'OLED', true, { window: '#000000', panel: '#0B0B0C', raised: '#131315', hover: '#1A1A1D', border: '#222226', border2: '#2E2E33', t1: '#F2F2F4', t2: '#ABAFB7', t3: '#989DA6', press: '#1E1E22', desk: '#000000', skel: '#131315' }],
    ['paper', 'Warm paper', 'Custom light', false, { window: '#E9E6E1', panel: '#FBFAF8', raised: '#F3F1EE', hover: '#EEEBE7', border: '#E0DCD6', border2: '#CCC7BF', t1: '#22201D', t2: '#5A554E', t3: '#6A645C', press: '#E6E2DC', desk: '#D8D3CC', skel: '#ECE9E4' }]
  ];
  const TH = {}; THEMES.forEach(t => { TH[t[0]] = t; });
  const MORE_ACC = { teal: ['#0F7470', '#4FC1B9'], plum: ['#8A3F8F', '#D79BDB'], amber: ['#A4510D', '#F0A660'], crimson: ['#B02E3B', '#F08B95'], slate: ['#4A5361', '#A9B4C6'] };
  const FONTS = { plex: "'IBM Plex Sans','IBM Plex Sans Arabic','IBM Plex Sans JP',system-ui,sans-serif", system: "system-ui,'Segoe UI',sans-serif" };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SKEY = 'xc-mp-v50-settings';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cap = v => typeof v === 'string' ? v : v ? 'On' : 'Off';

  window.XC4S = {
    sV(k) { const v = this.state[k]; return v === undefined ? DEF[k] : v; },
    sProf() { return this.state.setProf || 'default'; },
    sPV(pid, k) { const sv = (this.state.profVals || {})[pid]; if (sv && k in sv) return sv[k]; const p = PROF.find(x => x[0] === pid); return p && k in p[3] ? p[3][k] : DEF[k]; },
    sMod(k) { return !(k in DEF) ? false : !same(this.sV(k), this.sPV(this.sProf(), k)); },
    sLabel(k, v) { const x = BY[k]; if (!x) return String(v); if (x.kind === 'tog') return cap(v); if (x.kind === 'sw') return v[0].toUpperCase() + v.slice(1); if (x.kind === 'theme') return TH[v] ? TH[v][1] : v; if (x.kind === 'rng') return v + ' ' + x.unit; if (x.kind === 'hex') return String(v).toUpperCase(); if (x.kind === 'ord') return same(v, DEF[k]) ? 'Default order' : 'Customized'; const o = (x.opts || []).find(o => o[0] === v); return o ? o[1] : String(v); },
    sDark(st) { const t = TH[st || this.sV('themeStyle')]; if (!t) return this.state.theme === 'dark'; if (t[3] === null) { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } } return t[3]; },
    sApply(patch, after) {
      if ('themeStyle' in patch) patch.theme = this.sDark(patch.themeStyle) ? 'dark' : 'light';
      else if ('theme' in patch && !('themeStyle' in patch)) patch.themeStyle = patch.theme;
      if ('accHex' in patch && !('accent' in patch)) patch.accent = 'custom';
      if ('accent' in patch && patch.accent === 'custom') this.sCustomAcc(patch.accHex || this.sV('accHex'));
      this._vk = null;
      this.setState(patch, () => {
        const p = {}; ['motion', 'density'].forEach(k => { if (k in patch) p[k] = patch[k]; });
        if (Object.keys(p).length) this.savePrefs(p);
        if ('miniTop' in patch && this.miniSave) this.miniSave({ top: patch.miniTop });
        this.sSave();
        after && after();
      });
    },
    sCustomAcc(hex) { const D = this.D; if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return; this.ACC.custom = [hex, D.toHex(D.mix(D.hex(hex), D.hex('#FFFFFF'), 0.35))]; },
    sSave() { try { const o = {}; VAL.forEach(x => { if (this.state[x.k] !== undefined) o[x.k] = this.state[x.k]; }); localStorage.setItem(SKEY, JSON.stringify({ v: o, prof: this.state.setProf || 'default', profVals: this.state.profVals || {} })); } catch (e) {} },
    sLoad() {
      Object.keys(MORE_ACC).forEach(k => { if (!this.ACC[k]) this.ACC[k] = MORE_ACC[k]; });
      let d = null; try { d = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { d = null; }
      const patch = {};
      if (d && d.v) VAL.forEach(x => { if (x.k in d.v) patch[x.k] = d.v[x.k]; });
      if (d && d.prof) patch.setProf = d.prof; if (d && d.profVals) patch.profVals = d.profVals;
      if (!('themeStyle' in patch)) patch.themeStyle = this.state.theme === 'dark' ? 'dark' : 'light';
      patch.theme = this.sDark(patch.themeStyle) ? 'dark' : 'light';
      if (patch.accent === 'custom') this.sCustomAcc(patch.accHex || DEF.accHex);
      if (patch.accent && !this.ACC[patch.accent]) patch.accent = 'cobalt';
      const v = k => k in patch ? patch[k] : DEF[k];
      if (v('sbTab') !== 'last') patch.navTab = v('sbTab');
      if (v('rpTab') !== 'last') patch.queueTab = v('rpTab');
      if (v('rpTabs') === 'ql' && (patch.queueTab || this.state.queueTab) === 'lyrics') patch.queueTab = 'queue';
      this._vk = null;
      this.setState(patch, () => {
        if (this._neutral) {
          const o = v('openOn'); if (o === 'all') this.go({ t: 'all' }); else if (o === 'home' && this.state.ws && this.state.ws.t !== 'home') this.go({ t: 'home' });
          const rs = v('rpStart'); if (rs !== 'last' && this.setQ) this.setQ(rs === 'open');
        }
      });
      try { const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener && mq.addEventListener('change', () => { if (this.sV('themeStyle') === 'system') this.sApply({ themeStyle: 'system' }); }); } catch (e) {}
    },
    dstr(days) { const d = new Date(2026, 9, 24 - days), f = this.sV ? this.sV('dates') : 'dmy'; if (f === 'iso') return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (f === 'mdy') return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); },
    sAccColor(dark, T) {
      const s = this.state, D = this.D;
      let acc;
      if (this.sV('accArt') && s.cur && D.byId[s.cur]) { const al = D.albumById[D.byId[s.cur].albumId], p = al && al.pal && al.pal[0]; if (p) acc = D.toHex(D.mix(D.hex(p), D.hex(dark ? '#FFFFFF' : '#000000'), dark ? 0.3 : 0.25)); }
      if (!acc) { const e = this.ACC[s.accent] || this.ACC.cobalt; acc = e[dark ? 1 : 0]; }
      if (this.sV('accContrast')) {
        const lum = h => { const c = D.hex(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        let n = 0; while (ratio(acc, T.panel) < 4.5 && n++ < 12) acc = D.toHex(D.mix(D.hex(acc), D.hex(dark ? '#FFFFFF' : '#000000'), 0.12));
      }
      return acc;
    },
    applyVars() {
      const el = this.rootRef.current; if (!el) return;
      const s = this.state, st = this.sV('themeStyle'), dark = s.theme === 'dark', D = this.D;
      const artKey = this.sV('accArt') && s.cur ? (D.byId[s.cur] || {}).albumId : '';
      const key = [st, s.theme, s.accent, this.sV('accHex'), artKey, this.sV('accContrast'), this.sV('font'), this.sV('textSize'), this.sV('contrast'), this.sV('shadows')].join('|');
      if (this._vk === key) return; this._vk = key;
      const t = TH[st]; let Tv = Object.assign({}, dark ? this.DARK : this.LIGHT, t && t[3] !== null && t[3] === dark ? t[4] : {});
      const ct = this.sV('contrast');
      if (ct !== 'standard') { const to = ct === 'high' ? Tv.t3 : Tv.panel, a = ct === 'high' ? 0.35 : 0.45; ['border', 'border2'].forEach(k => { Tv[k] = D.toHex(D.mix(D.hex(Tv[k]), D.hex(to), 1 - a)); }); if (ct === 'high') { Tv.border = D.toHex(D.mix(D.hex(Tv.border), D.hex(Tv.t3), 0.7)); } }
      if (this.sV('shadows') === 'none') Tv.shadow = '0 0 0 1px ' + Tv.border2;
      const acc = this.sAccColor(dark, Tv);
      Object.entries(Tv).forEach(([k, v]) => el.style.setProperty('--' + k, v));
      el.style.setProperty('--acc', acc);
      el.style.setProperty('--accbg', D.toHex(D.mix(D.hex(acc), D.hex(Tv.panel), dark ? 0.8 : 0.89)));
      el.style.setProperty('--onacc', dark ? '#111114' : '#FFFFFF');
      el.style.colorScheme = dark ? 'dark' : 'light';
      el.style.fontFamily = FONTS[this.sV('font')] || FONTS.plex;
      el.style.fontSize = this.sV('textSize') + 'px';
    },
    sOrd(k) { const v = this.sV(k), known = ORD[k].items.map(i => i[0]), have = (Array.isArray(v) ? v : []).filter(p => known.includes(p[0])); known.forEach(id => { if (!have.some(p => p[0] === id)) have.push([id, true]); }); return have; },
    sOrdVis(k) { const m = {}; this.sOrd(k).forEach(([id, on], i) => { m[id] = { on: !!on, i }; }); return m; },
    sPost(v) {
      if (!v || !v.ready) return v;
      const sv = k => this.sV(k);
      // sidebar destinations
      if (v.sb && Array.isArray(v.sb.browse)) {
        const map = { Home: 'home', Favorites: 'fav', 'All Music': 'all', Albums: 'albums', Artists: 'artists', Genres: 'genres', History: 'history', Duplicates: 'dups' }, ov = this.sOrdVis('sbDest');
        const items = v.sb.browse.filter(r => { const id = map[r.label]; return !id || !ov[id] || ov[id].on || r.cur === 'page'; });
        items.sort((a, b) => ((ov[map[a.label]] || {}).i || 0) - ((ov[map[b.label]] || {}).i || 0));
        let headDone = false; items.forEach(r => { if (r.hasHead && r.head === 'Browse') { if (headDone) r.hasHead = false; headDone = true; } });
        if (items.length && !items[0].hasHead) { items[0] = Object.assign({}, items[0], { hasHead: true, head: 'Browse' }); }
        v.sb.browse = items;
        v.sb.pinnedSecOn = sv('pinnedSec');
      }
      // toolbar
      const tv = this.sOrdVis('tbItems');
      v.tbV = { status: tv.status.on, search: tv.search.on, queue: tv.queue.on };
      // playback bar
      if (v.b) { v.b.titleD = sv('barTitle') ? 'flex' : 'none'; v.b.barFavOn = sv('barFav') && !!v.b.has; v.b.outD = sv('barOut') ? 'flex' : 'none'; v.b.volD = sv('barVol') ? 'flex' : 'none'; if (!sv('barFmt')) v.b.hasSrc = false; }
      if (!v.tbV) v.tbV = { status: true, search: true, queue: true };
      // right panel tabs
      if (v.Q && Array.isArray(v.Q.tabs) && sv('rpTabs') === 'ql') v.Q.tabs = v.Q.tabs.filter(t => t.k !== 'lyrics');
      // home
      if (v.W && v.W.H) {
        const H = v.W.H, hv = this.sOrdVis('homeSec'), on = id => hv[id] ? hv[id].on : true, ix = id => hv[id] ? hv[id].i : 0;
        if (H.cont) H.cont.has = H.cont.has && on('cont');
        H.hasUnf = H.hasUnf && on('unf'); H.hasRot = H.hasRot && on('rot'); H.hasArtists = H.hasArtists && on('artists'); H.hasRedis = H.hasRedis && on('redis');
        H.favsOn = on('favs'); H.addedOn = on('added'); H.browseOn = on('browse');
        H.g1On = on('favs') || H.hasArtists; H.g2On = on('added') || H.hasRedis;
        H.ord = { cont: ix('cont'), unf: ix('unf'), rot: ix('rot'), g1: Math.min(on('favs') ? ix('favs') : 99, on('artists') ? ix('artists') : 99), g2: Math.min(on('added') ? ix('added') : 99, on('redis') ? ix('redis') : 99), browse: ix('browse') };
        H.custOn = sv('homeCust'); H.customize = () => this.sOpen('home');
      }
      return v;
    },
    sOpen(cat, k) { this.setState({ setOpen: true }, () => this.sGo(cat, k)); },
    sSnap(keys) { const o = {}; (keys || VAL.map(x => x.k)).forEach(k => { o[k] = this.sV(k); }); return o; },
    sUseProfile(pid) {
      const before = this.sSnap(), prevP = this.sProf(), patch = { setProf: pid, profOpen: false };
      VAL.forEach(x => { patch[x.k] = this.sPV(pid, x.k); });
      const name = PROF.find(p => p[0] === pid)[1];
      this.sApply(patch, () => this.toastMsg('Profile “' + name + '” applied', () => this.sApply({ ...before, setProf: prevP })));
    },
    sResetKeys(keys, label) {
      const pid = this.sProf(), before = this.sSnap(keys), patch = {};
      keys.forEach(k => { patch[k] = this.sPV(pid, k); });
      this.sApply(patch, () => label && this.toastMsg(label, () => this.sApply(before)));
    },
    sSaveKeys(keys) {
      const pid = this.sProf(), pv = { ...(this.state.profVals || {}) };
      pv[pid] = { ...(pv[pid] || {}), ...this.sSnap(keys) };
      this.setState({ profVals: pv }, () => this.sSave()); this.toastMsg('Saved ' + keys.length + (keys.length === 1 ? ' setting' : ' settings') + ' to “' + PROF.find(p => p[0] === pid)[1] + '”');
    },
    sExport() {
      const data = { app: 'XC-MP', version: '4.6', profile: this.sProf(), settings: this.sSnap(), profiles: this.state.profVals || {} };
      try { const b = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'xc-mp-settings.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); } catch (e) {}
      this.toastMsg('Exported ' + VAL.length + ' settings to xc-mp-settings.json');
    },
    sValid(x, v) {
      if (x.kind === 'tog') return typeof v === 'boolean';
      if (x.kind === 'sw') return !!this.ACC[v];
      if (x.kind === 'theme') return !!TH[v];
      if (x.kind === 'rng') return typeof v === 'number' && v >= x.min && v <= x.max;
      if (x.kind === 'hex') return /^#[0-9a-f]{6}$/i.test(v || '');
      if (x.kind === 'ord') return Array.isArray(v);
      return (x.opts || []).some(o => o[0] === v);
    },
    sImportFile(e) {
      const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      f.text().then(txt => {
        let d; try { d = JSON.parse(txt); } catch (er) { return this.toastMsg('That file is not an XC-MP settings export.'); }
        const src = d && d.settings ? d.settings : {}, patch = {}; let n = 0;
        VAL.forEach(x => { if (x.k in src && this.sValid(x, src[x.k])) { patch[x.k] = src[x.k]; n++; } });
        if (d && PROF.some(p => p[0] === d.profile)) patch.setProf = d.profile;
        if (d && d.profiles && typeof d.profiles === 'object') patch.profVals = d.profiles;
        const before = this.sSnap();
        this.sApply(patch, () => this.toastMsg(n ? 'Imported ' + n + ' settings from ' + f.name : 'No known settings found in ' + f.name, n ? () => this.sApply(before) : null));
      });
    },
    sGo(cat, k) {
      const lv = k && BY[k] && BY[k].adv ? 'adv' : (this.state.setLevel || 'basic');
      this.setState({ setCat: cat, setQ: '', srcAdv: null, setLevel: lv, setHi: k || null, setSub: k && BY[k] ? BY[k].grp : null }, () => {
        const c = this._sdBody && this._sdBody.current; if (!c) return;
        if (k) { const el = c.querySelector('[data-row="' + k + '"]') || c.querySelector('[data-grp-title="' + (BY[k] ? BY[k].grp : '') + '"]'); if (el) c.scrollTop = Math.max(0, el.offsetTop - 80); clearTimeout(this._hiT); this._hiT = setTimeout(() => this.setState({ setHi: null }), 2400); }
        else c.scrollTop = 0;
      });
    },
    sScrollGrp(gid, title) {
      this.setState({ setSub: title, srcAdv: null }, () => { const c = this._sdBody && this._sdBody.current; const el = c && c.querySelector('[data-grp="' + gid + '"]'); if (el) c.scrollTop = Math.max(0, el.offsetTop - 4); });
    },
    sAct(a) {
      if (a === 'accReset') return this.sApply({ accent: 'cobalt', accArt: false });
      if (a === 'density') return this.sGo('appearance', 'density');
      if (a === 'cols') { this.setState({ setOpen: false }); this.go({ t: 'all' }); return this.toastMsg('Use Columns in the All Music toolbar to choose and reorder columns'); }
    },
    sRow(x, i, hi) {
      const s = this.state, v = x.k in DEF ? this.sV(x.k) : null, mod = this.sMod(x.k), dark = s.theme === 'dark';
      const exclDis = x.k === 'excl' && !this.CAPS[s.dev].excl, needOff = x.needs && !this.sV(x.needs), dis = exclDis || needOff;
      const set = nv => this.sApply({ [x.k]: nv });
      const pv = x.k in DEF ? this.sPV(this.sProf(), x.k) : null;
      let warn = '', info = '';
      if (x.k === 'crossfade' && v !== '0' && s.excl) warn = 'Crossfade changes the signal. Output is no longer bit-perfect while it is on.';
      if (x.k === 'eq' && v && s.excl) warn = 'EQ is active, so Exclusive mode no longer sends the file unchanged.';
      if (exclDis) warn = 'The current output device does not support exclusive mode.';
      if (x.k === 'accContrast' && v && dark) info = 'Accents are lightened in dark themes to keep at least 4.5 : 1 against panels.';
      const rng = x.kind === 'rng' ? { min: x.min, max: x.max, step: x.step, val: v, label: v + ' ' + x.unit, change: e => set(Number(e.target.value)) } : null;
      return { k: x.k, label: x.label, hasDesc: !!x.desc, desc: x.desc || '', hasTag: !!x.tag, tag: x.tag || '', hasAdv: !!x.adv, hasWarn: !!warn, warn, hasInfo: !!info, info,
        mod, modTip: 'Profile value: ' + (pv === null ? '' : this.sLabel(x.k, pv)), reset: () => this.sApply({ [x.k]: pv }), resetTip: 'Reset to profile value (' + (pv === null ? '' : this.sLabel(x.k, pv)) + ')',
        line: i ? '1px solid var(--border)' : 'none', bg: hi === x.k ? 'var(--accbg)' : 'transparent', op: dis ? 0.55 : 1,
        isTog: x.kind === 'tog', isSeg: x.kind === 'seg', isSw: x.kind === 'sw', isSel: x.kind === 'sel', isRng: x.kind === 'rng', isHex: x.kind === 'hex', isBtn: x.kind === 'btn', isTxt: x.kind === 'txt',
        tg: x.kind === 'tog' ? this.tog(dis ? false : !!v, () => !dis && set(!v)) : null,
        opts: x.kind === 'seg' ? this.seg(x.opts, v, set) : [],
        selOpts: x.kind === 'sel' ? x.opts.map(([val, l]) => ({ val, l, sel: val === v })) : [], selVal: x.kind === 'sel' ? v : '', selChange: e => set(e.target.value),
        rng: rng || { min: 0, max: 1, step: 1, val: 0, label: '', change: () => {} },
        hexVal: x.kind === 'hex' ? v : '#000000', hexText: x.kind === 'hex' ? String(v).toUpperCase() : '', hexChange: e => set(e.target.value), hexOn: x.kind === 'hex' && s.accent === 'custom',
        btnL: x.btn || '', btnGo: () => this.sAct(x.act), txt: x.txt || '',
        sws: x.kind === 'sw' ? ['cobalt', 'teal', 'jade', 'violet', 'plum', 'ember', 'amber', 'crimson', 'slate'].filter(a => this.ACC[a]).map(a => { const c = this.ACC[a][dark ? 1 : 0], on = v === a; return { label: a[0].toUpperCase() + a.slice(1), color: c, ring: on ? '0 0 0 2px var(--panel), 0 0 0 4px ' + c : '0 0 0 1px var(--border2)', weight: on ? 600 : 400, click: () => set(a), pressed: on ? 'true' : 'false' }; }) : [] };
    },
    sThemes() {
      const cur = this.sV('themeStyle');
      return THEMES.map(([k, l, sub, dk, P]) => {
        const base = Object.assign({}, dk ? this.DARK : this.LIGHT, P), sys = dk === null, alt = Object.assign({}, this.DARK);
        const acc = (this.ACC[this.state.accent] || this.ACC.cobalt)[dk ? 1 : 0], on = cur === k;
        return { k, l, sub, hasSub: !!sub, on: on ? 'true' : 'false', ring: on ? '0 0 0 2px var(--acc)' : '0 0 0 1px var(--border2)', w: on ? 600 : 500, win: base.window, panel: base.panel, raised: base.raised, line: base.border2, t1: base.t1, t3: base.t3, acc, sys, half: sys ? alt.panel : base.panel, halfW: sys ? '50%' : '0%', click: () => this.sApply({ themeStyle: k }) };
      });
    },
    sOrderBlock(ok) {
      const D0 = ORD[ok], list = this.sOrd(ok), N = list.length;
      const meta = {}; D0.items.forEach(it => { meta[it[0]] = it; });
      const move = (i, d) => { const nx = list.map(p => p.slice()); const j = i + d; if (j < 0 || j >= N) return; if (meta[nx[j][0]][3] && !D0.fixed && j === 0) return; [nx[i], nx[j]] = [nx[j], nx[i]]; this.sApply({ [ok]: nx }); };
      const vis = i => { const nx = list.map(p => p.slice()); nx[i][1] = !nx[i][1]; this.sApply({ [ok]: nx }); };
      const items = list.map(([id, on], i) => { const m = meta[id], lock = !!m[3], first = lock && !D0.fixed;
        return { id, l: m[1], icon: m[2], lock, notLock: !lock, on: !!on || lock, op: on || lock ? 1 : 0.5, eye: on || lock ? '#i-eye' : '#i-eyeoff', eyeTip: lock ? 'Always shown' : on ? 'Hide ' + m[1] : 'Show ' + m[1], eyeC: on || lock ? 'var(--t2)' : 'var(--t3)', toggle: () => !lock && vis(i),
          upDis: i === 0 || first || (i === 1 && meta[list[0][0]][3] && !D0.fixed), downDis: i === N - 1 || first, up: () => move(i, -1), down: () => move(i, 1), upOp: (i === 0 || first || (i === 1 && meta[list[0][0]][3] && !D0.fixed)) ? 0.3 : 1, downOp: (i === N - 1 || first) ? 0.3 : 1,
          noReorder: !!D0.fixed, canReorder: !D0.fixed, line: i ? '1px solid var(--border)' : 'none', hidden: !on && !lock, tag: lock ? 'Always shown' : !on ? 'Hidden' : '' , hasTag: lock || !on };
      });
      const mod = this.sMod(ok), hidden = list.filter(p => !p[1]).length;
      return { items, note: D0.note, mod, reset: () => this.sApply({ [ok]: this.sPV(this.sProf(), ok) }), meta: hidden ? hidden + ' hidden' : 'All shown', resetTip: 'Reset to profile order' };
    },
    sTypo() {
      const sz = this.sV('textSize'), w = this.sV('titleW') === 'medium' ? 600 : 500, fam = FONTS[this.sV('font')] || FONTS.plex, D = this.D, a = D.albums[0], t = D.byId[a.tracks[3]] || D.byId[a.tracks[0]];
      return { fam, title: (sz + 1) + 'px', body: sz + 'px', meta: Math.max(11, sz - 1) + 'px', w, art: a.art, album: a.title, artist: a.artist, track: t.title, line: [a.year, a.label, a.tracks.length + ' tracks'].filter(Boolean).join(' · '), nums: '0123456789 · ' + this.fmtT(t.dur) };
    },
    settingsDlg() {
      const s = this.state; if (!s.setOpen) return { open: false };
      if (!this._sdBody) { this._sdBody = React.createRef(); this._sdFile = React.createRef(); }
      let cur = s.setCat || 'general'; if (!CAT[cur]) cur = cur === 'keys' ? 'keyboard' : cur === 'sources' ? 'library' : 'general';
      const pid = this.sProf(), pname = PROF.find(p => p[0] === pid)[1], lvl = s.setLevel || 'basic', adv = lvl === 'adv', q = (s.setQ || '').trim().toLowerCase();
      const modIn = keys => keys.filter(k => this.sMod(k)).length;
      const keysOf = cat => VAL.filter(x => x.cat === cat).map(x => x.k);
      const keysOfG = (cat, g) => VAL.filter(x => x.cat === cat && x.grp === g).map(x => x.k);
      const nav = [];
      CATS.forEach(([g, items]) => items.forEach(([k, l, ic], i) => {
        const on = k === cur, n = modIn(keysOf(k)), subOn = on && !!s.setSub && !q;
        nav.push({ head: i === 0, headL: g, isCat: true, isSub: false, label: l, icon: ic, h: '32px', pl: '10px', fs: '13px', bg: on && !subOn && !q ? 'var(--accbg)' : 'transparent', color: on ? 'var(--t1)' : 'var(--t2)', iconC: on ? 'var(--acc)' : 'var(--t3)', weight: on ? 600 : 400, bar: on && !subOn && !q ? 'var(--acc)' : 'transparent', cur: on ? 'page' : 'false', hasCount: n > 0, count: String(n), countTip: n + (n === 1 ? ' setting differs' : ' settings differ') + ' from “' + pname + '”', go: () => this.sGo(k) });
        if (on) LAYOUT[k].forEach(([t, title, kind, ok], j) => {
          if (LAYOUT[k].length < 2) return;
          const so = subOn && s.setSub === title, m = t === 'G' ? modIn(keysOfG(k, title)) : ok ? (this.sMod(ok) ? 1 : 0) : 0;
          nav.push({ head: false, headL: '', isCat: false, isSub: true, label: title, icon: '', h: '28px', pl: '37px', fs: '12px', bg: so ? 'var(--accbg)' : 'transparent', color: so ? 'var(--t1)' : 'var(--t2)', iconC: '', weight: so ? 600 : 400, bar: so ? 'var(--acc)' : 'transparent', cur: so ? 'location' : 'false', hasCount: m > 0, count: String(m), countTip: m + ' changed', go: () => this.sScrollGrp(k + ':' + j, title) });
        });
      }));
      const base = { isGrp: false, isDevices: false, isSignal: false, isSources: false, isKeys: false, isProfiles: false, isBackup: false, isAbout: false, isThemes: false, isTypo: false, isOrder: false };
      let hidden = 0;
      const blocks = LAYOUT[cur].map(([t, title, kind, ok], j) => {
        const gid = cur + ':' + j;
        if (t === 'C') {
          const b = { ...base, gid, title, ['is' + kind[0].toUpperCase() + kind.slice(1)]: true };
          if (kind === 'themes') { b.themes = this.sThemes(); b.mod = this.sMod('themeStyle'); b.reset = () => this.sApply({ themeStyle: this.sPV(pid, 'themeStyle') }); }
          if (kind === 'typo') b.ty = this.sTypo();
          if (kind === 'order') b.ord = this.sOrderBlock(ok);
          return b;
        }
        const all = S.filter(x => x.cat === cur && x.grp === title), vis = all.filter(x => adv || !x.adv); hidden += all.length - vis.length;
        if (!vis.length) return null;
        return { ...base, isGrp: true, gid, title, rows: vis.map((x, i) => this.sRow(x, i, s.setHi)) };
      }).filter(Boolean);
      const hasAdvHere = S.some(x => x.cat === cur && x.adv);
      let results = [];
      if (q) {
        S.forEach(x => { if (x.kind === 'ord' || x.kind === 'theme') return; const path = CAT[x.cat].l + ' › ' + x.grp; if ((x.label + ' ' + (x.desc || '') + ' ' + path).toLowerCase().includes(q)) results.push({ icon: CAT[x.cat].ic, label: x.label, path, val: x.k in DEF ? this.sLabel(x.k, this.sV(x.k)) : '', mod: this.sMod(x.k), hasAdv: !!x.adv, go: () => this.sGo(x.cat, x.k) }); });
        Object.keys(LAYOUT).forEach(c => LAYOUT[c].forEach(([t, title], j) => { if (t === 'C' && (title + ' ' + CAT[c].l).toLowerCase().includes(q)) results.push({ icon: CAT[c].ic, label: title, path: CAT[c].l, val: '', mod: false, hasAdv: false, go: () => { this.setState({ setQ: '' }); this.sGo(c); setTimeout(() => this.sScrollGrp(c + ':' + j, title), 30); } }); }));
        CATS.forEach(([g, items]) => items.forEach(([k, l, ic]) => { if (l.toLowerCase().includes(q) && !results.some(r => r.label === l)) results.push({ icon: ic, label: l, path: g, val: '', mod: false, hasAdv: false, go: () => this.sGo(k) }); }));
        results = results.slice(0, 14).map((r, i) => ({ ...r, bg: i === 0 ? 'var(--accbg)' : 'transparent', ring: i === 0 ? 'none' : 'inset 0 0 0 1px var(--border)' }));
      }
      const scopeKeys = keysOf(cur).length ? keysOf(cur) : VAL.map(x => x.k), scopeAll = !keysOf(cur).length, nMod = modIn(scopeKeys);
      const footText = nMod ? nMod + (nMod === 1 ? ' setting' : ' settings') + (scopeAll ? ' across all sections differ' + (nMod === 1 ? 's' : '') : ' in this section differ' + (nMod === 1 ? 's' : '')) + ' from “' + pname + '”' : (scopeAll ? 'All settings match “' : 'This section matches “') + pname + '”';
      const D = this.D, out = D.devices[s.dev];
      const quick = [
        ['#i-theme', 'Theme', this.sLabel('themeStyle', this.sV('themeStyle')), () => this.sApply({ themeStyle: s.theme === 'dark' ? 'light' : 'dark' }), 'Switch between light and dark'],
        ['#i-list', 'Density', this.sLabel('density', this.sV('density')), () => this.sApply({ density: this.sV('density') === 'compact' ? 'comfortable' : 'compact' }), 'Switch row density'],
        ['#i-speaker', 'Output', out + (s.excl && this.CAPS[s.dev].excl ? ' · Exclusive' : ''), () => this.sGo('audio'), 'Open Audio & Output'],
        ['#i-play', 'Gapless', cap(this.sV('gapless')), () => this.sApply({ gapless: !this.sV('gapless') }), 'Turn gapless playback on or off'],
        ['#i-access', 'Motion', this.sLabel('motion', this.sV('motion')), () => { const o = ['system', 'reduce', 'full'], m = this.sV('motion'); this.sApply({ motion: o[(o.indexOf(m) + 1) % 3] }); }, 'Cycle motion: System, Reduced, Full']
      ].map(([icon, l, v, click, tip]) => ({ icon, l, v, click, tip }));
      const profiles = PROF.map(([k, name, desc]) => { const on = k === pid, n = VAL.filter(x => !same(this.sPV(k, x.k), DEF[x.k])).length, saved = !!(s.profVals && s.profVals[k]);
        return { name, desc, on, notOn: !on, ring: on ? '0 0 0 2px var(--acc)' : 'inset 0 0 0 1px var(--border)', bg: on ? 'var(--accbg)' : 'var(--panel)', meta: (n ? 'Changes ' + n + (n === 1 ? ' setting' : ' settings') + ' from Default' : 'App defaults') + (saved ? ' · edited' : ''), use: () => this.sUseProfile(k), check: on ? '#i-check' : '', menuBg: on ? 'var(--accbg)' : 'transparent' }; });
      return { open: true, isSrcAdv: cur === 'library' && !!s.srcAdv && !q, isSearch: !!q, isBlocks: !q && !(cur === 'library' && !!s.srcAdv),
        bodyRef: this._sdBody, fileRef: this._sdFile, onFile: e => this.sImportFile(e),
        q: s.setQ || '', onQ: e => this.setState({ setQ: e.target.value }), hasQ: !!q, noQ: !q, clearQ: () => this.setState({ setQ: '' }),
        qKey: e => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); results[0].go(); } if (e.key === 'Escape' && s.setQ) { e.preventDefault(); e.stopPropagation(); this.setState({ setQ: '' }); } },
        results, hasResults: results.length > 0, noResults: !!q && !results.length, qText: s.setQ || '',
        profName: pname, profOpen: !!s.profOpen, toggleProf: () => this.setState({ profOpen: !s.profOpen }), closeProf: () => this.setState({ profOpen: false }), profiles,
        exportCfg: () => this.sExport(), importCfg: () => this._sdFile.current && this._sdFile.current.click(),
        quick, nav, crumb: CAT[cur].g, title: CAT[cur].l, desc: CAT[cur].d, hasDesc: !!CAT[cur].d,
        hasLevel: hasAdvHere, level: this.seg([['basic', 'Basic'], ['adv', 'Advanced']], lvl, k => this.setState({ setLevel: k })),
        blocks, hasHidden: hidden > 0, hiddenText: hidden + (hidden === 1 ? ' advanced setting hidden' : ' advanced settings hidden'), showAdv: () => this.setState({ setLevel: 'adv' }),
        footText, footDot: nMod > 0, footNone: nMod === 0, resetLabel: scopeAll ? 'Reset all' : 'Reset section', resetDis: nMod === 0, saveDis: nMod === 0,
        resetScope: () => this.sResetKeys(scopeKeys.filter(k => this.sMod(k)), (scopeAll ? 'All settings' : CAT[cur].l) + ' reset to “' + pname + '”'),
        saveScope: () => this.sSaveKeys(scopeKeys.filter(k => this.sMod(k))),
        resetDefault: () => this.sUseProfile('default'),
        lib: this.LIB, close: () => this.setState({ setOpen: false, profOpen: false }), stop: e => { e.stopPropagation(); if (s.profOpen && !(e.target.closest && e.target.closest('[data-prof]'))) this.setState({ profOpen: false }); },
        scrimDown: e => { this._scrimDown = e.target === e.currentTarget; }, scrimClick: e => { if (this._scrimDown && e.target === e.currentTarget) this.setState({ setOpen: false, profOpen: false }); this._scrimDown = false; } };
    }
  };
})();
