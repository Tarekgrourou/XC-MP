(function () {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const Y = rgb => { const [r, g, b] = rgb.map(v => Math.pow(v / 255, 2.4)); return 0.2126729 * r + 0.7151522 * g + 0.072175 * b; };
  const apca = (t, b) => {
    const cl = y => (y > 0.022 ? y : y + Math.pow(0.022 - y, 1.414));
    const yt = cl(Y(t)), yb = cl(Y(b));
    let s;
    if (yb > yt) { s = (Math.pow(yb, 0.56) - Math.pow(yt, 0.57)) * 1.14; return s < 0.1 ? 0 : (s - 0.027) * 100; }
    s = (Math.pow(yb, 0.65) - Math.pow(yt, 0.62)) * 1.14; return s > -0.1 ? 0 : -(s + 0.027) * 100;
  };
  const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
  const SCRIM = [11, 9, 9], WHITE = [255, 255, 255];
  const scrimFor = peakRgb => {
    let a = 0.14;
    for (; a < 0.95; a += 0.01) { const bg = mix(peakRgb, SCRIM, a); if (apca(mix(bg, WHITE, 0.86), bg) >= 76) break; }
    a = Math.round(a * 100) / 100;
    const bg = mix(peakRgb, SCRIM, a);
    return { alpha: a, bg: toHex(bg), titleLc: Math.round(apca(WHITE, bg)), bodyLc: Math.round(apca(mix(bg, WHITE, 0.86), bg)) };
  };
  const chroma = h => { const c = hex(h); return Math.max(...c) - Math.min(...c); };

  // Library comes from xcmp-library.js (window.XCMP_LIBRARY), built from uploads/music-library.csv.
  const LIB = window.XCMP_LIBRARY || { albums: [] };
  const albums = [], tracks = [];
  LIB.albums.forEach((src, i) => {
    const pal = src.pal;
    const art = src.cover ? "url('" + src.cover + "') center / cover no-repeat" : 'var(--raised)';
    const rgb = pal.map(hex);
    const bright = rgb.slice().sort((a, b) => Y(b) - Y(a))[0];
    const avg = [0, 1, 2].map(k => rgb.reduce((s, c) => s + c[k], 0) / rgb.length);
    const peak = mix(bright, avg, 0.35);
    const sc = scrimFor(peak);
    const chromatic = pal.slice().sort((a, b) => chroma(b) - chroma(a))[0];
    let acc = hex(chromatic);
    if (chroma(chromatic) < 28) acc = [255, 255, 255];
    let guard = 0; while (Y(acc) < 0.42 && guard++ < 40) acc = mix(acc, WHITE, 0.08);
    const darkest = rgb.slice().sort((a, b) => Y(a) - Y(b))[0];
    const al = {
      id: 'a' + i, uid: src.uid, idx: i, title: src.title, artist: src.artist, year: src.year, genre: src.genre, label: src.label, date: src.date,
      mbRelease: src.mbRelease, mbReleaseGroup: src.mbReleaseGroup, sourceUrl: src.sourceUrl,
      cover: src.cover, coverW: src.coverW, coverH: src.coverH, coverKB: src.coverKB, noArt: !src.cover,
      art, pal, lang: '', discs: Math.max(1, ...src.tracks.map(t => t[1])), testName: '',
      field: [pal[0], pal[1], pal[2]], peak: toHex(peak), scrim: sc.alpha, bgAfter: sc.bg, titleLc: sc.titleLc, bodyLc: sc.bodyLc,
      accent: toHex(acc), solid: toHex(mix(darkest, mix(avg, SCRIM, 0.5), 0.5)),
      // Not in the supplied metadata: no audio format, listening history or date added.
      bits: null, rate: null, daysAgo: NaN, added: 0, stopAt: 1, tracks: [], minutes: 0
    };
    src.tracks.forEach(([uid, disc, no, title, tArtist, ms, mbid]) => {
      const dur = Math.round(ms / 1000);
      const tr = { id: 't' + tracks.length, uid, mbid, albumId: al.id, title, dur, artist: tArtist || src.artist, album: src.title, no, disc, plays: 0, missing: false };
      al.tracks.push(tr.id); al.minutes += dur; tracks.push(tr);
    });
    albums.push(al);
  });

  const byId = {}; tracks.forEach(t => byId[t.id] = t);
  const albumById = {}; albums.forEach(a => albumById[a.id] = a);
  const albumByUid = {}; albums.forEach(a => albumByUid[a.uid] = a);

  const artistMap = {};
  albums.forEach(a => { const k = a.artist; (artistMap[k] = artistMap[k] || { name: k, albums: [], tracks: 0 }).albums.push(a.id); artistMap[k].tracks += a.tracks.length; });
  Object.values(artistMap).forEach(ar => ar.albums.sort((x, y) => albumById[y].year - albumById[x].year));
  const artists = Object.values(artistMap).sort((a, b) => a.name.localeCompare(b.name));

  // No listening history is supplied; History fills from this session's playback only.
  const history = [];

  // Demo playlists and favourites (user content) reference real tracks by album title + track number.
  const T = (albumTitle, no) => { const a = albums.find(x => x.title === albumTitle); return a && a.tracks[no - 1]; };
  const L = arr => arr.map(([a, n]) => T(a, n)).filter(Boolean);
  const playlists = [
    { id: 'p1', name: 'Night Drives', tracks: L([['Immunity', 2], ['Untrue', 2], ['Currents', 1], ['Tomorrow\'s Harvest', 3], ['Crush', 4], ['Singularity', 1], ['Replica', 1]]) },
    { id: 'p2', name: 'Sunday Records', tracks: L([['For Emma, Forever Ago', 1], ['Fleet Foxes', 2], ['Carrie & Lowell', 1], ['Our Endless Numbered Days', 1], ['Veneer', 1]]) },
    { id: 'p3', name: 'Loud Rooms', tracks: L([['Guidance', 2], ['Hymn to the Immortal Wind', 1], ['Happy Songs for Happy People', 2], ['The Wilderness', 2]]) },
    { id: 'p4', name: 'Late Drive (new)', tracks: [] }
  ];
  const favs = L([['songs', 1], ['songs', 4], ['In Rainbows', 4], ['The Blue Notebooks', 2], ['Felt', 1], ['Bloom', 1], ['Ágætis byrjun', 2], ['Promises', 1]]);

  // Source folders: counts derived from the same album→source rule used in dmp46-logic.js prep().
  const srcOf = i => i % 7 === 5 ? 'archive' : (i % 4 === 3 ? 'vinyl' : 'music');
  const cnt = k => albums.filter((a, i) => srcOf(i) === k).reduce((n, a) => n + a.tracks.length, 0).toLocaleString();
  const folders = [
    { path: 'D:\\Music', tracks: cnt('music') },
    { path: 'D:\\Vinyl Rips', tracks: cnt('vinyl') },
    { path: 'E:\\Archive', tracks: cnt('archive') }
  ];
  const devices = ['USB Audio DAC', 'Speakers (Realtek High Definition Audio)', 'Headphones (Bluetooth)'];

  const viz = (n, s) => Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const env = 0.3 + 0.6 * Math.sin(Math.PI * t) * (0.7 + 0.3 * Math.sin(t * 9 + s));
    const r = Math.sin((i + s) * 12.9898) * 43758.5453;
    return Math.max(0.12, Math.min(1, env * (0.55 + 0.5 * (r - Math.floor(r)))));
  });

  const stats = { albums: albums.length, artists: artists.length, tracks: tracks.length, seconds: tracks.reduce((n, t) => n + t.dur, 0), genres: [...new Set(albums.map(a => a.genre))].sort() };
  window.XCD = { albums, tracks, byId, albumById, albumByUid, artists, history, playlists, folders, devices, favs, stats, apca, hex, toHex, mix, viz, simulated: true, testAlbums: [0, 1, 2, 3, 4, 5, 6, 7].map(i => 'a' + i) };
})();
