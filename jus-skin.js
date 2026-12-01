/*
 * JUS MUSIC - "NEW LOOK" (jus-skin.js, v1)
 *
 * An optional new design on top of the same player. It does not change how music plays.
 *   - Big title, quick tiles (Favorites, Recent, Online, Playlists, On device, Upload)
 *   - Tabs: Tracks | Playlists | Artists | Folders
 *   - A Shuffle row with the track count and a sort button
 *   - Songs with coloured cover tiles
 *   - A floating mini-player; tap it to open the full-screen player
 *
 * Switch it on or off in the menu:  ⋮ > Appearance > New look.
 * It is OFF until you switch it on, so the current design stays as it is.
 * Load it LAST in index.html (after jus-features.js and jus-upload.js).
 */
(function () {

  var TEST = typeof __JM_TEST__ !== "undefined";

  /* ============================================================
   * HELPERS (pure, easy to test)
   * ============================================================ */

  function esc2(t) {
    return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function hashNum(str) {
    var h = 0, s = String(str || "");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  // two warm/cool colours for a song's cover tile, always the same for the same song
  function coverColors(song) {
    var h = hashNum((song && song.title || "") + "|" + (song && song.artist || "")) % 360;
    return ["hsl(" + h + ",82%,64%)", "hsl(" + ((h + 38) % 360) + ",88%,58%)"];
  }

  function groupArtists(songs) {
    var map = {}, unknown = 0;
    (songs || []).forEach(function (s) {
      var a = String(s.artist || "").trim();
      if (!a || /^unknown$/i.test(a)) { unknown++; return; }
      map[a] = (map[a] || 0) + 1;
    });
    var list = Object.keys(map).map(function (k) { return { name: k, count: map[k] }; })
      .sort(function (x, y) { return y.count - x.count || x.name.localeCompare(y.name); });
    if (unknown) list.push({ name: "Unknown", count: unknown, unknown: true });
    return list;
  }

  // the same folder names the classic library menu shows, with how many songs each holds
  function folderList(songs, fav, rec) {
    songs = songs || []; fav = fav || []; rec = rec || [];
    var L = [], G = [];
    songs.forEach(function (s) {
      if (s.language && L.indexOf(s.language) < 0) L.push(s.language);
    });
    songs.forEach(function (s) {
      if (s.genre && L.indexOf(s.genre) < 0 && G.indexOf(s.genre) < 0) G.push(s.genre);
    });
    var out = [
      { name: "All Songs", count: songs.length },
      { name: "♥ Favorites", count: songs.filter(function (s) { return fav.indexOf(s.id) >= 0; }).length },
      { name: "Recent", count: rec.length },
      { name: "🔒 Personal", count: songs.filter(function (s) { return s.visibility && s.visibility !== "shared"; }).length }
    ];
    L.concat(G).forEach(function (n) {
      out.push({ name: n, count: songs.filter(function (s) { return s.language === n || s.genre === n; }).length });
    });
    return out;
  }

  // "Songs · 74 · playing from Qawwali (20)"  ->  { n: 74, note: "playing from Qawwali (20)" }
  function parseTitle(text, fallbackN) {
    var m = /·\s*(\d+)\s*(?:·\s*(.*))?$/.exec(String(text || ""));
    if (m) return { n: Number(m[1]), note: (m[2] || "").trim() };
    return { n: fallbackN, note: "" };
  }

  if (TEST) {
    globalThis.__jk = { hashNum: hashNum, coverColors: coverColors, groupArtists: groupArtists, folderList: folderList, parseTitle: parseTitle };
    return;
  }

  /* ============================================================
   * PLUG INTO THE PLAYER
   * ============================================================ */

  if (typeof $ !== "function" || typeof refresh !== "function" || typeof songs === "undefined" ||
      typeof play !== "function") {
    console.warn("jus-skin.js: player not found, add-on not started");
    return;
  }

  function dlog(m) { try { if (typeof dbg === "function") dbg("skin: " + m); } catch (e) {} }
  function fail(part, e) { dlog(part + " FAILED: " + (e && e.message || e)); try { console.error("jus-skin: " + part, e); } catch (x) {} }

  var look = false, tab = "tracks";

  /* ---------------- styles (everything is under body.newlook) ---------------- */
  var CSS = [
    /* injected parts stay hidden in the classic design */
    "#nTiles,#nTabs,#nShuf,#nList,#npCover,#nCollapse{display:none}",
    /* header */
    "body.newlook header{padding:14px max(18px,env(safe-area-inset-right)) 6px max(18px,env(safe-area-inset-left));background:var(--bg);border-bottom:0;backdrop-filter:none;-webkit-backdrop-filter:none}",
    "body.newlook .brand-icon{display:none}",
    "body.newlook .brand-title{font-size:32px;font-weight:800;letter-spacing:-.8px;background:none;-webkit-text-fill-color:var(--text);color:var(--text)}",
    "body.newlook .header-btn{background:transparent;border:0;width:44px;height:44px}",
    "body.newlook .header-icon{font-size:25px}",
    /* classic bars are replaced by tiles and tabs */
    "body.newlook .library-bar,body.newlook #songsTitle{display:none!important}",
    /* quick tiles */
    "body.newlook #nTiles{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;padding:8px 0 16px;margin:0 -2px}",
    "body.newlook #nTiles::-webkit-scrollbar{display:none}",
    ".n-tile{flex:0 0 96px;height:96px;border-radius:22px;border:0;background:var(--surface-2);color:var(--text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;font-size:14px;cursor:pointer}",
    ".n-tile:active{transform:scale(.96)}",
    ".n-ic{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:25px;color:#fff;background:linear-gradient(135deg,var(--g1),var(--g2))}",
    /* tabs */
    "body.newlook #nTabs{display:flex;gap:24px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--border);margin-bottom:14px}",
    "body.newlook #nTabs::-webkit-scrollbar{display:none}",
    ".n-tab{flex:0 0 auto;background:none;border:0;color:var(--text-soft);font-size:19px;padding:10px 0 12px;position:relative;cursor:pointer}",
    ".n-tab.on{color:var(--text);font-weight:700}",
    ".n-tab.on::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:3px;border-radius:3px;background:var(--text)}",
    /* shuffle row */
    "body.newlook #nShuf{display:flex;align-items:center;gap:14px;padding:6px 0 14px;border-bottom:1px solid var(--border);margin-bottom:10px}",
    ".n-shuf-btn{flex:0 0 auto;width:68px;height:44px;border-radius:999px;border:0;background:var(--accent);color:var(--on-acc,#fff);font-size:22px;display:flex;align-items:center;justify-content:center;cursor:pointer}",
    ".n-shuf-txt{flex:1;min-width:0;display:flex;flex-direction:column}",
    ".n-shuf-txt b{font-size:22px;font-weight:700}",
    ".n-shuf-txt span{font-size:13px;color:var(--text-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".n-sort{flex:0 0 auto;width:44px;height:44px;border:0;background:transparent;color:var(--text);font-size:26px;cursor:pointer}",
    /* songs: flat rows with a cover tile */
    "body.newlook #songs{gap:2px}",
    "body.newlook .song-row{background:none;border:0;box-shadow:none;border-radius:16px;min-height:76px;padding:8px 6px}",
    "body.newlook .song-row.active{background:rgba(var(--acc,155,92,255),.14);box-shadow:none}",
    "body.newlook .song-number{flex:0 0 58px;width:58px;height:58px;border-radius:15px;font-size:0;color:transparent;position:relative;background:linear-gradient(135deg,var(--g1,#fb923c),var(--g2,#fbbf24))}",
    "body.newlook .song-number::after{content:'♪';position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:30px;color:rgba(255,255,255,.92)}",
    "body.newlook .song-name{font-size:17px;font-weight:600}",
    /* artists + folders list */
    "body.newlook #nList.show{display:grid;gap:4px}",
    ".n-item{display:flex;align-items:center;gap:14px;padding:10px 6px;border:0;background:none;color:var(--text);text-align:left;border-radius:14px;cursor:pointer;font-size:17px;width:100%}",
    ".n-item:active{background:var(--surface-2)}",
    ".n-item .n-av{flex:0 0 52px;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;color:#fff;background:linear-gradient(135deg,var(--g1),var(--g2))}",
    ".n-item .n-tx{flex:1;min-width:0;display:flex;flex-direction:column}",
    ".n-item .n-tx b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".n-item .n-tx span{font-size:13px;color:var(--text-soft)}",
    /* what is visible per tab */
    "body.newlook.n-hide-songs #songs,body.newlook.n-hide-songs #nShuf,body.newlook.n-hide-songs #plBar{display:none!important}",
    "body.newlook:not(.n-tab-playlists) #playlistPanel,body.newlook.n-pl-inside #playlistPanel{display:none!important}",
    "body.net-mode #nTiles,body.net-mode #nTabs,body.net-mode #nShuf,body.net-mode #nList{display:none!important}",
    /* floating mini-player */
    "body.newlook{--player-height:100px!important}",
    "body.newlook #player{left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));border-radius:32px;border:0;background:var(--surface-3);padding:9px 14px;box-shadow:0 12px 32px rgba(0,0,0,.4);backdrop-filter:none;-webkit-backdrop-filter:none}",
    "body.newlook #player:not(.expanded) .player-inner{max-width:none;display:grid;grid-template-columns:54px minmax(0,1fr) auto;grid-template-rows:auto auto;grid-template-areas:'cover np ctl' 'cover st ctl';column-gap:12px;row-gap:0;align-items:center}",
    "body.newlook #npCover{display:flex;grid-area:cover;width:54px;height:54px;border-radius:15px;align-items:center;justify-content:center;font-size:28px;color:rgba(255,255,255,.92);background:linear-gradient(135deg,var(--g1,#fb923c),var(--g2,#fbbf24));cursor:pointer}",
    "body.newlook #player:not(.expanded) .np-row{grid-area:np;margin:0;cursor:pointer}",
    "body.newlook #player:not(.expanded) #npFav,body.newlook #player:not(.expanded) #npMore{display:none}",
    "body.newlook #player:not(.expanded) #nowPlaying{text-align:left;font-size:16px;font-weight:600}",
    "body.newlook #player:not(.expanded) #status{grid-area:st;margin:0;text-align:left;font-size:11px;min-height:0}",
    "body.newlook #player:not(.expanded) .progress-row,body.newlook #player:not(.expanded) .controls2,body.newlook #player:not(.expanded) #volumePopup{display:none}",
    "body.newlook #player:not(.expanded) .controls{grid-area:ctl;margin:0;gap:6px}",
    "body.newlook #player:not(.expanded) .controls .control-btn{display:none!important}",
    "body.newlook #player:not(.expanded) .controls #playBtn,body.newlook #player:not(.expanded) .controls #nextBtn{display:flex!important;flex:0 0 46px;width:46px;max-width:46px;height:46px}",
    "body.newlook #player:not(.expanded) .controls #nextBtn{background:transparent!important;border:0!important;box-shadow:none!important}",
    /* full-screen player */
    "body.n-exp{overflow:hidden}",
    "body.newlook #player.expanded{inset:0;left:0;right:0;bottom:0;border-radius:0;z-index:95;background:var(--bg);padding:max(18px,env(safe-area-inset-top)) 24px max(24px,env(safe-area-inset-bottom));overflow:auto;box-shadow:none}",
    "body.newlook #player.expanded .player-inner{max-width:520px;min-height:100%;display:flex;flex-direction:column;justify-content:center;gap:16px}",
    "body.newlook #player.expanded #npCover{width:min(74vw,330px);height:min(74vw,330px);margin:0 auto 6px;border-radius:30px;font-size:110px;cursor:default}",
    "body.newlook #player.expanded #nowPlaying{white-space:normal;text-align:center;font-size:21px;line-height:1.25}",
    "body.newlook #player.expanded .np-row{margin:0}",
    "body.newlook #player.expanded .controls{justify-content:space-between;margin:6px 0 0;gap:6px}",
    "body.newlook #player.expanded #status{text-align:center}",
    "body.newlook #player.expanded #nCollapse{display:flex;position:absolute;top:max(14px,env(safe-area-inset-top));left:14px;width:44px;height:44px;border:0;border-radius:50%;background:var(--surface-2);color:var(--text);font-size:22px;align-items:center;justify-content:center;cursor:pointer;z-index:2}"
  ].join("\n");

  /* ---------------- building the extra parts ---------------- */
  var TILES = [
    ["fav", "♥", "Favorites", "#ff5f8d", "#ff3d6e"],
    ["recent", "🕘", "Recent", "#ffa24d", "#ff7a1a"],
    ["online", "🌐", "Online", "#4da3ff", "#2b7de9"],
    ["pl", "♫", "Playlists", "#a97bff", "#7c3aed"],
    ["dev", "💾", "On device", "#34d399", "#10b981"],
    ["up", "⇪", "Upload", "#fbbf24", "#f59e0b"]
  ];
  var TABS = [["tracks", "Tracks"], ["playlists", "Playlists"], ["artists", "Artists"], ["folders", "Folders"]];

  function go(folderName) {
    folder = folderName; plView = null; shown = PAGE; q = "";
    try { $("search").value = ""; } catch (e) {}
    try { $("playlistPanel").classList.remove("open"); $("libraryMenu").classList.remove("open"); } catch (e) {}
    setTab("tracks", true);
    refresh();
  }

  function setTab(t, silent) {
    tab = t;
    if (!silent) refresh();
  }

  function click(id) { var e = document.getElementById(id); if (e) e.click(); }

  function mount() {
    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);

    var main = document.querySelector("main");
    var bar = document.querySelector(".library-bar");
    var title = document.getElementById("songsTitle");

    // tiles + tabs above the song area
    var tiles = document.createElement("div");
    tiles.id = "nTiles";
    tiles.innerHTML = TILES.map(function (t) {
      return '<button class="n-tile" type="button" data-nt="' + t[0] + '"><span class="n-ic" style="--g1:' + t[3] + ";--g2:" + t[4] + '">' +
        t[1] + "</span>" + esc2(t[2]) + "</button>";
    }).join("");
    var tabs = document.createElement("div");
    tabs.id = "nTabs";
    tabs.innerHTML = TABS.map(function (t) {
      return '<button class="n-tab" type="button" data-ntab="' + t[0] + '">' + esc2(t[1]) + "</button>";
    }).join("");
    main.insertBefore(tiles, bar);
    main.insertBefore(tabs, bar);

    // shuffle row + artists/folders list
    var shuf = document.createElement("div");
    shuf.id = "nShuf";
    shuf.innerHTML = '<button class="n-shuf-btn" id="nShufBtn" type="button" title="Shuffle play">▶</button>' +
      '<div class="n-shuf-txt"><b>Shuffle</b><span id="nShufSub">0 tracks</span></div>' +
      '<button class="n-sort" id="nSort" type="button" title="Sort">☰</button>';
    main.insertBefore(shuf, title);
    var nl = document.createElement("div");
    nl.id = "nList";
    main.insertBefore(nl, document.getElementById("songs"));

    // cover + collapse button inside the player
    var inner = document.querySelector("#player .player-inner");
    var cover = document.createElement("div");
    cover.id = "npCover";
    cover.textContent = "♪";
    inner.insertBefore(cover, inner.firstChild);
    var col = document.createElement("button");
    col.id = "nCollapse"; col.type = "button"; col.title = "Close"; col.textContent = "⌄";
    document.getElementById("player").appendChild(col);

    // menu switch
    var mm = document.getElementById("mobileMenu");
    if (mm) {
      var b = document.createElement("button");
      b.id = "mLook"; b.type = "button";
      b.onclick = function () { mm.classList.remove("open"); setLook(!look); };
      var after = document.getElementById("mThemePick");
      mm.insertBefore(b, after ? after.nextSibling : null);
      // keep the icon column aligned like the other items
      b.innerHTML = '<span class="ic">✨</span><span class="lb">New look: OFF</span>';
    }

    wire();
  }

  function wire() {
    $("nTiles").onclick = function (e) {
      var t = e.target.closest("[data-nt]");
      if (!t) return;
      var k = t.dataset.nt;
      if (k === "fav") go("♥ Favorites");
      else if (k === "recent") go("Recent");
      else if (k === "online") click("mWeb");
      else if (k === "pl") { plView = null; setTab("playlists"); }
      else if (k === "dev") click("mDev");
      else if (k === "up") click("upBtn");
    };

    $("nTabs").onclick = function (e) {
      var t = e.target.closest("[data-ntab]");
      if (!t) return;
      var k = t.dataset.ntab;
      if (k === "tracks") go("All Songs");
      else if (k === "playlists") { plView = null; setTab("playlists"); }
      else setTab(k);
    };

    $("nShufBtn").onclick = function () {
      var list = (typeof queue !== "undefined" && queue.length) ? queue : songs;
      if (!list.length) return;
      shuffle = true;
      try { $("shuffleBtn").classList.add("active"); localStorage.setItem("jmShuffle", "1"); } catch (e) {}
      play(list[Math.floor(Math.random() * list.length)]);
    };
    $("nSort").onclick = function () { click("mSort"); };

    $("nList").onclick = function (e) {
      var a = e.target.closest("[data-nar]");
      if (a) {
        var name = a.dataset.nar;
        folder = "All Songs"; plView = null; shown = PAGE;
        q = name === "Unknown" ? "" : name;
        try { $("search").value = q; if (q) $("searchWrap").classList.add("open"); } catch (er) {}
        setTab("tracks", true);
        refresh();
        return;
      }
      var f = e.target.closest("[data-nfo]");
      if (f) go(f.dataset.nfo);
    };

    var pl = $("player");
    pl.addEventListener("click", function (e) {
      if (look && !pl.classList.contains("expanded")) {
        if (e.target.closest(".np-row") || e.target.closest("#npCover")) setExpanded(true);
      }
    });
    $("nCollapse").onclick = function (e) { e.stopPropagation(); setExpanded(false); };
  }

  function setExpanded(on) {
    var pl = $("player");
    pl.classList.toggle("expanded", !!on);
    document.body.classList.toggle("n-exp", !!on);
  }

  function setLook(on) {
    look = !!on;
    document.body.classList.toggle("newlook", look);
    if (!look) { setExpanded(false); document.body.classList.remove("n-hide-songs", "n-tab-playlists", "n-pl-inside"); }
    try { localStorage.setItem("jmLook", look ? "1" : "0"); } catch (e) {}
    var b = document.getElementById("mLook");
    if (b) b.innerHTML = '<span class="ic">✨</span><span class="lb">New look: ' + (look ? "ON" : "OFF") + "</span>";
    try { refresh(); } catch (e) {}
  }

  /* ---------------- keep the new parts in step with the player ---------------- */
  function setCover(el, song) {
    if (!el || !song) return;
    var c = coverColors(song);
    el.style.setProperty("--g1", c[0]);
    el.style.setProperty("--g2", c[1]);
  }

  function update() {
    if (!look) return;
    var b = document.body;

    // which tab is showing, and what goes with it
    if (plView !== null && tab !== "playlists") tab = "playlists";
    b.classList.toggle("n-tab-playlists", tab === "playlists");
    b.classList.toggle("n-pl-inside", tab === "playlists" && plView !== null);
    var showSongs = tab === "tracks" || (tab === "playlists" && plView !== null);
    b.classList.toggle("n-hide-songs", !showSongs);
    if (tab === "playlists" && plView === null) $("playlistPanel").classList.add("open");
    var tb = document.querySelectorAll("#nTabs .n-tab");
    for (var i = 0; i < tb.length; i++) tb[i].classList.toggle("on", tb[i].dataset.ntab === tab);

    // count line
    var info = parseTitle($("songsTitle").textContent, typeof queue !== "undefined" ? queue.length : 0);
    $("nShufSub").textContent = info.n + " track" + (info.n === 1 ? "" : "s") + (info.note ? " · " + info.note : "");

    // cover tiles on every row
    var rows = document.querySelectorAll("#songs .song-row");
    for (var r = 0; r < rows.length; r++) {
      var id = rows[r].dataset.id;
      var s = songs.find(function (x) { return x.id === id; });
      setCover(rows[r].querySelector(".song-number"), s);
    }

    // the player cover
    var cv = $("npCover");
    if (now) { setCover(cv, now); cv.textContent = "♪"; }

    // artists / folders list
    var nl = $("nList");
    if (tab === "artists") {
      nl.classList.add("show");
      nl.innerHTML = groupArtists(songs).map(function (a) {
        var c = coverColors({ title: a.name, artist: "" });
        return '<button class="n-item" type="button" data-nar="' + esc2(a.name) + '"><span class="n-av" style="--g1:' + c[0] + ";--g2:" + c[1] + '">' +
          esc2(a.name.charAt(0).toUpperCase()) + '</span><span class="n-tx"><b>' + esc2(a.unknown ? "Unknown artist" : a.name) + "</b><span>" +
          a.count + " song" + (a.count === 1 ? "" : "s") + "</span></span></button>";
      }).join("") || '<div class="empty">No artists yet.</div>';
    } else if (tab === "folders") {
      nl.classList.add("show");
      nl.innerHTML = folderList(songs, fav, rec).map(function (f) {
        var c = coverColors({ title: f.name, artist: "" });
        return '<button class="n-item" type="button" data-nfo="' + esc2(f.name) + '"><span class="n-av" style="--g1:' + c[0] + ";--g2:" + c[1] + '">♫</span>' +
          '<span class="n-tx"><b>' + esc2(f.name) + "</b><span>" + f.count + " song" + (f.count === 1 ? "" : "s") + "</span></span></button>";
      }).join("");
    } else {
      nl.classList.remove("show");
      nl.innerHTML = "";
    }
  }

  var _refresh = window.refresh;
  window.refresh = function () {
    var out = _refresh.apply(this, arguments);
    try { update(); } catch (e) { fail("update", e); }
    return out;
  };

  if (typeof markActive === "function") {
    var _ma = window.markActive;
    window.markActive = function () {
      var r = _ma.apply(this, arguments);
      try { if (look) { setCover($("npCover"), now); } } catch (e) {}
      return r;
    };
  }

  /* ---------------- start ---------------- */
  try { mount(); } catch (e) { fail("start", e); return; }
  var saved = null;
  try { saved = localStorage.getItem("jmLook"); } catch (e) {}
  setLook(saved === "1");
  window.__jmSkin = "1";
  dlog("add-on v1 loaded (" + (look ? "new look ON" : "new look OFF") + ")");
  console.log("Jus Music new-look add-on ready");
})();
