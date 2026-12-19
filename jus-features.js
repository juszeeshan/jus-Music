/*
 * JUS MUSIC - FEATURES ADD-ON (v2.16)   file: jus-features.js
 *
 * REPLACES the earlier jus-features.js (same file name, new content).
 *
 *   - Simple player: heart, title, ⋯ above; shuffle / previous / play / next / repeat below.
 *     Everything else (speed, volume, lyrics, info, playlist, sleep timer, share, download)
 *     lives in the ⋯ sheet.
 *   - One organised ⋮ menu: Library, Appearance, Player, Account, and an Admin section
 *     that only admins see.
 *   - Admin dashboard: library stats, users and roles, tools.
 *   - One Theme picker: dark purple, white, black & yellow, midnight blue,
 *     forest green, rose, pure black.
 *   - Sorting, song info, history, lyrics, share, download, songs from this device.
 *
 * If this file fails to load, the normal player keeps working.
 */
(function () {

  /* ------------------------------------------------------------
   * DOWNLOAD RULES
   *   Admins: any song they can see. Everyone: songs they uploaded.
   *   Other people's shared songs: true = allowed, false = blocked.
   * (Controls the buttons only. It is not a security lock.)
   * ------------------------------------------------------------ */
  var USERS_CAN_DOWNLOAD_SHARED = true;

  var TEST = typeof __JM_TEST__ !== "undefined";

  /* ============================================================
   * HELPERS (pure, easy to test)
   * ============================================================ */

  function esc2(t) {
    return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function cleanTitle(name) {
    var s = String(name || "");
    s = s.replace(/\.[a-z0-9]{2,5}$/i, "");
    s = s.replace(/[\(\[\{][^\)\]\}]*(kbps|official|lyric|video|audio|\bhd\b|\bfrom\b|www|\.com|\.in\b|\.pk|\.net|free|download|full song|mp3)[^\)\]\}]*[\)\]\}]/gi, " ");
    s = s.replace(/\bwww\.[^\s]+/gi, " ").replace(/_+/g, " ");
    s = s.replace(/\s*[-_]?\s*copy(\s*\(\d+\))?\s*$/i, "").replace(/\s*\(\d+\)\s*$/, "");
    s = s.replace(/^\s*\d{1,3}\s*[\.\)\-_]\s*/, "").replace(/^\s*0\d\s+/, "");
    s = s.replace(/[\s\-–]+$/, "").replace(/\s+/g, " ").trim();
    return s;
  }

  function extFor(mime) {
    var m = String(mime || "").toLowerCase();
    if (/mpeg|mp3/.test(m)) return "mp3";
    if (/mp4|m4a|aac/.test(m)) return m.indexOf("aac") >= 0 && m.indexOf("mp4") < 0 ? "aac" : "m4a";
    if (/ogg|opus/.test(m)) return "ogg";
    if (/wav/.test(m)) return "wav";
    if (/flac/.test(m)) return "flac";
    if (/webm/.test(m)) return "webm";
    return "mp3";
  }

  // extra = { last: {songId: timeLastPlayed}, favs: [songIds] }
  function sortOrder(songs, mode, plays, extra) {
    var a = songs.slice();
    var L = function (x, y) {
      return String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true });
    };
    plays = plays || {};
    extra = extra || {};
    var last = extra.last || {}, favs = extra.favs || [];
    if (mode === "added-desc") a.sort(function (x, y) { return y.added - x.added; });
    else if (mode === "title-asc") a.sort(function (x, y) { return L(x.title, y.title) || x.added - y.added; });
    else if (mode === "title-desc") a.sort(function (x, y) { return L(y.title, x.title) || x.added - y.added; });
    else if (mode === "artist-asc") a.sort(function (x, y) { return L(x.artist, y.artist) || L(x.title, y.title); });
    else if (mode === "plays-desc") a.sort(function (x, y) { return (plays[y.id] || 0) - (plays[x.id] || 0) || (last[y.id] || 0) - (last[x.id] || 0) || x.added - y.added; });
    else if (mode === "recent-desc") a.sort(function (x, y) { return (last[y.id] || 0) - (last[x.id] || 0) || x.added - y.added; });
    else if (mode === "fav-first") a.sort(function (x, y) {
      return (favs.indexOf(y.id) >= 0 ? 1 : 0) - (favs.indexOf(x.id) >= 0 ? 1 : 0) || x.added - y.added;
    });
    else a.sort(function (x, y) { return x.added - y.added; });
    return a;
  }

  function canDownload(s, me) {
    if (!s || !me || s.online || s.local) return false;
    if (me.role === "admin" || s.owner === me.name) return true;
    return USERS_CAN_DOWNLOAD_SHARED && (!s.visibility || s.visibility === "shared");
  }

  function ago(ms, nowMs) {
    var d = Math.max(0, Math.round(((nowMs || Date.now()) - ms) / 1000));
    if (d < 60) return "just now";
    if (d < 3600) return Math.floor(d / 60) + " min ago";
    if (d < 86400) return Math.floor(d / 3600) + " h ago";
    if (d < 172800) return "yesterday";
    return new Date(ms).toLocaleDateString();
  }

  function stripTimes(t) {
    return String(t || "").replace(/^\s*\[[^\]]*\]\s*/gm, "").trim();
  }

  function adminStats(songs, nowMs) {
    function by(f) {
      var o = {};
      songs.forEach(function (s) { var k = f(s) || "—"; o[k] = (o[k] || 0) + 1; });
      return o;
    }
    return {
      total: songs.length,
      week: songs.filter(function (s) { return s.added > (nowMs || Date.now()) - 6048e5; }).length,
      noArtist: songs.filter(function (s) { return !s.artist || /^unknown$/i.test(s.artist); }).length,
      restricted: songs.filter(function (s) { return s.visibility && s.visibility !== "shared"; }).length,
      missing: songs.filter(function (s) { return s.missing; }).length,
      lang: by(function (s) { return s.language; }),
      owner: by(function (s) { return s.owner; })
    };
  }

  // "spotifydown.com", "www.xyz.in", "mp3khan"... are websites, not artists
  var SITE = /(\.(com|in|pk|net|org|fm|co|me|cc|to|xyz|info)\b)|^\s*www\.|spotifydown|mp3khan|mr-?jatt|djpunjab|pagalworld|songspk|wapking/i;
  function looksLikeSite(name) { return !!name && SITE.test(String(name)); }

  function topEntries(o, n) {
    return Object.keys(o).map(function (k) { return [k, o[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, n);
  }

  async function getLyrics(s, fetchFn) {
    var title = cleanTitle(s.title);
    var artist = (s.artist && !/^(unknown|this device)$/i.test(s.artist)) ? s.artist : "";
    var base = "https://lrclib.net/api/";
    var enc = encodeURIComponent;
    async function j(u) {
      try {
        var r = await fetchFn(u);
        if (!r.ok) return null;
        return await r.json();
      } catch (e) { return null; }
    }
    function pick(x) {
      if (!x || !(x.plainLyrics || x.syncedLyrics)) return null;
      return {
        text: x.plainLyrics ? String(x.plainLyrics).trim() : stripTimes(x.syncedLyrics),
        track: x.trackName || title, artist: x.artistName || artist
      };
    }
    var hit = null;
    if (artist) hit = pick(await j(base + "get?track_name=" + enc(title) + "&artist_name=" + enc(artist)));
    if (!hit) {
      var urls = [];
      if (artist) urls.push(base + "search?track_name=" + enc(title) + "&artist_name=" + enc(artist));
      urls.push(base + "search?track_name=" + enc(title));
      urls.push(base + "search?q=" + enc((title + " " + artist).trim()));
      for (var i = 0; i < urls.length && !hit; i++) {
        var arr = await j(urls[i]);
        if (Array.isArray(arr)) {
          for (var k = 0; k < arr.length && !hit; k++) hit = pick(arr[k]);
        }
      }
    }
    return hit;
  }

  if (TEST) {
    globalThis.__jf = {
      cleanTitle: cleanTitle, extFor: extFor, sortOrder: sortOrder,
      canDownload: canDownload, ago: ago, getLyrics: getLyrics, stripTimes: stripTimes,
      adminStats: adminStats, topEntries: topEntries, looksLikeSite: looksLikeSite
    };
    return;
  }

  /* ============================================================
   * PLUG INTO THE PLAYER
   * ============================================================ */

  if (typeof play !== "function" || typeof step !== "function" ||
      typeof refresh !== "function" || typeof teardownStream !== "function" ||
      typeof au === "undefined" || typeof $ !== "function") {
    console.warn("jus-features.js: player not found, add-on not started");
    return;
  }

  // after an admin refreshes the library: say how many duplicate files were moved to the bin
  var _callFn = window.call;
  if (typeof _callFn === "function") {
    window.call = async function (action, data) {
      var j = await _callFn.apply(this, arguments);
      try {
        if (action === "list" && data && data.force && j && j.ok && j.dup && j.dup.trashed) {
          var n = j.dup.trashed;
          setTimeout(function () {
            toast("Library updated · removed " + n + " duplicate file" + (n === 1 ? "" : "s") + (j.dup.partial ? " (more on the next refresh)" : ""));
          }, 80);
        }
      } catch (e) {}
      return j;
    };
  }

  function jget(k, d) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; }
  }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function uname() { return me ? me.name : "guest"; }
  function fetchT(u) {
    var c = new AbortController();
    var t = setTimeout(function () { c.abort(); }, 10000);
    return fetch(u, { signal: c.signal }).finally(function () { clearTimeout(t); });
  }
  function toast(m) { var s = $("status"); if (s) s.textContent = m; }
  function isAdmin() { return !!(me && me.role === "admin"); }
  function dlog(m) { try { if (typeof dbg === "function") dbg("features: " + m); } catch (e) {} }
  function fail(part, e) {
    dlog(part + " FAILED: " + (e && e.message || e));
    try { console.error("jus-features: " + part, e); } catch (x) {}
  }
  /* ---- notification shade / lock screen ---- */
  function artwork() {
    try {
      return [
        { src: new URL("icon-192.png", location.href).href, sizes: "192x192", type: "image/png" },
        { src: new URL("icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }
      ];
    } catch (e) { return []; }
  }
  function msSet(s) {
    if (!s || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: s.title || "Jus Music", artist: s.artist || "", album: "Jus Music", artwork: artwork()
      });
    } catch (e) {}
  }
  function msState() {
    try { if ("mediaSession" in navigator) navigator.mediaSession.playbackState = au.paused ? "paused" : "playing"; } catch (e) {}
  }
  function mediaCheck() {
    var L = [];
    var has = ("mediaSession" in navigator);
    L.push("Media controls supported by this browser: " + (has ? "yes" : "NO"));
    if (has) {
      var md = navigator.mediaSession.metadata;
      L.push("Title given to the notification: " + (md ? md.title : "NOTHING SET (play a song first)"));
      L.push("Notification state: " + navigator.mediaSession.playbackState);
    }
    L.push("Audio: " + (au.paused ? "paused" : "playing") +
      " | source: " + (au.src ? (au.src.indexOf("blob:") === 0 ? "own library stream" : "web link") : "none") +
      " | length: " + (isFinite(au.duration) && au.duration > 0 ? Math.round(au.duration) + " s" : "unknown or live"));
    var sa = false;
    try { sa = !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; } catch (e) {}
    L.push("Opened as: " + (sa ? "installed app (standalone)" : "Chrome tab or home-screen shortcut"));
    L.push("Site notification permission: " + (typeof Notification !== "undefined" ? Notification.permission : "n/a"));
    L.push("Screen-off mode: " + (typeof msEnabled !== "undefined" ? (msEnabled ? "ON" : "OFF") : "?") +
      " | stream engine running: " + (typeof msMode !== "undefined" ? (msMode ? "yes" : "no") : "?"));
    L.push("Page visible: " + (document.hidden ? "no" : "yes"));
    L.push("Browser: " + navigator.userAgent);
    L.push("", "How to use: start a song, then open this check again. If 'Notification state' says playing but the shade shows nothing, the phone is hiding it (see the checklist).");
    return L.join("\n");
  }
  function cleanArtists() {
    (songs || []).forEach(function (s) {
      if (s && s.artist && s.artist !== "Unknown" && looksLikeSite(s.artist)) s.artist = "Unknown";
    });
  }
  function sleepTxt() {
    var t = ($("sleepBtn").textContent || "").replace(/^\s*⏲\s*/, "").trim();
    return (!t || /^sleep/i.test(t)) ? "Off" : t;
  }

  /* ---------------- history + play counts ---------------- */
  var seekRestarting = false, seekGen = 0;

  function record(s) {
    if (!s || !s.id || s.online || s.local || !me) return;
    var h = jget("jmHist_" + uname(), []);
    if (!h.length || h[0].id !== s.id) {
      h.unshift({ id: s.id, t: Date.now() });
      jset("jmHist_" + uname(), h.slice(0, 200));
    }
    var p = jget("jmPlays_" + uname(), {});
    p[s.id] = (p[s.id] || 0) + 1;
    jset("jmPlays_" + uname(), p);
  }

  /* ---------------- songs from this device ---------------- */
  var devItems = [];

  function setSession(s) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: "Jus Music" });
      navigator.mediaSession.setActionHandler("nexttrack", function () { step(1); });
      navigator.mediaSession.setActionHandler("previoustrack", function () { step(-1); });
      navigator.mediaSession.setActionHandler("play", function () { want = true; au.play().catch(function () {}); });
      navigator.mediaSession.setActionHandler("pause", function () { au.pause(); });
      navigator.mediaSession.playbackState = "playing";
    } catch (e) {}
  }

  async function playLocal(s) {
    var my = ++loadId;
    loadedId = null;
    try { teardownStream(); } catch (e) {}
    if (ctl) { try { ctl.abort(); } catch (e) {} }
    pfc.forEach(function (c) { try { c.abort(); } catch (e) {} });
    pfc.clear(); pend.clear();
    want = true;
    now = s;
    $("nowPlaying").textContent = s.title + " — " + s.artist;
    $("status").textContent = "Loading from this device...";
    try { $("progress").disabled = false; } catch (e) {}
    setSession(s);
    markActive();
    au.src = s.url;
    loadedId = s.id;
    try {
      await au.play();
      if (my !== loadId || !want) return;
      $("status").textContent = "Playing · from this device";
    } catch (e) {
      if (my !== loadId) return;
      if (e && e.name === "AbortError") return;
      $("status").textContent = (e && e.name === "NotAllowedError") ? "Tap ▶ to continue" : "Can't play this file";
    }
    if ($("devDlg").open) renderDev();
  }

  function localStep(dir) {
    var q = devItems.length ? devItems : [now];
    var i = q.findIndex(function (x) { return x.id === now.id; });
    if (q.length < 2) { au.currentTime = 0; au.play().catch(function () {}); return; }
    if (i < 0) i = dir > 0 ? -1 : 0;
    var n;
    if (shuffle && dir > 0) {
      do { n = Math.floor(Math.random() * q.length); } while (q[n].id === now.id);
    } else n = (i + dir + q.length) % q.length;
    playLocal(q[n]);
  }

  var _play = window.play;
  window.play = function (s) {
    if (s && s.local) return playLocal(s);
    if (s && !s.online) {
      try { $("progress").disabled = false; } catch (e) {}
      try { narrowTo(s); } catch (e) {}
      if (!seekRestarting) record(s);     // a reload for seeking is not a new play
      try { dlog("sync: play(" + s.title + ") | " + syncSnap()); } catch (e) {}
    }
    return _play.apply(this, arguments);
  };

  var _step = window.step;
  window.step = function (dir) {
    if (now && now.local) return localStep(dir);
    return _step.apply(this, arguments);
  };

  function syncNpFav() {
    var h = document.getElementById("npFav"), f = $("favBtn");
    if (!h || !f) return;
    var on = f.classList.contains("active");
    h.textContent = on ? "♥" : "♡";
    h.classList.toggle("active", on);
  }

  var _favSync = window.favSync;
  window.favSync = function () {
    var r;
    if (now && now.local) {
      $("favBtn").innerHTML = '<span class="control-icon">♡</span>';
      $("favBtn").classList.remove("active");
    } else {
      r = _favSync.apply(this, arguments);
    }
    syncNpFav();
    return r;
  };

  var _favClick = $("favBtn").onclick;
  $("favBtn").onclick = function (e) {
    if (now && now.local) { toast("Songs from this device can't be favourited"); return; }
    return _favClick && _favClick.call(this, e);
  };

  var _onerror = au.onerror;
  au.onerror = function (ev) {
    if (now && now.local) { toast("Can't play this file on this device"); return; }
    return _onerror && _onerror.call(this, ev);
  };

  if (typeof trackChanged === "function") {
    var _tc = window.trackChanged;
    window.trackChanged = function (s) {
      var r = _tc.apply(this, arguments);
      if (!syncFixing) record(s);
      try { dlog("sync: track -> " + (s && s.title) + " | " + syncSnap()); } catch (e) {}
      return r;
    };
  }

  /* ---------------- themes (one picker) ---------------- */
  var THEMES = [];   // filled from the 7 colour sets below

  /* The 7 colour sets.
     [name, key, background, panel, panel 2, text, muted text, accent, text on accent, border] */
  var KIT = [
    ["Purple", "purple", "#07050b", "#0f0b17", "#171123", "#f5f1ff", "#a99fc0", "#9b5cff", "#ffffff", "#2a2040"],
    ["Yellow & Black", "yellow", "#000000", "#0d0d0d", "#151515", "#f7f3e3", "#a8a18a", "#ffc400", "#000000", "#2b2610"],
    ["Red & Black", "red", "#050203", "#120a0b", "#1b0e10", "#fff1f1", "#c49a9c", "#ff3b3b", "#ffffff", "#3a1518"],
    ["Black", "black", "#000000", "#0a0a0a", "#121212", "#ffffff", "#9a9a9a", "#ffffff", "#000000", "#242424"],
    ["Purple & White", "purple-white", "#ffffff", "#f6f2ff", "#ece5fb", "#1a1426", "#6c627f", "#7c3aed", "#ffffff", "#ddd4f0"],
    ["Yellow & White", "yellow-white", "#ffffff", "#fff9e0", "#fff0b8", "#1c1800", "#6e6a52", "#e0a800", "#1a1400", "#efe2a8"],
    ["Red & White", "red-white", "#ffffff", "#fff4f4", "#ffe3e3", "#2a0d0d", "#7a5a5a", "#e11d2e", "#ffffff", "#f0cccc"]
  ];
  function hexRgb(h) {
    h = String(h).replace("#", "");
    if (h.length === 3) h = h.replace(/./g, function (c) { return c + c; });
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function lumOf(h) { var c = hexRgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function shadeHex(h, f) {   // f < 0 darker, f > 0 lighter
    var c = hexRgb(h).map(function (v) { return Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))); });
    return "#" + c.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("");
  }
  function relLum(h) {
    var c = hexRgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrastOf(a, b) { var x = relLum(a), y = relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // text on accent buttons: keep the kit's colour unless it is hard to read, then use black or white
  function onAccent(accent, preferred) {
    if (contrastOf(preferred, accent) >= 3) return preferred;
    return contrastOf("#111111", accent) >= contrastOf("#ffffff", accent) ? "#111111" : "#ffffff";
  }
  KIT.forEach(function (k) {
    THEMES.push({ id: k[1], name: k[0], bg: k[2], ac: k[7], light: lumOf(k[2]) > 0.5, kit: k });
  });
  function kitCss() {
    return KIT.map(function (k) {
      var a = hexRgb(k[7]).join(","), b = hexRgb(k[2]).join(",");
      return "html.th-" + k[1] + ",body.th-" + k[1] + "{--bg:" + k[2] + ";--surface:" + k[3] + ";--surface-2:" + k[4] +
        ";--surface-3:" + k[9] + ";--text:" + k[5] + ";--text-soft:" + k[6] + ";--border:" + k[9] + ";--accent:" + k[7] +
        ";--accent-2:" + shadeHex(k[7], -0.16) + ";--acc:" + a + ";--hdr:" + b + ";--on-acc:" + onAccent(k[7], k[8]) + "}";
    }).join("\n");
  }
  var themeId = "purple";

  var LEGACY = { light: "purple-white", blue: "purple", green: "purple", rose: "red", amoled: "black" };
  function legacyTheme(id) {
    if (!id) return id;
    if (LEGACY[id]) return LEGACY[id];
    if (/^k-/.test(id)) return "purple";
    return id;
  }

  function applyTheme(id) {
    id = legacyTheme(id);
    var th = THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0];
    id = th.id; themeId = id;
    var b = document.body, h = document.documentElement;
    THEMES.forEach(function (t) { b.classList.remove("th-" + t.id); h.classList.remove("th-" + t.id); });
    b.classList.remove("themed"); h.classList.remove("themed");
    var wantLight = !!th.light;
    if (typeof theme === "function") theme(wantLight);
    else if (wantLight) b.classList.add("light"); else b.classList.remove("light");
    b.classList.add("th-" + id); b.classList.add("themed"); h.classList.add("th-" + id);
    try { localStorage.setItem("jmThemeName", id); } catch (e) {}
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", th.bg);
    var mb = document.getElementById("mThemePick");
    if (mb) mb.innerHTML = "🎨 &nbsp; Theme: " + esc2(th.name);
    var cards = document.querySelectorAll("#themeGrid .theme-card");
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle("on", cards[i].dataset.th === id);
  }

  /* ---------------- sorting (rank trick, then the normal refresh runs) ---------------- */
  var sortMode = "added-asc";
  try { sortMode = localStorage.getItem("jmSort") || "added-asc"; } catch (e) {}

  function playData() {
    var last = {};
    jget("jmHist_" + uname(), []).forEach(function (h) { if (!last[h.id]) last[h.id] = h.t; });
    return { plays: jget("jmPlays_" + uname(), {}), last: last, favs: (typeof fav !== "undefined" && fav) ? fav : [] };
  }

  /* ---------- keep the queue inside one culture ---------- */
  var queueMode = "group";      // fixed: next songs come from the same folder/language (no switch in the menu)
  var dispQueue = [];           // the list as shown on screen (before narrowing)

  // songs that belong together: a known language first, else the Drive folder, else the genre
  function groupKey(s) {
    var l = String(s.language || "");
    if (l && l !== "Other") return "l:" + l.toLowerCase();
    var f = String(s.fl || "").trim();
    if (f) return "f:" + f.toLowerCase();
    var g = String(s.genre || "");
    if (g && g !== "Other") return "g:" + g.toLowerCase();
    return "o:other";
  }
  function groupLabel(s) {
    var l = String(s.language || "");
    if (l && l !== "Other") return l;
    return String(s.fl || "").trim() || (s.genre && s.genre !== "Other" ? s.genre : "Other songs");
  }
  function viewingAll() { return folder === "All Songs" && plView === null && !q; }

  // narrow `queue` to the group of `ref` (only when browsing All Songs)
  function narrowTo(ref) {
    if (queueMode !== "group" || !ref || ref.online || ref.local || !viewingAll()) return false;
    var base = dispQueue.length ? dispQueue : queue, k = groupKey(ref);
    var f = base.filter(function (x) { return groupKey(x) === k; });
    if (f.length && f.some(function (x) { return x.id === ref.id; })) { queue = f; return true; }
    return false;
  }

  function folderValid(f) {
    if (f === "All Songs" || f === "♥ Favorites" || f === "Recent" || f === "🔒 Personal") return true;
    return songs.some(function (x) { return x.language === f || x.genre === f; });
  }

  function queueLabel() {
    var b = document.getElementById("mQueue");
    if (b) b.innerHTML = "▶ &nbsp; Next song from: " + (queueMode === "group" ? "same folder / language" : "whole list");
  }
  function toggleQueueMode() {
    queueMode = queueMode === "group" ? "list" : "group";
    try { localStorage.setItem("jmQueueMode", queueMode); } catch (e) {}
    queueLabel();
    refresh();
    toast(queueMode === "group" ? "Next songs now stay in the same folder / language" : "Next songs now come from the whole list");
  }

  var _refresh = window.refresh;
  window.refresh = function () {
    var out;
    try { if (songs && songs.length && !folderValid(folder)) folder = "All Songs"; } catch (e) {}
    try { closePortal(); } catch (e) {}
    try { cleanArtists(); } catch (e) {}
    if (!songs || !songs.length || sortMode === "added-asc") {
      out = _refresh.apply(this, arguments);
    } else {
      var saved = songs.map(function (s) { return s.added; });
      var pd = playData();
      var order = sortOrder(songs, sortMode, pd.plays, { last: pd.last, favs: pd.favs });
      order.forEach(function (s, i) { s.added = i; });   // temporary ranks
      try { out = _refresh.apply(this, arguments); }
      finally { songs.forEach(function (s, i) { s.added = saved[i]; }); }
    }
    try {
      dispQueue = queue.slice();
      if (now && narrowTo(now) && queue.length < dispQueue.length) {
        var tt = document.getElementById("songsTitle");
        if (tt) tt.textContent += " · playing from " + groupLabel(now) + " (" + queue.length + ")";
      }
      if (plView === null) localStorage.setItem("jmFolder", folder);
    } catch (e) {}
    try { augmentRows(); } catch (e) {}
    try { var pbar = document.getElementById("plBar"); if (pbar) pbar.classList.toggle("hide", plView === null); } catch (e) {}
    return out;
  };

  /* ---------------- extra items in each song's ⋮ menu ---------------- */
  function augmentRows() {
    var augData = null;
    var rows = document.querySelectorAll("#songs .song-row");
    for (var i = 0; i < rows.length; i++) {
      var menu = rows[i].querySelector(".row-menu");
      if (!menu || menu.querySelector("[data-xinfo]")) continue;
      var id = rows[i].dataset.id;
      var s = songs.find(function (x) { return x.id === id; });
      try {
        var meta = rows[i].querySelector(".song-meta");
        if (meta && (sortMode === "plays-desc" || sortMode === "recent-desc")) {
          var pd2 = augData || (augData = playData());
          var extraTxt = sortMode === "plays-desc"
            ? (pd2.plays[id] ? " · ▶ " + pd2.plays[id] + (pd2.plays[id] === 1 ? " play" : " plays") : "")
            : (pd2.last[id] ? " · " + ago(pd2.last[id]) : "");
          if (extraTxt) meta.textContent += extraTxt;
        }
      } catch (e) {}
      var h = '<button data-xinfo="' + id + '">ℹ &nbsp;Song info</button>' +
        '<button data-xlyr="' + id + '">♪ &nbsp;Lyrics</button>' +
        '<button data-xshare="' + id + '">↗ &nbsp;Share</button>';
      if (canDownload(s, me)) h += '<button data-xdl="' + id + '">⬇ &nbsp;Download</button>';
      h += '<button data-xupnext="' + id + '">⏭ &nbsp;Play next</button>' +
        '<button data-xupadd="' + id + '">☰ &nbsp;Add to queue</button>';
      if (isAdmin() && s && s.store !== "user" && !s.missing) h += '<button data-xmvf="' + id + '">📁 &nbsp;Move to folder…</button>';
      if (typeof plView !== "undefined" && plView !== null) {
        h = '<button data-xplrm="' + id + '">− &nbsp;Remove from this playlist</button>' +
          '<button data-xplup="' + id + '">↑ &nbsp;Move up</button>' +
          '<button data-xpldn="' + id + '">↓ &nbsp;Move down</button>' +
          '<button data-xmvp="' + id + '">➡ &nbsp;Move to another playlist…</button>' + h;
      }
      menu.insertAdjacentHTML("afterbegin", h);
    }
  }

  function songById(id) { return songs.find(function (x) { return x.id === id; }); }

  /* ---------------- share + download ---------------- */
  function shareUrl(s) {
    return location.origin + location.pathname.replace(/test\.html$/i, "") + "?song=" + encodeURIComponent(s.id);
  }
  async function shareSong(s) {
    var url = shareUrl(s), text = s.title + " — " + s.artist + " on Jus Music";
    if (navigator.share) {
      try { await navigator.share({ title: s.title, text: text, url: url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); toast("Link copied"); }
    catch (e) { prompt("Copy this link:", url); }
  }

  async function downloadSong(s) {
    if (!canDownload(s, me)) { toast("Downloading this song is not allowed"); return; }
    toast("Preparing download...");
    try {
      var buf = await bytesFor(s, undefined);
      var blob = new Blob([buf], { type: s.mime || "audio/mpeg" });
      var a = document.createElement("a");
      var name = (s.artist && s.artist !== "Unknown" ? s.artist + " - " : "") + s.title;
      a.download = name.replace(/[\\\/:*?"<>|]+/g, " ").trim() + "." + extFor(s.mime);
      a.href = URL.createObjectURL(blob);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      toast("Download started");
    } catch (e) {
      toast("Download failed: " + (e && e.message || e));
    }
  }

  var _resume = window.resumeLast;
  window.resumeLast = function () {
    var r = _resume ? _resume.apply(this, arguments) : undefined;
    try {
      var id = new URLSearchParams(location.search).get("song");
      if (id) {
        var s = songById(id);
        if (s) {
          now = s; loadedId = null; want = false;
          $("nowPlaying").textContent = s.title + " — " + s.artist;
          toast("Shared song ready - tap ▶");
          markActive();
          history.replaceState(null, "", location.pathname);
        }
      }
    } catch (e) {}
    return r;
  };

  /* ============================================================
   * STYLES
   * ============================================================ */

  var CSS = [
    /* theme colour sets */
    /* the player's own purple bits, recoloured for every non-purple dark theme */
    "body.themed header{background:rgba(var(--hdr),.93)}",
    "body.themed #player{background:linear-gradient(180deg,rgba(var(--hdr),.97),var(--bg))}",
    "body.themed .brand-title{background:linear-gradient(90deg,var(--text),var(--accent));-webkit-background-clip:text;background-clip:text;color:transparent}",
    "body.themed .folder-btn.active,body.themed .library-menu .folder-btn.active,body.themed .pbtn:not(.alt){color:var(--on-acc)}",
    "body.themed .header-btn:hover,body.themed .header-btn.active{border-color:rgba(var(--acc),.55)}",
    "body.themed #search:focus,body.themed .in:focus{border-color:rgba(var(--acc),.6);box-shadow:0 0 0 3px rgba(var(--acc),.12)}",
    "body.themed .song-row.active{border-color:rgba(var(--acc),.5);background:linear-gradient(145deg,rgba(var(--acc),.14),var(--surface-2));box-shadow:inset 3px 0 0 var(--accent),0 7px 22px rgba(0,0,0,.2)}",
    "body.themed .controls .control-btn.mode.active,body.themed .controls2 .control-btn.mode.active,body.themed .controls2 .control-btn.on{color:var(--accent);border-color:rgba(var(--acc),.7);background:linear-gradient(160deg,rgba(var(--acc),.16),var(--surface-2))}",
    "body.themed .controls .control-btn.main{border-color:rgba(var(--acc),.75)}",
    "body.themed #progress::-webkit-slider-thumb,body.themed #volume::-webkit-slider-thumb{background:var(--accent);box-shadow:0 0 0 4px rgba(var(--acc),.16)}",
    "body.themed #progress::-moz-range-thumb,body.themed #volume::-moz-range-thumb{background:var(--accent)}",
    "body.themed .web-item.on,body.themed .x-item.on{border-color:rgba(var(--acc),.55);background:rgba(var(--acc),.10)}",
    "body.themed .playlist-card:hover{border-color:rgba(var(--acc),.5)}",
    /* clean header: only brand, search and the ⋮ menu */
    ".desktop-action{display:none!important}",
    /* the "All Songs | Sort | Playlists" row: same height, one line, evenly shared */
    "html,body{max-width:100%;overflow-x:clip}",
    ".library-bar{display:flex;align-items:stretch;gap:8px;flex-wrap:nowrap}",
    ".library-bar .library-select,.library-bar .sort-sel,.library-bar .playlist-open-btn{height:46px;box-sizing:border-box;margin:0!important;padding:0 12px;font-size:14px;line-height:1.1}",
    ".library-bar .library-select{flex:1 1 0;min-width:0!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}",
    ".library-bar .sort-sel{flex:1 1 0;min-width:0;max-width:none!important}",
    ".library-bar .playlist-open-btn{flex:0 0 auto;white-space:nowrap}",
    /* progress bar: same look, taller touch area so it is easy to grab and drag */
    ".progress-row #progress{box-sizing:content-box;height:5px;border:solid transparent;border-width:11px 0;background-clip:padding-box;touch-action:pan-y}",
    /* layers: lists and menus always sit above the player */
    ".library-menu{z-index:70!important;max-height:min(60vh,calc(100dvh - 240px))!important}",
    ".pm-backdrop{position:fixed;inset:0;z-index:89;background:transparent}",
    ".pm-menu{position:fixed;z-index:90;min-width:220px;max-width:calc(100vw - 16px);padding:6px;border:1px solid var(--border);border-radius:14px;background:var(--surface-2);box-shadow:var(--shadow);display:grid;gap:2px;overflow:auto;overscroll-behavior:contain}",
    ".pm-menu button{border:0;background:transparent;color:var(--text);text-align:left;padding:13px 12px;border-radius:10px;cursor:pointer;font-size:15px}",
    ".pm-menu button:hover,.pm-menu button:active{background:var(--surface-3)}",
    ".pm-menu .danger{color:#ff8a8a}",
    ".online-btn{white-space:nowrap}",
    ".sort-list{display:grid;gap:2px}",
    ".sort-list .sheet-item.on{background:var(--surface-3);font-weight:700}",
    ".pl-bar{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}",
    ".pl-bar .chip{padding:9px 14px;font-size:13px}",
    ".pl-bar .chip.danger{color:#ff8a8a}",
    ".playlist-delete,.playlist-rename{float:right;border:0;background:transparent;color:var(--text-soft);cursor:pointer;font-size:20px;padding:6px 9px;margin:-8px -6px 0 0;line-height:1}",
    ".fb-msg{white-space:normal!important;color:var(--text);font-size:14px!important;line-height:1.4}",
    "#themeDlg .card{max-height:88vh;overflow:auto}",
    /* simple player */
    ".controls2{display:none!important}",
    "body,body.light{--player-height:178px!important}",
    ".np-row{display:flex;align-items:center;gap:8px;margin-bottom:10px}",
    ".np-row #nowPlaying{flex:1;min-width:0;margin-bottom:0}",
    ".np-btn{border:0;background:none;color:var(--text-soft);font-size:26px;line-height:1;cursor:pointer;padding:0 6px;min-width:38px;height:38px}",
    ".np-btn.active{color:var(--accent)}",
    /* organised menu: header sits above the player, so the menu is never hidden behind it */
    "header{z-index:60!important}",
    ".mobile-menu{width:250px;max-height:calc(100vh - 92px);max-height:calc(100dvh - 92px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}",
    ".mobile-menu button{display:flex;align-items:center;gap:10px;white-space:nowrap}",
    ".mobile-menu .ic{width:24px;text-align:center;flex-shrink:0;font-size:17px}",
    /* play button: round and in the theme colour */
    ".controls .control-btn.main{border-radius:50%!important;background:var(--accent)!important;border:0!important;color:var(--on-acc,#fff)!important;box-shadow:none!important}",
    ".menu-h{padding:12px 12px 4px;font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--text-soft)}",
    ".menu-h.adm-h{color:var(--accent)}",
    /* bottom sheet */
    "dialog.sheet{margin-top:auto;margin-bottom:0;width:min(520px,100vw);max-width:100vw}",
    "dialog.sheet .card{border-radius:22px 22px 0 0;gap:2px;padding:14px 12px 18px}",
    ".sheet-title{text-align:center;font-weight:700;font-size:15px;padding:4px 8px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".sheet-item{display:flex;align-items:center;gap:14px;width:100%;padding:13px 12px;border:0;background:transparent;color:var(--text);font-size:16px;text-align:left;border-radius:12px;cursor:pointer}",
    ".sheet-item:hover,.sheet-item:active{background:var(--surface-3)}",
    ".sheet-item .ic{width:26px;text-align:center;font-size:19px}",
    ".sheet-item .val{margin-left:auto;color:var(--text-soft);font-size:14px}",
    ".sheet-vol{display:flex;align-items:center;gap:14px;padding:10px 12px}",
    ".sheet-vol input{flex:1;accent-color:var(--accent)}",
    /* phone turned sideways (landscape): short screen, so everything gets compact */
    "@media (orientation:landscape) and (max-height:520px){",
    "body,body.light{--player-height:112px!important}",
    "header{padding:6px max(14px,env(safe-area-inset-right)) 6px max(14px,env(safe-area-inset-left))}",
    ".header-row{gap:10px}",
    ".brand-icon{font-size:22px}.brand-title{font-size:19px}",
    ".header-btn{width:38px;height:38px}.header-icon{font-size:18px}",
    ".mobile-menu{top:52px}",
    ".search-wrap{margin-top:6px}#search{padding:8px 14px;font-size:15px}",
    ".scope-row{margin-top:6px}.scope-row .chip{padding:6px 10px;font-size:13px}",
    "main{padding:10px max(14px,env(safe-area-inset-right)) 16px max(14px,env(safe-area-inset-left))}",
    ".library-bar{margin:0 0 10px}",
    ".library-bar .library-select,.library-bar .sort-sel,.library-bar .playlist-open-btn{height:40px;font-size:13px}",
    ".section-title{margin:6px 0 8px}",
    ".song-row{min-height:54px;padding:6px 10px}.song-name{font-size:15px}",
    "#songs{grid-template-columns:repeat(2,minmax(0,1fr))}",
    "#player{padding:6px max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}",
    "#player .player-inner{max-width:none;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'np ctl' 'prog ctl' 'st ctl';column-gap:22px;row-gap:2px;align-items:center}",
    ".np-row{grid-area:np;margin:0}.progress-row{grid-area:prog}",
    ".controls{grid-area:ctl;margin:0;gap:10px}",
    ".controls .control-btn,.controls .control-btn.main{flex:0 0 44px;max-width:44px;width:44px}",
    "#status{grid-area:st;margin:0;text-align:left;font-size:11px;min-height:14px}",
    "#nowPlaying{text-align:left;font-size:14px}",
    "#volumePopup{display:none!important}",
    "dialog .card{max-height:92vh;overflow:auto;padding:14px}",
    "dialog.sheet{max-height:100vh;overflow:auto}",
    "#auth{align-items:flex-start;overflow:auto}",
    "}",
    /* misc windows */
    ".sort-sel{border:1px solid var(--border);background:linear-gradient(145deg,var(--surface-3),var(--surface-2));color:var(--text);border-radius:14px;padding:11px 10px;cursor:pointer;max-width:150px;font-size:14px}",
    ".info-row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--border);font-size:14px}",
    ".info-row span{color:var(--text-soft);flex-shrink:0}",
    ".info-row b{font-weight:600;text-align:right;word-break:break-word}",
    ".x-actions{display:flex;flex-wrap:wrap;gap:8px}",
    ".x-actions .pbtn{flex:1;min-width:90px;padding:11px 8px}",
    ".lyr-text{white-space:pre-wrap;max-height:42vh;overflow:auto;margin:0;font-family:inherit;font-size:15px;line-height:1.6;color:var(--text)}",
    ".hist-list,.dev-list,.adm-list{display:grid;gap:8px;max-height:48vh;overflow:auto}",
    ".mv-new{display:flex;gap:8px}.mv-new .in{flex:1;min-width:0}.mv-new .pbtn{padding:0 14px;white-space:nowrap}",
    ".x-item{display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:13px;background:linear-gradient(145deg,var(--surface-2),var(--surface));cursor:pointer}",
    ".x-item.on{border-color:rgba(155,92,255,.55)}",
    ".x-item .t{flex:1;min-width:0}",
    ".x-item b{display:block;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".x-item span{display:block;font-size:12px;color:var(--text-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}",
    ".x-item .pbtn{padding:8px 10px;font-size:13px;flex-shrink:0}",
    ".theme-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
    ".theme-card{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid var(--border);border-radius:14px;background:var(--surface-2);color:var(--text);cursor:pointer;text-align:left;font-size:14px}",
    ".theme-card.on{border-color:var(--accent);box-shadow:0 0 0 2px rgba(155,92,255,.25)}",
    ".theme-card .sw{width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.28);flex-shrink:0}",
    ".stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}",
    ".stat{border:1px solid var(--border);border-radius:13px;padding:12px;background:var(--surface-2)}",
    ".stat b{display:block;font-size:22px}",
    ".stat span{font-size:12px;color:var(--text-soft)}",
    ".bar-row{display:flex;justify-content:space-between;gap:10px;font-size:14px;padding:6px 0;border-bottom:1px solid var(--border)}",
    ".bar-row span:last-child{color:var(--text-soft)}",
    ".adm-sub{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-soft);margin:10px 0 2px}"
  ].join("\n");

  function dlg(id, html, cls) {
    var d = document.createElement("dialog");
    d.id = id;
    if (cls) d.className = cls;
    d.innerHTML = '<div class="card">' + html + "</div>";
    document.body.appendChild(d);
    return d;
  }

  /* ============================================================
   * BUILD THE INTERFACE
   * ============================================================ */

  var admEls = [];

  function mount() {
    var st = document.createElement("style");
    st.textContent = CSS + "\n" + kitCss();
    document.head.appendChild(st);

    dlg("infoDlg", '<h2>Song info</h2><div id="infoBody"></div><div id="infoActions" class="x-actions"></div>' +
      '<button id="infoClose" class="pbtn alt" type="button">Close</button>');
    dlg("lyrDlg", '<h2 id="lyrTitle">Lyrics</h2><div id="lyrSrc" class="small-note"></div>' +
      '<pre id="lyrText" class="lyr-text"></pre>' +
      '<textarea id="lyrEdit" class="in hide" rows="10" placeholder="Paste lyrics here"></textarea>' +
      '<div class="x-actions"><button id="lyrFind" class="pbtn alt" type="button">Find online</button>' +
      '<button id="lyrMine" class="pbtn alt" type="button">Paste my own</button>' +
      '<button id="lyrSave" class="pbtn hide" type="button">Save</button></div>' +
      '<button id="lyrClose" class="pbtn alt" type="button">Close</button>');
    dlg("histDlg", '<h2>History</h2><div class="small-note">Songs you played on this device.</div>' +
      '<div id="histList" class="hist-list"></div>' +
      '<button id="histClear" class="pbtn alt" type="button">Clear history</button>' +
      '<button id="histClose" class="pbtn alt" type="button">Close</button>');
    dlg("devDlg", "<h2>💾 Songs on this device</h2>" +
      '<div class="small-note">Pick songs from your phone or computer. They play here only and are never uploaded.</div>' +
      '<input id="devFile" type="file" accept="audio/*" multiple class="hide">' +
      '<button id="devPick" class="pbtn" type="button">Choose songs</button>' +
      '<div id="devList" class="dev-list"></div>' +
      '<button id="devClose" class="pbtn alt" type="button">Close</button>');
    dlg("themeDlg", '<h2>🎨 Theme</h2><div id="themeGrid" class="theme-grid">' +
      THEMES.map(function (t) {
        return '<button class="theme-card" type="button" data-th="' + t.id + '"><span class="sw" style="background:linear-gradient(135deg,' +
          t.bg + " 50%," + t.ac + ' 50%)"></span><b>' + esc2(t.name) + "</b></button>";
      }).join("") + '</div><button id="themeClose" class="pbtn alt" type="button">Close</button>');
    dlg("moreDlg",
      '<div id="moreTitle" class="sheet-title">Options</div>' +
      '<button class="sheet-item" id="mrSpeed" type="button"><span class="ic">⚡</span>Playback speed<span class="val" id="mrSpeedTxt">1×</span></button>' +
      '<div class="sheet-vol" id="mrVolRow"><span class="ic">🔊</span><input id="sheetVol" type="range" min="0" max="100" value="100"></div>' +
      '<button class="sheet-item" id="mrSleep" type="button"><span class="ic">⏲</span>Sleep timer<span class="val" id="mrSleepTxt">Off</span></button>' +
      '<button class="sheet-item" id="mrUp" type="button"><span class="ic">☰</span>Up next (queue)<span class="val" id="mrUpTxt"></span></button>' +
      '<button class="sheet-item" id="mrLyr" type="button"><span class="ic">♪</span>Lyrics</button>' +
      '<button class="sheet-item" id="mrInfo" type="button"><span class="ic">ⓘ</span>Song info</button>' +
      '<button class="sheet-item" id="mrPl" type="button"><span class="ic">＋</span>Add to playlist</button>' +
      '<button class="sheet-item" id="mrShare" type="button"><span class="ic">↗</span>Share</button>' +
      '<button class="sheet-item" id="mrDl" type="button"><span class="ic">⬇</span>Download</button>',
      "sheet");
    dlg("adminDlg", '<h2>👑 Admin</h2>' +
      '<div class="web-tabs" id="admTabs" style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button class="chip on" type="button" data-at="ov">Overview</button>' +
      '<button class="chip" type="button" data-at="us">Users</button>' +
      '<button class="chip" type="button" data-at="fb">Feedback</button>' +
      '<button class="chip" type="button" data-at="tl">Tools</button></div>' +
      '<div id="admBody" class="adm-list" style="max-height:52vh"></div>' +
      '<button id="admClose" class="pbtn alt" type="button">Close</button>');
    dlg("sortDlg", '<h2>⇅ Sort songs</h2><div id="sortList" class="sort-list"></div>' +
      '<button id="sortClose" class="pbtn alt" type="button">Close</button>');
    dlg("upDlg", '<h2>☰ Up next</h2><div class="small-note">These songs play before the normal next song. Add songs with ⋮ on any song: Play next, or Add to queue.</div>' +
      '<div id="upList" class="hist-list"></div>' +
      '<button id="upClear" class="pbtn alt" type="button">Clear queue</button>' +
      '<button id="upClose" class="pbtn alt" type="button">Close</button>');
    dlg("mvDlg", '<h2 id="mvTitle">Move</h2><div id="mvNote" class="small-note"></div>' +
      '<div id="mvNew" class="mv-new"><input id="mvNewName" class="in" type="text" maxlength="60" placeholder="New name">' +
      '<button id="mvNewGo" class="pbtn" type="button">Create &amp; move</button></div>' +
      '<div id="mvList" class="hist-list"></div>' +
      '<button id="mvClose" class="pbtn alt" type="button">Close</button>');
    dlg("fbDlg", '<h2>💬 Send feedback</h2>' +
      '<div class="small-note">Tell the admin what to improve, or report a problem.</div>' +
      '<select id="fbType" class="in"><option>Idea</option><option>Problem</option><option>Song problem</option><option>Other</option></select>' +
      '<textarea id="fbText" class="in" rows="5" maxlength="1000" placeholder="Write here..."></textarea>' +
      '<div id="fbMsg" class="small-note"></div>' +
      '<button id="fbSend" class="pbtn" type="button">Send</button>' +
      '<button id="fbClose" class="pbtn alt" type="button">Close</button>');

    /* ---- simple player: heart + title + ⋯ on one row ---- */
    try {
    var np = $("nowPlaying");
    if (np && np.parentNode) {
      var row = document.createElement("div");
      row.className = "np-row";
      np.parentNode.insertBefore(row, np);
      var heart = document.createElement("button");
      heart.id = "npFav"; heart.type = "button"; heart.className = "np-btn"; heart.title = "Favourite";
      heart.textContent = "♡";
      heart.onclick = function () { $("favBtn").click(); };
      var more = document.createElement("button");
      more.id = "npMore"; more.type = "button"; more.className = "np-btn"; more.title = "More";
      more.textContent = "⋯";
      more.onclick = openMore;
      row.appendChild(heart);
      row.appendChild(np);
      row.appendChild(more);
    }

    } catch (e) { fail("player row", e); }

    /* ---- organised ⋮ menu ---- */
    try {
    var mm = document.getElementById("mobileMenu");
    function mbtn(id, html, fn) {
      var b = document.createElement("button");
      b.id = id; b.type = "button"; b.innerHTML = html;
      b.onclick = function () { mm.classList.remove("open"); fn(); };
      return b;
    }
    if (mm) {
      if (!document.getElementById("mDev")) mm.appendChild(mbtn("mDev", "💾 &nbsp; Songs on this device", openDev));
      if (!document.getElementById("mHist")) mm.appendChild(mbtn("mHist", "🕘 &nbsp; History", openHist));
      mm.appendChild(mbtn("mThemePick", "🎨 &nbsp; Theme", openTheme));
      mm.appendChild(mbtn("mAdmin", "👑 &nbsp; Admin dashboard", openAdmin));
      mm.appendChild(mbtn("mSort", "⇅ &nbsp; Sort songs", openSort));
      mm.appendChild(mbtn("mFeedback", "💬 &nbsp; Send feedback", openFeedback));

      var hide = function (id) { var e = document.getElementById(id); if (e) e.classList.add("hide"); };
      hide("mTheme");
      hide("mStream");                       // screen-off mode is always on, no switch needed

      var heading = function (title, adm) {
        var h = document.createElement("div");
        h.className = "menu-h" + (adm ? " adm-h" : "");
        h.textContent = title;
        mm.appendChild(h);
        if (adm) admEls.push(h);
      };
      var put = function (ids, adm) {
        ids.forEach(function (id) {
          var e = document.getElementById(id);
          if (!e) return;
          mm.appendChild(e);              // moving keeps each button's own click action
          if (adm) admEls.push(e);
        });
      };
      heading("Library");
      put(["mWeb", "mSort", "mDev", "mHist", "mUpload", "mSync"]);
      heading("Appearance");
      put(["mThemePick"]);
      heading("Player");
      put(["sleepBtn"]);
      heading("Account");
      put(["mAccount", "mFeedback", "mLogout"]);
      heading("Admin tools", true);
      put(["mAdmin", "mDiag", "mLog"], true);
      updateAdminVisibility();
      tidyMenu(mm);

      var mb = document.getElementById("mobileMenuBtn");
      if (mb) mb.addEventListener("click", updateAdminVisibility);
    }

    } catch (e) { fail("menu", e); }

    /* ---- library bar: an "Online" button (sorting now lives in the ⋮ menu) ---- */
    try {
    var bar = document.querySelector(".library-bar");
    var plBtn = document.getElementById("playlistOpenBtn");
    if (bar) {
      var ob = document.createElement("button");
      ob.id = "onlineBtn"; ob.type = "button"; ob.className = "playlist-open-btn online-btn"; ob.title = "Search online";
      ob.innerHTML = "🌐 Online";
      ob.onclick = function () {
        var m = document.getElementById("mWeb");
        if (m) m.click(); else toast("Online music is not available");
      };
      bar.insertBefore(ob, plBtn || null);
    }
    var sl = document.getElementById("sortSel"); if (sl) sl.style.display = "none";

    // playlist tools above the song list while a playlist is open
    var sg = document.getElementById("songs");
    if (sg && sg.parentNode) {
      var pb = document.createElement("div");
      pb.id = "plBar"; pb.className = "pl-bar hide";
      pb.innerHTML = '<button class="chip" id="plBack" type="button">← Playlists</button>' +
        '<button class="chip" id="plRename" type="button">✎ Rename</button>' +
        '<button class="chip danger" id="plDelete" type="button">🗑 Delete playlist</button>';
      sg.parentNode.insertBefore(pb, sg);
    }
    } catch (e) { fail("library bar", e); }

    /* ---- wiring ---- */
    try {
    $("infoClose").onclick = function () { $("infoDlg").close(); };
    $("lyrClose").onclick = function () { $("lyrDlg").close(); };
    $("histClose").onclick = function () { $("histDlg").close(); };
    $("devClose").onclick = function () { $("devDlg").close(); };
    $("themeClose").onclick = function () { $("themeDlg").close(); };
    $("admClose").onclick = function () { $("adminDlg").close(); };
    $("themeGrid").onclick = function (e) {
      var c = e.target.closest("[data-th]");
      if (c) applyTheme(c.dataset.th);
    };
    $("lyrFind").onclick = function () { findLyrics(true); };
    $("lyrMine").onclick = function () {
      $("lyrEdit").value = lyrCur && lyrCur.text || "";
      $("lyrEdit").classList.remove("hide");
      $("lyrSave").classList.remove("hide");
      $("lyrText").classList.add("hide");
    };
    $("lyrSave").onclick = function () {
      var t = $("lyrEdit").value.trim();
      var k = "jmLyr_" + lyrSong.id;
      if (t) jset(k, { text: t, own: true }); else localStorage.removeItem(k);
      showLyrics();
    };
    $("histClear").onclick = function () {
      if (confirm("Clear your history?")) { jset("jmHist_" + uname(), []); renderHist(); }
    };
    $("histList").onclick = function (e) {
      var it = e.target.closest("[data-hid]");
      if (!it) return;
      var s = songById(it.dataset.hid);
      if (s) { $("histDlg").close(); play(s); }
    };
    $("devPick").onclick = function () { $("devFile").click(); };
    $("devFile").onchange = function (e) {
      devItems.forEach(function (x) { try { URL.revokeObjectURL(x.url); } catch (er) {} });
      devItems = Array.prototype.slice.call(e.target.files || []).map(function (f, n) {
        return {
          local: true, id: "local:" + n + ":" + f.name + ":" + f.size,
          title: cleanTitle(f.name) || f.name, artist: "This device",
          url: URL.createObjectURL(f)
        };
      });
      e.target.value = "";
      renderDev();
    };
    $("devList").onclick = function (e) {
      var it = e.target.closest("[data-did]");
      if (!it) return;
      var t = devItems[+it.dataset.did];
      if (t) playLocal(t);
    };

    /* ⋯ sheet actions */
    $("mrSpeed").onclick = function () { $("speedBtn").click(); $("mrSpeedTxt").textContent = $("speedBtn").textContent; };
    $("mrSleep").onclick = function () {
      $("sleepBtn").click();
      $("mrSleepTxt").textContent = sleepTxt();
    };
    $("sheetVol").oninput = function () {
      var v = +this.value;
      au.volume = v / 100; au.muted = false;
      var vol = $("volume");
      if (vol) { vol.value = v; if (typeof fillBar === "function") fillBar(vol); }
      try { localStorage.setItem("jmVol", String(v)); } catch (e) {}
    };
    $("mrUp").onclick = function () { $("moreDlg").close(); upOpen(); };
    $("mrLyr").onclick = function () { $("moreDlg").close(); if (now) openLyrics(now); };
    $("mrInfo").onclick = function () { $("moreDlg").close(); if (now) openInfo(now); };
    $("mrPl").onclick = function () {
      $("moreDlg").close();
      if (now && !now.online && !now.local && typeof openPlDlg === "function") openPlDlg(now.id);
    };
    $("mrShare").onclick = function () { $("moreDlg").close(); if (now) shareSong(now); };
    $("mrDl").onclick = function () { $("moreDlg").close(); if (now) downloadSong(now); };

    /* admin dashboard */
    $("admTabs").onclick = function (e) {
      var t = e.target.dataset && e.target.dataset.at;
      if (t) admTab(t);
    };
    $("admBody").onclick = async function (e) {
      var b = e.target.closest("[data-urole]");
      if (b) {
        var name = b.dataset.urole, to = b.dataset.to;
        if (!confirm((to === "admin" ? "Make " : "Remove admin from ") + name + "?")) return;
        b.disabled = true;
        var r = await call("setRole", { username: name, role: to });
        if (r && r.ok) loadUsers(); else { alert((r && r.error) || "Could not change the role"); b.disabled = false; }
        return;
      }
      var fd = e.target.closest("[data-fbdone]");
      if (fd) {
        fd.disabled = true;
        var rr = await call("resolveFeedback", { id: fd.dataset.fbdone });
        if (rr && rr.ok) loadFeedback(); else { alert((rr && rr.error) || "Could not update"); fd.disabled = false; }
        return;
      }
      var t = e.target.closest("[data-tool]");
      if (!t) return;
      var k = t.dataset.tool;
      $("adminDlg").close();
      if (k === "diag") $("mDiag").click();
      else if (k === "log") $("mLog").click();
      else if (k === "media") {
        var box = document.getElementById("diagText"), dd = document.getElementById("diagDlg");
        if (box && dd) { box.value = mediaCheck(); dd.showModal(); } else alert(mediaCheck());
      }
      else if (k === "cache") {
        try { localStorage.removeItem("jmLibCache"); } catch (er) {}
        toast("Saved library cleared - refreshing...");
        $("syncBtn").click();
      }
    };

    /* sort chooser */
    $("sortClose").onclick = function () { $("sortDlg").close(); };
    $("sortList").onclick = function (e) {
      var b = e.target.closest("[data-sm]");
      if (b) { applySort(b.dataset.sm); $("sortDlg").close(); }
    };

    /* move a song */
    $("mvClose").onclick = mvClose;
    $("mvList").onclick = function (e) {
      var fo = e.target.closest ? e.target.closest("[data-mvf]") : null;
      if (fo) { moveToFolder({ folderId: fo.dataset.mvf }); return; }
      var pl = e.target.closest ? e.target.closest("[data-mvp]") : null;
      if (pl) moveToPlaylist(Number(pl.dataset.mvp));
    };
    $("mvNewGo").onclick = function () {
      var n = $("mvNewName").value.trim();
      if (!n) return;
      if (mvMode === "folder") moveToFolder({ newName: n }); else moveToPlaylist(n);
      $("mvNewName").value = "";
    };

    /* Up next queue */
    $("upClose").onclick = function () { $("upDlg").close(); };
    $("upClear").onclick = function () { upClear(); upRender(); };
    $("upList").onclick = function (e) {
      var b = e.target.closest("[data-uprm]");
      if (b) { upRemove(b.dataset.uprm); upRender(); }
    };

    /* feedback */
    $("fbClose").onclick = function () { $("fbDlg").close(); };
    $("fbSend").onclick = sendFeedback;

    /* playlist tools */
    $("plBack").onclick = function () {
      plView = null; shown = PAGE;
      $("playlistPanel").classList.add("open");
      refresh();
    };
    $("plRename").onclick = function () {
      var p = pls[plView]; if (!p) return;
      var n = prompt("Playlist name:", p.name);
      if (n && n.trim()) { p.name = n.trim().slice(0, 60); savePl(); refresh(); }
    };
    $("plDelete").onclick = function () {
      var p = pls[plView]; if (!p) return;
      if (!confirm("Delete the playlist “" + p.name + "”? Your songs are not deleted.")) return;
      pls.splice(plView, 1); plView = null; savePl(); refresh();
    };
    // rename button on each playlist card (capture: the card itself would otherwise open)
    $("playlistGrid").addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.dataset && t.dataset.prename !== undefined) {
        ev.stopImmediatePropagation(); ev.preventDefault();
        var p = pls[+t.dataset.prename]; if (!p) return;
        var n = prompt("Playlist name:", p.name);
        if (n && n.trim()) { p.name = n.trim().slice(0, 60); savePl(); refresh(); }
      }
    }, true);

    /* the ⋮ menu of a song opens as its own layer above everything (never behind the player,
       and a tap on it can never reach the song underneath) */
    $("songs").addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.dataset && t.dataset.more) {
        ev.stopImmediatePropagation(); ev.preventDefault();
        var row = t.closest(".song-row");
        if (row) openPortal(t, row);
      }
    }, true);
    window.addEventListener("scroll", function () { if (pm) closePortal(); }, { passive: true });
    window.addEventListener("resize", function () { closePortal(); });

    /* clicks on the extra items in each song's ⋮ menu */
    $("songs").addEventListener("click", function (ev) {
      var d = ev.target.dataset || {};
      var id = d.xinfo || d.xlyr || d.xshare || d.xdl || d.xplrm || d.xplup || d.xpldn || d.xupnext || d.xupadd || d.xmvf || d.xmvp;
      if (!id) return;
      var s = songById(id);
      if (typeof closeMenus === "function") closeMenus();
      if (!s) return;
      if (d.xinfo) openInfo(s);
      else if (d.xlyr) openLyrics(s);
      else if (d.xshare) shareSong(s);
      else if (d.xdl) downloadSong(s);
      else if (d.xmvf) openMoveFolder(id);
      else if (d.xmvp) openMovePlaylist(id);
      else if (d.xupnext) upAdd(id, true);
      else if (d.xupadd) upAdd(id, false);
      else if (d.xplrm) movePl(id, "rm");
      else if (d.xplup) movePl(id, "up");
      else if (d.xpldn) movePl(id, "down");
    });
    } catch (e) { fail("wiring", e); }
  }

  // icon in its own fixed-width column, so every row lines up
  function tidyItem(b) {
    if (!b || (b.querySelector && b.querySelector(".ic"))) return;
    var m = String(b.textContent || "").trim().match(/^(\S+)[\s\u00a0]+([\s\S]*)$/);
    if (!m) return;
    b.innerHTML = '<span class="ic">' + esc2(m[1]) + '</span><span class="lb">' + esc2(m[2]) + "</span>";
  }
  function tidyMenu(mm) {
    var btns = mm.children || [];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (!b || b.className === "menu-h" || /menu-h/.test(b.className || "")) continue;
      tidyItem(b);
      if (typeof MutationObserver !== "undefined") {
        try {
          new MutationObserver(function (list, ob) {
            var t = list[0] && list[0].target;
            if (t && !(t.querySelector && t.querySelector(".ic"))) tidyItem(t);
          }).observe(b, { childList: true });
        } catch (e) {}
      }
    }
  }

  function updateAdminVisibility() {
    var adm = isAdmin();
    admEls.forEach(function (e) { e.classList.toggle("hide", !adm); });
  }

  /* ---- ⋯ sheet ---- */
  function openMore() {
    var s = now, lib = !!s && !s.online && !s.local;
    $("moreTitle").textContent = s ? s.title : "Nothing playing";
    $("mrLyr").classList.toggle("hide", !s);
    $("mrInfo").classList.toggle("hide", !s);
    $("mrPl").classList.toggle("hide", !lib);
    $("mrShare").classList.toggle("hide", !lib);
    $("mrDl").classList.toggle("hide", !(lib && canDownload(s, me)));
    $("mrSpeedTxt").textContent = $("speedBtn").textContent;
    $("mrSleepTxt").textContent = sleepTxt();
    $("sheetVol").value = Math.round((au.muted ? 0 : au.volume) * 100);
    try { $("mrUpTxt").textContent = upQueue.length ? upQueue.length + " queued" : ""; } catch (e) {}
    $("moreDlg").showModal();
  }

  /* ---- theme ---- */
  function openTheme() { applyTheme(themeId); $("themeDlg").showModal(); }

  /* ---- sorting (chooser in the ⋮ menu) ---- */
  var SORTS = [
    ["added-asc", "Oldest first"], ["added-desc", "Newest first"], ["title-asc", "Title A–Z"], ["title-desc", "Title Z–A"],
    ["artist-asc", "Artist A–Z"], ["plays-desc", "Most played"], ["recent-desc", "Recently played"], ["fav-first", "Favourites first"]
  ];
  function sortName() {
    for (var i = 0; i < SORTS.length; i++) if (SORTS[i][0] === sortMode) return SORTS[i][1];
    return SORTS[0][1];
  }
  function applySort(mode) {
    sortMode = mode;
    try { localStorage.setItem("jmSort", sortMode); } catch (e) {}
    if (typeof shown !== "undefined") shown = PAGE;
    refresh();
    var b = document.getElementById("mSort");
    if (b) b.innerHTML = "⇅ &nbsp; Sort: " + esc2(sortName());
    var d = playData();
    if (sortMode === "plays-desc" && !Object.keys(d.plays).length) toast("No play counts yet. They build up as you listen on this device.");
    else if (sortMode === "recent-desc" && !Object.keys(d.last).length) toast("Nothing played yet on this device.");
    else if (sortMode === "fav-first" && !d.favs.length) toast("No favourites yet. Tap ♡ on a song to add one.");
    else toast("Sorted: " + sortName());
  }
  function openSort() {
    $("sortList").innerHTML = SORTS.map(function (x) {
      return '<button class="sheet-item' + (x[0] === sortMode ? " on" : "") + '" type="button" data-sm="' + x[0] + '"><span class="ic">' +
        (x[0] === sortMode ? "✓" : "") + "</span>" + esc2(x[1]) + "</button>";
    }).join("");
    $("sortDlg").showModal();
  }

  /* ---- a song's ⋮ menu as a layer above everything ---- */
  var pm = null, pbd = null, pmOrig = [];
  function closePortal() {
    if (pm) { try { pm.remove(); } catch (e) {} pm = null; }
    if (pbd) { try { pbd.remove(); } catch (e) {} pbd = null; }
    pmOrig = [];
  }
  function openPortal(btn, row) {
    closePortal();
    var orig = row.querySelector(".row-menu");
    if (!orig) return;
    var items = orig.querySelectorAll("button");
    if (!items.length) return;
    pmOrig = Array.prototype.slice.call(items);
    pbd = document.createElement("div");
    pbd.className = "pm-backdrop";
    // a tap anywhere else only closes the menu, it never reaches the songs behind
    pbd.onclick = function (e) { e.preventDefault(); e.stopPropagation(); closePortal(); };
    document.body.appendChild(pbd);
    pm = document.createElement("div");
    pm.className = "pm-menu";
    pm.innerHTML = pmOrig.map(function (b, i) {
      return '<button type="button" class="' + esc2(b.className || "") + '" data-ix="' + i + '">' + b.innerHTML + "</button>";
    }).join("");
    pm.onclick = function (e) {
      e.stopPropagation();
      var c = e.target.closest("[data-ix]");
      if (!c) return;
      var target = pmOrig[+c.dataset.ix];
      closePortal();
      if (target) setTimeout(function () { target.click(); }, 0);   // runs the normal action for that item
    };
    pm.style.visibility = "hidden";
    document.body.appendChild(pm);
    var r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    var mw = pm.offsetWidth, mh = pm.offsetHeight, gap = 8;
    var maxH = vh - gap * 2;
    if (mh > maxH) { pm.style.maxHeight = maxH + "px"; mh = maxH; }
    var top = r.bottom + 4;
    if (top + mh > vh - gap) top = r.top - mh - 4;            // not enough room below: open upwards
    if (top < gap) top = Math.max(gap, Math.min(vh - mh - gap, top));
    var left = Math.min(Math.max(gap, r.right - mw), vw - mw - gap);
    pm.style.top = top + "px"; pm.style.left = left + "px";
    pm.style.visibility = "";
  }

  /* ---- playlists: remove a song, move it, rename, delete ---- */
  function movePl(id, op) {
    var p = pls[plView];
    if (!p) return;
    var i = p.ids.indexOf(id);
    if (i < 0) return;
    if (op === "rm") p.ids.splice(i, 1);
    else if (op === "up" && i > 0) { var t = p.ids[i - 1]; p.ids[i - 1] = p.ids[i]; p.ids[i] = t; }
    else if (op === "down" && i < p.ids.length - 1) { var u = p.ids[i + 1]; p.ids[i + 1] = p.ids[i]; p.ids[i] = u; }
    savePl();
    refresh();
    toast(op === "rm" ? "Removed from “" + p.name + "”" : "Moved");
  }

  var _renderPl = window.renderPl;
  window.renderPl = function () {
    var r = _renderPl ? _renderPl.apply(this, arguments) : undefined;
    try {
      var cards = document.querySelectorAll("#playlistGrid .playlist-card");
      for (var i = 0; i < cards.length; i++) {
        var del = cards[i].querySelector(".playlist-delete");
        if (del && !cards[i].querySelector(".playlist-rename")) {
          del.insertAdjacentHTML("afterend", '<button class="playlist-rename" data-prename="' + cards[i].dataset.pl + '" title="Rename">✎</button>');
        }
      }
    } catch (e) {}
    return r;
  };

  /* ---- feedback ---- */
  function openFeedback() {
    $("fbMsg").textContent = "";
    $("fbSend").disabled = false;
    $("fbDlg").showModal();
  }
  async function sendFeedback() {
    var text = $("fbText").value.trim();
    if (!text) { $("fbMsg").textContent = "Write something first"; return; }
    $("fbSend").disabled = true;
    $("fbMsg").textContent = "Sending...";
    var ctxText = (now ? now.title + " — " + now.artist : "") + " | v" + (window.__jmFeatures || "?");
    var j = await call("addFeedback", { type: $("fbType").value, message: text, context: ctxText });
    if (j && j.ok) {
      $("fbText").value = "";
      $("fbMsg").textContent = "Thank you! Your message was sent.";
      setTimeout(function () { $("fbDlg").close(); }, 1200);
    } else {
      var err = (j && j.error) || "Could not send";
      $("fbMsg").textContent = /unknown action/i.test(err) ? "Feedback needs the new sheet backend." : err;
      $("fbSend").disabled = false;
    }
  }
  async function loadFeedback() {
    var box = $("admBody");
    box.textContent = "Loading feedback...";
    var j = await call("listFeedback");
    if (!j || !j.ok) { box.textContent = (j && j.error) || "Could not load feedback."; return; }
    if (!j.items.length) { box.innerHTML = '<div class="empty">No feedback yet.</div>'; return; }
    box.innerHTML = j.items.map(function (f) {
      var when = f.time ? ago(Date.parse(f.time)) : "";
      return '<div class="x-item fb-item" style="cursor:default;align-items:flex-start"><div class="t"><b>' + esc2(f.type) + " · " + esc2(f.user) + "</b>" +
        '<span class="fb-msg">' + esc2(f.message) + "</span>" +
        "<span>" + esc2(when) + (f.context ? " · " + esc2(f.context) : "") + (f.status === "done" ? " · ✓ done" : "") + "</span></div>" +
        (f.status === "done" ? "" : '<button class="pbtn alt" type="button" data-fbdone="' + esc2(f.id) + '">Done</button>') + "</div>";
    }).join("");
  }

  /* ---- song info ---- */
  var VLAB = { shared: "Everyone", private: "Only the uploader", admin: "Uploader + admins" };

  async function openInfo(s) {
    var rows = [["Title", s.title], ["Artist", s.artist]];
    if (s.local) rows.push(["Source", "This device"]);
    else if (s.online) rows.push(["Source", "Online (" + (s.src === "ia" ? "Internet Archive" : s.src === "ov" ? "Openverse" : s.src === "jam" ? "Jamendo" : s.src === "radio" ? "live radio" : "link") + ")"]);
    else {
      rows.push(["Language", s.language], ["Genre", s.genre]);
      if (s.fl) rows.push(["Folder", s.fl]);
      rows.push(["Format", extFor(s.mime).toUpperCase()]);
      rows.push(["Added", s.added ? new Date(s.added).toLocaleDateString() : "—"]);
      rows.push(["Visible to", VLAB[s.visibility || "shared"] || "Everyone"]);
      if (me && (me.role === "admin" || s.owner === me.name)) rows.push(["Uploaded by", s.owner]);
    }
    if (now && now.id === s.id && isFinite(au.duration) && au.duration > 0) {
      var m = Math.floor(au.duration / 60), sec = Math.floor(au.duration % 60);
      rows.push(["Length", m + ":" + String(sec).padStart(2, "0")]);
    }
    rows.push(["Size", "…"]);
    function draw() {
      $("infoBody").innerHTML = rows.map(function (r) {
        return '<div class="info-row"><span>' + esc2(r[0]) + "</span><b>" + esc2(r[1]) + "</b></div>";
      }).join("");
    }
    draw();
    var acts = '<button class="pbtn alt" data-ia="lyr" type="button">♪ Lyrics</button>';
    if (!s.online && !s.local) acts += '<button class="pbtn alt" data-ia="share" type="button">↗ Share</button>';
    if (canDownload(s, me)) acts += '<button class="pbtn alt" data-ia="dl" type="button">⬇ Download</button>';
    $("infoActions").innerHTML = acts;
    $("infoActions").onclick = function (e) {
      var a = e.target.dataset && e.target.dataset.ia;
      if (!a) return;
      $("infoDlg").close();
      if (a === "lyr") openLyrics(s); else if (a === "share") shareSong(s); else if (a === "dl") downloadSong(s);
    };
    $("infoDlg").showModal();
    if (!s.online && !s.local && s.fileId && typeof DRIVE_KEY === "string") {
      var size = null;
      try {
        var r = await fetchT("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(s.fileId) + "?fields=size&key=" + DRIVE_KEY);
        if (r.ok) { var j = await r.json(); size = +j.size || null; }
      } catch (e) {}
      rows[rows.length - 1][1] = size ? (size / 1048576).toFixed(1) + " MB" : "—";
    } else rows[rows.length - 1][1] = "—";
    draw();
  }

  /* ---- lyrics ---- */
  var lyrSong = null, lyrCur = null;

  function showLyrics() {
    $("lyrEdit").classList.add("hide");
    $("lyrSave").classList.add("hide");
    $("lyrText").classList.remove("hide");
    lyrCur = jget("jmLyr_" + lyrSong.id, null);
    if (lyrCur && lyrCur.text) {
      $("lyrText").textContent = lyrCur.text;
      $("lyrSrc").textContent = lyrCur.own ? "Your own lyrics (saved on this device)"
        : "From LRCLIB" + (lyrCur.track ? " · matched “" + lyrCur.track + (lyrCur.artist ? " — " + lyrCur.artist : "") + "”" : "") + ". Check it is the right song.";
    } else {
      $("lyrText").textContent = "";
      $("lyrSrc").textContent = "No lyrics saved yet.";
    }
  }

  async function findLyrics(force) {
    var s = lyrSong;
    var have = jget("jmLyr_" + s.id, null);
    if (have && have.own && !force) return;
    $("lyrSrc").textContent = "Searching online...";
    $("lyrText").textContent = "";
    var r = null;
    try { r = await getLyrics(s, fetchT); } catch (e) {}
    if (lyrSong !== s) return;
    if (r) {
      jset("jmLyr_" + s.id, { text: r.text, own: false, track: r.track, artist: r.artist });
      showLyrics();
    } else {
      showLyrics();
      $("lyrSrc").textContent = "No lyrics found online for this song. Use “Paste my own” to add them.";
    }
  }

  function openLyrics(s) {
    lyrSong = s;
    $("lyrTitle").textContent = "♪ " + s.title;
    showLyrics();
    $("lyrDlg").showModal();
    if (!lyrCur) findLyrics(false);
  }

  /* ---- history ---- */
  function renderHist() {
    var h = jget("jmHist_" + uname(), []);
    var out = h.map(function (x) {
      var s = songById(x.id);
      if (!s) return "";
      return '<div class="x-item" data-hid="' + esc2(s.id) + '"><div class="t"><b>' + esc2(s.title) + "</b><span>" +
        esc2(s.artist) + " · " + esc2(ago(x.t)) + "</span></div></div>";
    }).join("");
    $("histList").innerHTML = out || '<div class="empty">Nothing played yet.</div>';
  }
  function openHist() { renderHist(); $("histDlg").showModal(); }

  /* ---- my device ---- */
  function renderDev() {
    $("devList").innerHTML = devItems.length ? devItems.map(function (t, i) {
      return '<div class="x-item' + (now && now.id === t.id ? " on" : "") + '" data-did="' + i + '"><div class="t"><b>' +
        esc2(t.title) + "</b><span>This device</span></div></div>";
    }).join("") : '<div class="empty">No songs chosen yet.</div>';
  }
  function openDev() { renderDev(); $("devDlg").showModal(); }

  /* ---- admin dashboard ---- */
  function admTab(t) {
    var chips = document.querySelectorAll("#admTabs .chip");
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle("on", chips[i].dataset.at === t);
    if (t === "ov") renderOverview();
    else if (t === "us") loadUsers();
    else if (t === "fb") loadFeedback();
    else renderTools();
  }

  function barRows(entries) {
    return entries.map(function (e) {
      return '<div class="bar-row"><span>' + esc2(e[0]) + "</span><span>" + e[1] + "</span></div>";
    }).join("") || '<div class="empty">—</div>';
  }

  function renderOverview() {
    var s = adminStats(songs || [], Date.now());
    $("admBody").innerHTML =
      '<div class="stat-grid">' +
      '<div class="stat"><b>' + s.total + "</b><span>Songs</span></div>" +
      '<div class="stat"><b>' + s.week + "</b><span>Added this week</span></div>" +
      '<div class="stat"><b>' + s.restricted + "</b><span>Private / admin-only</span></div>" +
      '<div class="stat"><b>' + s.noArtist + "</b><span>Missing artist</span></div>" +
      '<div class="stat"><b>' + s.missing + "</b><span>File removed by uploader</span></div></div>" +
      '<div class="adm-sub">By language</div>' + barRows(topEntries(s.lang, 8)) +
      '<div class="adm-sub">By uploader</div>' + barRows(topEntries(s.owner, 8));
  }

  async function loadUsers() {
    var box = $("admBody");
    box.textContent = "Loading users...";
    var j = await call("users");
    if (!j || !j.ok) { box.textContent = (j && j.error) || "Could not load users."; return; }
    var counts = adminStats(songs || [], Date.now()).owner;
    var list = (j.users || []).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    box.innerHTML = list.map(function (u) {
      var self = me && u.name === me.name;
      var to = u.role === "admin" ? "user" : "admin";
      return '<div class="x-item" style="cursor:default"><div class="t"><b>' + esc2(u.name) + (self ? " (you)" : "") + "</b><span>" +
        esc2(u.role) + " · " + (counts[u.name] || 0) + " songs · joined " +
        esc2(u.created ? new Date(u.created).toLocaleDateString() : "—") + "</span></div>" +
        (self ? "" : '<button class="pbtn alt" type="button" data-urole="' + esc2(u.name) + '" data-to="' + to + '">' +
          (to === "admin" ? "Make admin" : "Make user") + "</button>") + "</div>";
    }).join("") || '<div class="empty">No users.</div>';
  }

  function renderTools() {
    $("admBody").innerHTML =
      '<button class="pbtn alt" type="button" data-tool="diag">🛠 Diagnostics</button>' +
      '<button class="pbtn alt" type="button" data-tool="log">🧾 Playback log</button>' +
      '<button class="pbtn alt" type="button" data-tool="media">📣 Media controls check (notification shade)</button>' +
      '<button class="pbtn alt" type="button" data-tool="cache">⟳ Clear saved library &amp; refresh</button>' +
      '<div class="small-note">Activity logs for every person are saved as text files in your Drive folder (Activity).</div>';
  }

  function openAdmin() {
    if (!isAdmin()) { toast("Admins only"); return; }
    admTab("ov");
    $("adminDlg").showModal();
  }

  /* ============================================================
   * START
   * ============================================================ */
  /* ---------- manual seeking on the progress bar ----------
     In screen-off mode the songs sit in one continuous stream. The phone can drop the
     part that was already played, so dragging back landed on nothing and did nothing.
     Now: if the spot is not available, the song is reloaded and the bar jumps there. */
  function bufHas(t) {
    try {
      if (typeof sb === "undefined" || !sb) return true;
      var b = sb.buffered;
      for (var i = 0; i < b.length; i++) if (t >= b.start(i) - 0.05 && t <= b.end(i) + 0.05) return true;
      return false;
    } catch (e) { return true; }
  }

  // wait until the (re)loaded song is ready, then jump to the chosen spot
  function seekWhenReady(s, frac) {
    var my = ++seekGen, tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (my !== seekGen || tries > 80 || !now || now.id !== s.id) { clearInterval(iv); return; }
      try {
        if (typeof msMode !== "undefined" && msMode && seq.length && isFinite(seq[0].end) && seq[0].end > 0) {
          clearInterval(iv);
          au.currentTime = seq[0].start + frac * (seq[0].end - seq[0].start);
          dlog("seek: jumped to " + Math.round(frac * 100) + "% after reload");
        } else if (typeof msMode !== "undefined" && !msMode && loadedId === s.id && isFinite(au.duration) && au.duration > 0) {
          clearInterval(iv);
          au.currentTime = frac * au.duration;
          dlog("seek: jumped to " + Math.round(frac * 100) + "%");
        }
      } catch (e) { clearInterval(iv); }
    }, 250);
  }

  var _progInput = $("progress").oninput;
  $("progress").oninput = function (e) {
    var frac = (+e.target.value) / 100;
    try {
      if (typeof msMode !== "undefined" && msMode && seq.length) {
        var c = seq[curIdx()], dur = isFinite(c.end) ? c.end - c.start : 0;
        if (!dur) {                                   // first song still loading
          toast("Still loading - will jump when ready");
          if (now) seekWhenReady(now, frac);
          return;
        }
        if (!bufHas(c.start + frac * dur)) {          // the phone dropped that part
          dlog("seek: spot not in memory, reloading the song");
          toast("Going back...");
          var s0 = now;
          seekRestarting = true;
          try { play(s0); } finally { seekRestarting = false; }
          seekWhenReady(s0, frac);
          return;
        }
      } else if (isFinite(au.duration) && au.duration > 0) {
        var sk = au.seekable, tgt = frac * au.duration;
        if (sk && !sk.length) { toast("This source doesn't allow jumping around"); dlog("seek: source not seekable"); return; }
        if (sk && sk.length && (tgt < sk.start(0) - 0.05 || tgt > sk.end(sk.length - 1) + 0.05)) {
          toast("Can't jump there yet - wait a moment"); return;
        }
      }
    } catch (err) { dlog("seek check failed: " + (err && err.message || err)); }
    return _progInput && _progInput.call(this, e);
  };

  /* ---- "Up next" queue: Play next and Add to queue ----
     Queued songs play before the normal next song. With nothing queued, playback is unchanged. */
  var upQueue = [], upFlag = {}, upTrunc = false;

  function upLabel() {
    var b = document.getElementById("mUpNext");
    if (b) b.innerHTML = '<span class="ic">☰</span><span class="lb">Up next (' + upQueue.length + ")</span>";
    var dlgEl = document.getElementById("upDlg");
    if (dlgEl && dlgEl.open) upRender();
  }

  // songs already lined up in the stream because of the queue go back to the front of the queue
  function upPullBack() {
    try {
      if (typeof msMode === "undefined" || !msMode || !seq || !seq.length) return;
      var i = curIdx(), back = [];
      for (var k = i + 1; k < seq.length; k++) {
        var id = seq[k].s && seq[k].s.id;
        if (id && upFlag[id]) { back.push(id); delete upFlag[id]; }
      }
      if (back.length) upQueue = back.filter(function (x) { return upQueue.indexOf(x) < 0; }).concat(upQueue);
    } catch (e) {}
  }

  // after the queue changed: drop the songs already lined up in the stream and line up again
  function upTruncate(tries) {
    try {
      if (typeof msMode === "undefined" || !msMode || !seq || !seq.length) return;
      var gen = streamGen, n = tries || 0;
      if (topBusy || upTrunc) {
        if (n < 40) setTimeout(function () { if (gen === streamGen) upTruncate(n + 1); }, 150);
        return;
      }
      var i = curIdx(), c = seq[i];
      if (!c || !isFinite(c.end)) {                       // the current song is still loading
        if (n < 40) setTimeout(function () { if (gen === streamGen) upTruncate(n + 1); }, 150);
        return;
      }
      upPullBack();
      if (seq.length <= i + 1) { topUp(); return; }
      var startFuture = seq[i + 1].start;
      seq.length = i + 1;
      upTrunc = true;
      sbOp(function () { sb.remove(startFuture, Number.POSITIVE_INFINITY); }, gen)
        .then(function () { upTrunc = false; topUp(); })
        .catch(function () { upTrunc = false; try { topUp(); } catch (e) {} });
    } catch (e) { upTrunc = false; dlog("queue: " + (e && e.message || e)); }
  }

  function upChanged() { upLabel(); upTruncate(0); }
  function upAdd(id, front) {
    if (!songById(id)) return;
    upPullBack();
    upQueue = upQueue.filter(function (x) { return x !== id; });
    if (front) upQueue.unshift(id); else upQueue.push(id);
    upChanged();
    toast(front ? "Will play next" : "Added to the queue (" + upQueue.length + ")");
  }
  function upRemove(id) {
    upPullBack();
    upQueue = upQueue.filter(function (x) { return x !== id; });
    upChanged();
  }
  function upClear() {
    upPullBack();
    upQueue = []; upFlag = {};
    upChanged();
  }
  function upPlay() {
    while (upQueue.length) {
      var id = upQueue.shift(); delete upFlag[id];
      var s = songById(id);
      upLabel();
      if (s) { play(s); return true; }
    }
    return false;
  }
  function upRender() {
    var L = document.getElementById("upList");
    if (!L) return;
    L.innerHTML = upQueue.length ? upQueue.map(function (id, n) {
      var s = songById(id);
      return s ? '<div class="x-item" style="cursor:default"><div class="t"><b>' + (n + 1) + ". " + esc2(s.title) + "</b><span>" + esc2(s.artist) +
        '</span></div><button class="pbtn alt" type="button" data-uprm="' + esc2(id) + '">✕</button></div>' : "";
    }).join("") : '<div class="empty">Nothing queued. Use ⋮ on a song: Play next, or Add to queue.</div>';
  }
  function upOpen() { upRender(); document.getElementById("upDlg").showModal(); }

  // the stream engine asks for the next song through pickAfter: queued songs go first
  var _pickAfterUp = window.pickAfter;
  if (typeof _pickAfterUp === "function") {
    window.pickAfter = function (last) {
      try {
        while (upQueue.length) {
          var id = upQueue.shift(), s = songById(id);
          if (s) { upFlag[s.id] = true; upLabel(); return s; }
        }
      } catch (e) {}
      return _pickAfterUp.apply(this, arguments);
    };
  }
  // the stream engine must not add songs while the old ones are being taken out
  var _topUpUp = window.topUp;
  if (typeof _topUpUp === "function") {
    window.topUp = function () { if (upTrunc) return; return _topUpUp.apply(this, arguments); };
  }
  // Next button / song ended in normal mode
  var _stepUp = window.step;
  window.step = function (dir) {
    if (dir > 0 && upQueue.length && now && !now.online && !now.local) {
      try { if (upPlay()) return; } catch (e) {}
    }
    return _stepUp.apply(this, arguments);
  };
  /* ---- end Up next queue ---- */

  /* ---- screen and sound stay on the same song ----
     Every track change and play() leaves a line in the Playback log ("sync: ...").
     In screen-off (stream) mode, if the screen shows one song while the sound is clearly on another
     (two checks in a row, 3 seconds apart), the screen is put right to follow the sound. */
  var syncFixing = false, syncBad = 0, syncWarned = 0;

  function syncSnap() {
    var o = [];
    try {
      o.push("shown=" + (now ? now.title : "-"));
      o.push("t=" + Math.round(au.currentTime) + "/" + (isFinite(au.duration) ? Math.round(au.duration) : "?"));
      o.push(au.paused ? "audio paused" : "audio playing");
      if (typeof want !== "undefined") o.push("want=" + want);
      if (typeof msMode !== "undefined" && msMode && typeof seq !== "undefined" && seq.length && typeof curIdx === "function") {
        var i = curIdx();
        o.push("stream " + (i + 1) + "/" + seq.length + " [" + seq.map(function (x, k) { return (k === i ? "*" : "") + (x.s ? x.s.title : "?"); }).join(" > ") + "]");
      } else if (typeof loadedId !== "undefined") {
        o.push("loaded=" + loadedId + (now && loadedId !== now.id ? " (DIFFERS from shown)" : ""));
      }
    } catch (e) { o.push("snap failed: " + e.message); }
    return o.join(" | ");
  }

  function syncCheck() {
    try {
      if (!now || now.online || now.local) { syncBad = 0; return; }
      if (au.paused) return;                               // only while sound is playing
      if (typeof upTrunc !== "undefined" && upTrunc) return;   // the queue is being re-lined up
      var real = null;
      if (typeof msMode !== "undefined" && msMode && typeof seq !== "undefined" && seq.length && typeof curIdx === "function") {
        var e = seq[curIdx()];
        real = e && e.s;
      }
      if (real && real.id !== now.id) {
        syncBad++;
        if (syncBad === 1) dlog("sync: MISMATCH screen=" + now.title + " sound=" + real.title + " | " + syncSnap());
        if (syncBad >= 2) {
          syncBad = 0;
          dlog("sync: putting the screen right -> " + real.title);
          syncFixing = true;
          try { now = real; if (typeof trackChanged === "function") trackChanged(real); } finally { syncFixing = false; }
        }
        return;
      }
      syncBad = 0;
      // normal mode: the loaded file differs from the shown song for a long time while sound plays -> leave a note only
      if (typeof msMode !== "undefined" && !msMode && typeof loadedId !== "undefined" && loadedId && loadedId !== now.id) {
        syncWarned++;
        if (syncWarned === 4) dlog("sync: loaded file differs from the shown song for 12 s | " + syncSnap());
      } else syncWarned = 0;
    } catch (e) {}
  }
  if (typeof setInterval === "function") setInterval(syncCheck, 3000);
  /* ---- end screen and sound ---- */

  /* ---- move a song: to a Drive folder (admins) or to another playlist ---- */
  var mvMode = "", mvId = "";

  function mvClose() { var d = $("mvDlg"); if (d && d.open) d.close(); }

  function openMoveFolder(id) {
    var s = songById(id);
    if (!s) return;
    if (!isAdmin()) { toast("Only admins can move songs between folders."); return; }
    mvMode = "folder"; mvId = id;
    $("mvTitle").textContent = "📁 Move to folder";
    $("mvNote").textContent = "“" + s.title + "”: the file is moved in your Google Drive.";
    $("mvNewName").placeholder = "New folder name";
    $("mvNew").classList.remove("hide");
    $("mvList").innerHTML = '<div class="empty">Loading folders…</div>';
    $("mvDlg").showModal();
    call("listFolders", {}).then(function (j) {
      if (!j || !j.ok) { $("mvList").innerHTML = '<div class="empty">' + esc2((j && j.error) || "Could not load the folders.") + "</div>"; return; }
      var cur = String(s.fl || "");
      $("mvList").innerHTML = j.folders.map(function (f) {
        var here = (f.root ? "" : f.name) === cur;
        return '<div class="x-item' + (here ? " on" : "") + '" ' + (here ? "" : 'data-mvf="' + esc2(f.id) + '"') + ' style="' + (here ? "opacity:.6;cursor:default" : "cursor:pointer") + '">' +
          '<div class="t"><b>' + esc2(f.path) + "</b><span>" + f.count + " song" + (f.count === 1 ? "" : "s") + (here ? " · this song is here" : "") + "</span></div></div>";
      }).join("") || '<div class="empty">No folders found.</div>';
    }).catch(function () { $("mvList").innerHTML = '<div class="empty">Could not load the folders.</div>'; });
  }

  function moveToFolder(args) {
    $("mvNote").textContent = "Moving…";
    var req = { id: mvId };
    if (args.folderId) req.folderId = args.folderId; else req.newName = args.newName;
    call("moveSong", req).then(function (j) {
      if (!j || !j.ok) { $("mvNote").textContent = (j && j.error) || "Could not move the song."; return; }
      var s = songById(mvId);
      if (s && j.song) { for (var k in j.song) s[k] = j.song[k]; }
      mvClose();
      try { refresh(); } catch (e) {}
      toast(j.same ? "Already in “" + j.folder + "”" : "Moved to “" + j.folder + "”" + (j.created ? " (new folder)" : ""));
    }).catch(function () { $("mvNote").textContent = "Could not reach the server."; });
  }

  function openMovePlaylist(id) {
    var s = songById(id);
    if (!s || plView === null) return;
    mvMode = "pl"; mvId = id;
    $("mvTitle").textContent = "➡ Move to another playlist";
    $("mvNote").textContent = "“" + s.title + "” leaves “" + (pls[plView] ? pls[plView].name : "") + "” and goes to the playlist you pick.";
    $("mvNewName").placeholder = "New playlist name";
    $("mvNew").classList.remove("hide");
    $("mvList").innerHTML = pls.map(function (p, i) {
      return i === plView ? "" : '<div class="x-item" data-mvp="' + i + '" style="cursor:pointer"><div class="t"><b>' + esc2(p.name) + "</b><span>" +
        p.ids.length + " song" + (p.ids.length === 1 ? "" : "s") + "</span></div></div>";
    }).join("") || '<div class="empty">No other playlists yet. Type a name above to make one.</div>';
    $("mvDlg").showModal();
  }

  function moveToPlaylist(target) {
    var cur = pls[plView], dst = null;
    if (typeof target === "number") dst = pls[target];
    else {
      var name = String(target || "").trim();
      if (!name) return;
      pls.forEach(function (p) { if (!dst && p.name.toLowerCase() === name.toLowerCase()) dst = p; });
      if (!dst) { dst = { name: name, ids: [] }; pls.push(dst); }
    }
    if (!cur || !dst || dst === cur) return;
    if (dst.ids.indexOf(mvId) < 0) dst.ids.push(mvId);
    var i = cur.ids.indexOf(mvId);
    if (i >= 0) cur.ids.splice(i, 1);
    savePl();
    mvClose();
    try { refresh(); } catch (e) {}
    toast("Moved to “" + dst.name + "”");
  }
  /* ---- end move ---- */

  // screen-off mode is always on (the switch is gone from the menu)
  try { localStorage.setItem("jmStream", "1"); } catch (e) {}
  try { msEnabled = true; if (typeof streamLabel === "function") streamLabel(); } catch (e) {}

  mount();
  queueLabel();
  try {
    var lastFolder = localStorage.getItem("jmFolder");
    if (lastFolder && typeof folder !== "undefined") folder = lastFolder;     // reopen where you left off
  } catch (e) {}
  try { var sb0 = document.getElementById("mSort"); if (sb0) sb0.innerHTML = "⇅ &nbsp; Sort: " + esc2(sortName()); } catch (e) {}
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("jmThemeName"); } catch (e) {}
  if (!savedTheme) {
    try { if (localStorage.getItem("jmYellow") === "1") savedTheme = "yellow"; } catch (e) {}
  }
  if (!savedTheme) savedTheme = document.body.classList.contains("light") ? "purple-white" : "purple";
  applyTheme(savedTheme);
  try { refresh(); } catch (e) {}
  var lastMsLog = "";
  au.addEventListener("playing", function () {
    try {
      if (now) msSet(now);
      msState();
      var k = (now && now.id) || "";
      if (k !== lastMsLog) {
        lastMsLog = k;
        dlog("media: playing '" + (now && now.title) + "' session=" + ("mediaSession" in navigator ? navigator.mediaSession.playbackState : "n/a"));
      }
    } catch (e) {}
  });
  au.addEventListener("pause", msState);
  au.addEventListener("ended", msState);
  window.__jmFeatures = "2.16";
  dlog("add-on v2.16 loaded");
  console.log("Jus Music features add-on v2.16 ready");
})();
