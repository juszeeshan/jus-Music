/*
 * JUS MUSIC - LOOK SWITCH: "New" and "Classic"   (jus-skin.js, v2.5)
 *
 * NEW  = the glass design: a glowing card with quick tiles (Favorites, Recent, Online, Videos),
 *        "All Songs" and "Playlists" pills, glass song rows, a pill-shaped player that opens
 *        into a full-screen player.
 * CLASSIC = the design you had before. Nothing is removed.
 *
 * Switch in the menu:  ⋮ > Appearance > Look.
 * To force Classic for one visit (if anything ever looks wrong) open the page with  ?look=classic
 * Colours come from ⋮ > Theme (7 colour sets) and work with both looks.
 * It does not change how music plays. Load it LAST in index.html.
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

  // "Songs · 74 · playing from Qawwali (20)"  ->  { n: 74, note: "playing from Qawwali (20)" }
  function parseTitle(text, fallbackN) {
    var m = /·\s*(\d+)\s*(?:·\s*(.*))?$/.exec(String(text || ""));
    if (m) return { n: Number(m[1]), note: (m[2] || "").trim() };
    return { n: fallbackN, note: "" };
  }

  // the line above the list:  "Songs • 74",  or the playlist name
  function headParts(text, fallbackN) {
    var t = String(text || "");
    var info = parseTitle(t, fallbackN);
    if (/^Songs\b/.test(t) || /·\s*\d+/.test(t)) return { label: "Songs", n: String(info.n), note: info.note };
    var pl = /^Playlist\s*·\s*(.+)$/.exec(t);
    return { label: pl ? pl[1] : t.replace(/·/g, "•"), n: String(fallbackN), note: "" };
  }

  // "Title — Artist"  ->  { title, sub }
  function splitNowPlaying(text) {
    var t = String(text || "").trim();
    if (!t || /^nothing playing$/i.test(t)) return { title: "Nothing playing", sub: "Tap to play" };
    var i = t.lastIndexOf(" — ");
    if (i < 0) return { title: t, sub: "" };
    return { title: t.slice(0, i), sub: t.slice(i + 3) };
  }

  function wantedLook(stored, search) {
    if (/(?:^|[?&])look=classic(?:&|$)/.test(String(search || ""))) return "classic";
    if (stored === "classic" || stored === "0") return "classic";
    return "new";                                   // new by default
  }

  if (TEST) {
    globalThis.__jk = { parseTitle: parseTitle, headParts: headParts, splitNowPlaying: splitNowPlaying, wantedLook: wantedLook };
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

  var look = "classic";

  /* ---------------- styles ---------------- */
  var CSS = [
    ":root{--acc:155,92,255}",
    /* the extra parts are hidden in the classic look */
    "#nTiles,#nHero .n-div,#nHead,#nNpChev,#npCover,#nNpText{display:none}",
    "#nHero{display:contents}",
    /* ---------- header ---------- */
    "body.newlook header{background:linear-gradient(180deg,rgba(var(--acc),.12),transparent 95%),var(--bg);border-bottom:0;padding:6px max(14px,env(safe-area-inset-right)) 2px max(14px,env(safe-area-inset-left));backdrop-filter:none;-webkit-backdrop-filter:none}",
    "body.newlook .brand-title{font-size:20px}",
    "body.newlook .header-btn{background:transparent;border:0;width:36px;height:36px}",
    "body.newlook .header-icon{font-size:20px}",
    /* ---------- glowing card with tiles + pills ---------- */
    "body.newlook #nHero{position:sticky;top:var(--n-hdr,0px);z-index:55;display:block;margin:2px 0 10px;padding:8px;border-radius:20px;border:1.5px solid rgba(var(--acc),.6);background:linear-gradient(160deg,rgba(var(--acc),.15),rgba(var(--acc),.03) 60%,transparent),var(--surface);box-shadow:0 0 0 1px rgba(var(--acc),.1),0 0 16px rgba(var(--acc),.22),inset 0 0 14px rgba(var(--acc),.06)}",
    "body.newlook #nTiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}",
    ".n-tile{height:62px;border-radius:15px;border:1px solid rgba(var(--acc),.16);background:linear-gradient(160deg,rgba(var(--acc),.10),rgba(var(--acc),.03));color:var(--text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:11.5px;cursor:pointer;min-width:0;padding:0 2px}",
    ".n-tile:active{transform:scale(.96)}",
    ".n-ic{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--g1),var(--g2));box-shadow:0 3px 10px rgba(0,0,0,.3)}",
    ".n-ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
    ".n-ic svg.f{fill:#fff;stroke:none}",
    "body.newlook #nHero .n-div{display:block;height:1px;margin:7px 2px;background:linear-gradient(90deg,transparent,rgba(var(--acc),.45),transparent)}",
    "body.newlook #nHero .library-bar{margin:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:center;position:relative}",
    "body.newlook #nHero .library-select{height:36px;border-radius:999px;font-size:14px;min-width:0;text-align:center;padding:0 10px;border:1.5px solid rgba(var(--acc),.7);background:rgba(var(--acc),.10);color:var(--text)}",
    "body.newlook #nHero .playlist-open-btn{height:36px;border-radius:999px;font-size:14px;margin:0;padding:0 10px;background:rgba(var(--acc),.05);border:1px solid var(--border);color:var(--text);white-space:nowrap}",
    "body.newlook #nHero .playlist-open-btn::after{content:' ▾'}",
    "body.newlook #onlineBtn{display:none!important}",
    "body.newlook #nHero .library-menu{top:44px;z-index:70}",
    /* ---------- the line above the songs ---------- */
    "body.newlook #nHead{display:flex;align-items:center;justify-content:space-between;margin:0 2px 5px}",
    "#nHeadT{font-size:17px;font-weight:700;color:var(--text-soft)}",
    "#nHeadT b{color:var(--text);font-weight:700}",
    "#nHeadT small{display:block;font-size:10.5px;font-weight:400;color:var(--text-soft);margin-top:1px}",
    ".n-sort{width:34px;height:34px;border:0;background:transparent;color:var(--accent);cursor:pointer;display:flex;align-items:center;justify-content:center}",
    ".n-sort svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}",
    "body.newlook #songsTitle{display:none!important}",
    /* ---------- song rows: glass cards ---------- */
    "body.newlook #songs{gap:6px}",
    "body.newlook .song-row{border-radius:16px;min-height:56px;padding:5px 8px 5px 8px;border:1px solid rgba(var(--acc),.18);background:linear-gradient(150deg,rgba(var(--acc),.08),rgba(var(--acc),.015) 55%,transparent),var(--surface);box-shadow:none}",
    "body.newlook .song-number{width:26px;font-size:16px;font-weight:500;color:rgba(var(--acc),.95)}",
    "body.newlook .song-name{font-size:14.5px;font-weight:500}",
    "body.newlook .song-meta{font-size:11.5px}",
    "body.newlook .song-row.active{border-color:rgba(var(--acc),.75);background:linear-gradient(150deg,rgba(var(--acc),.22),rgba(var(--acc),.05)),var(--surface);box-shadow:0 0 12px rgba(var(--acc),.26),inset 3px 0 0 var(--accent)}",
    "body.newlook .favorite-btn{color:rgba(var(--acc),1)}",
    /* ---------- player: pill + seek bar + controls ---------- */
    "body.newlook{--player-height:156px!important}",
    "body.newlook #player{background:var(--bg);border-top:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;padding:4px max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}",
    "body.newlook #player .np-row{display:flex;align-items:center;gap:6px;margin:0 0 2px;padding:4px 4px 4px 2px;border-radius:26px;border:1.5px solid rgba(var(--acc),.65);background:linear-gradient(135deg,rgba(var(--acc),.2),rgba(var(--acc),.05)),var(--surface);box-shadow:0 0 12px rgba(var(--acc),.26),inset 0 0 10px rgba(var(--acc),.06);cursor:pointer}",
    "body.newlook #nNpChev{display:flex;flex:0 0 24px;width:24px;height:30px;border:0;background:transparent;color:var(--text);font-size:19px;line-height:1;align-items:center;justify-content:center;cursor:pointer;padding:0}",
    "body.newlook #npCover{display:flex;flex:0 0 36px;width:36px;height:36px;border-radius:11px;align-items:center;justify-content:center;font-size:19px;color:var(--accent);background:linear-gradient(150deg,rgba(var(--acc),.3),rgba(0,0,0,.5)),var(--surface-2);border:1px solid rgba(var(--acc),.3)}",
    "body.newlook #nNpText{display:block;flex:1;min-width:0}",
    "#nNpT{font-size:13.5px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    "#nNpS{font-size:11px;color:var(--text-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:0}",
    "body.newlook #player #nowPlaying{display:none}",
    "body.newlook #player #npFav,body.newlook #player #npMore{color:var(--accent)}",
    "body.newlook #player:not(.expanded) .progress-row{margin:0;font-size:11px;gap:8px}",
    /* smaller round buttons in the docked player (the full-screen player keeps the big ones) */
    "body.newlook #player:not(.expanded) .controls{gap:8px;justify-content:center;margin-top:0}",
    "body.newlook #player:not(.expanded) .controls .control-btn{flex:0 0 38px!important;width:38px!important;max-width:38px!important;height:38px!important}",
    "body.newlook #player:not(.expanded) .controls .control-btn.main{flex:0 0 46px!important;width:46px!important;max-width:46px!important;height:46px!important}",
    "body.newlook #player:not(.expanded) #status{margin-top:0;font-size:10.5px;line-height:1.2}",
    /* ---------- full-screen player ---------- */
    "body.n-exp{overflow:hidden}",
    "body.newlook #player.expanded{inset:0;z-index:95;padding:max(18px,env(safe-area-inset-top)) 22px max(22px,env(safe-area-inset-bottom));background:radial-gradient(120% 60% at 50% 0%,rgba(var(--acc),.3),var(--bg) 70%);overflow:auto}",
    "body.newlook #player.expanded .player-inner{max-width:520px;min-height:100%;display:flex;flex-direction:column;justify-content:center;gap:14px}",
    "body.newlook #player.expanded .np-row{display:grid;grid-template-columns:44px 1fr 44px 44px;grid-template-areas:'chev . fav more' 'cover cover cover cover' 'text text text text';border:0;background:none;box-shadow:none;padding:0;row-gap:18px;cursor:default}",
    "body.newlook #player.expanded #nNpChev{grid-area:chev;transform:rotate(180deg);flex:none;width:44px;height:44px;font-size:22px}",
    "body.newlook #player.expanded #npFav{grid-area:fav}",
    "body.newlook #player.expanded #npMore{grid-area:more}",
    "body.newlook #player.expanded #npCover{grid-area:cover;justify-self:center;width:min(70vw,300px);height:min(70vw,300px);flex:none;border-radius:30px;font-size:96px}",
    "body.newlook #player.expanded #nNpText{grid-area:text;text-align:center}",
    "body.newlook #player.expanded #nNpT{white-space:normal;font-size:22px}",
    "body.newlook #player.expanded #nNpS{font-size:14px}",
    "body.newlook #player.expanded #status{text-align:center}",
    /* online search replaces the song area */
    "body.net-mode #nHero,body.net-mode #nHead{display:none!important}",
    /* ---------- the Black theme: completely black, thin outlines, like Classic ---------- */
    "body.newlook.th-black header{background:#000}",
    "body.newlook.th-black #nHero{background:#000;border-color:#3a3a3a;box-shadow:none}",
    "body.newlook.th-black .n-tile{background:#000;border-color:#2a2a2a}",
    "body.newlook.th-black #nHero .n-div{background:linear-gradient(90deg,transparent,#2e2e2e,transparent)}",
    "body.newlook.th-black #nHero .library-select{background:#000;border-color:#d9d9d9}",
    "body.newlook.th-black #nHero .playlist-open-btn{background:#000;border-color:#2a2a2a}",
    "body.newlook.th-black .song-row{background:#000;border-color:#262626}",
    "body.newlook.th-black .song-number{color:#cfcfcf}",
    "body.newlook.th-black .song-row.active{background:#0b0b0b;border-color:#fff;box-shadow:none}",
    "body.newlook.th-black .favorite-btn{color:#fff}",
    "body.newlook.th-black #player{background:#000}",
    "body.newlook.th-black #player .np-row{background:#000;border-color:#3a3a3a;box-shadow:none}",
    "body.newlook.th-black #npCover{background:#0a0a0a;border-color:#2a2a2a;color:#fff}",
    "body.newlook.th-black #player #npFav,body.newlook.th-black #player #npMore{color:#fff}",
    "body.newlook.th-black #player.expanded{background:#000}",
    /* wide screens (laptop): full width, tiles spread out with space between them */
    "@media (min-width:900px){",
    "body.newlook{--player-height:150px!important}",
    "body.newlook #nTiles{display:flex;justify-content:space-between;gap:12px;padding:0 4%}",
    ".n-tile{flex:0 0 140px;height:64px}",
    "body.newlook #nHero .library-bar{grid-template-columns:repeat(2,minmax(0,320px));justify-content:space-between;padding:0 4%}",
    "body.newlook #player:not(.expanded) .player-inner{max-width:760px;margin:0 auto}",
    "}",
    /* phone turned sideways */
    "@media (orientation:landscape) and (max-height:520px){",
    "body.newlook{--player-height:112px!important}",
    "body.newlook #nHero{position:static}",
    "body.newlook #nHero{padding:6px;margin-bottom:8px}",
    ".n-tile{height:50px;font-size:11px;gap:2px}",
    ".n-ic{width:26px;height:26px}.n-ic svg{width:15px;height:15px}",
    "body.newlook #nHero .n-div{margin:5px 2px}",
    "body.newlook #nHero .library-select,body.newlook #nHero .playlist-open-btn{height:32px;font-size:13px}",
    "body.newlook .song-row{min-height:50px;padding:4px 8px}",
    "body.newlook #player .np-row{margin:0;padding:2px 4px 2px 2px}",
    "body.newlook #npCover{flex:0 0 32px;width:32px;height:32px;font-size:17px;border-radius:9px}",
    "body.newlook #nNpT{font-size:13px}",
    "body.newlook #player:not(.expanded) .controls .control-btn{flex-basis:34px!important;width:34px!important;max-width:34px!important;height:34px!important}",
    "body.newlook #player:not(.expanded) .controls .control-btn.main{flex-basis:42px!important;width:42px!important;max-width:42px!important;height:42px!important}",
    "}"
  ].join("\n");

  /* ---------------- icons ---------------- */
  var ICONS = {
    fav: '<svg class="f" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.7-9.3A5.6 5.6 0 0 1 12 6.3a5.6 5.6 0 0 1 9.7 5.4C19.5 16.4 12 21 12 21z"/></svg>',
    recent: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    online: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M4.5 7.5h15M4.5 16.5h15"/></svg>',
    video: '<svg class="f" viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v2.2l4.2-2.4A.8.8 0 0 1 21.4 7v10a.8.8 0 0 1-1.2.7L16 15.3v2.2A2.5 2.5 0 0 1 13.5 20h-7A2.5 2.5 0 0 1 4 17.5z"/></svg>',
    sort: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h16"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="8" cy="12" r="0.01"/></svg>'
  };
  var TILES = [
    ["fav", "Favorites", "#ff5f8d", "#ff3d6e"],
    ["recent", "Recent", "#ffa24d", "#ff7a1a"],
    ["online", "Online", "#3b9bff", "#1a6fe0"],
    ["video", "Videos", "#a97bff", "#7c3aed"]
  ];

  // the frozen card sits just under the header: measure the header
  function setHdr() {
    try {
      var h = document.querySelector("header");
      var pos = h ? getComputedStyle(h).position : "";
      var px = (h && (pos === "sticky" || pos === "fixed")) ? Math.round(h.getBoundingClientRect().height) : 0;
      document.documentElement.style.setProperty("--n-hdr", px + "px");
    } catch (e) {}
  }

  function click(id) { var e = document.getElementById(id); if (e) e.click(); }

  // open a list (Favorites, Recent ...) the same way the folder menu does
  function go(folderName) {
    folder = folderName; plView = null; shown = PAGE; q = "";
    try { $("search").value = ""; } catch (e) {}
    try { $("playlistPanel").classList.remove("open"); $("libraryMenu").classList.remove("open"); } catch (e) {}
    refresh();
  }

  /* ---------------- building the extra parts ---------------- */
  function mount() {
    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);

    var main = document.querySelector("main");
    var bar = document.querySelector(".library-bar");
    var title = document.getElementById("songsTitle");

    // the glowing card: tiles, a divider, then the existing "All Songs" and "Playlists" buttons
    var hero = document.createElement("div");
    hero.id = "nHero";
    var tiles = document.createElement("div");
    tiles.id = "nTiles";
    tiles.innerHTML = TILES.map(function (t) {
      return '<button class="n-tile" type="button" data-nt="' + t[0] + '"><span class="n-ic" style="--g1:' + t[2] + ";--g2:" + t[3] + '">' +
        ICONS[t[0]] + "</span>" + esc2(t[1]) + "</button>";
    }).join("");
    var div = document.createElement("div");
    div.className = "n-div";
    main.insertBefore(hero, bar);
    hero.appendChild(tiles);
    hero.appendChild(div);
    hero.appendChild(bar);                       // moves the existing bar into the card

    // "Songs • 74" with the sort button
    var head = document.createElement("div");
    head.id = "nHead";
    head.innerHTML = '<div id="nHeadT"></div><button class="n-sort" id="nSort" type="button" title="Sort">' + ICONS.sort + "</button>";
    main.insertBefore(head, title);

    // the pill in the player: chevron, cover, title + artist
    var row = document.querySelector("#player .np-row");
    if (row) {
      var chev = document.createElement("button");
      chev.id = "nNpChev"; chev.type = "button"; chev.title = "Open player"; chev.textContent = "⌃";
      var cover = document.createElement("div");
      cover.id = "npCover"; cover.textContent = "♫";
      var tx = document.createElement("div");
      tx.id = "nNpText";
      tx.innerHTML = '<div id="nNpT">Nothing playing</div><div id="nNpS">Tap to play</div>';
      row.insertBefore(tx, row.firstChild);
      row.insertBefore(cover, tx);
      row.insertBefore(chev, cover);
    }

    // menu switch
    var mm = document.getElementById("mobileMenu");
    if (mm) {
      var b = document.createElement("button");
      b.id = "mLook"; b.type = "button";
      b.onclick = function () { mm.classList.remove("open"); setLook(look === "new" ? "classic" : "new"); };
      var after = document.getElementById("mThemePick");
      mm.insertBefore(b, after ? after.nextSibling : null);
    }

    wire();
    setHdr();
    if (typeof window.addEventListener === "function") {
      window.addEventListener("resize", setHdr);
      window.addEventListener("orientationchange", function () { setTimeout(setHdr, 250); });
    }
  }

  function wire() {
    $("nTiles").onclick = function (e) {
      var t = e.target.closest("[data-nt]");
      if (!t) return;
      var k = t.dataset.nt;
      if (k === "fav") go("♥ Favorites");
      else if (k === "recent") go("Recent");
      else if (k === "online") click("mWeb");
      else if (k === "video") {
        if (window.__jmVideo) window.__jmVideo.open();
        else alert("The video player file (jus-video.js) is not loaded yet. Add it to index.html.");
      }
    };
    $("nSort").onclick = function () { click("mSort"); };

    var row = document.querySelector("#player .np-row");
    if (row) {
      row.addEventListener("click", function (e) {
        if (look !== "new" || $("player").classList.contains("expanded")) return;
        if (e.target.closest("#npFav") || e.target.closest("#npMore")) return;
        setExpanded(true);
      });
      var chev = document.getElementById("nNpChev");
      chev.onclick = function (e) {
        e.stopPropagation();
        setExpanded(!$("player").classList.contains("expanded"));
      };
    }

    // keep the pill text in step with the player
    var np = $("nowPlaying");
    if (np && typeof MutationObserver !== "undefined") {
      try { new MutationObserver(syncNp).observe(np, { childList: true, characterData: true, subtree: true }); } catch (e) {}
    }
  }

  function setExpanded(on) {
    var pl = $("player");
    pl.classList.toggle("expanded", !!on);
    document.body.classList.toggle("n-exp", !!on);
    var chev = document.getElementById("nNpChev");
    if (chev) chev.title = on ? "Close player" : "Open player";
  }

  function setLook(l) {
    look = l === "classic" ? "classic" : "new";
    document.body.classList.toggle("newlook", look === "new");
    if (look !== "new") setExpanded(false);
    try { localStorage.setItem("jmLook", look); } catch (e) {}
    var b = document.getElementById("mLook");
    if (b) b.innerHTML = '<span class="ic">✨</span><span class="lb">Look: ' + (look === "new" ? "New" : "Classic") + "</span>";
    try { refresh(); } catch (e) {}
    syncNp();
    setHdr();
  }

  /* ---------------- keep the new parts in step ---------------- */
  function syncNp() {
    var t = document.getElementById("nNpT"), s = document.getElementById("nNpS");
    if (!t || !s) return;
    var p = splitNowPlaying($("nowPlaying").textContent);
    t.textContent = p.title;
    s.textContent = p.sub;
  }

  function update() {
    var h = document.getElementById("nHeadT");
    if (h) {
      var p = headParts($("songsTitle").textContent, typeof queue !== "undefined" ? queue.length : 0);
      h.innerHTML = esc2(p.label) + " • <b>" + esc2(p.n) + "</b>" + (p.note ? "<small>" + esc2(p.note) + "</small>" : "");
    }
    syncNp();
  }

  var _refresh = window.refresh;
  window.refresh = function () {
    var out = _refresh.apply(this, arguments);
    try { update(); } catch (e) { fail("update", e); }
    return out;
  };

  /* ---------------- start ---------------- */
  try { mount(); } catch (e) { fail("start", e); return; }
  var stored = null;
  try { stored = localStorage.getItem("jmLook"); } catch (e) {}
  var forced = /(?:^|[?&])look=classic(?:&|$)/.test(location.search || "");
  setLook(wantedLook(stored, location.search));
  if (forced) { try { localStorage.setItem("jmLook", stored || "new"); } catch (e) {} }   // a forced visit does not change the saved choice
  window.__jmSkin = "2.5";
  dlog("add-on v2.5 loaded (" + look + " look)");
  console.log("Jus Music look switch ready: " + look);
})();
