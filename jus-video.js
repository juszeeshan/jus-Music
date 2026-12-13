/*
 * JUS VIDEO  (jus-video.js, v1)  -  a simple VLC-style video player
 *
 *  - Plays videos from THIS DEVICE (pick one or many files) or from an ONLINE LINK
 *    (direct .mp4/.webm/.m3u8-free links, and Google Drive links shared with "anyone with the link").
 *  - Playlist, previous / next, skip 10 s, speed, volume, subtitles (.srt / .vtt),
 *    picture-in-picture, full screen, resume where you stopped.
 *  - Double-tap the left or right side of the video to skip 10 s. Tap once to show or hide the controls.
 *  - Keyboard: Space = play/pause, Left/Right = 5 s, Up/Down = volume, F = full screen, M = mute.
 *  - Pauses the music player while a video plays.
 *
 * Opens from the "Videos" tile of the New look, and from the menu item "Video player".
 * Load it after the other add-ons in index.html:  <script src="jus-video.js?v=1"></script>
 * It does not change how music plays.
 *
 * Note: YouTube, Netflix, Hotstar and similar sites do not allow their videos to play inside other pages.
 */
(function () {

  var TEST = typeof __JM_TEST__ !== "undefined";

  /* ============================================================
   * HELPERS (pure, easy to test)
   * ============================================================ */

  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + ("0" + m).slice(-2) : String(m)) + ":" + ("0" + s).slice(-2);
  }

  // SubRip (.srt) -> WebVTT, which the browser can show
  function srtToVtt(srt) {
    var t = String(srt || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (/^WEBVTT/.test(t)) return t;
    t = t.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    return "WEBVTT\n\n" + t.trim() + "\n";
  }

  function driveFileId(u) {
    var m = /\/file\/d\/([-\w]{15,})/.exec(u) || /[?&]id=([-\w]{15,})/.exec(u);
    return m ? m[1] : "";
  }

  var BLOCKED = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|facebook\.com|fb\.watch|instagram\.com|tiktok\.com|netflix\.com|hotstar\.com|primevideo\.com|jiocinema\.com|sonyliv\.com|zee5\.com|twitter\.com|x\.com|dailymotion\.com|twitch\.tv)$/i;

  // what kind of link is this?  { kind: direct | drive | blocked | insecure | bad, ... }
  function classifyLink(text, httpsPage) {
    var t = String(text || "").trim();
    if (!t) return { kind: "bad", msg: "Paste a link to a video file first." };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = "https://" + t;
    var u;
    try { u = new URL(t); } catch (e) { return { kind: "bad", msg: "That does not look like a web link." }; }
    if (!/^https?:$/.test(u.protocol)) return { kind: "bad", msg: "Only http and https links can be played." };
    var host = u.hostname.toLowerCase();
    if (BLOCKED.test(host)) {
      return { kind: "blocked", msg: "That site does not allow its videos to play inside other pages. Download the video and open it from your device, or use a direct .mp4 / .webm link." };
    }
    if (/(^|\.)(drive|docs)\.google\.com$/.test(host)) {
      var id = driveFileId(u.href);
      if (id) return { kind: "drive", id: id, url: u.href };
      return { kind: "bad", msg: "That Google Drive link does not point to one file." };
    }
    if (u.protocol === "http:" && httpsPage !== false) {
      return { kind: "insecure", msg: "This page is secure, so only https links can play. Try the https version of the link." };
    }
    return { kind: "direct", url: u.href };
  }

  function titleFromUrl(href) {
    try {
      var u = new URL(href);
      var seg = u.pathname.split("/").filter(Boolean).pop() || u.hostname;
      return decodeURIComponent(seg);
    } catch (e) { return String(href); }
  }

  function nextIndex(i, n, dir) {
    var j = i + dir;
    return (j < 0 || j >= n) ? -1 : j;
  }

  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function speedAfter(cur) {
    var i = SPEEDS.indexOf(cur);
    return SPEEDS[(i + 1) % SPEEDS.length];
  }

  function errorMessage(code, isLink) {
    if (code === 2) return "Network problem. Check your connection" + (isLink ? " and that the link is public." : ".");
    if (code === 3) return "The video could not be decoded. The file may be damaged or use a format this browser cannot play.";
    if (code === 4) return "This browser cannot play this file. MP4 (H.264 + AAC) and WebM work best." + (isLink ? " Also check that the link is public." : "");
    return "";
  }

  if (TEST) {
    globalThis.__jv = { fmtTime: fmtTime, srtToVtt: srtToVtt, driveFileId: driveFileId, classifyLink: classifyLink,
      titleFromUrl: titleFromUrl, nextIndex: nextIndex, speedAfter: speedAfter, errorMessage: errorMessage };
    return;
  }

  /* ============================================================
   * THE PLAYER
   * ============================================================ */

  var items = [];            // { name, size, src, kind: "file"|"link", key, blob: true|false, sub }
  var cur = -1;
  var dlgEl = null, vid = null, wrap = null;
  var idleTimer = 0, lastSave = 0, wake = null, tapAt = 0, tapSide = 0, tapTimer = 0;

  function $v(id) { return document.getElementById(id); }
  function dlog(m) { try { if (typeof dbg === "function") dbg("video: " + m); } catch (e) {} }

  var CSS = [
    "dialog.vid-dlg{border:0;padding:0;margin:0;width:100vw;height:100vh;height:100dvh;max-width:100vw;max-height:100vh;max-height:100dvh;background:#000;color:#fff;overflow:hidden}",
    "dialog.vid-dlg::backdrop{background:#000}",
    ".vid-dlg .hide{display:none!important}",
    ".vid-wrap{position:relative;width:100%;height:100%;background:#000;user-select:none;-webkit-user-select:none;touch-action:manipulation}",
    ".vid-wrap video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}",
    ".vid-wrap video::cue{font-size:1.15em;background:rgba(0,0,0,.65)}",
    ".vid-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:8px;padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) 18px max(10px,env(safe-area-inset-left));background:linear-gradient(180deg,rgba(0,0,0,.75),transparent);z-index:3;transition:opacity .2s}",
    ".vid-top .vt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px;font-weight:600}",
    ".vid-ctl{position:absolute;left:0;right:0;bottom:0;padding:26px max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:linear-gradient(0deg,rgba(0,0,0,.85),transparent);z-index:3;transition:opacity .2s}",
    ".vid-wrap.idle .vid-top,.vid-wrap.idle .vid-ctl{opacity:0;pointer-events:none}",
    ".vrow{display:flex;align-items:center;gap:10px}",
    ".vrow span{font-size:12px;min-width:38px;text-align:center;color:#ddd}",
    ".vmain{justify-content:center;gap:14px;margin:6px 0 2px}",
    ".vmore{justify-content:space-between;gap:6px}",
    ".vid-dlg button{font:inherit;cursor:pointer}",
    ".vb{width:46px;height:46px;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:20px;display:flex;align-items:center;justify-content:center;padding:0;line-height:1}",
    ".vb small{font-size:9px;margin-left:1px}",
    ".vb.vplay{width:58px;height:58px;font-size:24px;background:var(--accent,#9b5cff);color:var(--on-acc,#fff)}",
    ".vp{height:36px;min-width:40px;border:0;border-radius:18px;background:rgba(255,255,255,.12);color:#fff;font-size:14px;padding:0 10px}",
    ".vp.on{background:var(--accent,#9b5cff);color:var(--on-acc,#fff)}",
    ".vid-dlg input[type=range]{-webkit-appearance:none;appearance:none;height:5px;border-radius:3px;background:rgba(255,255,255,.28);outline:none;flex:1;min-width:0;margin:0}",
    ".vid-dlg input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;border-radius:50%;background:#fff}",
    ".vid-dlg input[type=range]::-moz-range-thumb{width:15px;height:15px;border:0;border-radius:50%;background:#fff}",
    "#vidVol{flex:0 1 90px}",
    ".vbig{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:76px;height:76px;border:0;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font-size:32px;z-index:2}",
    ".vmsg{position:absolute;left:12px;right:12px;top:30%;text-align:center;font-size:14px;line-height:1.4;color:#fff;background:rgba(0,0,0,.7);border-radius:12px;padding:10px 14px;z-index:4}",
    ".vmsg:empty{display:none}",
    ".vpanel{position:absolute;left:0;right:0;bottom:0;max-height:75%;overflow:auto;background:#111;color:#fff;border-radius:20px 20px 0 0;padding:14px 14px max(16px,env(safe-area-inset-bottom));z-index:6;display:flex;flex-direction:column;gap:10px;max-width:560px;margin:0 auto}",
    ".vpanel b{font-size:16px}",
    ".vlink{display:flex;gap:8px}",
    ".vlink input{flex:1;min-width:0;height:44px;border-radius:12px;border:1px solid #333;background:#000;color:#fff;padding:0 12px;font-size:14px}",
    ".vitem{display:flex;align-items:center;gap:10px;padding:8px;border-radius:12px;background:rgba(255,255,255,.06);text-align:left;border:0;color:#fff;width:100%}",
    ".vitem.on{background:rgba(var(--acc,155,92,255),.3)}",
    ".vitem .t{flex:1;min-width:0;display:flex;flex-direction:column}",
    ".vitem .t b{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".vitem .t span{font-size:12px;color:#aaa}",
    ".vitem .x{flex:0 0 36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#fff}",
    "@media (orientation:landscape) and (max-height:520px){.vmain{margin:0}.vb{width:40px;height:40px}.vb.vplay{width:50px;height:50px}.vid-ctl{padding-top:14px}.vmsg{top:18%}}"
  ].join("\n");

  var HTML =
    '<div class="vid-wrap" id="vidWrap">' +
      '<video id="vidEl" playsinline preload="metadata"></video>' +
      '<div class="vid-top"><button id="vidClose" class="vb" type="button" title="Close">✕</button>' +
        '<div id="vidTitle" class="vt">Video player</div>' +
        '<button id="vidAdd" class="vb" type="button" title="Add videos">＋</button></div>' +
      '<div id="vidMsg" class="vmsg"></div>' +
      '<button id="vidBig" class="vbig" type="button" title="Play">▶</button>' +
      '<div class="vid-ctl" id="vidCtl">' +
        '<div class="vrow"><span id="vidCur">0:00</span><input id="vidSeek" type="range" min="0" max="1000" value="0"><span id="vidDur">0:00</span></div>' +
        '<div class="vrow vmain">' +
          '<button id="vidPrev" class="vb" type="button" title="Previous">⏮</button>' +
          '<button id="vidBack" class="vb" type="button" title="Back 10 s">⟲<small>10</small></button>' +
          '<button id="vidPlay" class="vb vplay" type="button" title="Play / pause">▶</button>' +
          '<button id="vidFwd" class="vb" type="button" title="Forward 10 s">⟳<small>10</small></button>' +
          '<button id="vidNext" class="vb" type="button" title="Next">⏭</button></div>' +
        '<div class="vrow vmore">' +
          '<button id="vidSpeed" class="vp" type="button" title="Speed">1×</button>' +
          '<button id="vidSub" class="vp" type="button" title="Subtitles">CC</button>' +
          '<button id="vidList" class="vp" type="button" title="Playlist">☰</button>' +
          '<button id="vidMute" class="vp" type="button" title="Mute">🔊</button>' +
          '<input id="vidVol" type="range" min="0" max="100" value="100">' +
          '<button id="vidPip" class="vp" type="button" title="Picture in picture">⧉</button>' +
          '<button id="vidFs" class="vp" type="button" title="Full screen">⛶</button></div>' +
      '</div>' +
      '<div id="vidAddPanel" class="vpanel hide"><b>Add a video</b>' +
        '<button id="vidFromDev" class="pbtn" type="button">📁 From this device</button>' +
        '<div class="vlink"><input id="vidLink" type="url" placeholder="Paste a video link (https://… .mp4, or a Google Drive link)">' +
          '<button id="vidLinkGo" class="pbtn" type="button">Play</button></div>' +
        '<button id="vidAddSub" class="pbtn alt" type="button">💬 Add subtitles (.srt / .vtt)</button>' +
        '<div class="small-note">YouTube, Netflix, Hotstar and similar sites do not allow their videos to play in other pages. ' +
          'Use a direct .mp4 / .webm link, or a Google Drive link shared with “anyone with the link”.</div>' +
        '<button id="vidAddClose" class="pbtn alt" type="button">Close</button></div>' +
      '<div id="vidPl" class="vpanel hide"><b>Playlist</b><div id="vidPlList"></div>' +
        '<button id="vidPlClear" class="pbtn alt" type="button">Clear playlist</button>' +
        '<button id="vidPlClose" class="pbtn alt" type="button">Close</button></div>' +
      '<input id="vidFile" type="file" accept="video/*,.mkv,.mp4,.webm,.mov,.m4v,.3gp,.avi" multiple hidden>' +
      '<input id="vidSubFile" type="file" accept=".srt,.vtt,text/vtt" hidden>' +
    '</div>';

  /* ---------------- small helpers ---------------- */
  function msg(t, ms) {
    var m = $v("vidMsg");
    if (!m) return;
    m.textContent = t || "";
    if (t && ms) setTimeout(function () { if ($v("vidMsg") && $v("vidMsg").textContent === t) $v("vidMsg").textContent = ""; }, ms);
  }
  function save(key, val) { try { localStorage.setItem(key, String(val)); } catch (e) {} }
  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function clearKey(key) { try { localStorage.removeItem(key); } catch (e) {} }

  function pauseMusic() {
    try {
      if (typeof au !== "undefined" && au && !au.paused) {
        var pb = document.getElementById("playBtn");
        if (pb) pb.click(); else au.pause();
      }
    } catch (e) {}
  }

  function showCtl() {
    wrap.classList.remove("idle");
    clearTimeout(idleTimer);
    if (!vid.paused && $v("vidPl").classList.contains("hide") && $v("vidAddPanel").classList.contains("hide")) {
      idleTimer = setTimeout(function () { wrap.classList.add("idle"); }, 3200);
    }
  }

  function requestWake() {
    try {
      if (navigator.wakeLock && !wake) {
        navigator.wakeLock.request("screen").then(function (w) { wake = w; w.addEventListener("release", function () { wake = null; }); }).catch(function () {});
      }
    } catch (e) {}
  }
  function releaseWake() { try { if (wake) { wake.release(); wake = null; } } catch (e) {} }

  /* ---------------- playlist ---------------- */
  function fileKind(f) { return "file:" + f.name + "|" + f.size; }

  function renderList() {
    var L = $v("vidPlList");
    if (!L) return;
    L.innerHTML = items.length ? items.map(function (it, i) {
      return '<div class="vitem' + (i === cur ? " on" : "") + '" data-vi="' + i + '"><div class="t"><b>' + (i + 1) + ". " + esc(it.name) + "</b><span>" +
        (it.kind === "file" ? "On this device" : "Online") + (it.size ? " · " + Math.round(it.size / 1048576) + " MB" : "") +
        '</span></div><button class="x" type="button" data-vx="' + i + '" title="Remove">✕</button></div>';
    }).join("") : '<div class="small-note">Nothing here yet. Use ＋ to add videos.</div>';
    $v("vidPrev").disabled = cur <= 0;
    $v("vidNext").disabled = cur < 0 || cur >= items.length - 1;
  }

  function addFiles(fileList) {
    var n = 0, wasEmpty = cur < 0;
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      if (!f) continue;
      items.push({ name: f.name, size: f.size, src: URL.createObjectURL(f), kind: "file", key: fileKind(f), blob: true, sub: null });
      n++;
    }
    if (!n) return 0;
    renderList();
    $v("vidAddPanel").classList.add("hide");
    if (wasEmpty) playAt(items.length - n); else msg(n + " video" + (n === 1 ? "" : "s") + " added to the playlist", 2500);
    return n;
  }

  function addLink(text) {
    var c = classifyLink(text, location.protocol === "https:");
    if (c.kind === "bad" || c.kind === "blocked" || c.kind === "insecure") { msg(c.msg, 9000); return false; }
    var it;
    if (c.kind === "drive") {
      if (typeof DRIVE_KEY === "undefined" || !DRIVE_KEY) { msg("Google Drive links need the Drive key that the music player uses. It was not found.", 8000); return false; }
      it = { name: "Google Drive video", size: 0, src: "https://www.googleapis.com/drive/v3/files/" + c.id + "?alt=media&key=" + DRIVE_KEY, kind: "link", key: "drive:" + c.id, blob: false, sub: null };
    } else {
      it = { name: titleFromUrl(c.url), size: 0, src: c.url, kind: "link", key: "url:" + c.url, blob: false, sub: null };
    }
    items.push(it);
    renderList();
    $v("vidAddPanel").classList.add("hide");
    $v("vidLink").value = "";
    playAt(items.length - 1);
    return true;
  }

  function removeAt(i) {
    var it = items[i];
    if (!it) return;
    if (it.blob) { try { URL.revokeObjectURL(it.src); } catch (e) {} }
    if (it.sub) { try { URL.revokeObjectURL(it.sub); } catch (e) {} }
    items.splice(i, 1);
    if (i === cur) {
      if (items.length) playAt(Math.min(i, items.length - 1));
      else { cur = -1; vid.pause(); vid.removeAttribute("src"); $v("vidTitle").textContent = "Video player"; renderList(); showAdd(); }
    } else {
      if (i < cur) cur--;
      renderList();
    }
  }

  function clearAll() {
    while (items.length) removeAt(items.length - 1);
  }

  function playAt(i) {
    var it = items[i];
    if (!it) return;
    cur = i;
    msg("");
    // drop the previous subtitle track
    var old = vid.querySelectorAll ? vid.querySelectorAll("track") : [];
    for (var k = 0; k < old.length; k++) { try { vid.removeChild(old[k]); } catch (e) {} }
    vid.src = it.src;
    try { vid.load(); } catch (e) {}
    $v("vidTitle").textContent = it.name;
    if (it.sub) attachSub(it.sub, "Subtitles");
    renderList();
    pauseMusic();
    var p = vid.play();
    if (p && p.catch) p.catch(function () { /* the browser wants a tap first: the big play button is shown */ });
    showCtl();
  }

  /* ---------------- subtitles ---------------- */
  function attachSub(url, label) {
    var tr = document.createElement("track");
    tr.kind = "subtitles"; tr.label = label || "Subtitles"; tr.srclang = "en"; tr.src = url; tr.default = true;
    vid.appendChild(tr);
    try { tr.addEventListener("load", function () { tr.track.mode = "showing"; }); } catch (e) {}
    try { if (vid.textTracks && vid.textTracks[0]) vid.textTracks[0].mode = "showing"; } catch (e) {}
    $v("vidSub").classList.add("on");
  }

  function readText(file, cb) {
    if (file.text) { file.text().then(cb).catch(function () { cb(null); }); return; }
    try {
      var r = new FileReader();
      r.onload = function () { cb(String(r.result)); };
      r.onerror = function () { cb(null); };
      r.readAsText(file);
    } catch (e) { cb(null); }
  }

  function addSubFile(file) {
    if (!file) return;
    if (cur < 0) { msg("Start a video first, then add subtitles.", 4000); return; }
    readText(file, function (text) {
      if (text == null) { msg("Could not read that subtitle file.", 4000); return; }
      var vtt = /\.vtt$/i.test(file.name) ? text : srtToVtt(text);
      var url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
      var it = items[cur];
      if (it.sub) { try { URL.revokeObjectURL(it.sub); } catch (e) {} }
      it.sub = url;
      var old = vid.querySelectorAll ? vid.querySelectorAll("track") : [];
      for (var k = 0; k < old.length; k++) { try { vid.removeChild(old[k]); } catch (e) {} }
      attachSub(url, file.name);
      $v("vidAddPanel").classList.add("hide");
      msg("Subtitles added: " + file.name, 2500);
    });
  }

  /* ---------------- controls ---------------- */
  function togglePlay() {
    if (cur < 0) { showAdd(); return; }
    if (vid.paused) {
      pauseMusic();
      var p = vid.play();
      if (p && p.catch) p.catch(function () {});
    } else vid.pause();
  }
  function skip(sec) {
    if (cur < 0) return;
    var d = vid.duration;
    var t = (vid.currentTime || 0) + sec;
    vid.currentTime = Math.max(0, isFinite(d) ? Math.min(d, t) : t);
    showCtl();
  }
  function step(dir) {
    var j = nextIndex(cur, items.length, dir);
    if (j >= 0) playAt(j);
  }
  function setVolume(v) {
    v = Math.max(0, Math.min(1, v));
    vid.volume = v;
    vid.muted = v === 0;
    $v("vidVol").value = String(Math.round(v * 100));
    $v("vidMute").textContent = vid.muted ? "🔇" : "🔊";
  }
  function toggleMute() {
    vid.muted = !vid.muted;
    $v("vidMute").textContent = vid.muted ? "🔇" : "🔊";
  }
  function toggleFs() {
    try {
      var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      var req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
      if (req) {
        var r = req.call(wrap);
        var lock = function () { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(function () {}); } catch (e) {} };
        if (r && r.then) r.then(lock).catch(function () {}); else lock();
      }
    } catch (e) {}
  }
  function togglePip() {
    try {
      if (document.pictureInPictureElement) document.exitPictureInPicture();
      else if (vid.requestPictureInPicture) vid.requestPictureInPicture().catch(function () { msg("Picture in picture is not available for this video.", 3000); });
    } catch (e) {}
  }
  function showAdd() {
    $v("vidPl").classList.add("hide");
    $v("vidAddPanel").classList.remove("hide");
    wrap.classList.remove("idle");
  }
  function showList() {
    renderList();
    $v("vidAddPanel").classList.add("hide");
    $v("vidPl").classList.remove("hide");
    wrap.classList.remove("idle");
  }

  function paintSeek(frac) {
    var s = $v("vidSeek");
    var pct = Math.max(0, Math.min(100, frac * 100));
    s.style.background = "linear-gradient(to right,var(--accent,#9b5cff) " + pct + "%,rgba(255,255,255,.28) " + pct + "%)";
  }

  /* ---------------- wiring ---------------- */
  function wire() {
    vid.addEventListener("loadedmetadata", function () {
      $v("vidDur").textContent = fmtTime(vid.duration);
      var it = items[cur];
      if (it) {
        var saved = Number(load("jmVid:" + it.key));
        if (saved > 5 && isFinite(vid.duration) && saved < vid.duration - 10) {
          vid.currentTime = saved;
          msg("Resumed at " + fmtTime(saved), 2500);
        }
      }
    });
    vid.addEventListener("timeupdate", function () {
      var d = vid.duration;
      $v("vidCur").textContent = fmtTime(vid.currentTime);
      if (isFinite(d) && d > 0) {
        var f = vid.currentTime / d;
        $v("vidSeek").value = String(Math.round(f * 1000));
        paintSeek(f);
      }
      var now = Date.now(), it = items[cur];
      if (it && now - lastSave > 5000 && vid.currentTime > 5) { lastSave = now; save("jmVid:" + it.key, vid.currentTime); }
    });
    vid.addEventListener("play", function () {
      $v("vidPlay").textContent = "⏸"; $v("vidBig").classList.add("hide"); requestWake(); showCtl();
    });
    vid.addEventListener("pause", function () {
      $v("vidPlay").textContent = "▶"; $v("vidBig").classList.remove("hide"); releaseWake(); showCtl();
      var it = items[cur];
      if (it && vid.currentTime > 5) save("jmVid:" + it.key, vid.currentTime);
    });
    vid.addEventListener("ended", function () {
      var it = items[cur];
      if (it) clearKey("jmVid:" + it.key);
      var j = nextIndex(cur, items.length, 1);
      if (j >= 0) playAt(j); else { $v("vidBig").classList.remove("hide"); $v("vidPlay").textContent = "▶"; }
    });
    vid.addEventListener("error", function () {
      var code = vid.error && vid.error.code, it = items[cur];
      var t = errorMessage(code, it && it.kind === "link");
      if (t) msg(t, 12000);
      dlog("error " + code);
    });
    vid.addEventListener("ratechange", function () { $v("vidSpeed").textContent = (vid.playbackRate) + "×"; });

    $v("vidSeek").addEventListener("input", function () {
      var d = vid.duration;
      if (isFinite(d)) { vid.currentTime = (Number($v("vidSeek").value) / 1000) * d; paintSeek(Number($v("vidSeek").value) / 1000); }
      showCtl();
    });
    $v("vidPlay").onclick = function (e) { e.stopPropagation(); togglePlay(); };
    $v("vidBig").onclick = function (e) { e.stopPropagation(); togglePlay(); };
    $v("vidBack").onclick = function (e) { e.stopPropagation(); skip(-10); };
    $v("vidFwd").onclick = function (e) { e.stopPropagation(); skip(10); };
    $v("vidPrev").onclick = function (e) { e.stopPropagation(); step(-1); };
    $v("vidNext").onclick = function (e) { e.stopPropagation(); step(1); };
    $v("vidSpeed").onclick = function (e) { e.stopPropagation(); vid.playbackRate = speedAfter(vid.playbackRate); showCtl(); };
    $v("vidMute").onclick = function (e) { e.stopPropagation(); toggleMute(); };
    $v("vidVol").addEventListener("input", function () { setVolume(Number($v("vidVol").value) / 100); });
    $v("vidFs").onclick = function (e) { e.stopPropagation(); toggleFs(); };
    $v("vidPip").onclick = function (e) { e.stopPropagation(); togglePip(); };
    $v("vidList").onclick = function (e) { e.stopPropagation(); showList(); };
    $v("vidAdd").onclick = function (e) { e.stopPropagation(); showAdd(); };
    $v("vidSub").onclick = function (e) {
      e.stopPropagation();
      var tr = vid.textTracks && vid.textTracks[0];
      if (tr) { tr.mode = tr.mode === "showing" ? "hidden" : "showing"; $v("vidSub").classList.toggle("on", tr.mode === "showing"); }
      else $v("vidSubFile").click();
    };
    $v("vidClose").onclick = function (e) { e.stopPropagation(); dlgEl.close(); };
    $v("vidAddClose").onclick = function () { $v("vidAddPanel").classList.add("hide"); };
    $v("vidPlClose").onclick = function () { $v("vidPl").classList.add("hide"); };
    $v("vidPlClear").onclick = function () { clearAll(); };
    $v("vidFromDev").onclick = function () { $v("vidFile").click(); };
    $v("vidAddSub").onclick = function () { $v("vidSubFile").click(); };
    $v("vidFile").addEventListener("change", function () {
      var fl = $v("vidFile").files;
      if (fl && fl.length) addFiles(fl);
      try { $v("vidFile").value = ""; } catch (e) {}
    });
    $v("vidSubFile").addEventListener("change", function () {
      var fl = $v("vidSubFile").files;
      if (fl && fl.length) addSubFile(fl[0]);
      try { $v("vidSubFile").value = ""; } catch (e) {}
    });
    $v("vidLinkGo").onclick = function () { addLink($v("vidLink").value); };
    $v("vidLink").addEventListener("keydown", function (e) { if (e.key === "Enter") addLink($v("vidLink").value); });
    $v("vidPlList").onclick = function (e) {
      var x = e.target.closest ? e.target.closest("[data-vx]") : null;
      if (x) { removeAt(Number(x.dataset.vx)); return; }
      var row = e.target.closest ? e.target.closest("[data-vi]") : null;
      if (row) { playAt(Number(row.dataset.vi)); $v("vidPl").classList.add("hide"); }
    };

    // tap the picture: once = show / hide the controls, twice on a side = skip 10 s
    vid.addEventListener("click", function (e) {
      var now = Date.now(), rect = vid.getBoundingClientRect ? vid.getBoundingClientRect() : { left: 0, width: 1 };
      var x = (e.clientX - rect.left) / (rect.width || 1);
      var side = x < 0.33 ? -1 : x > 0.66 ? 1 : 0;
      if (side !== 0 && now - tapAt < 320 && side === tapSide) {
        clearTimeout(tapTimer); tapAt = 0;
        skip(side * 10);
        msg(side < 0 ? "⟲ 10 s" : "10 s ⟳", 700);
        return;
      }
      tapAt = now; tapSide = side;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(function () {
        if (!$v("vidPl").classList.contains("hide") || !$v("vidAddPanel").classList.contains("hide")) {
          $v("vidPl").classList.add("hide"); $v("vidAddPanel").classList.add("hide"); return;
        }
        if (side === 0) togglePlay();
        else if (wrap.classList.contains("idle")) showCtl(); else wrap.classList.add("idle");
      }, 260);
    });
    wrap.addEventListener("mousemove", function () { showCtl(); });
    wrap.addEventListener("touchstart", function () { showCtl(); }, { passive: true });

    dlgEl.addEventListener("keydown", function (e) {
      if (e.target && /^(INPUT)$/.test(e.target.tagName) && e.target.type !== "range") return;
      var k = e.key;
      if (k === " " || k === "k") { e.preventDefault(); togglePlay(); }
      else if (k === "ArrowRight") { e.preventDefault(); skip(5); }
      else if (k === "ArrowLeft") { e.preventDefault(); skip(-5); }
      else if (k === "ArrowUp") { e.preventDefault(); setVolume(vid.volume + 0.05); }
      else if (k === "ArrowDown") { e.preventDefault(); setVolume(vid.volume - 0.05); }
      else if (k === "f" || k === "F") toggleFs();
      else if (k === "m" || k === "M") toggleMute();
      else if (k === "n" || k === "N") step(1);
      else if (k === "p" || k === "P") step(-1);
      showCtl();
    });
    dlgEl.addEventListener("close", function () {
      try { vid.pause(); } catch (e) {}
      releaseWake();
      try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
      document.body.classList.remove("jv-open");
    });

    if (!(document.pictureInPictureEnabled && vid.requestPictureInPicture)) $v("vidPip").classList.add("hide");
  }

  function build() {
    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    dlgEl = document.createElement("dialog");
    dlgEl.id = "vidDlg"; dlgEl.className = "vid-dlg";
    dlgEl.innerHTML = HTML;
    document.body.appendChild(dlgEl);
    vid = $v("vidEl"); wrap = $v("vidWrap");
    wire();
    renderList();
    paintSeek(0);
  }

  function open() {
    if (!dlgEl) build();
    if (!dlgEl.open) dlgEl.showModal();
    document.body.classList.add("jv-open");
    if (cur < 0) showAdd(); else showCtl();
  }

  function openFiles(files) { open(); addFiles(files); }
  function openLink(url) { open(); addLink(url); }

  /* ---------------- menu item ---------------- */
  function mountMenu() {
    var mm = document.getElementById("mobileMenu");
    if (!mm || document.getElementById("mVideo")) return;
    var b = document.createElement("button");
    b.id = "mVideo"; b.type = "button"; b.innerHTML = "🎬 &nbsp; Video player";
    b.onclick = function () { mm.classList.remove("open"); open(); };
    var after = document.getElementById("mDev");
    mm.insertBefore(b, after ? after.nextSibling : null);
  }

  window.__jmVideo = { open: open, openFiles: openFiles, openLink: openLink, version: "1" };
  try { mountMenu(); } catch (e) { dlog("menu: " + (e && e.message || e)); }
  dlog("add-on v1 loaded");
  console.log("Jus Video ready");
})();
