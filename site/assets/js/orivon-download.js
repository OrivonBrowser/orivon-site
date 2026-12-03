/*!
 * orivon-download.js  -  shared OS-detecting download wiring for the Orivon sites.
 * Vanilla JS, no dependencies, ES2019, IIFE, safe with <script defer>. Include once per page.
 * Works with a baked fallback release (TAG below) immediately, then upgrades to the live GitHub release
 * (api.github.com, 4 s timeout, cached 15 min in sessionStorage). Without JS the page keeps
 * whatever static hrefs you wrote (hero -> #download, packages -> baked URLs, Store -> web link).
 * With LATEST set (the Web3 build) nothing comes from GitHub: every package downloads from the LATEST folder, and
 * the live release is the one that folder's start page lists, with the digests and CID of its ipfs.json (8 s timeout,
 * no request to api.github.com). Until then the page shows the baked release's version and sizes (no digest or CID)
 * and links to the folder's version-free names (Orivon-Setup-latest-x64.exe), so a page published once keeps offering
 * the newest release. A plain click on a package link downloads it in a hidden frame, so the visitor stays on the page.
 *
 * CONFIG (top of the IIFE)
 *   STORE      Microsoft Store identity. productId (the id from Partner Center) makes every Store link open
 *              Orivon's Store page; without it the package family name (pfn) and a Store search are used.
 *   WINGET_ID  the winget package id, MAC_CMD  the one-line macOS install command.
 *   LATEST     '' (GitHub), or the address of the folder that always holds the newest release, with a trailing
 *              slash. scripts/build.mjs --web3 sets it to latest.orivonstack.eth; keep it '' here.
 *
 * DATA-ATTRIBUTE API (all optional, any element, any number of each)
 *   [data-dl="auto"]     Hero button. Its href and action depend on the detected OS:
 *                          win     href = the Microsoft Store app link (ms-windows-store://pdp/...), text unchanged.
 *                                  With ?app= and a tagged installer in the release: href = that .exe, and a click
 *                                  downloads it and reveals [data-dl="hint"][data-for="win"] (the SmartScreen steps).
 *                          mac     a copy action: a click copies MAC_CMD (href stays #download as the fallback if
 *                                  copying is impossible). Label -> "Copy install command", then "Copied. Paste it
 *                                  in Terminal" for 4 s, and [data-dl="hint"][data-for="mac"] is revealed.
 *                          linux   href = the .deb.   mobile/unknown: href "#download", text unchanged.
 *                        Gets data-dl-platform and data-dl-mode (store | copy | file | page). The label is the
 *                        child [data-dl-label] (text only changes on mac); icons: child .ico-dl and .ico-copy.
 *   [data-dl="detail"]   Text: win "Free on the Microsoft Store · Windows 10 and 11"; mac the shortened command
 *                        "curl -fsSL …/install-macos.sh | bash" (class is-cmd, title = full command);
 *                        linux "v0.0.5 · Linux · .deb · 122 MB"; mobile: "A desktop browser for Linux,
 *                        Windows and macOS"; unknown: "For Linux, Windows and macOS".
 *   [data-dl="alt"]      Secondary choice. win: "winget or installer" -> #download; mac: "Prefer a .dmg?" ->
 *                        the .dmg for this Mac (Apple silicon or Intel); linux: "AppImage for any distro".
 *                        Otherwise hidden=true; when shown the hidden attribute is removed.
 *   [data-dl="hint"]     Hint under the hero button for the OS in its data-for (win | mac, default mac); hidden
 *                        until the hero was used on that OS (win: the tagged installer's download started; mac:
 *                        the command copied).
 *   [data-dl="note"]     First-run hint. win: "The installer isn't signed yet: More info → Run anyway."
 *                        mac: "First open: System Settings → Privacy & Security → Open Anyway."
 *                        else empty string.
 *   [data-dl-store]      Microsoft Store link. Static href = the web link (apps.microsoft.com); on Windows the
 *                        app link is set, so one click opens the Store page.
 *   [data-copy="<text>"] | [data-copy-from="<id>"]
 *                        Copy button (any element, one shared handler). Copies the text, or the text of the
 *                        element with that id. A child <span> shows "Copied" for 2 s (class is-copied); the
 *                        result is announced in #dl-live (a polite live region, created if missing).
 *   [data-dl-os="win|mac|linux"]  class "is-detected" on the match, removed from the others.
 *   [data-dl-asset="win-x64|mac-arm64|mac-x64|linux-deb|linux-appimage"]
 *                        href = download URL; class "is-detected" on the one equal to the detected platform.
 *   [data-dl-size="<key>"]  "122 MB".
 *   [data-dl-name="<key>"]  the file name, e.g. "Orivon-Setup-0.0.5-x64.exe".
 *   [data-dl-sha="<key>"]   first 8 hex + "…", title = full hex; with attribute data-full the full hex is the text.
 *                           Hidden if the live file has no known digest.
 *   [data-dl-version]       release tag, e.g. "v0.0.5"; "latest" while the Web3 build knows no version.
 *   [data-dl-date]          "6 Oct 2026" (en-GB).
 *   [data-dl-notes]         href = release page.
 *   [data-dl-source]        href = source tree at the release tag (the repository while no version is known).
 *   [data-dl-ipfs]          text "ipfs://bafybe…35tu", title "ipfs://<cid>"; on an <a> also href "ipfs://<cid>".
 *                           Hidden (hidden=true) when no CID is known.
 *   [data-dl-checksums]     a <dl> or its container: each <dt> hides with its <dd> when that value is hidden, and the
 *                           whole element when it shows none.
 *
 * APP LINK  (?app=<id>, needs orivon-flavours.js; without it, or for any value not on its allowlist, nothing below happens)
 *   An allowlisted id (see orivon-flavours.js) makes the page offer that app. Only the allowlisted name is shown,
 *   always through textContent; the raw query string is never written into the page or sent anywhere.
 *   [data-app-head]       block above the tabs, shown for a valid id.
 *   [data-app-name]       the app's name.   [data-app-community]  "A community build by Orivon, not the official <name>."
 *   [data-app-open-row]   "Open in Orivon" row, shown only when OPEN_IN_ORIVON is true:
 *     [data-app-open]       href = orivon:open?u=<address>&flavour=<id>;  [data-app-copy-address]  copies ipfs://<address>.
 *   [data-app-offer="win|mac|linux"]  block at the top of that OS panel. win and linux are shown only when the latest
 *                         release has the tagged package (Orivon-Setup-<ver>-x64.<id>.exe, Orivon-<ver>-x86_64.<id>.AppImage):
 *     [data-app-pkg]        href = the tagged package;  [data-app-size], [data-app-sha] (full hex, hidden without a digest)
 *     [data-app-opens]      "After installing, Orivon opens <name>."
 *   macOS always gets the id in the install command (#cmd-mac, the hero copy and its detail line).
 *   The hero offers the tagged .exe on Windows (instead of the Store) and the tagged AppImage on Linux when the
 *   release has them.
 *
 * OUTPUTS
 *   <html data-os="win|mac|linux|mobile|unknown" data-arch="arm64|x64|" data-platform="<asset key>|">
 *     (data-os / data-platform are set synchronously at load; Apple silicon vs Intel refined shortly after.)
 *   window.OrivonDownload = { os, platform, release, ready: Promise, app: the ?app= entry or null, buildRelease(list),
 *     buildLatest(html, manifest) }  (ready resolves after the live apply or after the live fetch failed and the
 *     fallback stays).
 *   document event "orivon:download-ready", detail {source: "fallback" | "api" | "latest"}, fired after every apply.
 *   Never throws or logs to the console: API down, storage blocked, clipboard denied, missing elements are all fine.
 */
(function () {
  'use strict';
  // Microsoft Store: setting productId (from Partner Center) switches every Store link to it.
  var STORE = { productId: '9MXV3FNMFBP4', pfn: 'OrivonBrowser.OrivonBrowser_vv109psb4rm8a', name: 'Orivon Browser' };
  var WINGET_ID = 'Orivon.Browser.Preview';
  var MAC_CMD = 'curl -fsSL https://raw.githubusercontent.com/OrivonBrowser/orivon-mvp/main/scripts/release/install-macos.sh | bash';
  var MAC_CMD_SHORT = 'curl -fsSL \u2026/install-macos.sh | bash';
  // The "Open in Orivon" link needs a released Orivon that handles orivon: links. Keep false until one is out.
  var OPEN_IN_ORIVON = false;
  // Where the packages download from: '' is the GitHub release; the Web3 build sets the latest.orivonstack.eth folder.
  var LATEST = '';
  var F = window.OrivonFlavours || null;
  var APP = null;
  try { APP = F ? F.parseApp(location.search) : null; } catch (e) { APP = null; }
  if (APP) { MAC_CMD = F.macCommand(MAC_CMD, APP); MAC_CMD_SHORT = F.macCommand(MAC_CMD_SHORT, APP); }
  var STORE_APP = 'ms-windows-store://pdp/?' + (STORE.productId ? 'ProductId=' + STORE.productId : 'PFN=' + STORE.pfn);
  var STORE_WEB = STORE.productId ? 'https://apps.microsoft.com/detail/' + STORE.productId
    : 'https://apps.microsoft.com/search?query=' + encodeURIComponent(STORE.name);
  var REPO = 'OrivonBrowser/orivon-mvp';
  var GH = 'https://github.com/' + REPO;
  var API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=10';
  // eth.limo may first have to resolve the IPNS name behind latest.orivonstack.eth, hence the longer wait there.
  var CACHE_KEY = 'orivon-dl-v1', CACHE_MS = 15 * 60 * 1000, TIMEOUT_MS = LATEST ? 8000 : 4000;
  var KEYS = ['win-x64', 'mac-arm64', 'mac-x64', 'linux-deb', 'linux-appimage'];
  var PATTERNS = {
    'win-x64': /^Orivon-Setup-.+-x64\.exe$/,
    'mac-arm64': /^Orivon-.+-arm64\.dmg$/,
    'mac-x64': /^Orivon-.+-x64\.dmg$/,
    'linux-deb': /^orivon_.+_amd64\.deb$/,
    'linux-appimage': /^Orivon-.+-x86_64\.AppImage$/
  };
  // release:begin (generated by scripts/sync-release.mjs, do not edit by hand)
  var TAG = 'v0.1.0';
  function baked(file, size, sha) {
    return { name: file, url: GH + '/releases/download/' + TAG + '/' + file, size: size, sha: sha };
  }
  var FALLBACK = {
    tag: TAG,
    published: '2026-11-05T12:42:52Z',
    url: GH + '/releases/tag/' + TAG,
    cid: 'bafybeidyxrss4ztdgfimz2egbcn4jevgeky3pl73kfhxrnz46exrmvafke',
    assets: {
      'win-x64': baked('Orivon-Setup-0.1.0-x64.exe', 138145295, '8d68a736a0ceec481f4948fb40261643cdda972c654a60587c7885459c78b219'),
      'mac-arm64': baked('Orivon-0.1.0-arm64.dmg', 166076050, '0d20dd04f8ba999099289737a57de296da893e342d8ebc0a2919ff0727c24b14'),
      'mac-x64': baked('Orivon-0.1.0-x64.dmg', 172971718, '1fc8535d985f82ed22d84cea6c9300fa6467367231bd0e7896895fc38c50868e'),
      'linux-deb': baked('orivon_0.1.0_amd64.deb', 127059532, 'e4266f65f53e7396bb81fa14da65b8a7e236a4920038d2fdbc8685e55b12d885'),
      'linux-appimage': baked('Orivon-0.1.0-x86_64.AppImage', 163819712, '2e63ca8a8bea7f81391324ad5fa3965316077637190aada6966b82809efe1924')
    },
    tagged: {}
  };
  // release:end

  // The latest folder holds the newest release's files twice: under their own names, and with `latest` in place of
  // the version (orivon-mvp scripts/hosting/pin-releases.sh): Orivon-Setup-latest-x64.exe, orivon_latest_amd64.deb. Until its
  // start page is read, the Web3 build shows the baked version and sizes at once, but downloads those names, which a
  // newer release keeps valid, and shows no digest or CID, which it would not.
  var BAKED = FALLBACK;
  function unversioned(name, tag) {
    var v = tag.replace(/^v/, ''), dash = '-' + v + '-';
    return name.indexOf(dash) >= 0 ? name.replace(dash, '-latest-') : name.replace('_' + v + '_', '_latest_');
  }
  function onLatest(a) { return { name: a.name, url: LATEST + unversioned(a.name, BAKED.tag), size: a.size, sha: '' }; }
  if (LATEST) {
    FALLBACK = { tag: BAKED.tag, published: BAKED.published, url: GH + '/releases/latest', cid: '', assets: {}, tagged: {} };
    KEYS.forEach(function (key) { FALLBACK.assets[key] = onLatest(BAKED.assets[key]); });
    Object.keys(BAKED.tagged).forEach(function (id) {
      FALLBACK.tagged[id] = {};
      Object.keys(BAKED.tagged[id]).forEach(function (key) { FALLBACK.tagged[id][key] = onLatest(BAKED.tagged[id][key]); });
    });
  }

  var doc = document, root = doc.documentElement, nav = navigator;

  // ---- detection -------------------------------------------------------------------------------
  function detect() {
    var ua = '', plat = '', touch = 0;
    try { ua = nav.userAgent || ''; } catch (e) {}
    try { plat = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || ''; } catch (e) {}
    try { touch = nav.maxTouchPoints || 0; } catch (e) {}
    var both = plat + ' ' + ua;
    if (/Android|iPhone|iPad|iPod/i.test(ua) || (/Mac/.test(plat) && touch > 1)) return { os: 'mobile', platform: '' };
    if (/Win/.test(both)) return { os: 'win', platform: 'win-x64' };
    if (/Mac/.test(both)) return { os: 'mac', platform: 'mac-arm64' };
    if (/Linux|X11|CrOS/.test(both)) return { os: 'linux', platform: 'linux-deb' };
    return { os: 'unknown', platform: '' };
  }
  var det = detect();
  var state = { os: det.os, platform: det.platform, release: FALLBACK, source: 'fallback' };
  var api = window.OrivonDownload = { os: det.os, platform: det.platform, release: FALLBACK, ready: null, app: APP, buildRelease: null, buildLatest: null };

  function archOf(p) {
    return p === 'mac-arm64' ? 'arm64' : (p === 'win-x64' || p === 'mac-x64' || p === 'linux-deb') ? 'x64' : '';
  }
  function setRoot() {
    try {
      root.dataset.os = state.os;
      root.dataset.arch = archOf(state.platform);
      root.dataset.platform = state.platform;
    } catch (e) {}
  }
  setRoot();

  // ---- release model from live API -------------------------------------------------------------
  function buildRelease(list) {
    if (!Array.isArray(list)) return null;
    var best = null, bestT = -1, i, r, t;
    for (i = 0; i < list.length; i++) {
      r = list[i];
      if (!r || r.draft || !Array.isArray(r.assets)) continue;
      var any = false;
      for (var j = 0; j < r.assets.length && !any; j++) {
        var n = r.assets[j] && r.assets[j].name;
        for (var k = 0; k < KEYS.length; k++) if (PATTERNS[KEYS[k]].test(n || '')) { any = true; break; }
      }
      if (!any) continue;
      t = Date.parse(r.published_at || r.created_at || '') || 0;
      if (t > bestT) { best = r; bestT = t; }
    }
    if (!best) return null;
    var assets = {};
    KEYS.forEach(function (key) {
      var found = null;
      for (var x = 0; x < best.assets.length; x++) {
        var a = best.assets[x];
        if (a && a.name && a.browser_download_url && PATTERNS[key].test(a.name)) { found = a; break; }
      }
      var b = FALLBACK.assets[key];
      if (!found) { assets[key] = b; return; }
      var sha = '';
      var m = /^sha256:([0-9a-f]{64})$/i.exec(found.digest || '');
      if (m) sha = m[1].toLowerCase(); else if (found.name === b.name) sha = b.sha;
      assets[key] = { name: found.name, url: found.browser_download_url, size: +found.size || 0, sha: sha };
    });
    var tagged = {};
    if (F) best.assets.forEach(function (a) {
      if (!a || !a.name || !a.browser_download_url) return;
      ['win-x64', 'linux-appimage'].forEach(function (key) {
        var id = F.taggedId(key, a.name);
        if (!id) return;
        var sha = '', m = /^sha256:([0-9a-f]{64})$/i.exec(a.digest || '');
        var plain = assets[key];
        if (m) sha = m[1].toLowerCase();
        else if (plain && plain.sha && plain.size === +a.size) sha = plain.sha;  // same bytes as the plain file
        (tagged[id] = tagged[id] || {})[key] = { name: a.name, url: a.browser_download_url, size: +a.size || 0, sha: sha };
      });
    });
    var cm = /ipfs:\/\/(baf[a-z2-7]+)/.exec(best.body || '');
    var cid = cm ? cm[1] : (best.tag_name === FALLBACK.tag ? FALLBACK.cid : '');
    return {
      tag: best.tag_name || FALLBACK.tag,
      published: best.published_at || best.created_at || FALLBACK.published,
      url: best.html_url || (GH + '/releases/tag/' + best.tag_name),
      cid: cid,
      assets: assets,
      tagged: tagged
    };
  }

  // ---- release model from the latest folder (the Web3 build) ----------------------------------
  // Its start page is written by orivon-mvp's release pinner (scripts/hosting/pin-releases.sh, start_page): <title>Orivon
  // <version></title>, then <a href="./<file>" download><file></a> <span><n> MB</span> for each file; sizes are the
  // whole MB that page shows. The digests and the CID come from the release's ipfs.json, which the pinner puts next
  // to it (manifest, optional: older folders have none), or from the baked release when it is the same file.
  var SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;
  function buildLatest(html, manifest) {
    if (typeof html !== 'string') return null;
    var title = /<title>Orivon ([0-9A-Za-z.+-]+)<\/title>/.exec(html);
    if (!title) return null;
    var tag = 'v' + title[1], same = tag === BAKED.tag;
    var files = [], re = /<a href="\.\/([^"]+)"[^>]*>[^<]*<\/a>(?:\s*<span>(\d+) MB<\/span>)?/g, m;
    while ((m = re.exec(html))) if (SAFE_NAME.test(m[1])) files.push({ name: m[1], size: m[2] ? +m[2] * 1e6 : 0 });
    var shas = {}, listed = manifest && Array.isArray(manifest.files) ? manifest.files : [];
    listed.forEach(function (e) {
      if (e && typeof e.name === 'string' && /^[0-9a-f]{64}$/.test(e.sha256 || '')) shas[e.name] = e.sha256;
    });
    // The CID counts only when the manifest is this release's: it names every file the start page lists.
    var cid = files.length && files.every(function (f) { return shas[f.name]; }) && /^baf[a-z2-7]+$/.test(manifest.cid || '')
      ? manifest.cid : same ? BAKED.cid : '';
    function record(f, b) {
      b = b && b.name === f.name ? b : null;
      return { name: f.name, url: LATEST + f.name, size: b ? b.size : f.size, sha: shas[f.name] || (b ? b.sha : '') };
    }
    var assets = {}, any = false;
    KEYS.forEach(function (key) {
      var f = null;
      for (var i = 0; i < files.length && !f; i++) if (PATTERNS[key].test(files[i].name)) f = files[i];
      if (f) any = true;
      assets[key] = f ? record(f, BAKED.assets[key]) : FALLBACK.assets[key];
    });
    if (!any) return null;
    var tagged = {};
    if (F) files.forEach(function (f) {
      ['win-x64', 'linux-appimage'].forEach(function (key) {
        var id = F.taggedId(key, f.name);
        if (id) (tagged[id] = tagged[id] || {})[key] = record(f, BAKED.tagged[id] && BAKED.tagged[id][key]);
      });
    });
    return {
      tag: tag,
      published: same ? BAKED.published : '',
      url: GH + '/releases/tag/' + tag,
      cid: cid,
      assets: assets,
      tagged: tagged
    };
  }

  api.buildRelease = buildRelease;
  api.buildLatest = buildLatest;

  // ---- DOM binding -----------------------------------------------------------------------------
  function all(sel, from) { try { return Array.prototype.slice.call((from || doc).querySelectorAll(sel)); } catch (e) { return []; } }
  function setText(el, t) { el.textContent = t; }
  function mb(bytes) { return bytes ? Math.round(bytes / 1e6) + ' MB' : ''; }
  var DATE_FMT = null;
  function fmtDate(iso) {
    try {
      DATE_FMT = DATE_FMT || new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      var d = new Date(iso);
      if (isNaN(d)) return '';
      return DATE_FMT.format(d).replace('Sept', 'Sep');
    } catch (e) { return ''; }
  }
  // The package the hero offers: the tagged one for the chosen app when the release has it.
  function heroPick(rel) {
    var p = state.platform, key = p === 'linux-deb' ? 'linux-appimage' : p;
    if (APP && (key === 'win-x64' || key === 'linux-appimage')) {
      var t = F.pickAsset(rel, key, APP.id);
      if (t && t.tagged) return { asset: t.asset, tagged: true, key: key };
    }
    return rel.assets[p] ? { asset: rel.assets[p], tagged: false, key: p } : null;
  }
  // Windows opens the Store, unless ?app= has a tagged installer: only that one opens the app.
  function heroMode(hp) {
    var os = state.os;
    return os === 'mac' ? 'copy' : os === 'win' && !(hp && hp.tagged) ? 'store' : hp ? 'file' : 'page';
  }
  function detailText(rel) {
    var os = state.os, hp = heroPick(rel);
    if (os === 'mobile') return 'A desktop browser for Linux, Windows and macOS';
    if (os === 'mac') return MAC_CMD_SHORT;
    if (heroMode(hp) === 'store') return 'Free on the Microsoft Store \u00b7 Windows 10 and 11';
    if (!hp) return 'For Linux, Windows and macOS';
    var label = { 'win-x64': 'Windows · .exe', 'mac-arm64': 'macOS · Apple silicon', 'mac-x64': 'macOS · Intel', 'linux-deb': 'Linux · .deb', 'linux-appimage': 'Linux · AppImage' }[hp.key];
    // Before the Web3 build has read the folder there is no version or size to name.
    return [rel.tag, label, mb(hp.asset.size), hp.tagged ? 'opens ' + APP.name : ''].filter(Boolean).join(' · ');
  }

  // ---- the ?app= block -------------------------------------------------------------------------
  function showHead() {
    var head = all('[data-app-head]')[0];
    if (!head) return;
    all('[data-app-name]').forEach(function (el) { setText(el, APP.name); });
    all('[data-app-community]').forEach(function (el) { setText(el, 'A community build by Orivon, not the official ' + APP.name + '.'); });
    all('[data-app-open-row]').forEach(function (el) { el.hidden = !OPEN_IN_ORIVON; });
    if (OPEN_IN_ORIVON) {
      all('[data-app-open]').forEach(function (el) {
        el.setAttribute('href', F.openLink(APP));
        var l = el.querySelector('[data-app-open-label]');
        if (l) setText(l, 'Open ' + APP.name + ' in Orivon');
      });
      all('[data-app-copy-address]').forEach(function (el) { el.setAttribute('data-copy', F.ipfsAddress(APP)); });
    }
    head.hidden = false;
    head.removeAttribute('hidden');
  }
  function applyOffers(rel) {
    var opens = 'After installing, Orivon opens ' + APP.name + '.';
    all('[data-app-offer]').forEach(function (box) {
      var os = box.getAttribute('data-app-offer'), t = null;
      if (os === 'mac') t = { asset: null };
      else t = F.pickAsset(rel, os === 'win' ? 'win-x64' : 'linux-appimage', APP.id);
      if (!t || (os !== 'mac' && !t.tagged)) { box.hidden = true; return; }
      all('[data-app-opens]', box).forEach(function (el) { setText(el, opens); });
      var a = t.asset;
      if (a) {
        all('[data-app-pkg]', box).forEach(function (el) { el.setAttribute('href', a.url); });
        all('[data-app-size]', box).forEach(function (el) { setText(el, mb(a.size)); });
        all('[data-app-sha-row]', box).forEach(function (row) {
          row.hidden = !a.sha;
          all('[data-app-sha]', row).forEach(function (el) { setText(el, a.sha); });
        });
      }
      box.hidden = false;
      box.removeAttribute('hidden');
    });
  }

  function apply(rel, source) {
    state.release = rel; state.source = source;
    api.os = state.os; api.platform = state.platform; api.release = rel;
    setRoot();
    var p = state.platform, os = state.os, hp = heroPick(rel);
    try {
      var mode = heroMode(hp);
      all('[data-dl="auto"]').forEach(function (el) {
        el.setAttribute('href', mode === 'store' ? STORE_APP : mode === 'file' ? hp.asset.url : '#download');
        el.setAttribute('data-dl-platform', p);
        el.setAttribute('data-dl-mode', mode);
        var label = el.querySelector('[data-dl-label]');
        if (label) setText(label, mode === 'copy' ? (heroCopied ? 'Copied. Paste it in Terminal' : 'Copy install command') : 'Download Orivon');
        var idl = el.querySelector('.ico-dl'), icp = el.querySelector('.ico-copy');
        if (idl) { if (mode === 'copy') idl.setAttribute('hidden', ''); else idl.removeAttribute('hidden'); }
        if (icp) { if (mode !== 'copy') icp.setAttribute('hidden', ''); else icp.removeAttribute('hidden'); }
      });
      all('[data-dl="hint"]').forEach(function (el) { el.hidden = !(heroHint && (el.getAttribute('data-for') || 'mac') === os); });
      all('[data-dl="detail"]').forEach(function (el) {
        setText(el, detailText(rel));
        el.classList.toggle('is-cmd', os === 'mac');
        if (os === 'mac') el.title = MAC_CMD; else el.removeAttribute('title');
      });
      var altKey = p === 'linux-deb' ? 'linux-appimage' : os === 'mac' ? p : '';
      var altText = { 'linux-appimage': 'AppImage for any distro', 'mac-x64': 'Prefer a .dmg?', 'mac-arm64': 'Prefer a .dmg?' }[altKey];
      all('[data-dl="alt"]').forEach(function (el) {
        if (os === 'win') {
          setText(el, 'winget or installer');
          el.setAttribute('href', '#download');
          el.removeAttribute('hidden');
          el.hidden = false;
        } else if (altKey && rel.assets[altKey]) {
          setText(el, altText);
          el.setAttribute('href', rel.assets[altKey].url);
          el.removeAttribute('hidden');
          el.hidden = false;
        } else { el.hidden = true; }
      });
      if (APP) {
        showHead();
        applyOffers(rel);
        all('#cmd-mac').forEach(function (el) { setText(el, MAC_CMD); });
      }
      all('#cmd-winget').forEach(function (el) { setText(el, 'winget install ' + WINGET_ID); });
      all('[data-dl-store]').forEach(function (el) { el.setAttribute('href', os === 'win' ? STORE_APP : STORE_WEB); });
      var note = os === 'win' ? "The installer isn't signed yet: More info \u2192 Run anyway."
        : os === 'mac' ? 'First open: System Settings → Privacy & Security → Open Anyway.' : '';
      all('[data-dl="note"]').forEach(function (el) { setText(el, note); });
      all('[data-dl-os]').forEach(function (el) {
        el.classList.toggle('is-detected', el.getAttribute('data-dl-os') === os);
      });
      all('[data-dl-asset]').forEach(function (el) {
        var k = el.getAttribute('data-dl-asset'), x = rel.assets[k];
        if (x) el.setAttribute('href', x.url);
        el.classList.toggle('is-detected', !!p && k === p);
      });
      all('[data-dl-size]').forEach(function (el) {
        var x = rel.assets[el.getAttribute('data-dl-size')];
        if (x) setText(el, mb(x.size));
      });
      all('[data-dl-name]').forEach(function (el) {
        var x = rel.assets[el.getAttribute('data-dl-name')];
        if (x) setText(el, x.name);
      });
      all('[data-dl-sha]').forEach(function (el) {
        var x = rel.assets[el.getAttribute('data-dl-sha')];
        if (!x) return;
        if (!x.sha) { el.hidden = true; return; }  // live file differs from the baked one and has no digest
        el.hidden = false; el.removeAttribute('hidden');
        setText(el, el.hasAttribute('data-full') ? x.sha : x.sha.slice(0, 8) + '…');
        el.title = x.sha;
      });
      all('[data-dl-version]').forEach(function (el) { setText(el, rel.tag || 'latest'); });
      all('[data-dl-date]').forEach(function (el) { var d = fmtDate(rel.published); if (d) setText(el, d); });
      all('[data-dl-notes]').forEach(function (el) { el.setAttribute('href', rel.url); });
      all('[data-dl-source]').forEach(function (el) { el.setAttribute('href', rel.tag ? GH + '/tree/' + rel.tag : GH); });
      all('[data-dl-ipfs]').forEach(function (el) {
        if (!rel.cid) { el.hidden = true; return; }
        el.hidden = false; el.removeAttribute('hidden');
        setText(el, 'ipfs://' + rel.cid.slice(0, 6) + '…' + rel.cid.slice(-4));
        el.title = 'ipfs://' + rel.cid;
        if (el.tagName === 'A') el.setAttribute('href', 'ipfs://' + rel.cid);
      });
      all('[data-dl-checksums]').forEach(function (box) {
        var shown = 0;
        all('dd', box).forEach(function (dd) {
          var v = dd.querySelector('[data-dl-ipfs]') || dd, off = !!v.hidden, dt = dd.previousElementSibling;
          dd.hidden = off;
          if (dt && dt.tagName === 'DT') dt.hidden = off;
          if (!off) shown++;
        });
        box.hidden = !shown;
      });
    } catch (e) {}
    try {
      doc.dispatchEvent(new CustomEvent('orivon:download-ready', { detail: { source: source } }));
    } catch (e) {}
  }

  // ---- copy to clipboard -----------------------------------------------------------------------
  var heroCopied = false, heroHint = false, heroTimer = 0;
  function announce(msg) {
    try {
      var live = doc.getElementById('dl-live');
      if (!live) {
        live = doc.createElement('p');
        live.id = 'dl-live'; live.className = 'sr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
        doc.body.appendChild(live);
      }
      live.textContent = '';
      setTimeout(function () { live.textContent = msg; }, 30);
    } catch (e) {}
  }
  function legacyCopy(text) {
    var prev = doc.activeElement, ok = false, t = null;
    try {
      t = doc.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.setAttribute('aria-hidden', 'true');
      t.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;';
      doc.body.appendChild(t);
      t.focus(); t.select(); t.setSelectionRange(0, text.length);
      ok = !!doc.execCommand('copy');
    } catch (e) { ok = false; }
    try { if (t && t.parentNode) t.parentNode.removeChild(t); } catch (e) {}
    try { if (prev && prev.focus) prev.focus(); } catch (e) {}
    return ok;
  }
  function copyText(text) {
    try {
      if (nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        return nav.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) {}
    return Promise.resolve(legacyCopy(text));
  }
  function selectNode(el) {
    try {
      var r = doc.createRange(); r.selectNodeContents(el);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    } catch (e) {}
  }
  function onCopyButton(btn) {
    var text = btn.getAttribute('data-copy'), src = null;
    if (text == null) {
      src = doc.getElementById(btn.getAttribute('data-copy-from') || '');
      text = src ? src.textContent.trim() : '';
    }
    if (!text) return;
    var label = btn.querySelector('span') || btn;
    if (!btn.hasAttribute('data-label')) btn.setAttribute('data-label', label.textContent);
    copyText(text).then(function (ok) {
      clearTimeout(btn._t);
      if (ok) { btn.classList.add('is-copied'); label.textContent = 'Copied'; announce('Copied to the clipboard'); }
      else { if (src) selectNode(src); label.textContent = 'Press Ctrl+C'; announce('Copying failed. The text is selected: press Ctrl+C or Command C.'); }
      btn._t = setTimeout(function () {
        btn.classList.remove('is-copied'); label.textContent = btn.getAttribute('data-label');
      }, 2000);
    });
  }
  function onHeroDownload() {
    heroHint = true;
    announce('Downloading the installer. Open it when it has finished. If Windows protected your PC appears, choose More info, then Run anyway.');
    apply(state.release, state.source);
  }
  function onHeroCopy(el) {
    copyText(MAC_CMD).then(function (ok) {
      if (!ok) { try { location.hash = '#download'; } catch (e) {} return; }
      heroCopied = true; heroHint = true;
      clearTimeout(heroTimer);
      announce('Install command copied. Open Terminal, paste it and press Return.');
      apply(state.release, state.source);
      heroTimer = setTimeout(function () { heroCopied = false; apply(state.release, state.source); }, 4000);
    });
  }
  // The Web3 build downloads a package in a hidden frame, so the visitor stays on the page: following the link would
  // take the tab to another site, and Orivon opens a .eth.limo address in a tab as its .eth name, where a package
  // does not download. A frame still loads through the gateway, in Orivon too.
  function downloadHere(url) {
    try {
      var f = doc.createElement('iframe');
      f.hidden = true; f.tabIndex = -1;
      f.setAttribute('aria-hidden', 'true');
      f.src = url;
      doc.body.appendChild(f);
      return true;
    } catch (e) { return false; }
  }
  doc.addEventListener('click', function (e) {
    try {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var hero = t.closest('[data-dl="auto"]');
      var plain = !(e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
      var link = LATEST && plain ? t.closest('a[href]') : null, href = link ? link.getAttribute('href') || '' : '';
      if (href.indexOf(LATEST) === 0 && href.length > LATEST.length && downloadHere(href)) {
        e.preventDefault();
        if (hero && state.os === 'win') onHeroDownload();
        return;
      }
      if (hero && (state.os === 'mac' || state.os === 'win')) {
        if (!plain) return;
        if (state.os === 'win') {
          // The link itself opens the Store or starts the download; a download adds the SmartScreen hint.
          if (hero.getAttribute('data-dl-mode') === 'file') onHeroDownload();
          return;
        }
        e.preventDefault();
        onHeroCopy(hero);
        return;
      }
      var btn = t.closest('[data-copy],[data-copy-from]');
      if (btn) { e.preventDefault(); onCopyButton(btn); }
    } catch (err) {}
  });

  // ---- live data -------------------------------------------------------------------------------
  function readCache() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.t < CACHE_MS && Array.isArray(c.data)) return c.data;
    } catch (e) {}
    return null;
  }
  function writeCache(data) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), data: data })); } catch (e) {}
  }
  // Resolves to the body read by read(res), or null on any failure or after TIMEOUT_MS.
  function get(url, opts, read) {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, TIMEOUT_MS);
    if (ctl) opts.signal = ctl.signal;
    return fetch(url, opts).then(function (res) {
      if (!res.ok) throw new Error('http');
      return read(res);
    }).then(function (data) { clearTimeout(timer); return data; }, function () { clearTimeout(timer); return null; });
  }
  // The Web3 build reads the latest folder's start page and ipfs.json (the gateway's own cache applies); the Web2
  // build the API.
  function fetchLive() {
    if (LATEST) {
      return Promise.all([get(LATEST, {}, function (res) { return res.text(); }),
        get(LATEST + 'ipfs.json', {}, function (res) { return res.json(); })]);
    }
    var cached = readCache();
    if (cached) return Promise.resolve(cached);
    return get(API, { headers: { Accept: 'application/vnd.github+json' } }, function (res) { return res.json(); }).then(function (data) {
      if (Array.isArray(data)) writeCache(data);
      return data;
    });
  }

  var domReady = new Promise(function (resolve) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { resolve(); }, { once: true });
    else resolve();
  });

  // Apple silicon vs Intel (resolves quickly; the live apply waits for it so the 'api' event is final).
  var refine = Promise.resolve();
  try {
    if (state.os === 'mac' && nav.userAgentData && typeof nav.userAgentData.getHighEntropyValues === 'function') {
      refine = nav.userAgentData.getHighEntropyValues(['architecture']).then(function (v) {
        var arch = v && v.architecture;
        if (arch === 'x86') state.platform = 'mac-x64';
        else if (arch === 'arm') state.platform = 'mac-arm64';
      }).catch(function () {});
    }
  } catch (e) { refine = Promise.resolve(); }

  domReady.then(function () { apply(FALLBACK, 'fallback'); });
  var refined = Promise.all([domReady, refine]).then(function () {
    if (state.platform !== api.platform) apply(state.release, state.source);
  });

  api.ready = refined.then(fetchLive).then(function (data) {
    var rel = LATEST ? buildLatest(data[0], data[1]) : buildRelease(data);
    apply(rel || state.release, rel ? (LATEST ? 'latest' : 'api') : state.source);
    return api;
  }).catch(function () { return api; });
})();
