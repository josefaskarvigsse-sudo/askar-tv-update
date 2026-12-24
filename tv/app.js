function _typeof2(o) { "@babel/helpers - typeof"; return _typeof2 = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) { return typeof o; } : function (o) { return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o; }, _typeof2(o); }
function _typeof(o) {
  "@babel/helpers - typeof";

  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) {
    return typeof o;
  } : function (o) {
    return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
  }, _typeof(o);
}
/* Min IPTV 2 – LG webOS 3.5+. Kompileras till ES5 med babel. */
(function () {
  'use strict';

  if (!Element.prototype.matches) Element.prototype.matches = Element.prototype.webkitMatchesSelector;
  if (!Element.prototype.closest) Element.prototype.closest = function (sel) {
    var el = this;
    while (el && el.nodeType === 1) {
      if (el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  };
  var C = window.IPTV_CONFIG || {};
  /* Egen variant (t.ex. till en närstående): profiler, startsidans rader och reservservrar
     sparas i appen så att de finns kvar efter en vanlig uppdatering utan config. */
  (function () {
    var VK = ['variant', 'profiles', 'picks', 'backupServers', 'recentLive'];
    try {
      if (C.variant) {
        var o = {};
        VK.forEach(function (k) {
          if (C[k] !== undefined) o[k] = C[k];
        });
        localStorage.setItem('iptv_variant', JSON.stringify(o));
      } else {
        var v = JSON.parse(localStorage.getItem('iptv_variant') || 'null');
        if (v && v.variant) VK.forEach(function (k) {
          if (v[k] !== undefined) C[k] = v[k];
        });
      }
    } catch (e) {}
  })();
  var K = {
    LEFT: 37,
    UP: 38,
    RIGHT: 39,
    DOWN: 40,
    OK: 13,
    BACK: window.tizen ? 10009 : 461,
    ESC: 27,
    BS: 8,
    PLAY: 415,
    PAUSE: 19,
    STOP: 413,
    FF: 417,
    RW: 412,
    CHUP: window.tizen ? 427 : 33,
    CHDOWN: window.tizen ? 428 : 34,
    RED: 403,
    GREEN: 404,
    YELLOW: 405,
    BLUE: 406
  };
  var $ = function $(s, r) {
    return (r || document).querySelector(s);
  };
  var $$ = function $$(s, r) {
    return Array.prototype.slice.call((r || document).querySelectorAll(s));
  };
  var main = $('#main'),
    overlay = $('#overlay'),
    video = $('#video');
  var S = {
    section: null,
    live: {
      loaded: false,
      loading: false,
      all: [],
      folders: [],
      folderIdx: 0,
      groupIdx: -1,
      list: [],
      rendered: 0
    },
    movie: null,
    series: null,
    search: {
      q: '',
      res: null
    },
    groupFocus: {},
    overlayReturn: null,
    exitArmed: false,
    userInfo: null
  };

  /* ---------------- Lagring ---------------- */
  // Det som är personligt sparas per profil; resten (inloggning, listor, register) delas.
  var PER = {
    iptv_srecent: 1,
    iptv_epn: 1,
    iptv_rate: 1,
    iptv_history: 1,
    iptv_favs: 1,
    iptv_eps: 1,
    iptv_livehist: 1,
    iptv_lastch: 1,
    iptv_taste: 1,
    iptv_seen: 1,
    iptv_recs: 1
  };
  var PROFILES = Array.isArray(C.profiles) && C.profiles.length ? C.profiles : [{
    id: 'josef',
    name: 'Josef',
    color: '#f5b041'
  }, {
    id: 'liljan',
    name: 'Liljan',
    color: '#e86aa8'
  }];
  var profile = null;
  /* Barnprofil (kids: true i config.js): bara barnkategorier i Filmer och Serier. */
  var KIDS_RE = /kids|kid's|\bbarn|child|junior|cartoon|animation|animated|animerad|disney|pixar|dreamworks|family|famil|nickelodeon|\bnick\b|أطفال|اطفال|كرتون|رسوم|طفل/i;
  function kidsOn() {
    for (var i = 0; i < PROFILES.length; i++) if (PROFILES[i].id === profile) return !!PROFILES[i].kids;
    return false;
  }
  function pk(k) {
    return PER[k] && profile ? 'p_' + profile + '_' + k : k;
  }
  function lsGet(k, d) {
    try {
      var v = localStorage.getItem(pk(k));
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  }
  function lsSet(k, v) {
    try {
      var fk = pk(k),
        s = JSON.stringify(v);
      localStorage.setItem(fk, s);
      syncMark(fk);
      mirror(fk, s);
      return true;
    } catch (e) {
      return false;
    }
  }
  /* Synk TV ⇄ mobil via telefonservern: dessa nycklar följer med (alla profiler). */
  var SYNC_PER = {
      iptv_rate: 1,
      iptv_history: 1,
      iptv_favs: 1,
      iptv_eps: 1,
      iptv_taste: 1,
      iptv_seen: 1,
      iptv_livehist: 1
    },
    SYNC_GLOBAL = {
      iptv_creds: 1,
      iptv_tmdb: 1,
      iptv_os: 1,
      iptv_gtts_key: 1
    };
  function syncKey(fk) {
    if (SYNC_GLOBAL[fk]) return true;
    var m = /^p_[a-z]+_(iptv_\w+)$/.exec(fk);
    return !!(m && SYNC_PER[m[1]]);
  }
  function rawGet(k, d) {
    try {
      var v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  }
  // Android-appen: historik och avsnittspositioner speglas direkt till disk (webbmotorns lagring
  // hinner annars inte alltid sparas om appen stängs hårt direkt efter att man gått ur).
  var MIRROR = /^(p_[a-z]+_iptv_(history|eps)|iptv_(creds|tmdb|os|gtts_key))$/;
  function mirror(fk, s) {
    if (window.AndroidApp && window.AndroidApp.store && MIRROR.test(fk)) try {
      window.AndroidApp.store(fk, JSON.stringify({
        t: Date.now(),
        v: s
      }));
    } catch (e) {}
  }
  function mirrorRestore() {
    if (!(window.AndroidApp && window.AndroidApp.load)) return;
    var m = rawGet('iptv_sync_m', {}) || {};
    PROFILES.forEach(function (p) {
      ['iptv_history', 'iptv_eps'].forEach(function (k) {
        var fk = 'p_' + p.id + '_' + k,
          s = '';
        try {
          s = window.AndroidApp.load(fk);
        } catch (e) {}
        if (!s) return;
        var o = null;
        try {
          o = JSON.parse(s);
        } catch (e) {}
        if (!o || typeof o.v !== 'string') return;
        if (o.t > (m[fk] || 0) && localStorage.getItem(fk) !== o.v) {
          try {
            localStorage.setItem(fk, o.v);
            m[fk] = o.t;
          } catch (e) {}
        }
      });
    });
    // Inloggning och nycklar: tillbaka från disk om webbmotorns lagring tömts
    ['iptv_creds', 'iptv_tmdb', 'iptv_os', 'iptv_gtts_key'].forEach(function (fk) {
      var s = '';
      try {
        s = window.AndroidApp.load(fk);
      } catch (e) {}
      if (!s || localStorage.getItem(fk)) return;
      var o = null;
      try {
        o = JSON.parse(s);
      } catch (e) {}
      if (o && typeof o.v === 'string') try {
        localStorage.setItem(fk, o.v);
      } catch (e) {}
    });
    try {
      localStorage.setItem('iptv_sync_m', JSON.stringify(m));
    } catch (e) {}
  }
  function syncMark(fk) {
    if (!syncKey(fk)) return;
    var m = rawGet('iptv_sync_m', {}) || {};
    m[fk] = Date.now();
    try {
      localStorage.setItem('iptv_sync_m', JSON.stringify(m));
    } catch (e) {}
  }
  var CRED_KEY = 'iptv_creds',
    TMDB_KEY = 'iptv_tmdb',
    FAV_KEY = 'iptv_favs',
    HIST_KEY = 'iptv_history',
    LIVE_CACHE = 'iptv_live_cache';

  /* ---------------- Hjälpfunktioner ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[c];
    });
  }
  function getJSON(url) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = 180000;
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) {
          reject(new Error('Servern svarade ' + x.status));
          return;
        }
        var t = x.responseText;
        x = null;
        try {
          resolve(JSON.parse(t));
        } catch (e) {
          reject(new Error('Ogiltigt svar från servern'));
        }
      };
      x.onerror = function () {
        reject(new Error('Nätverksfel'));
      };
      x.ontimeout = function () {
        reject(new Error('Servern svarade inte i tid'));
      };
      x.send();
    });
  }
  // Läser en stor JSON-lista post för post, i korta arbetspass, så att TV:n varken fryser
  // eller behöver hålla hela listan som objekt i minnet. onItem får en post i taget.
  function scanArray(url, onItem, onProg, label) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest(),
        tStart = Date.now();
      x.open('GET', url, true);
      x.timeout = 300000;
      x.onerror = function () {
        reject(new Error('Nätverksfel'));
      };
      x.ontimeout = function () {
        reject(new Error('Servern svarade inte i tid'));
      };
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) {
          reject(new Error('Servern svarade ' + x.status));
          return;
        }
        var text = x.responseText,
          n = text.length,
          i = 0,
          depth = 0,
          start = 0,
          count = 0,
          tLoaded = Date.now();
        x = null;
        while (i < n && text.charCodeAt(i) <= 32) i++;
        if (text.charCodeAt(i) !== 91) {
          // inte en lista: tolka som helhet (små svar eller id-nycklade objekt)
          try {
            var o = JSON.parse(text);
            text = null;
            if (o && _typeof(o) === 'object') Object.keys(o).forEach(function (k) {
              if (o[k] && _typeof(o[k]) === 'object') {
                onItem(o[k]);
                count++;
              }
            });
            resolve(count);
          } catch (e) {
            reject(new Error('Ogiltigt svar från servern'));
          }
          return;
        }
        (function pass() {
          var t0 = Date.now(),
            c,
            j,
            b,
            bs;
          try {
            while (i < n) {
              c = text.charCodeAt(i);
              if (c === 34) {
                // hoppa över hela strängen
                j = i + 1;
                for (;;) {
                  j = text.indexOf('"', j);
                  if (j < 0) {
                    j = n;
                    break;
                  }
                  b = j - 1;
                  bs = 0;
                  while (text.charCodeAt(b) === 92) {
                    bs++;
                    b--;
                  }
                  if (bs % 2 === 0) break;
                  j++;
                }
                i = j;
              } else if (c === 123) {
                if (depth++ === 0) start = i;
              } else if (c === 125) {
                if (--depth === 0) {
                  onItem(JSON.parse(text.substring(start, i + 1)));
                  if ((++count & 63) === 0 && Date.now() - t0 > 12) {
                    i++;
                    if (onProg) onProg(i / n);
                    setTimeout(pass, 0);
                    return;
                  }
                }
              }
              i++;
            }
          } catch (e) {
            text = null;
            reject(new Error('Ogiltigt svar från servern'));
            return;
          }
          Perf.net(label || 'lista', n, tLoaded - tStart, Date.now() - tLoaded, count);
          text = null;
          resolve(count);
        })();
      };
      x.send();
    });
  }
  var BASE = '',
    U = '',
    P = '';
  // Mobilappen (öppnad från telefonservern) får inte anropa leverantören direkt – det går via servern.
  // Mobilappen (.apk) pratar direkt med leverantören; webbläsarversionen går via telefonservern.
  var IS_APK = !!window.AndroidApp && !window.PalmSystem;
  var IS_PHONE = (!!window.IPTV_PHONE || IS_APK) && !window.PalmSystem;
  function apiUrl(action, extra) {
    var u = BASE + '/player_api.php?username=' + U + '&password=' + P + (action ? '&action=' + action : '') + (extra || '');
    return IS_PHONE && !IS_APK && !window.IOSApp ? '/api?u=' + encodeURIComponent(u) : u;
  }
  function api(action, extra) {
    return getJSON(apiUrl(action, extra));
  }
  function apiScan(action, extra, onItem, onProg) {
    return scanArray(apiUrl(action, extra), onItem, onProg, action);
  }
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () {
      t.classList.add('hidden');
    }, ms || 2500);
  }
  function b64(s) {
    try {
      return decodeURIComponent(escape(atob(s || '')));
    } catch (e) {
      return s || '';
    }
  }
  function hhmm(d) {
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(null, a);
      }, ms);
    };
  }
  function matcher(k) {
    k = String(k);
    var i = k.lastIndexOf('/');
    if (k.length > 2 && k[0] === '/' && i > 0) {
      var re = new RegExp(k.slice(1, i), k.slice(i + 1) || 'i');
      return function (s) {
        return re.test(s || '');
      };
    }
    var up = k.toUpperCase();
    return function (s) {
      return String(s || '').toUpperCase().indexOf(up) >= 0;
    };
  }
  function anyMatch(ms, s) {
    for (var i = 0; i < ms.length; i++) if (ms[i](s)) return true;
    return false;
  }
  function fmtTime(s) {
    s = Math.floor(s || 0);
    var h = Math.floor(s / 3600),
      m = Math.floor(s % 3600 / 60),
      sec = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + sec).slice(-2);
  }
  // TMDB-bilder finns i flera storlekar – be om en liten istället för originalet.
  function sized(src, w) {
    return src ? String(src).replace(/(image\.tmdb\.org\/t\/p\/)[^\/]+\//i, '$1' + w + '/') : src;
  }
  function liteMode() {
    return C.lite !== false;
  }
  function img(src, j, eager) {
    if (!src) return '';
    src = sized(src, liteMode() ? 'w185' : 'w342');
    return '<img data-j="' + j + '" data-src="' + esc(src) + '"' + (eager ? ' src="' + esc(src) + '"' : '') + ' onerror="this.style.visibility=\'hidden\'">';
  }
  function setImgs(root, on) {
    if (!root) return;
    var ims = root.getElementsByTagName('img'),
      k,
      im;
    for (k = 0; k < ims.length; k++) {
      im = ims[k];
      if (!im.getAttribute('data-src')) continue;
      if (on) {
        if (!im.getAttribute('src')) im.setAttribute('src', im.getAttribute('data-src'));
      } else if (im.getAttribute('src')) im.removeAttribute('src');
    }
  }
  // Rader (Hem, tjänster): bilder bara i raden med fokus och grannraderna.
  function rowImgs(prefix, r) {
    for (var k = 0, el; el = document.getElementById(prefix + k); k++) setImgs(el, k - r >= -1 && k - r <= 2);
  }

  /* ---------------- Mätläge ---------------- */
  var Perf = {
    on: false,
    d: {},
    worst: 0,
    freeze: 0,
    el: null,
    last: 0,
    tick: 0,
    set: function set(k, v) {
      if (Perf.on) Perf.d[k] = v;
    },
    net: function net(label, chars, dl, parse, count) {
      Perf.d.net = label + ': ' + (chars / 1048576).toFixed(1) + ' MB, ' + count + ' poster, ned ' + (dl / 1000).toFixed(1) + ' s, tolkning ' + (parse / 1000).toFixed(1) + ' s';
    },
    input: function input() {
      if (!Perf.on) return;
      var t0 = performance.now();
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          var dt = performance.now() - t0;
          Perf.d.key = dt;
          if (dt > Perf.worst) Perf.worst = dt;
        });
      });
    },
    frame: function frame(t) {
      if (!Perf.on) return;
      if (Perf.last) {
        var g = t - Perf.last;
        if (g > Perf.freeze) Perf.freeze = g;
      }
      Perf.last = t;
      requestAnimationFrame(Perf.frame);
    },
    draw: function draw() {
      if (!Perf.on || !Perf.el) return;
      var d = Perf.d,
        mb = window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0,
        mem = mb > 0 ? mb + ' MB' : 'okänt';
      Perf.el.innerHTML = '<b>Mätläge</b>' + '<div>Knapp till bild: ' + (d.key != null ? Math.round(d.key) + ' ms' : '–') + ' (värst ' + Math.round(Perf.worst) + ' ms)</div>' + '<div>Längsta frysning: ' + Math.round(Perf.freeze) + ' ms</div>' + '<div>Lista ritad: ' + (d.list != null ? d.list.toFixed(1) + ' ms' : '–') + ', sida: ' + (d.page != null ? Math.round(d.page) + ' ms' : '–') + '</div>' + '<div>Hämtning: ' + esc(d.net || '–') + '</div>' + '<div>Minne: ' + mem + ', element: ' + document.getElementsByTagName('*').length + '</div>';
      if (++Perf.tick % 10 === 0) {
        Perf.worst = 0;
        Perf.freeze = 0;
      }
    },
    start: function start(on) {
      Perf.on = on;
      if (!on) {
        if (Perf.el) {
          Perf.el.parentNode.removeChild(Perf.el);
          Perf.el = null;
        }
        clearInterval(Perf.iv);
        return;
      }
      if (!Perf.el) {
        Perf.el = document.createElement('div');
        Perf.el.id = 'perf';
        document.body.appendChild(Perf.el);
      }
      Perf.last = 0;
      requestAnimationFrame(Perf.frame);
      clearInterval(Perf.iv);
      Perf.iv = setInterval(Perf.draw, 1000);
      Perf.draw();
    }
  };

  /* ---------------- Virtuella listor ---------------- */
  // Raderna har fast höjd och ligger i ett eget lager som flyttas med transform (ingen omritning
  // vid rullning). Bara raderna runt det synliga området finns i sidan; de byts ut en i taget.
  var VL = {
    s: {}
  };
  VL.init = function (key, box, total, rowFn, o) {
    box.setAttribute('data-vl', key);
    box.innerHTML = '<div class="vl-in"></div>';
    box.scrollTop = 0;
    var st = VL.s[key] = {
      box: box,
      inner: box.firstChild,
      total: total,
      rowFn: rowFn,
      rowH: o.rowH,
      padX: o.padX || 0,
      padY: o.padY || 0,
      buf: o.buf || 2,
      lead: o.lead || 0,
      H: box.clientHeight,
      y: 0,
      rows: {},
      refresh: o.refresh
    };
    st.cols = o.colW ? Math.max(1, Math.floor((box.clientWidth - 2 * st.padX + (o.gap || 0)) / o.colW)) : 1;
    st.nrows = Math.ceil(total / st.cols);
    st.maxY = Math.max(0, st.padY + st.nrows * st.rowH + (o.padB || 0) - st.H);
    VL.sync(st);
    VL.imgs(key);
    return st;
  };
  VL.get = function (key) {
    var st = VL.s[key];
    return st && document.contains(st.inner) ? st : null;
  };
  VL.clear = function (key, box, html) {
    delete VL.s[key];
    if (box) {
      box.removeAttribute('data-vl');
      box.innerHTML = html || '';
      box.scrollTop = 0;
    }
  };
  VL.sync = function (st) {
    var t0 = Perf.on ? performance.now() : 0;
    var first = Math.floor(Math.max(0, st.y - st.padY) / st.rowH),
      last = Math.ceil((st.y + st.H) / st.rowH);
    var sr = Math.max(0, first - st.buf),
      er = Math.min(st.nrows, last + st.buf),
      r,
      added = 0,
      ae = document.activeElement;
    for (r in st.rows) if ((+r < sr || +r >= er) && !st.rows[r].contains(ae)) {
      st.inner.removeChild(st.rows[r]);
      delete st.rows[r];
    }
    for (r = sr; r < er; r++) {
      if (st.rows[r]) continue;
      if (!added && st.refresh) st.refresh();
      var d = document.createElement('div'),
        h = '',
        a = r * st.cols,
        b = Math.min(st.total, a + st.cols);
      for (var j = a; j < b; j++) h += st.rowFn(j);
      d.className = 'vl-row';
      d.style.top = st.padY + r * st.rowH + 'px';
      d.style.left = st.padX + 'px';
      d.innerHTML = h;
      st.inner.appendChild(d);
      st.rows[r] = d;
      added++;
    }
    if (added) {
      if (Perf.on) Perf.d.list = performance.now() - t0;
      VL.imgsLater();
    }
  };
  VL.move = function (st, y) {
    y = Math.max(0, Math.min(st.maxY, y));
    if (y === st.y) return;
    st.y = y;
    var t = 'translate3d(0,' + -y + 'px,0)';
    st.inner.style.webkitTransform = t;
    st.inner.style.transform = t;
    VL.sync(st);
    VL.imgsLater();
  };
  VL.scrollBy = function (key, dy) {
    var st = VL.get(key);
    if (st) VL.move(st, st.y + dy);
    return !!st;
  };
  // Rullar så att post i syns (med några raders marginal) och ser till att den finns i sidan.
  VL.ensure = function (key, i) {
    var st = VL.get(key);
    if (!st) return null;
    var r = Math.floor(i / st.cols),
      top = st.padY + r * st.rowH,
      lead = st.lead * st.rowH,
      y = st.y;
    if (r === 0) y = 0;else if (top - lead < y) y = top - lead;else if (top + st.rowH + lead > y + st.H) y = top + st.rowH + lead - st.H;
    VL.move(st, y);
    if (!st.rows[r]) VL.sync(st);
    return st;
  };
  VL.el = function (key, i) {
    var st = VL.ensure(key, i);
    return st ? st.inner.querySelector('[data-i="' + i + '"]') : null;
  };
  VL.imgs = function (key) {
    var st = VL.get(key);
    if (!st) return;
    var a = Math.floor(st.y / st.rowH) - 1,
      b = Math.ceil((st.y + st.H) / st.rowH) + 1;
    for (var r in st.rows) setImgs(st.rows[r], +r >= a && +r < b);
  };
  VL.imgsLater = debounce(function () {
    for (var k in VL.s) VL.imgs(k);
  }, 140);

  /* ---------------- Namn och titlar ---------------- */
  var SUP = {
    'ᴬ': 'A',
    'ᴮ': 'B',
    'ᴰ': 'D',
    'ᴱ': 'E',
    'ᴳ': 'G',
    'ᴴ': 'H',
    'ᴵ': 'I',
    'ᴶ': 'J',
    'ᴷ': 'K',
    'ᴸ': 'L',
    'ᴹ': 'M',
    'ᴺ': 'N',
    'ᴼ': 'O',
    'ᴾ': 'P',
    'ᴿ': 'R',
    'ᵀ': 'T',
    'ᵁ': 'U',
    'ᵂ': 'W',
    'ᶠ': 'F',
    'ˢ': 'S',
    'ᵛ': 'V',
    '⁴': '4',
    'ᵏ': 'K',
    'ᶜ': 'C',
    'ˣ': 'X'
  };
  function normSup(s) {
    return String(s || '').replace(/[ᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁᵂᶠˢᵛ⁴ᵏᶜˣ]/g, function (c) {
      return SUP[c];
    });
  }
  function isSeparator(name) {
    return /#{2,}|[=*~]{3,}|^[\s\-_.•|]{3,}/.test(String(name || ''));
  }
  var QTAG = /\b(FHD|UHD|HD|SD|4K|8K|RAW|HEVC|H\.?265|H\.?264|50FPS|60FPS|25FPS|BACKUP|LQ|HQ|VIP)\b/g;
  function chKey(name) {
    return normSup(name).toUpperCase().replace(QTAG, ' ').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^A-Z0-9ÅÄÖÉÜ\u0400-\u04FF\u0600-\u06FF:|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function chQuality(name) {
    var n = normSup(name).toUpperCase();
    if (/\bRAW\b/.test(n)) return 4;
    if (/\b(4K|UHD|8K)\b/.test(n)) return 2;
    if (/\b(SD|LQ)\b/.test(n)) return 3;
    if (/\b(FHD|HD)\b/.test(n)) return 0;
    return 1;
  }
  function dedupeChannels(list) {
    var out = [],
      pos = {};
    list.forEach(function (c) {
      var k = chKey(c.name);
      if (!(k in pos)) {
        pos[k] = out.length;
        out.push(c);
        return;
      }
      if (chQuality(c.name) < chQuality(out[pos[k]].name)) out[pos[k]] = c;
    });
    return out;
  }
  var PREFIX = /^\s*(?:\[[^\]]{1,12}\]|\|[^|]{1,10}\||[A-Z0-9+]{2,10}(?:-[A-Z0-9+]{1,10})*)\s*(?:\||-|:|–)\s+/;
  function titlePrefix(name) {
    var m = String(name || '').match(PREFIX);
    return m ? m[0].replace(/[\s|:\-–\[\]]+$/, '').replace(/^[\s\[|]+/, '') : '';
  }
  function displayTitle(name) {
    var s = String(name || ''),
      prev;
    do {
      prev = s;
      s = s.replace(PREFIX, '');
    } while (s !== prev && s.length);
    s = s.replace(/\s*[\(\[]\s*(19|20)\d{2}\s*[\)\]]\s*$/, '').replace(/\s+-\s+(19|20)\d{2}\s*$/, '').trim();
    return s || String(name || '');
  }
  /* Snygg titel för spelaren och låsskärmen: utan leverantörens år- och landstaggar. */
  function niceTitle(name) {
    var s = displayTitle(name),
      prev;
    do {
      prev = s;
      s = s.replace(/\s*[\(\[]\s*((19|20)\d{2}|[A-Za-z]{2,3})\s*[\)\]]\s*$/, '').trim();
    } while (s !== prev && s.length);
    return s || displayTitle(name);
  }
  /* 'Säsong 5, avsnitt 9 – NF - Better Call Saul (2015) (US) - S05E09 - Bad Choice Road' -> 'S5 · E9 · Bad Choice Road' */
  function niceSub(sub, show) {
    var m = String(sub || '').match(/^Säsong\s+(\d+),\s*avsnitt\s+(\d+)(?:\s*[–-]\s*(.*))?$/);
    if (!m) return sub || '';
    var t = (m[3] || '').trim(),
      x = t.match(/S\d{1,2}\s*E\d{1,3}\s*[-–:.]?\s*(.*)$/i);
    if (x) t = x[1].trim();
    var k = function k(v) {
      return String(v || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff\u0400-\u04ff]/g, '');
    };
    if (t && show && k(niceTitle(t)) === k(show)) t = '';
    if (/^(avsnitt|episode)\s*\d+$/i.test(t)) t = '';
    return 'S' + m[1] + ' · E' + m[2] + (t ? ' · ' + t : '');
  }
  // Arabiska och kyrilliska bokstäver behålls – annars blir sådana titlar tomma och slås ihop till en.
  function titleKey(name) {
    var d = displayTitle(name).toLowerCase();
    return d.replace(/[^a-z0-9åäöéü\u0600-\u06ff\u0400-\u04ff]/g, '') || d.replace(/\s+/g, '');
  }
  function year(item) {
    var m = String(item.year || item.releaseDate || item.releasedate || item.name || '').match(/(19|20)\d{2}/);
    return m ? m[0] : '';
  }

  /* ---------------- Länder och sport ---------------- */
  var COUNTRY = {
    SE: 'Sverige',
    DK: 'Danmark',
    NO: 'Norge',
    FI: 'Finland',
    IS: 'Island',
    NORDIC: 'Norden',
    UK: 'Storbritannien',
    GB: 'Storbritannien',
    IE: 'Irland',
    US: 'USA',
    USA: 'USA',
    CA: 'Kanada',
    MX: 'Mexiko',
    BR: 'Brasilien',
    LAT: 'Latinamerika',
    LATAM: 'Latinamerika',
    ES: 'Spanien',
    PT: 'Portugal',
    FR: 'Frankrike',
    BE: 'Belgien',
    NL: 'Nederländerna',
    DE: 'Tyskland',
    AT: 'Österrike',
    CH: 'Schweiz',
    IT: 'Italien',
    GR: 'Grekland',
    TR: 'Turkiet',
    CY: 'Cypern',
    PL: 'Polen',
    CZ: 'Tjeckien',
    SK: 'Slovakien',
    HU: 'Ungern',
    RO: 'Rumänien',
    BG: 'Bulgarien',
    RS: 'Serbien',
    HR: 'Kroatien',
    BA: 'Bosnien',
    SI: 'Slovenien',
    MK: 'Nordmakedonien',
    AL: 'Albanien',
    XK: 'Kosovo',
    EXYU: 'Ex-Jugoslavien',
    YU: 'Ex-Jugoslavien',
    RU: 'Ryssland',
    UA: 'Ukraina',
    BY: 'Belarus',
    LT: 'Litauen',
    LV: 'Lettland',
    EE: 'Estland',
    IL: 'Israel',
    IR: 'Iran',
    IQ: 'Irak',
    KU: 'Kurdiska',
    KRD: 'Kurdiska',
    SY: 'Syrien',
    LB: 'Libanon',
    JO: 'Jordanien',
    PS: 'Palestina',
    SA: 'Saudiarabien',
    AE: 'Förenade Arabemiraten',
    UAE: 'Förenade Arabemiraten',
    QA: 'Qatar',
    KW: 'Kuwait',
    BH: 'Bahrain',
    OM: 'Oman',
    YE: 'Jemen',
    EG: 'Egypten',
    MA: 'Marocko',
    DZ: 'Algeriet',
    TN: 'Tunisien',
    LY: 'Libyen',
    SD: 'Sudan',
    SO: 'Somalia',
    ET: 'Etiopien',
    ER: 'Eritrea',
    NG: 'Nigeria',
    AFR: 'Afrika',
    AF: 'Afghanistan',
    IN: 'Indien',
    PK: 'Pakistan',
    BD: 'Bangladesh',
    LK: 'Sri Lanka',
    NP: 'Nepal',
    CN: 'Kina',
    JP: 'Japan',
    KR: 'Sydkorea',
    PH: 'Filippinerna',
    TH: 'Thailand',
    VN: 'Vietnam',
    ID: 'Indonesien',
    MY: 'Malaysia',
    AU: 'Australien',
    NZ: 'Nya Zeeland',
    AM: 'Armenien',
    AZ: 'Azerbajdzjan',
    GE: 'Georgien',
    KZ: 'Kazakstan',
    AR: 'Arabiska',
    ARAB: 'Arabiska',
    ARABIC: 'Arabiska',
    EN: 'Engelska',
    INT: 'Internationellt'
  };
  var COUNTRY_WORDS = [['SWEDEN', 'Sverige'], ['SVERIGE', 'Sverige'], ['DENMARK', 'Danmark'], ['NORWAY', 'Norge'], ['FINLAND', 'Finland'], ['UNITED KINGDOM', 'Storbritannien'], ['ENGLAND', 'Storbritannien'], ['GERMANY', 'Tyskland'], ['DEUTSCHLAND', 'Tyskland'], ['FRANCE', 'Frankrike'], ['SPAIN', 'Spanien'], ['ITALY', 'Italien'], ['TURKEY', 'Turkiet'], ['TURKISH', 'Turkiet'], ['POLAND', 'Polen'], ['RUSSIA', 'Ryssland'], ['ARABIC', 'Arabiska'], ['IRAQ', 'Irak'], ['KURD', 'Kurdiska'], ['LEBANON', 'Libanon'], ['SYRIA', 'Syrien'], ['IRAN', 'Iran'], ['PERSIAN', 'Iran'], ['INDIA', 'Indien'], ['PAKISTAN', 'Pakistan'], ['AFGHAN', 'Afghanistan'], ['SOMALI', 'Somalia'], ['PORTUGAL', 'Portugal'], ['BRAZIL', 'Brasilien'], ['NETHERLANDS', 'Nederländerna'], ['GREECE', 'Grekland'], ['ALBANIA', 'Albanien'], ['CANADA', 'Kanada'], ['USA', 'USA'], ['AFRICA', 'Afrika'], ['LATINO', 'Latinamerika']];
  var catCountry = {};
  function countryOf(catName) {
    if (catName in catCountry) return catCountry[catName];
    var n = normSup(catName).toUpperCase(),
      res = '';
    var m = n.match(/^\s*[\[|(]?\s*([A-Z]{2,6})\s*[\]|)]?\s*(?:[|:\-–]|\s)/);
    if (m && COUNTRY[m[1]]) res = COUNTRY[m[1]];
    if (!res) for (var i = 0; i < COUNTRY_WORDS.length; i++) if (n.indexOf(COUNTRY_WORDS[i][0]) >= 0) {
      res = COUNTRY_WORDS[i][1];
      break;
    }
    catCountry[catName] = res || 'Övriga';
    return catCountry[catName];
  }
  var SPORT_CAT = /SPORT|BEIN|DAZN|ESPN|EUROSPORT|PPV|NFL|NBA|NHL|MLB|UFC|\bF1\b|GOLF|TENNIS|FOOTBALL|SOCCER|BOXING|CRICKET|RACING|MOTOR|ARENA|ELEVEN|SSC|ALKASS|LIGA|PREMIER/i;
  var SPORT_CH = /SPORT|BEIN|DAZN|ESPN|EUROSPORT|\bNFL\b|\bNBA\b|\bNHL\b|\bUFC\b|\bF1\b|GOLF|TENNIS|CRICKET|SSC|ALKASS/i;
  function isSport(c, cats) {
    return SPORT_CAT.test(cats[c.category_id] || '') || SPORT_CH.test(c.name);
  }
  function groupByCountry(list, cats) {
    var map = {},
      order = [];
    list.forEach(function (c) {
      var g = countryOf(cats[c.category_id] || '');
      if (!map[g]) {
        map[g] = [];
        order.push(g);
      }
      map[g].push(c);
    });
    order.sort(function (a, b) {
      if (a === 'Sverige') return -1;
      if (b === 'Sverige') return 1;
      if (a === 'Övriga') return 1;
      if (b === 'Övriga') return -1;
      return a.localeCompare(b, 'sv');
    });
    return order.map(function (g) {
      return {
        name: g,
        raw: map[g],
        channels: null
      };
    });
  }

  /* ---------------- Favoriter och historik ---------------- */
  function favs() {
    var f = lsGet(FAV_KEY, null) || {};
    f.live = f.live || [];
    f.movie = f.movie || [];
    f.series = f.series || [];
    return f;
  }
  function idOf(type, it) {
    return type === 'live' || type === 'movie' ? it.stream_id : it.series_id;
  }
  function isFav(type, it) {
    var id = idOf(type, it);
    return favs()[type].some(function (x) {
      return idOf(type, x) == id;
    });
  }
  function toggleFav(type, it) {
    var f = favs(),
      id = idOf(type, it),
      was = isFav(type, it);
    f[type] = f[type].filter(function (x) {
      return idOf(type, x) != id;
    });
    if (!was) {
      var c = {};
      ['stream_id', 'series_id', 'name', 'stream_icon', 'cover', 'category_id', 'rating', 'container_extension'].forEach(function (k) {
        if (it[k] != null) c[k] = it[k];
      });
      f[type].unshift(c);
    }
    lsSet(FAV_KEY, f);
    toast(was ? 'Borttagen från favoriter' : 'Tillagd i favoriter');
    return !was;
  }
  function histRaw() {
    return lsGet(HIST_KEY, []) || [];
  }
  function histAll() {
    return histRaw().filter(function (h) {
      return !h.del;
    });
  }
  function histGet(type, id) {
    var l = histAll();
    for (var i = 0; i < l.length; i++) if (l[i].type === type && l[i].id == id) return l[i];
    return null;
  }
  function histSetCat(type, id, cat) {
    if (!cat) return;
    var l = histRaw(),
      ch = false;
    l.forEach(function (h) {
      if (!h.del && h.type === type && h.id == id && h.cat != cat) {
        h.cat = cat;
        ch = true;
      }
    });
    if (ch) lsSet(HIST_KEY, l);
  }
  function histItem(h) {
    var it = {
      name: h.name,
      stream_icon: h.img,
      category_id: h.cat,
      _kind: h.type,
      _resume: h
    };
    it[h.type === 'movie' ? 'stream_id' : 'series_id'] = h.id;
    return it;
  }
  function histPut(e) {
    var l = histRaw().filter(function (h) {
      return !(h.type === e.type && h.id == e.id);
    });
    e.t = Date.now();
    l.unshift(e);
    lsSet(HIST_KEY, l.slice(0, 60));
  }
  function epAll() {
    return lsGet('iptv_eps', {}) || {};
  }
  function epPut(id, pos, dur) {
    var m = epAll();
    m[id] = {
      p: Math.round(pos),
      d: Math.round(dur || 0),
      t: Date.now()
    };
    var keys = Object.keys(m);
    if (keys.length > 400) keys.sort(function (x, y) {
      return m[x].t - m[y].t;
    }).slice(0, keys.length - 400).forEach(function (k) {
      delete m[k];
    });
    lsSet('iptv_eps', m);
  }
  function liveHistPut(c) {
    if (!c) return;
    var l = (lsGet('iptv_livehist', []) || []).filter(function (x) {
      return x.stream_id != c.stream_id;
    });
    l.unshift({
      stream_id: c.stream_id,
      name: c.name,
      stream_icon: c.stream_icon || '',
      ar: c.ar,
      t: Date.now()
    });
    lsSet('iptv_livehist', l.slice(0, 15));
  }
  /* Smakprofil: poäng per kategori, genre och språkprefix. Spelad titel +3, öppnad +1. */
  function tasteAdd(kind, it, w, genre) {
    if (!it || kind === 'live') return;
    var t = lsGet('iptv_taste', null) || {
        n: 0,
        cat: {},
        gen: {},
        pre: {}
      },
      k;
    for (k in t.cat) t.cat[k] *= 0.97; // äldre vanor väger gradvis mindre
    if (it.category_id) {
      k = kind + ':' + it.category_id;
      t.cat[k] = (t.cat[k] || 0) + w;
    }
    var pre = titlePrefix(it.name);
    if (pre) t.pre[pre] = (t.pre[pre] || 0) + w;
    String(genre || '').split(/[,\/&|]+/).forEach(function (g) {
      g = g.trim().toLowerCase();
      if (g && g.length < 25) t.gen[g] = (t.gen[g] || 0) + w;
    });
    ['cat', 'gen', 'pre'].forEach(function (f) {
      var ks = Object.keys(t[f]).sort(function (x, y) {
        return t[f][y] - t[f][x];
      });
      ks.slice(30).forEach(function (x) {
        delete t[f][x];
      });
    });
    t.n++;
    lsSet('iptv_taste', t);
  }
  // Kategori kan saknas på posten (t.ex. från Senast tittade); då tas den från info-svaret.
  function withCat(it, d) {
    d = d || {};
    var c = it.category_id || (d.movie_data || {}).category_id || (d.info || {}).category_id;
    return {
      name: it.name || (d.info || {}).name || (d.movie_data || {}).name,
      category_id: c
    };
  }
  /* Tumme upp/ner (som Netflix): påverkar smaken och rekommendationerna. */
  function rateGet(kind, id) {
    return (lsGet('iptv_rate', {}) || {})[kind + ':' + id] || 0;
  }
  function rateSet(kind, it, v) {
    var r = lsGet('iptv_rate', {}) || {},
      k = kind + ':' + idOf(kind, it),
      was = r[k] || 0;
    if (was === v) {
      delete r[k];
      v = 0;
    } else r[k] = v;
    lsSet('iptv_rate', r);
    if (v) tasteAdd(kind, withCat(it, Detail.info), v > 0 ? 5 : -4, ((Detail.info || {}).info || {}).genre);
    toast(v > 0 ? '👍 Gillat – fler sådana i Rekommenderat' : v < 0 ? '👎 Inte för mig – visas inte i Rekommenderat' : 'Betyg borttaget');
    return v;
  }
  function seenAdd(kind, id) {
    var s = lsGet('iptv_seen', []) || [],
      key = kind + ':' + id;
    if (s.indexOf(key) >= 0) return;
    s.unshift(key);
    lsSet('iptv_seen', s.slice(0, 400));
  }
  function histRemove(type, id) {
    var l = histRaw().filter(function (h) {
      return !(h.type === type && h.id == id);
    });
    l.unshift({
      type: type,
      id: id,
      t: Date.now(),
      del: 1
    });
    lsSet(HIST_KEY, l.slice(0, 60));
  }

  /* ---------------- Fokus och navigering ---------------- */
  function visible(e) {
    return e.offsetParent !== null;
  }
  function scope() {
    if (Profile.el) return Profile.el;
    if (Menu.el) return Menu.el;
    return overlay.classList.contains('hidden') ? $('#app') : overlay;
  }
  function focusEl(el) {
    if (!el) return;
    var vb = el.closest && el.closest('.vl');
    if (vb && el.parentNode.className === 'vl-row') VL.ensure(vb.getAttribute('data-vl'), +el.getAttribute('data-i'));
    el.focus();
    if (vb) {
      if (vb.scrollTop) vb.scrollTop = 0;
    } else ensureVisible(el);
  }
  function ensureVisible(el) {
    var p = el.parentElement;
    while (p && p !== document.body) {
      if (p.classList.contains('sy') && p.scrollHeight > p.clientHeight) {
        var pr = p.getBoundingClientRect(),
          er = el.getBoundingClientRect();
        if (er.top < pr.top + 30 || er.bottom > pr.bottom - 30) p.scrollTop += er.top + er.height / 2 - (pr.top + pr.height / 2);
      }
      if (p.classList.contains('sx') && p.scrollWidth > p.clientWidth) {
        var pr2 = p.getBoundingClientRect(),
          er2 = el.getBoundingClientRect();
        if (er2.left < pr2.left + 30 || er2.right > pr2.right - 30) p.scrollLeft += er2.left + er2.width / 2 - (pr2.left + pr2.width / 2);
      }
      p = p.parentElement;
    }
  }
  function groupOf(el) {
    var g = el && el.closest && el.closest('[data-group]');
    return g ? g.getAttribute('data-group') : null;
  }
  // Snabb väg: inom en lista/rad/rutnät räknas nästa element ut utan att mäta skärmen.
  var LAYOUT = {
    profiles: 'h',
    rhero: 'h',
    nav: 'v',
    folders: 'v',
    channels: 'v',
    episodes: 'v',
    aprogs: 'v',
    chips: 'h',
    pv: 'h',
    btns: 'h',
    more: 'h',
    seasons: 'h',
    adays: 'h',
    rtabs: 'h',
    rsub: 'h'
  };
  function layoutOf(g) {
    return LAYOUT[g] || (/^(hrow|rrow)-/.test(g) ? 'h' : null);
  }
  function fastMove(cur, dir) {
    var vb = cur.closest('.vl'),
      vst = vb && cur.parentNode.className === 'vl-row' ? VL.get(vb.getAttribute('data-vl')) : null;
    if (vst) {
      var vi = +cur.getAttribute('data-i'),
        vc = vst.cols,
        vt = -1;
      if (dir === 'left') {
        if (vi % vc) vt = vi - 1;
      } else if (dir === 'right') {
        if ((vi + 1) % vc) vt = vi + 1;
      } else if (dir === 'up') vt = vi - vc;else {
        vt = vi + vc;
        if (vt >= vst.total && Math.floor(vi / vc) < vst.nrows - 1) vt = vst.total - 1;
      }
      if (vt >= vst.total || dir === 'right' && vt < 0 && vc > 1) return cur; // sista raden/kolumnen i rutnätet: stanna kvar
      return vt >= 0 ? VL.el(vb.getAttribute('data-vl'), vt) : null;
    }
    var gEl = cur.closest('[data-group]');
    if (!gEl) return null;
    var lay = layoutOf(gEl.getAttribute('data-group'));
    if (!lay) return null;
    if (lay === 'grid') {
      var st = VL.s.grid,
        cols = st ? st.cols : 7,
        i = +cur.getAttribute('data-i'),
        t = null;
      if (dir === 'left' && i % cols) t = i - 1;else if (dir === 'right' && (i + 1) % cols) t = i + 1;else if (dir === 'up') t = i - cols;else if (dir === 'down') t = i + cols;
      if (t == null || t < 0) return null;
      if (st && t >= st.total) {
        if (dir !== 'down' || Math.floor(i / cols) === Math.floor((st.total - 1) / cols)) return null;
        t = st.total - 1;
      }
      return $('[data-i="' + t + '"]', gEl);
    }
    var fwd = lay === 'v' ? {
      down: 1,
      up: -1
    } : {
      right: 1,
      left: -1
    };
    var step = fwd[dir];
    if (!step) return null;
    var items = $$('.focusable', gEl),
      k = items.indexOf(cur) + step;
    return k >= 0 && k < items.length ? items[k] : null;
  }
  function move(dir) {
    var sc = scope(),
      cur = document.activeElement;
    // Tjänsterum: upp från första raden går till toppbildens knappar.
    if (dir === 'up' && /^(rrow|hrow)-0$/.test(groupOf(cur)) && $('.rhero-btns .hbtn')) {
      var hb = S.groupFocus.rhero;
      focusEl(hb && document.contains(hb) ? hb : $('.rhero-btns .hbtn'));
      return;
    }
    if (cur && sc.contains(cur) && cur.classList.contains('focusable')) {
      var fast = fastMove(cur, dir);
      if (fast) {
        focusEl(fast);
        return;
      }
    }
    // Annars: mät bara ett element per annan grupp (det senast valda), inte alla.
    var curG = cur ? groupOf(cur) : null,
      seen = {},
      els = [],
      selOf = {};
    var vert = dir === 'up' || dir === 'down';
    $$('.focusable', sc).forEach(function (e) {
      var g = groupOf(e);
      if (g && g === curG && layoutOf(g)) return;
      if (vert && g === 'nav' && curG !== 'nav') return; // menyn nås med vänster eller Tillbaka
      var rem = g && g !== curG && g !== 'overlay' && S.groupFocus[g];
      // Ingen tidigare markering i gruppen: gå till den valda (t.ex. vald flik), inte närmaste.
      if (g && g !== curG && !rem && !(g in selOf)) {
        var ge = e.closest('[data-group]');
        selOf[g] = ge.querySelector('.focusable.sel');
      }
      if (!rem && g && selOf[g]) rem = selOf[g];
      if (rem && document.contains(rem) && sc.contains(rem)) {
        if (!seen[g]) {
          seen[g] = 1;
          els.push(rem);
        }
        return;
      }
      els.push(e);
    });
    els = els.filter(visible);
    if (!els.length) return;
    if (!cur || !sc.contains(cur) || cur === document.body) {
      focusEl(els[0]);
      return;
    }
    var r = cur.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2,
      best = null,
      bs = Infinity;
    els.forEach(function (e) {
      if (e === cur) return;
      var q = e.getBoundingClientRect(),
        x = q.left + q.width / 2,
        y = q.top + q.height / 2,
        p,
        s;
      if (dir === 'left') {
        if (q.right > r.left + 2) return;
        p = cx - x;
        s = Math.abs(y - cy);
      }
      if (dir === 'right') {
        if (q.left < r.right - 2) return;
        p = x - cx;
        s = Math.abs(y - cy);
      }
      if (dir === 'up') {
        if (q.bottom > r.top + 2) return;
        p = cy - y;
        s = Math.abs(x - cx);
      }
      if (dir === 'down') {
        if (q.top < r.bottom - 2) return;
        p = y - cy;
        s = Math.abs(x - cx);
      }
      var score = p + s * 3;
      if (score < bs) {
        bs = score;
        best = e;
      }
    });
    if (!best) return;
    var g = groupOf(best);
    if (g && g !== groupOf(cur)) {
      var last = S.groupFocus[g];
      if (last && document.contains(last) && visible(last) && sc.contains(last)) best = last;
    }
    focusEl(best);
  }
  document.addEventListener('focusin', function (e) {
    var el = e.target,
      g = groupOf(el);
    if (g) S.groupFocus[g] = el;
    onFocus(el);
  });
  /* ---------------- Mus ---------------- */
  var mouseMode = false;
  function setMouse(on) {
    if (mouseMode !== on) {
      mouseMode = on;
      document.body.classList.toggle('mouse', on);
    }
  }
  document.addEventListener('mousemove', function () {
    setMouse(true);
    if (Player.open) Player.showOsd();
  });
  document.addEventListener('mouseover', function (e) {
    if (Player.open) return;
    var el = e.target.closest && e.target.closest('.focusable');
    if (!el || !scope().contains(el)) return;
    var act = el.getAttribute('data-act'),
      i = +el.getAttribute('data-i');
    // Hovring förhandsvisar utan att byta mapp eller flik.
    if (act === 'channel') previewLater(i);else if (act === 'item') {
      var L = S[S.section];
      if (L && L.items) heroLater(L.items[i]);
    }
  });
  var SELECT_ONLY = {
    folder: 1,
    chip: 1,
    season: 1
  };
  document.addEventListener('click', function (e) {
    var rh = e.target.closest && e.target.closest('h3.rhl');
    if (rh && S.room) {
      Room.showAll(+rh.getAttribute('data-r'));
      return;
    }
    var mi = e.target.closest && e.target.closest('#ctx .mi');
    if (mi) {
      runMenu(+mi.getAttribute('data-i'));
      return;
    }
    if (e.target.closest && e.target.closest('#player')) return;
    var el = e.target.closest && e.target.closest('.focusable');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (el !== document.activeElement) el.focus();
    if (el.tagName === 'INPUT') return;
    Perf.input();
    if (!SELECT_ONLY[act] || act === 'chip' && el.classList.contains('svc')) activate(el);
  });
  /* ---------------- Snabbmeny (höger musknapp / blå knapp) ---------------- */
  var Menu = {
    el: null,
    items: [],
    ret: null
  };
  function exitApp() {
    if (Player.open) Player.stop();
    try {
      if (window.tizen) {
        tizen.application.getCurrentApplication().exit();
        return;
      }
    } catch (e) {}
    window.close();
  }
  function goSection(sec) {
    if (Player.open) Player.stop();
    if (!overlay.classList.contains('hidden')) closeOverlay();
    showSection(sec, true);
  }
  function continueWatching() {
    var h = histAll()[0];
    if (!h) {
      goSection('movie');
      return;
    }
    var it = {
      name: h.name,
      stream_icon: h.img
    };
    it[h.type === 'movie' ? 'stream_id' : 'series_id'] = h.id;
    if (Player.open) Player.stop();
    openDetail(it, h.type);
  }
  function favLabel(type, it) {
    return isFav(type, it) ? '☆ Ta bort favorit' : '★ Lägg till favorit';
  }
  /* Mobil: långt tryck ger bara en meny på en titel (ta bort från Senast tittade, Min lista, info). Annars ingenting. */
  function phoneMenu(el) {
    var act = el && el.getAttribute('data-act'),
      i = el ? +el.getAttribute('data-i') : -1,
      r = el ? +el.getAttribute('data-r') : -1,
      it = null,
      kind = null;
    if (act === 'hitem') {
      var row = Home.rows[r];
      it = row && row.items[i];
      kind = it && (it._kind || row.kind);
    } else if (act === 'ritem') {
      var rr = S.room && S.room.rows[r];
      it = rr && rr.items[i];
      kind = S.room && S.room.kind;
    } else if (act === 'item') {
      var L = S[S.section];
      it = L && L.items ? L.items[i] : null;
      kind = L && L.kind;
    } else if (act === 'channel' && S.section === 'live') {
      var c = S.live.list[i];
      if (c) return [{
        label: '📺 Spela på TV',
        fn: function fn() {
          Cast.send(Cast.item('live', c));
        }
      }, {
        label: favLabel('live', c),
        fn: function fn() {
          favKey(el);
        }
      }];
    }
    if (!it || !kind || kind === 'svc' || kind === 'mixed') return null;
    var out = [];
    if (it._resume) out.push({
      label: '✕ Ta bort från Senast tittade',
      fn: function fn() {
        histRemove(kind, idOf(kind, it));
        toast('Borttagen från Senast tittade');
        if (S.section === 'home') Home.render();else if (S.section === 'svc' && S.room && typeof Room !== 'undefined' && Room.render) Room.render();
      }
    });
    out.push({
      label: isFav(kind, it) ? '✓ Ta bort från Min lista' : '+ Lägg till i Min lista',
      fn: function fn() {
        toast(toggleFav(kind, it) ? 'Tillagd i Min lista' : 'Borttagen från Min lista');
        if (S.section === 'mylist') MyList.render();
      }
    });
    out.push({
      label: 'ⓘ Info',
      fn: function fn() {
        openDetail(it, kind);
      }
    });
    return out;
  }
  function menuItems(el) {
    if (IS_PHONE) return phoneMenu(el);
    var act = el && el.getAttribute('data-act'),
      i = el ? +el.getAttribute('data-i') : -1,
      exit = {
        label: 'Avsluta appen',
        fn: exitApp
      };
    if (Player.open) {
      var o = Player.opts;
      if (o.live) {
        var ch = o.list[o.index];
        return [{
          label: favLabel('live', ch),
          fn: function fn() {
            toggleFav('live', ch);
          }
        }, {
          label: 'Visa kanallistan',
          fn: function fn() {
            Player.stop();
          }
        }, exit];
      }
      return [{
        label: video.paused ? '▶ Spela' : 'Pausa',
        fn: function fn() {
          Player.togglePause();
        }
      }, {
        label: 'Spela från början',
        fn: function fn() {
          video.currentTime = 0;
          Player.showOsd();
        }
      }, exit];
    }
    if (!overlay.classList.contains('hidden') && Detail.item) {
      return [{
        label: Detail.hist ? '▶ Fortsätt titta' : '▶ Spela upp',
        fn: function fn() {
          if (Detail.hist) Detail.resume();else if (Detail.kind === 'movie') Detail.play(0);else Detail.playEpisode(0);
        }
      }, {
        label: favLabel(Detail.kind, Detail.item),
        fn: function fn() {
          toggleFav(Detail.kind, Detail.item);
          renderDetail();
        }
      }, exit];
    }
    if (S.section === 'live') {
      var c = act === 'channel' ? S.live.list[i] : null;
      if (c && IS_PHONE) return [{
        label: '📺 Spela på TV',
        fn: function fn() {
          Cast.send(Cast.item('live', c));
        }
      }, {
        label: favLabel('live', c),
        fn: function fn() {
          favKey(el);
        }
      }, exit];
      return [c ? {
        label: favLabel('live', c),
        fn: function fn() {
          favKey(el);
        }
      } : {
        label: '★ Visa favoriter',
        fn: function fn() {
          selectFolder(0, true);
          focusEl($('#folder-list [data-i="0"]'));
        }
      }, histAll().length ? {
        label: '▶ Fortsätt titta',
        fn: continueWatching
      } : {
        label: 'Gå till Filmer',
        fn: function fn() {
          goSection('movie');
        }
      }, exit];
    }
    if (S.section === 'movie' || S.section === 'series') {
      var L = S[S.section],
        it = act === 'item' && L && L.items ? L.items[i] : null,
        other = S.section === 'movie' ? 'series' : 'movie';
      return [it ? {
        label: favLabel(L.kind, it),
        fn: function fn() {
          favKey(el);
        }
      } : {
        label: 'Sök',
        fn: function fn() {
          goSection('search');
        }
      }, {
        label: other === 'movie' ? 'Gå till Filmer' : 'Gå till Serier',
        fn: function fn() {
          goSection(other);
        }
      }, exit];
    }
    return [{
      label: 'Gå till Live-tv',
      fn: function fn() {
        goSection('live');
      }
    }, {
      label: 'Byt profil',
      fn: function fn() {
        Profile.switchTo();
      }
    }, exit];
  }
  function openMenu(x, y, el) {
    closeMenu();
    Menu.items = menuItems(el);
    Menu.ret = document.activeElement;
    if (!Menu.items || !Menu.items.length) {
      Menu.items = [];
      return;
    }
    var m = document.createElement('div');
    m.id = 'ctx';
    m.setAttribute('data-group', 'ctx');
    m.innerHTML = Menu.items.map(function (it, j) {
      return '<div class="mi focusable" tabindex="-1" data-act="menu" data-i="' + j + '">' + esc(it.label) + '</div>';
    }).join('');
    document.body.appendChild(m);
    var w = m.offsetWidth,
      h = m.offsetHeight;
    m.style.left = Math.max(10, Math.min(x, 1910 - w)) + 'px';
    m.style.top = Math.max(10, Math.min(y, 1070 - h)) + 'px';
    Menu.el = m;
    if (Player.open) Player.showOsd();
    focusEl(m.querySelector('.mi'));
  }
  function closeMenu(restore) {
    if (!Menu.el) return;
    Menu.el.parentNode.removeChild(Menu.el);
    Menu.el = null;
    if (restore && Menu.ret && document.contains(Menu.ret)) focusEl(Menu.ret);
  }
  function runMenu(j) {
    var it = Menu.items[j];
    closeMenu(true);
    if (it) it.fn();
  }
  document.addEventListener('contextmenu', function (e) {
    // Långt tryck/högerklick i en textruta: telefonens egen meny (Klistra in) får visas.
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (Profile.el) return;
    var el = e.target.closest && e.target.closest('.focusable');
    openMenu(e.clientX, e.clientY, el && !el.closest('#ctx') ? el : null);
  });
  document.addEventListener('mousedown', function (e) {
    if (Menu.el && e.button === 0 && !(e.target.closest && e.target.closest('#ctx'))) closeMenu(false);
  }, true);

  /* ---------------- Framåt och bakåt ---------------- */
  S.fwd = [];
  function goForward() {
    var st = S.fwd.pop();
    if (!st) {
      toast('Inget att gå framåt till');
      return;
    }
    if (st.t === 'detail') openDetail(st.item, st.kind);else if (st.t === 'group') {
      if (S.section !== 'live') showSection('live', false);
      selectFolder(st.f, true);
      if (S.live.folders[st.f] && S.live.folders[st.f].groups) openGroup(st.g);
    } else if (st.t === 'player') Player.start(st.opts);else if (st.t === 'focus' && st.el && document.contains(st.el)) focusEl(st.el);
  }
  function sideButton(e) {
    if (e.button === 3 || e.button === 4) {
      e.preventDefault();
      if (e.type === 'mousedown' && !Profile.el) {
        closeMenu(false);
        if (e.button === 3) {
          if (Player.open) Player.stop(true);else back();
        } else goForward();
      }
    }
  }
  document.addEventListener('mousedown', sideButton);
  document.addEventListener('mouseup', sideButton);
  // Mushjul: rulla listor och rader.
  document.addEventListener('wheel', function (e) {
    if (Player.open) return;
    Perf.input();
    var d = e.deltaY || e.deltaX;
    if (e.deltaMode === 1) d *= 40;
    var v = e.target.closest && e.target.closest('.vl');
    if (v && VL.scrollBy(v.getAttribute('data-vl'), d)) {
      e.preventDefault();
      return;
    }
    var t = e.target.closest && e.target.closest('.sy, .sx');
    if (!t) return;
    e.preventDefault();
    if (t.classList.contains('sx')) t.scrollLeft += d;else t.scrollTop += d;
    onListScroll(t);
  });
  // Virtuella listor rullas med transform; webbläsarens egen rullning nollställs.
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('vl') && t.scrollTop) t.scrollTop = 0;else if (IS_PHONE && t && t.classList && (t.classList.contains('sy') || t.classList.contains('sx'))) onListScroll(t);
  }, true);
  if (IS_PHONE) (function () {
    document.body.classList.add('phone');
    if (IS_APK) document.body.classList.add('apk');
    document.documentElement.classList.add('phone');
    /* Stående och liggande: liggande ritas som TV:n (1920 bred), stående 1000 bred med menyn i botten.
       Vid vridning byts bredden och vyn ritas om. */
    var vp = document.querySelector('meta[name=viewport]');
    if (!vp) {
      vp = document.createElement('meta');
      vp.name = 'viewport';
      document.head.appendChild(vp);
    }
    var portrait = null,
      otm = null,
      PW = 820,
      LW = 1600; // layoutbredd stående/liggande (mindre = större text)
    var isPortrait = function isPortrait() {
      var w = window.outerWidth || screen.width,
        h = window.outerHeight || screen.height;
      return h > w;
    };
    var applyOrient = function applyOrient(first) {
      var p = isPortrait();
      if (p === portrait) return;
      portrait = p;
      document.documentElement.classList.toggle('portrait', p);
      document.body.classList.toggle('portrait', p);
      vp.setAttribute('content', 'width=' + (p ? PW : LW) + ', user-scalable=no');
      if (!IS_APK) setTimeout(function () {
        // webbläsarversionen: lås skalan så att den inte zoomas av misstag
        var s = window.visualViewport ? visualViewport.scale : 0;
        if (!(s > 0)) return;
        vp.setAttribute('content', 'width=' + (p ? PW : LW) + ',minimum-scale=' + s.toFixed(4) + ',maximum-scale=' + s.toFixed(4) + ',user-scalable=no');
      }, 350);
      if (!first && S.section && !Player.open && !Profile.el) setTimeout(function () {
        var sec = S.section;
        var sc = $('#main') ? $$('#main *').filter(function (e) {
          return e.scrollTop > 0;
        }) : [];
        var keep = sc.map(function (e) {
          return [e.className, e.scrollTop];
        });
        S.section = null;
        showSection(sec, false);
        setTimeout(function () {
          keep.forEach(function (k) {
            var e = k[0] && $('#main .' + String(k[0]).split(' ').join('.'));
            if (e) try {
              e.scrollTop = k[1];
            } catch (x) {}
          });
        }, 30);
        if (groupOf(document.activeElement) == null) focusEl($('.nav-item.active'));
      }, 400);
    };
    // Appen är stående överallt UTOM i videospelaren (som roterar fritt).
    // Det hindrar att Koranen/startskärmen vänder sig när man bara läser/skrollar.
    var appOrient = function appOrient() {
      if (!IS_APK) return;
      try {
        var inVideo = typeof Player !== 'undefined' && Player.open || typeof MOSD !== 'undefined' && MOSD.on;
        window.AndroidApp.orient(inVideo ? 10 : 1);
      } catch (e) {}
    };
    applyOrient(true);
    appOrient();
    window.addEventListener('resize', function () {
      clearTimeout(otm);
      otm = setTimeout(function () {
        applyOrient(false);
      }, 250);
    });
    window.addEventListener('orientationchange', function () {
      clearTimeout(otm);
      otm = setTimeout(function () {
        applyOrient(false);
      }, 300);
    });
    // Svep i kanal- och filmlistor (de rullas av appen själv, inte av webbläsaren).
    var tv = null,
      ly = 0,
      vel = 0,
      lt = 0,
      glide = null;
    document.addEventListener('touchstart', function (e) {
      clearInterval(glide);
      var v = e.target.closest && e.target.closest('.vl');
      tv = v ? v.getAttribute('data-vl') : null;
      ly = e.touches[0].clientY;
      lt = Date.now();
      vel = 0;
    }, {
      passive: true
    });
    document.addEventListener('touchmove', function (e) {
      if (!tv) return;
      var y = e.touches[0].clientY,
        d = ly - y,
        now = Date.now();
      vel = d / Math.max(1, now - lt);
      ly = y;
      lt = now;
      VL.scrollBy(tv, d * 1.6);
      e.preventDefault();
    }, {
      passive: false
    });
    document.addEventListener('touchend', function () {
      if (!tv) return;
      var id = tv;
      tv = null;
      if (Math.abs(vel) < 0.3) return;
      var v = vel * 26;
      glide = setInterval(function () {
        VL.scrollBy(id, v);
        v *= 0.9;
        if (Math.abs(v) < 2) clearInterval(glide);
      }, 16);
    });
    // Mac: mellanslag = paus/spela, piltangenter spolar (se spelarens tangenter).
    if (window.MacApp) document.addEventListener('keydown', function (e) {
      if (!Player.open || e.keyCode !== 32 || /INPUT|TEXTAREA/.test((e.target || {}).tagName)) return;
      e.preventDefault();
      Player.togglePause();
      if (MOSD.el) MOSD.show();
    }, true);
    // Mac: rullhjul/styrplatta rullar kanal- och filmlistorna.
    if (window.MacApp) document.addEventListener('wheel', function (e) {
      var v = e.target.closest && e.target.closest('.vl');
      if (!v) return;
      VL.scrollBy(v.getAttribute('data-vl'), e.deltaY);
      e.preventDefault();
    }, {
      passive: false
    });
    // Mobilens bakåtknapp/gest = Tillbaka i appen.
    var sendBack = function sendBack() {
      var ev = document.createEvent('Event');
      ev.initEvent('keydown', true, true);
      ev.keyCode = K.BACK;
      document.dispatchEvent(ev);
    };
    window.__androidBack = sendBack;
    /* Bakgrundsljud: när appen lämnas pausas videon här och Androids egen mediaspelare tar över
       ljudet från samma sekund (adress och position rapporteras löpande). Tillbaka i appen fortsätter
       videon där ljudet var. */
    window.__androidPause = function () {
      if (!Player.open) return;
      try {
        if (Player.opts.hist) Player.saveProgress();
      } catch (e) {} // spara direkt när man går ur appen
      if (video.paused) return;
      Player.bgNative = true;
      video.pause();
    };
    // Bild-i-bild: bara videon syns i det lilla fönstret.
    window.__androidPip = function (on) {
      document.body.classList.toggle('pip', !!on);
      if (on && MOSD.el) {
        MOSD.on = false;
        MOSD.el.classList.remove('on');
      }
    };
    // Bild-i-bild-fönstret stängdes: pausa och spara (som Netflix).
    window.__androidStop = function () {
      if (!Player.open) return;
      try {
        if (Player.opts.hist) Player.saveProgress();
      } catch (e) {}
      Player.userPaused = true;
      video.pause();
    };
    window.__androidResume = function (ms) {
      if (!Player.bgNative) return;
      Player.bgNative = false;
      if (!Player.open) return;
      // Ljudet i bakgrunden hade en egen anslutning; videons gamla är ofta stängd av leverantören → öppna om.
      Player.userPaused = false;
      Player.reopen(!Player.opts.live && ms > 0 ? ms / 1000 : video.currentTime || Player.lastPos);
      setTimeout(function () {
        nativeState(true);
      }, 600);
    };
    if (IS_APK) return;
    try {
      history.pushState({
        iptv: 1
      }, '');
    } catch (e) {}
    window.addEventListener('popstate', function () {
      if (S.leaving) {
        history.back();
        return;
      }
      try {
        history.pushState({
          iptv: 1
        }, '');
      } catch (e) {}
      var ev = document.createEvent('Event');
      ev.initEvent('keydown', true, true);
      ev.keyCode = K.BACK;
      document.dispatchEvent(ev);
    });
    // Helskärm sköts av hemskärmsikonen (manifest: fullscreen, liggande).
  })();
  var onListScroll = debounce(function (t) {
    if (t.id === 'g-body') {
      if (t.scrollTop + t.clientHeight > t.scrollHeight - 400) Guide.more();
    } else if (t.id === 'home' || t.id === 'rows') loadVisibleImgs(t);else if (t.classList.contains('hrow')) loadVisibleImgs(t.parentNode);
  }, 120);
  function loadVisibleImgs(box) {
    var r = box.getBoundingClientRect();
    $$('img[data-src]', box).forEach(function (im) {
      var q = im.getBoundingClientRect(),
        near = q.bottom > r.top - 450 && q.top < r.bottom + 450 && q.right > -250 && q.left < 2170;
      if (near) {
        if (!im.getAttribute('src')) im.setAttribute('src', im.getAttribute('data-src'));
      } else if (im.getAttribute('src')) im.removeAttribute('src');
    });
  }
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    setMouse(false);
    Perf.input();
    if (Profile.el && (k === 166 || k === 167)) {
      e.preventDefault();
      return;
    }
    if (k === 166) {
      e.preventDefault();
      closeMenu(false);
      if (Player.open && TvEps.open) TvEps.hide();else if (Player.open) Player.stop(true);else back();
      return;
    }
    if (k === 167) {
      e.preventDefault();
      closeMenu(false);
      goForward();
      return;
    }
    if (QCalm.on) {
      e.preventDefault();
      if (k === K.BACK || k === K.ESC || k === K.BS || k === 461) QCalm.close();else if (k === K.OK || k === K.PLAY || k === K.PAUSE) Quran.toggle();else if (k === K.RIGHT) Quran.skip ? Quran.skip(1) : 0;else if (k === K.LEFT) Quran.skip ? Quran.skip(-1) : 0;
      QCalm.paint();
      return;
    }
    if (DuaFull.isOpen()) {
      e.preventDefault();
      if (k === K.BACK || k === K.ESC || k === K.BS || k === 461) DuaFull.close();else if (k === K.PLAY || k === K.PAUSE) DuaPlay.toggle();else if (k === K.OK) activate(document.activeElement);else if (k === K.LEFT) move('left');else if (k === K.RIGHT) move('right');else if (k === K.UP) move('up');else if (k === K.DOWN) move('down');
      return;
    }
    if (Profile.el) {
      e.preventDefault();
      if (k === K.LEFT) move('left');else if (k === K.RIGHT) move('right');else if (k === K.OK) activate(document.activeElement);
      return;
    }
    if (Menu.el) {
      e.preventDefault();
      if (k === K.UP || k === K.DOWN) {
        var mis = $$('#ctx .mi'),
          ci = mis.indexOf(document.activeElement);
        focusEl(mis[Math.max(0, Math.min(mis.length - 1, ci + (k === K.UP ? -1 : 1)))]);
      } else if (k === K.OK) runMenu(+document.activeElement.getAttribute('data-i'));else if (k === K.BACK || k === K.ESC || k === K.BS || k === K.BLUE) closeMenu(true);
      return;
    }
    if (k === K.BLUE) {
      e.preventDefault();
      var fe = Player.open ? null : document.activeElement,
        r = fe && fe.getBoundingClientRect ? fe.getBoundingClientRect() : null;
      openMenu(r && r.width ? r.left + 40 : 760, r && r.width ? r.top + r.height / 2 : 400, fe && fe.classList && fe.classList.contains('focusable') ? fe : null);
      return;
    }
    if (Player.open) {
      if ((k === K.BACK || k === K.ESC || k === K.BS) && !NextUp.active() && !TvEps.open) {
        e.preventDefault();
        Player.stop(true);
        return;
      }
      if (Player.key(k)) e.preventDefault();
      return;
    }
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') {
      if (k === K.UP) move('up');else if (k === K.DOWN) move('down');else if (k === K.BACK || k === K.ESC) ae.blur();else return;
      e.preventDefault();
      return;
    }
    if (k === K.LEFT) move('left');else if (k === K.RIGHT) move('right');else if (k === K.UP) move('up');else if (k === K.DOWN) move('down');else if (k === K.OK) activate(ae);else if (k === K.BACK || k === K.ESC || k === K.BS) back();else if (k === K.YELLOW) favKey(ae);else if (k === K.GREEN && S.section === 'live' && S.live.list.length) openGuide(S.live.list, liveHeader(), ae && ae.getAttribute('data-act') === 'channel' ? +ae.getAttribute('data-i') : 0);else if (k === K.RED && ae && ae.getAttribute('data-act') === 'channel') {
      var rc = S.live.list[+ae.getAttribute('data-i')];
      if (rc && rc.ar) openArchive(rc);else toast('Kanalen har inget tv-arkiv');
    } else return;
    if (k !== K.BACK) S.exitArmed = false;
    e.preventDefault();
  });
  function back() {
    if (Quran.fullOpen || overlay.classList.contains('qsheet')) {
      if (!Quran.closeSheet()) Quran.closeFull();
      return;
    }
    if (!overlay.classList.contains('hidden')) {
      if (Detail.item) S.fwd.push({
        t: 'detail',
        item: Detail.item,
        kind: Detail.kind
      });
      closeOverlay();
      return;
    }
    var a = document.activeElement;
    if (S.section === 'quran' && (!a || groupOf(a) !== 'nav') && Quran.back()) return;
    if (S.section === 'live' && S.live.groupIdx >= 0 && (groupOf(a) === 'channels' || mouseMode)) {
      var gi = S.live.groupIdx;
      S.fwd.push({
        t: 'group',
        f: S.live.folderIdx,
        g: gi
      });
      closeGroup();
      return;
    }
    if (S.section === 'room' && S.room) {
      if (S.room.mode !== 'rows') {
        Room.load();
        return;
      }
      if (!a || groupOf(a) !== 'nav') {
        showSection('svc', true);
        return;
      }
    }
    if (!a || groupOf(a) !== 'nav') {
      if (a && a !== document.body) S.fwd.push({
        t: 'focus',
        el: a
      });
      focusEl($('.nav-item.active') || $('.nav-item'));
      return;
    }
    if (S.exitArmed) {
      if (IS_APK) {
        try {
          window.AndroidApp.exit();
        } catch (e) {}
      } else if (IS_PHONE) {
        S.leaving = true;
        history.back();
      } else {
        try {
          if (window.tizen) {
            tizen.application.getCurrentApplication().exit();
            return;
          }
        } catch (e) {}
        window.close();
      }
      return;
    }
    S.exitArmed = true;
    toast('Tryck Tillbaka igen för att avsluta');
    setTimeout(function () {
      S.exitArmed = false;
    }, 2500);
  }
  function favKey(el) {
    if (!el) return;
    var act = el.getAttribute('data-act'),
      i = +el.getAttribute('data-i');
    if (act === 'channel') {
      var c = S.live.list[i];
      if (!c) return;
      var on = toggleFav('live', c);
      el.classList.toggle('fav', on);
      var ff = S.live.folders[0];
      if (ff && ff.fav) {
        ff.channels = favs().live;
        updateFolderCounts();
      }
    } else if (act === 'item') {
      var L = S[S.section],
        it = L && L.items[i];
      if (!it) return;
      el.classList.toggle('fav', toggleFav(L.kind, it));
    } else if (act === 'sitem') {
      var kind = el.getAttribute('data-kind'),
        it2 = S.search.res && S.search.res[kind][i];
      if (it2) el.classList.toggle('fav', toggleFav(kind, it2));
    } else if (act === 'schannel') {
      var c2 = S.search.res && S.search.res.live[i];
      if (c2) el.classList.toggle('fav', toggleFav('live', c2));
    }
  }
  function activate(el) {
    if (!el) return;
    if (el.getAttribute('data-act') === 'menu') {
      runMenu(+el.getAttribute('data-i'));
      return;
    }
    if (el.getAttribute('data-act') !== 'close') S.fwd = [];
    var act = el.getAttribute('data-act'),
      i = +el.getAttribute('data-i');
    if (act && act.indexOf('q-') === 0) {
      Quran.act(act, i, el);
      return;
    }
    if (act === 'nav' && el.getAttribute('data-q')) KoranNav.go(el.getAttribute('data-q'));else if (act === 'nav') showSection(el.getAttribute('data-sec'), true);else if (act === 'folder') {
      if (S.live.folderIdx !== i) selectFolder(i);
      focusEl(VL.el('ch', 0));
    } else if (act === 'group') openGroup(i);else if (act === 'groupup') closeGroup();else if (act === 'channel') Player.start({
      live: true,
      list: S.live.list,
      index: i,
      label: liveHeader()
    });else if (act === 'chip') {
      var chp = S[S.section] && S[S.section].chips[i];
      if (chp && chp.type === 'svc') Room.open(chp.svc, S.section);else focusEl(VL.el('grid', 0) || $('#gq'));
    } else if (act === 'item') {
      var it0 = S[S.section].items[i];
      if (it0 && it0._resume) resumeNow(it0, S[S.section].kind);else openDetail(it0, S[S.section].kind);
    } else if (act === 'svc') Room.open(i);else if (act === 'rtab') Room.tab(el.getAttribute('data-v'));else if (act === 'ritem') {
      var ri0 = S.room.rows[+el.getAttribute('data-r')].items[i];
      if (ri0 && ri0._resume) resumeNow(ri0, S.room.kind);else openDetail(ri0, S.room.kind);
    } else if (act === 'rall') Room.showAll(+el.getAttribute('data-r'));else if (act === 'rhinfo') openDetail(S.room.hero, S.room.kind);else if (act === 'rcplay') {
      var rc = S.room.heroes[i];
      if (rc) {
        Detail.autoplay = S.room.kind === 'movie';
        Detail.autoClose = S.room.kind === 'movie';
        openDetail(rc, S.room.kind);
      }
    } else if (act === 'rcinfo') {
      var rc2 = S.room.heroes[i];
      if (rc2) openDetail(rc2, S.room.kind);
    } else if (act === 'rclist') {
      var rc3 = S.room.heroes[i];
      if (rc3) {
        el.textContent = toggleFav(S.room.kind, rc3) ? '✓' : '+';
        toast(isFav(S.room.kind, rc3) ? 'Tillagd i Min lista' : 'Borttagen från Min lista');
      }
    } else if (act === 'rhplay') {
      Detail.autoplay = S.room.kind === 'movie';
      openDetail(S.room.hero, S.room.kind);
    } else if (act === 'rback') Room.load();else if (act === 'perf') {
      var pon = !Perf.on;
      lsSet('iptv_perf', pon);
      Perf.start(pon);
      el.textContent = 'Mätläge: ' + (pon ? 'på' : 'av');
    } else if (act === 'refresh') refreshContent();else if (act === 'profile') {
      Profile.choose(i);
      return;
    } else if (act === 'switchprof') Profile.switchTo();else if (act === 'setprof') Profile.go(el.getAttribute('data-id'));else if (act === 'sitem') {
      searchRemember(S.search.q);
      openDetail(S.search.res[el.getAttribute('data-kind')][i], el.getAttribute('data-kind'));
    } else if (act === 'spop') {
      var sp = S.search.pop[i];
      if (sp) openDetail(sp.it, sp.kind);
    } else if (act === 'srecent') {
      var sq = (lsGet('iptv_srecent', []) || [])[i];
      if (sq) {
        $('#q').value = sq;
        doSearch(sq);
      }
    } else if (act === 'srclear') {
      lsSet('iptv_srecent', []);
      searchStart();
    } else if (act === 'schannel') searchRemember(S.search.q), Player.start({
      live: true,
      list: S.search.res.live,
      index: i,
      label: 'Sökresultat'
    });else if (act === 'hqresume') {
      goSection('quran');
      Quran.resume();
    } else if (act === 'trailer') Trailer.play(Detail.kind, Detail.item, Detail.info);else if (act === 'play') Detail.play(0);else if (act === 'resume') Detail.resume();else if (act === 'casttv') Cast.send(Cast.item(Detail.kind, Detail.item));else if (act === 'rate') {
      var nv = rateSet(Detail.kind, Detail.item, +el.getAttribute('data-v'));
      $$('#overlay .rbtn').forEach(function (b) {
        b.classList.toggle('sel', +b.getAttribute('data-v') === nv && nv !== 0);
      });
    } else if (act === 'hhplay') {
      var hh = Home.hero;
      if (hh) {
        if (hh.item._resume) resumeNow(hh.item, hh.kind);else {
          Detail.autoplay = hh.kind === 'movie';
          Detail.autoClose = hh.kind === 'movie';
          openDetail(hh.item, hh.kind);
        }
      }
    } else if (act === 'hhinfo') {
      if (Home.hero) openDetail(Home.hero.item, Home.hero.kind);
    } else if (act === 'hhlist') {
      var h2 = Home.hero;
      if (h2) {
        toggleFav(h2.kind, h2.item);
        el.textContent = isFav(h2.kind, h2.item) ? '✓ Min lista' : '+ Min lista';
      }
    } else if (act === 'fav') {
      var on = toggleFav(Detail.kind, Detail.item);
      el.textContent = on ? '✓ Min lista' : '+ Min lista';
    } else if (act === 'season') {
      var ep = $('.episodes .ep');
      if (ep) focusEl(ep);
    } else if (act === 'episode') Detail.playEpisode(i);else if (act === 'dlmovie') {
      var dit = Detail.item,
        dmd = Detail.info.movie_data || {},
        dext = dmd.container_extension || dit.container_extension || 'mp4';
      if (DL.find(DL.key('movie', dit.stream_id))) {
        showSection('dl', true);
        closeOverlay();
      } else {
        DL.add({
          kind: 'movie',
          id: dit.stream_id,
          name: dit.name,
          img: posterOf(dit),
          cat: withCat(dit, Detail.info).category_id,
          ext: dext,
          title: displayTitle(dit.name),
          url: BASE + '/movie/' + U + '/' + P + '/' + dit.stream_id + '.' + dext
        });
        el.textContent = '✓ Nedladdad';
      }
    } else if (act === 'epdl') {
      var de = Detail.episodes[i],
        dsi = Detail.item;
      if (!de) return;
      var dseason = Detail.seasons[Detail.seasonIdx],
        dnum = de.episode_num || i + 1,
        dx = de.container_extension || 'mp4';
      if (DL.find(DL.key('series', dsi.series_id, de.id))) {
        toast('Redan nedladdat – se Nedladdningar');
        return;
      }
      DL.add({
        kind: 'series',
        id: dsi.series_id,
        name: dsi.name,
        img: posterOf(dsi),
        cat: withCat(dsi, Detail.info).category_id,
        ext: dx,
        title: displayTitle(dsi.name) + ' S' + dseason + 'E' + dnum,
        ep: {
          id: de.id,
          season: dseason,
          num: dnum,
          title: de.title || ''
        },
        url: BASE + '/series/' + U + '/' + P + '/' + de.id + '.' + dx
      });
      el.textContent = '✓';
    } else if (act === 'dlplay') DL.play(i);else if (act === 'bcats') {
      var BL = S[S.section];
      if (BL) {
        BL.grid = true;
        renderLib(BL.kind);
      }
    } else if (act === 'bback') {
      var BL2 = S[S.section];
      if (BL2) {
        BL2.grid = false;
        renderLib(BL2.kind);
      }
    } else if (act === 'dldel') {
      var dd = DL.all()[i];
      if (dd) {
        DL.remove(dd.k);
        toast('Borttagen');
        DL.render();
      }
    } else if (act === 'more') {
      var mi = Detail.more[i];
      if (mi) openDetail(mi, Detail.moreKind || 'movie');
    } else if (act === 'nextnow') NextUp.go();else if (act === 'nextcancel') NextUp.cancel(true);else if (act === 'guide') openGuide(S.live.list, liveHeader(), i);else if (act === 'archive') openArchive(S.live.list[i]);else if (act === 'gprog') Guide.activate(+el.getAttribute('data-r'), +el.getAttribute('data-k'));else if (act === 'aday') Archive.day(i);else if (act === 'aprog') Archive.play(i);else if (act === 'hitem') Home.activate(+el.getAttribute('data-r'), i);else if (act === 'hedit') Home.toggleEdit(+el.getAttribute('data-r'));else if (act === 'close') {
      if (Detail.item) S.fwd.push({
        t: 'detail',
        item: Detail.item,
        kind: Detail.kind
      });
      closeOverlay();
    } else if (act === 'login') doLogin();else if (act === 'restart') restartApp();else if (el.tagName === 'INPUT') el.focus();
  }
  var folderLater = debounce(function (i) {
    selectFolder(i);
  }, 250);
  var navLater = debounce(function (sec) {
    if (groupOf(document.activeElement) === 'nav') showSection(sec, false);
  }, 300);
  function onFocus(el) {
    var act = el.getAttribute('data-act'),
      i = +el.getAttribute('data-i');
    if (act === 'nav') navLater(el.getAttribute('data-sec'));else if (act === 'folder') {
      $$('#folder-list .folder').forEach(function (f, j) {
        f.classList.toggle('sel', j === i);
      });
      folderLater(i);
    } else if (act === 'channel') focusChannel(i);else if (act === 'group') previewGroup(i);else if (act === 'chip') selectChip(i);else if (act === 'item') focusItem(i);else if (act === 'gprog') Guide.focus(+el.getAttribute('data-r'), +el.getAttribute('data-k'));else if (act === 'aday') Archive.day(i);else if (act === 'hitem' || act === 'svc') {
      if (el.getAttribute('data-r') != null) rowImgs('hrow-', +el.getAttribute('data-r'));
    } else if (act === 'ritem' || act === 'rall') rowImgs('rrow-', +el.getAttribute('data-r'));else if (act === 'season') Detail.selectSeason(i);
  }

  /* ---------------- Sektioner ---------------- */
  /* ---------------- Minnesvakt ---------------- */
  var APP_START = Date.now(),
    REFRESH_MS = (C.autoRefreshHours || 3) * 3600000,
    STATE_KEY = 'iptv_restore';
  function freeMemory(nextSec) {
    if (nextSec !== 'search' && nextSec !== 'movie' && nextSec !== 'series' && nextSec !== 'room') SIdx.mem = {};
    // Håll bara ett film/serie-bibliotek i minnet åt gången.
    if (nextSec === 'movie') S.series = null;else if (nextSec === 'series') S.movie = null;else if (nextSec !== 'room') {
      S.movie = null;
      S.series = null;
      S.search.res = null;
    }
    if (nextSec !== 'room') S.room = null;
    VL.s = {};
  }
  function restartApp() {
    lsSet(STATE_KEY, {
      section: S.section === 'room' ? 'svc' : S.section || 'home',
      t: Date.now()
    });
    toast('Frigör minne…', 1500);
    setTimeout(function () {
      location.reload();
    }, 400);
  }
  function maybeRefresh() {
    if (Date.now() - APP_START < REFRESH_MS || Player.open || !overlay.classList.contains('hidden') || Menu.el) return;
    restartApp();
  }
  function showSection(sec, moveFocus) {
    if (kidsOn() && !/^(movie|series|account|mylist|dl)$/.test(sec)) sec = 'movie';
    try {
      document.body.setAttribute('data-sec', sec);
    } catch (e) {}
    if (S.section !== sec) {
      var t0 = Perf.on ? performance.now() : 0;
      freeMemory(sec);
      S.section = sec;
      setTimeout(maybeRefresh, 300);
      var navSec = sec === 'room' ? 'svc' : sec;
      $$('.nav-item').forEach(function (n) {
        n.classList.toggle('active', n.getAttribute('data-sec') === navSec);
      });
      var tabSec = /^(home|movie|series|live)$/.test(sec);
      document.body.classList.toggle('tabsec', tabSec);
      $$('.ptab').forEach(function (n) {
        n.classList.toggle('sel', n.getAttribute('data-sec') === sec);
      });
      if (tabSec && sec !== 'home') {
        var hn = $('.nav-item[data-sec="home"]');
        if (hn) hn.classList.add('active2');
      } else {
        var hn2 = $('.nav-item.active2');
        if (hn2) hn2.classList.remove('active2');
      }
      S.groupFocus = {
        nav: S.groupFocus.nav
      };
      main.innerHTML = '';
      if (sec === 'live') renderLive();else if (sec === 'account') {
        renderLogin('');
        phoneStatus();
      } else if (sec === 'search') renderSearch();else if (sec === 'home') Home.render();else if (sec === 'mylist') MyList.render();else if (sec === 'dl') DL.render();else if (sec === 'hot') Hot.render();else if (sec === 'svc') Svc.render();else if (sec === 'quran') Quran.render();else if (sec === 'room') Room.render();else renderLib(sec);
      if (Perf.on) requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          Perf.d.page = performance.now() - t0;
        });
      });
    }
    if (moveFocus) {
      var first = $('#main .chip.sel') || $('#main .folder.sel') || $('#main .focusable');
      if (first) focusEl(first);
    }
  }
  function stateScreen(title, text, spin) {
    main.innerHTML = '<div class="state">' + (spin ? '<div class="spinner"></div>' : '') + '<h2>' + esc(title) + '</h2>' + (text ? '<p>' + text + '</p>' : '') + '</div>';
  }

  /* ---------------- Live-tv: data ---------------- */
  function buildFolder(def, all, cats) {
    var cm = (def.categories || []).map(matcher),
      chm = (def.channels || []).map(matcher),
      ex = (def.exclude || []).map(matcher),
      ok = null,
      id,
      i,
      c;
    if (cm.length) {
      ok = {};
      for (id in cats) if (anyMatch(cm, cats[id]) && !(ex.length && anyMatch(ex, cats[id]))) ok[id] = 1;
    }
    var pool = [];
    for (i = 0; i < all.length; i++) {
      c = all[i];
      if (ok && !ok[c.category_id]) continue;
      if (ex.length && anyMatch(ex, c.name)) continue;
      if (chm.length && !anyMatch(chm, c.name)) continue;
      pool.push(c);
    }
    if (def.dedupe !== false) pool = dedupeChannels(pool);
    var out = [],
      used = {};
    if (chm.length) {
      chm.forEach(function (m) {
        for (var k = 0; k < pool.length; k++) if (!used[pool[k].stream_id] && m(pool[k].name)) {
          used[pool[k].stream_id] = 1;
          out.push(pool[k]);
          break;
        }
      });
    } else out = pool;
    // Kanaler i "pin" läggs först, i den ordning de står.
    if (def.pin && def.pin.length) {
      var top = [],
        seen = {};
      def.pin.map(matcher).forEach(function (m) {
        out.forEach(function (ch) {
          if (!seen[ch.stream_id] && m(ch.name)) {
            seen[ch.stream_id] = 1;
            top.push(ch);
          }
        });
      });
      out = top.concat(out.filter(function (ch) {
        return !seen[ch.stream_id];
      }));
    }
    return {
      channels: def.max > 0 ? out.slice(0, def.max) : out,
      cats: ok && !chm.length ? ok : null
    };
  }
  function favFolder() {
    return {
      name: '★ Favoriter',
      fav: true,
      channels: favs().live
    };
  }
  function lazyFolders(folders) {
    if (C.sportFolder !== false) folders.push({
      name: 'Sport',
      lazy: 'sport'
    });
    if (C.otherFolder !== false) folders.push({
      name: 'Övrigt',
      lazy: 'other'
    });
    return folders;
  }

  // Hela kanallistan hämtas bara när den behövs (Sport, Övrigt, sök eller gammal sparad lista).
  function loadLive() {
    if (S.live.loading) return S.live.loading;
    S.live.loading = api('get_live_categories').then(function (cl) {
      var cats = {},
        adult = {},
        ha = hideAdult(),
        all = [];
      (cl || []).forEach(function (c) {
        cats[c.category_id] = c.category_name;
        if (ha && ADULT.test(c.category_name)) adult[c.category_id] = 1;
      });
      return apiScan('get_live_streams', '', function (s) {
        if (!s || s.stream_id == null || adult[s.category_id]) return;
        var n = String(s.name || '');
        if (isSeparator(n) || ha && ADULT.test(n)) return;
        var ch = {
          stream_id: s.stream_id,
          name: n,
          stream_icon: s.stream_icon || '',
          category_id: s.category_id
        };
        if (+s.tv_archive === 1) ch.ar = +s.tv_archive_duration || 1;
        all.push(ch);
      }, function (p) {
        var el = $('#live-prog');
        if (el) el.textContent = 'Hämtar alla kanaler… ' + Math.round(p * 100) + ' %';
      }).then(function () {
        var used = {},
          usedCats = {},
          folders = [favFolder()],
          cache = [];
        (C.liveFolders || []).forEach(function (def) {
          var b = buildFolder(def, all, cats),
            k;
          b.channels.forEach(function (c) {
            used[c.stream_id] = 1;
          });
          if (b.cats) for (k in b.cats) usedCats[k] = 1;
          folders.push({
            name: def.name,
            channels: b.channels
          });
          cache.push({
            name: def.name,
            channels: b.channels
          });
        });
        S.live.all = all;
        S.live.cats = cats;
        S.live.used = used;
        S.live.usedCats = usedCats;
        S.live.folders = lazyFolders(folders);
        S.live.loaded = true;
        S.live.cacheT = Date.now();
        if (!lsSet(LIVE_CACHE, {
          t: Date.now(),
          folders: cache
        })) {
          try {
            localStorage.removeItem(LIVE_CACHE);
          } catch (e) {}
        }
      });
    });
    S.live.loading.catch(function () {
      S.live.loading = null;
    });
    return S.live.loading;
  }
  // Sport och Övrigt räknas fram först när mappen öppnas.
  function buildLazy(f) {
    var L = S.live,
      sportCat = {},
      id,
      list = [],
      i,
      c,
      sp;
    for (id in L.cats) if (SPORT_CAT.test(L.cats[id])) sportCat[id] = 1;
    for (i = 0; i < L.all.length; i++) {
      c = L.all[i];
      sp = sportCat[c.category_id] || SPORT_CH.test(c.name);
      if (f.lazy === 'sport') {
        if (sp) list.push(c);
      } else if (!sp && !L.used[c.stream_id] && !L.usedCats[c.category_id]) list.push(c);
    }
    f.groups = groupByCountry(list, L.cats);
    if (f.lazy === 'sport') {
      // Svensk hockey överst: TV4 Hockey + matcher från SHL/Hockeyallsvenskan/Hockeyettan (tomma platser döljs)
      var hk = [];
      for (i = 0; i < L.all.length; i++) {
        c = L.all[i];
        var cn = L.cats[c.category_id] || '',
          nm = c.name || '';
        var se = /^SE\b|SWEDEN|SVERIGE|SVENSK/i.test(cn) || /^SE:/i.test(nm);
        if (!se || !/HOCKEY|\bSHL\b|ALLSVENSKAN|ISHOCKEY/i.test(nm + ' ' + cn)) continue;
        if (/NO EVENT|^#+|^\s*:?\s*Hockeyettan\s+\d+\s*$/i.test(nm)) continue;
        hk.push(c);
      }
      hk.sort(function (x, y) {
        var tx = /TV4 HOCKEY/i.test(x.name) ? 0 : 1,
          ty = /TV4 HOCKEY/i.test(y.name) ? 0 : 1;
        return tx - ty;
      });
      if (hk.length) f.groups.unshift({
        name: '🏒 Svensk hockey',
        raw: hk,
        channels: null
      });
    }
  }
  function groupChannels(g) {
    if (!g.channels) {
      g.channels = dedupeChannels(g.raw);
      g.raw = null;
    }
    return g.channels;
  }
  function groupSize(g) {
    return (g.channels || g.raw).length;
  }
  function folderCount(f) {
    if (f.groups) return f.groups.reduce(function (n, g) {
      return n + groupSize(g);
    }, 0);
    return f.channels ? f.channels.length : '';
  }
  function renderLive() {
    if (!S.live.loaded && !S.live.folders.length) {
      var cache = lsGet(LIVE_CACHE, null);
      if (cache && cache.folders) {
        S.live.folders = lazyFolders([favFolder()].concat(cache.folders));
        S.live.cacheT = cache.t || 0;
      }
    }
    if (!S.live.folders.length) {
      stateScreen('Hämtar kanaler…', '<span id="live-prog"></span>', true);
      loadLive().then(function () {
        if (S.section === 'live') renderLive();
      }).catch(function (e) {
        stateScreen('Kunde inte hämta kanaler', esc(e.message));
      });
      return;
    }
    // Sparad lista äldre än ett dygn uppdateras i bakgrunden.
    if (!S.live.loaded && !S.live.loading && Date.now() - (S.live.cacheT || 0) > 24 * 3600000) loadLive().then(liveRefreshed).catch(function () {});
    if (S.live.folderIdx === 0 && !S.live.folders[0].channels.length && S.live.folders.length > 1) S.live.folderIdx = 1;
    main.innerHTML = '<div class="live">' + '<div class="col folders"><h3>Mappar</h3><div class="list sy" id="folder-list" data-group="folders">' + S.live.folders.map(function (f, i) {
      return '<div class="folder focusable" tabindex="-1" data-act="folder" data-i="' + i + '">' + esc(f.name) + '<small>' + folderCount(f) + '</small></div>';
    }).join('') + '</div></div>' + '<div class="col channels"><h3 id="ch-head"></h3>' + '<div class="chup hidden" data-group="chup"><div class="folder grp up focusable" tabindex="-1" data-act="groupup" id="ch-up">‹ Alla länder</div></div>' + '<div class="list vl" id="ch-list" data-group="channels"></div></div>' + '<div class="preview" id="preview"></div>' + '</div>';
    selectFolder(S.live.folderIdx, true);
  }
  function updateFolderCounts() {
    $$('#folder-list .folder').forEach(function (el, i) {
      var f = S.live.folders[i];
      if (f) el.querySelector('small').textContent = folderCount(f);
    });
  }
  function liveRefreshed() {
    if (S.section !== 'live' || !$('#folder-list')) return;
    var inChannels = groupOf(document.activeElement) === 'channels';
    updateFolderCounts();
    if (!inChannels) renderChannelColumn();
  }
  function liveHeader() {
    var f = S.live.folders[S.live.folderIdx];
    if (!f) return '';
    return f.groups && S.live.groupIdx >= 0 ? f.name + ' › ' + f.groups[S.live.groupIdx].name : f.name;
  }
  function selectFolder(i, force) {
    if (i === S.live.folderIdx && !force) return;
    S.live.folderIdx = i;
    S.live.groupIdx = -1;
    $$('#folder-list .folder').forEach(function (el, j) {
      el.classList.toggle('sel', j === i);
    });
    renderChannelColumn();
  }
  var CH_VL = {
    rowH: 86,
    padX: 6,
    padY: 6,
    padB: 30,
    buf: 5,
    lead: 2
  };
  function chMsg(html) {
    S.live.list = [];
    VL.clear('ch', $('#ch-list'), '<div class="empty">' + html + '</div>');
  }
  function renderChannelColumn() {
    var f = S.live.folders[S.live.folderIdx],
      list = $('#ch-list');
    if (!f || !list) return;
    $('#ch-head').textContent = liveHeader();
    S.groupFocus.channels = null;
    $('#preview').innerHTML = '';
    $('.chup').classList.toggle('hidden', !(f.lazy && S.live.groupIdx >= 0));
    if (f.lazy && !f.groups) {
      if (!S.live.loaded) {
        chMsg('<span id="live-prog">Hämtar alla kanaler…</span>');
        loadLive().then(liveRefreshed).catch(function (e) {
          if ($('#ch-list') && !S.live.loaded) chMsg('Kunde inte hämta kanalerna: ' + esc(e.message));
        });
        return;
      }
      buildLazy(f);
      updateFolderCounts();
    }
    if (f.groups && S.live.groupIdx < 0) {
      if (!f.groups.length) {
        chMsg('Inga kanaler här.');
        return;
      }
      S.live.list = [];
      VL.init('ch', list, f.groups.length, function (j) {
        var g = f.groups[j];
        return '<div class="folder grp focusable" tabindex="-1" data-act="group" data-i="' + j + '">' + esc(g.name) + '<small>' + groupSize(g) + '</small></div>';
      }, CH_VL);
      $('#preview').innerHTML = '<div class="pv-name">' + esc(f.name) + '</div><div class="empty">Välj ett land.</div>';
      return;
    }
    var chans = f.groups ? groupChannels(f.groups[S.live.groupIdx]) : f.channels;
    if (!chans.length) {
      chMsg(f.fav ? 'Inga favoriter än. Högerklicka på en kanal, eller tryck på den gula knappen, för att lägga till den.' : 'Inga kanaler matchade. Justera sökorden för "' + esc(f.name) + '".');
      return;
    }
    S.live.list = chans;
    var fid = {};
    VL.init('ch', list, chans.length, function (j) {
      var c = chans[j];
      return '<div class="ch focusable' + (fid[c.stream_id] ? ' fav' : '') + '" tabindex="-1" data-act="channel" data-i="' + j + '">' + '<span class="num">' + (j + 1) + '</span><span class="logo">' + img(c.stream_icon, j, false) + '</span>' + '<span class="name">' + esc(c.name) + (c.ar ? '<i class="arc">arkiv</i>' : '') + '</span></div>';
    }, {
      rowH: CH_VL.rowH,
      padX: CH_VL.padX,
      padY: CH_VL.padY,
      padB: CH_VL.padB,
      buf: CH_VL.buf,
      lead: CH_VL.lead,
      refresh: function refresh() {
        fid = {};
        favs().live.forEach(function (c) {
          fid[c.stream_id] = 1;
        });
      }
    });
    previewChannel(0);
  }
  function openGroup(i) {
    S.live.groupIdx = i;
    renderChannelColumn();
    focusEl(VL.el('ch', 0));
  }
  function closeGroup() {
    var gi = S.live.groupIdx;
    S.live.groupIdx = -1;
    renderChannelColumn();
    focusEl(VL.el('ch', Math.max(0, gi)));
  }
  var previewLater = debounce(function (i) {
    previewChannel(i);
  }, 180);
  function focusChannel(i) {
    previewLater(i);
  }
  function previewGroup(i) {
    var f = S.live.folders[S.live.folderIdx],
      g = f && f.groups && f.groups[i];
    if (!g || !$('#preview')) return;
    $('#preview').innerHTML = '<div class="pv-name">' + esc(g.name) + '</div><div class="empty">' + groupSize(g) + ' kanaler.</div>';
  }
  var loadEpg = debounce(function (c) {
    api('get_short_epg', '&stream_id=' + c.stream_id + '&limit=2').then(function (d) {
      var box = $('#epg');
      if (!box || box.getAttribute('data-id') != c.stream_id) return;
      var l = d && d.epg_listings || [];
      if (!l.length) {
        box.innerHTML = '<div class="empty">Ingen tv-tablå för kanalen.</div>';
        return;
      }
      box.innerHTML = l.map(function (p, n) {
        var st = new Date(p.start_timestamp * 1000),
          en = new Date(p.stop_timestamp * 1000);
        var pct = n === 0 ? Math.max(0, Math.min(100, (Date.now() - st) / (en - st) * 100)) : 0;
        return '<div class="epg-now"><div class="epg-label">' + (n === 0 ? 'Nu' : 'Sedan') + '</div>' + '<div class="epg-title">' + esc(b64(p.title)) + '</div><div class="epg-time">' + hhmm(st) + '–' + hhmm(en) + '</div>' + (n === 0 ? '<div class="epg-bar"><div style="width:' + pct + '%"></div></div><div class="epg-desc">' + esc(b64(p.description)) + '</div>' : '') + '</div>';
      }).join('');
    }).catch(function () {
      var box = $('#epg');
      if (box) box.innerHTML = '<div class="empty">Ingen tv-tablå för kanalen.</div>';
    });
  }, 400);
  function previewChannel(i) {
    var c = S.live.list[i];
    if (!c || !$('#preview') || S.section !== 'live') return;
    $('#preview').innerHTML = '<div class="pv-logo">' + (c.stream_icon ? '<img src="' + esc(c.stream_icon) + '" onerror="this.style.visibility=\'hidden\'">' : '') + '</div>' + '<div class="pv-name">' + esc(c.name) + '</div><div id="epg" data-id="' + c.stream_id + '"></div>' + '<div class="pv-btns" data-group="pv"><div class="btn focusable" tabindex="-1" data-act="guide" data-i="' + i + '">Tv-guide</div>' + (c.ar ? '<div class="btn focusable" tabindex="-1" data-act="archive" data-i="' + i + '">Tv-arkiv (' + c.ar + ' dgr)</div>' : '') + '</div>' + '<div class="hint">Högerklick eller gul knapp: favorit</div>';
    loadEpg(c);
  }
  function liveUrl(c, fmt) {
    return BASE + '/live/' + U + '/' + P + '/' + c.stream_id + '.' + fmt;
  }

  /* ---------------- Filmer och serier ---------------- */
  // Bara kategorierna hämtas när du öppnar Filmer/Serier. Titlar hämtas en kategori i taget och
  // läses post för post. Hela katalogen läses bara när du själv ber om det (sök, topplistor utan
  // passande kategorier) och hålls aldrig kvar i minnet.
  function libState(kind) {
    return {
      kind: kind,
      loaded: false,
      loading: null,
      cats: [],
      okCat: {},
      catData: {},
      catOrder: [],
      chips: [],
      chipIdx: -1,
      items: []
    };
  }
  function lib(kind) {
    if (!S[kind]) S[kind] = libState(kind);
    return S[kind];
  }
  var ADULT = /XXX|ADULT|\b18\+|FOR ADULTS|PORN|EROTIC|PLAYBOY|HUSTLER|BRAZZERS|PRIVATE TV/i;
  function hideAdult() {
    return C.hideAdult !== false;
  }
  function hideMatchers() {
    var m = (C.vodHide || []).map(matcher);
    if (hideAdult()) m.push(function (s) {
      return ADULT.test(s || '');
    });
    return m;
  }
  var HIDE = null,
    hidePre = {},
    TITLE_HIDE = null;
  function preHidden(pre) {
    if (!HIDE) HIDE = hideMatchers();
    if (!(pre in hidePre)) hidePre[pre] = anyMatch(HIDE, pre);
    return hidePre[pre];
  }
  function compactVod(isM, s) {
    return isM ? {
      stream_id: s.stream_id,
      name: s.name,
      stream_icon: s.stream_icon || '',
      category_id: s.category_id,
      rating: s.rating,
      added: s.added,
      container_extension: s.container_extension,
      genre: s.genre || undefined
    } : {
      series_id: s.series_id,
      name: s.name,
      cover: s.cover || '',
      category_id: s.category_id,
      rating: s.rating,
      last_modified: s.last_modified,
      genre: s.genre || undefined
    };
  }
  function vodOk(s, okCat) {
    if (!s || !s.name || s.stream_id == null && s.series_id == null) return false;
    if (okCat && !okCat[s.category_id]) return false;
    if (isSeparator(s.name)) return false;
    var pre = titlePrefix(s.name);
    if (pre && preHidden(pre)) return false;
    if (!TITLE_HIDE) TITLE_HIDE = (C.vodHideTitle || []).map(matcher);
    return !(TITLE_HIDE.length && anyMatch(TITLE_HIDE, s.name));
  }
  function lite(s) {
    var o = {};
    ['stream_id', 'series_id', 'name', 'stream_icon', 'cover', 'rating', 'category_id', 'container_extension', 'added', 'last_modified'].forEach(function (k) {
      if (s[k] != null && s[k] !== '') o[k] = s[k];
    });
    return o;
  }
  function dateKey(kind) {
    return kind === 'movie' ? 'added' : 'last_modified';
  }
  function byNew(kind) {
    var k = dateKey(kind);
    return function (x, y) {
      return (+y[k] || 0) - (+x[k] || 0);
    };
  }
  function byRate(kind) {
    var n = byNew(kind);
    return function (x, y) {
      return (parseFloat(y.rating) || 0) - (parseFloat(x.rating) || 0) || n(x, y);
    };
  }
  function loadLib(L) {
    if (L.loading) return L.loading;
    var isM = L.kind === 'movie';
    L.loading = api(isM ? 'get_vod_categories' : 'get_series_categories').then(function (res) {
      if (!HIDE) HIDE = hideMatchers();
      if (res && !Array.isArray(res)) res = Object.keys(res).map(function (k) {
        return res[k];
      });
      var cats = (res || []).filter(function (c) {
        return c && c.category_name && !anyMatch(HIDE, c.category_name) && (!kidsOn() || KIDS_RE.test(c.category_name));
      });
      L.cats = cats;
      L.okCat = {};
      L.catName = {};
      cats.forEach(function (c) {
        L.okCat[c.category_id] = 1;
        L.catName[c.category_id] = c.category_name;
      });
      Svc.update(L.kind, cats);
      var chips = [{
        type: 'search',
        label: 'Sök'
      }];
      if (histAll().some(function (h) {
        return h.type === L.kind;
      })) chips.push({
        type: 'resume',
        label: 'Fortsätt titta'
      });
      if (tmdbKey()) chips.push({
        type: 'trend',
        label: 'Populärt just nu'
      });
      chips.push({
        type: 'best',
        label: 'Bäst ' + new Date().getFullYear()
      });
      chips.push({
        type: 'new',
        label: 'Nytt'
      });
      if (!kidsOn()) (Svc.list() || []).forEach(function (sv) {
        if (sv[L.kind].length) chips.push({
          type: 'svc',
          label: sv.name,
          svc: sv.i,
          color: sv.color
        });
      });
      (C.genres || []).forEach(function (gn) {
        var ms = (gn.keywords || []).map(matcher),
          ids = [];
        cats.forEach(function (c) {
          if (anyMatch(ms, c.category_name)) ids.push(c.category_id);
        });
        if (ids.length) chips.push({
          type: 'genre',
          label: gn.name,
          ids: ids
        });
      });
      chips.push({
        type: 'fav',
        label: '★ Favoriter'
      });
      L.chips = chips;
      L.loaded = true;
    });
    L.loading.catch(function () {
      L.loading = null;
    });
    return L.loading;
  }
  function ensureLib(kind) {
    var L = lib(kind);
    return L.loaded ? Promise.resolve(L) : loadLib(L).then(function () {
      return L;
    });
  }
  var CAT_KEEP = 6;
  function fetchCat(L, id) {
    if (L.catData[id]) {
      L.catOrder = L.catOrder.filter(function (x) {
        return x != id;
      });
      L.catOrder.push(id);
      return Promise.resolve(L.catData[id]);
    }
    var isM = L.kind === 'movie',
      list = [];
    return apiScan(isM ? 'get_vod_streams' : 'get_series', '&category_id=' + encodeURIComponent(id), function (s) {
      if (s && s.category_id == id && vodOk(s, null)) list.push(compactVod(isM, s));
    }).then(function () {
      L.catData[id] = list;
      L.catOrder.push(id);
      while (L.catOrder.length > CAT_KEEP) delete L.catData[L.catOrder.shift()];
      return list;
    });
  }
  // Hämtar flera kategorier en i taget (aldrig parallellt – sparar minne och processor).
  function fetchCats(L, ids, onProg) {
    var out = [];
    return ids.reduce(function (p, id, k) {
      return p.then(function () {
        if (onProg) onProg(k / ids.length);
        return fetchCat(L, id).then(function (items) {
          out.push({
            id: id,
            items: items
          });
        }, function () {});
      });
    }, Promise.resolve()).then(function () {
      return out;
    });
  }
  function mergeLists(lists) {
    var m = [];
    lists.forEach(function (l) {
      for (var i = 0; i < l.items.length; i++) m.push(l.items[i]);
    });
    return m;
  }
  // Läser hela katalogen post för post. onItem får en kompakt post; inget sparas här.
  function fullScan(kind, onItem, onProg) {
    return ensureLib(kind).then(function (L) {
      var isM = kind === 'movie';
      return apiScan(isM ? 'get_vod_streams' : 'get_series', '', function (s) {
        if (vodOk(s, L.okCat)) onItem(compactVod(isM, s));
      }, onProg);
    });
  }
  /* Telefonservern: om "Starta TV-server" körs på telefonen hittar appen den själv via hotspoten
     och låter telefonen göra det tunga jobbet. Svarar den inte används TV:ns eget sätt. */
  var Phone = {
    PORT: 8790,
    ip: null,
    ok: false,
    t: 0,
    job: null,
    xhr: function xhr(url, ms, body) {
      return new Promise(function (res, rej) {
        var x = new XMLHttpRequest();
        x.open(body != null ? 'POST' : 'GET', url, true);
        x.timeout = ms;
        if (body != null) try {
          x.setRequestHeader('Content-Type', 'text/plain');
        } catch (e) {}
        x.onload = function () {
          if (x.status !== 200) {
            rej(new Error('Telefonen svarade ' + x.status));
            return;
          }
          try {
            res(JSON.parse(x.responseText));
          } catch (e) {
            rej(e);
          }
        };
        x.onerror = x.ontimeout = function () {
          rej(new Error('Telefonen svarar inte'));
        };
        x.send(body != null ? body : null);
      });
    },
    url: function url(p) {
      return 'http://' + Phone.ip + ':' + Phone.PORT + p;
    },
    luna: function luna() {
      return new Promise(function (res) {
        var done = false,
          fin = function fin(v) {
            if (!done) {
              done = true;
              res(v);
            }
          };
        try {
          var b = new PalmServiceBridge();
          b.onservicecallback = function (m) {
            try {
              var j = JSON.parse(m),
                w = j.wifi || {},
                d = j.wired || {};
              fin([w.gateway, d.gateway, w.ipAddress, d.ipAddress]);
            } catch (e) {
              fin([]);
            }
          };
          b.call('luna://com.palm.connectionmanager/getStatus', '{}');
        } catch (e) {
          fin([]);
        }
        setTimeout(function () {
          fin([]);
        }, 1500);
      });
    },
    cands: function cands() {
      if (IS_APK) return Promise.resolve(['127.0.0.1']); // Termux-servern är valfri (TMDB-påfyllning, snabbsök)
      if (IS_PHONE) return Promise.resolve([location.hostname]);
      return Phone.luna().then(function (l) {
        var out = [],
          add = function add(ip) {
            if (ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip) && out.indexOf(ip) < 0) out.push(ip);
          };
        add(lsGet('iptv_phone', ''));
        add(l[0]);
        add(l[1]);
        [l[2], l[3]].forEach(function (ip) {
          if (ip) add(ip.replace(/\.\d+$/, '.1'));
        });
        add('192.168.43.1');
        return out;
      });
    },
    // Letar efter telefonen (högst en gång per minut om den inte hittats).
    // check(): finns full Termux-server (sök, TMDB …)? any(): finns någon server alls (räcker för synk)?
    any: function any(force) {
      return Phone.check(force).then(function () {
        return Phone.ok;
      });
    },
    check: function check(force) {
      if (Phone.ok && !force) return Promise.resolve(!Phone.lite);
      if (Phone.job) return Phone.job;
      if (!force && Date.now() - Phone.t < 60000) return Promise.resolve(false);
      Phone.t = Date.now();
      var job = Phone.job = Phone.cands().then(function (ips) {
        return new Promise(function (res) {
          var left = ips.length,
            won = false;
          if (!left) res(false);
          ips.forEach(function (ip) {
            Phone.xhr('http://' + ip + ':' + Phone.PORT + '/ping', 900).then(function (r) {
              if (!won && r && r.app === 'miniptv') {
                won = true;
                Phone.ip = ip;
                Phone.ok = true;
                Phone.lite = !!r.lite;
                lsSet('iptv_phone', ip);
                res(!Phone.lite);
              }
            }, function () {}).then(function () {
              if (--left === 0 && !won) {
                Phone.ok = false;
                res(false);
              }
            });
          });
        });
      });
      var done = function done() {
        Phone.job = null;
      };
      job.then(done, done);
      return job;
    },
    // Årets och fjolårets titlar plus de nyaste, uträknat på telefonen.
    list: function list(kind) {
      var url = 'http://' + Phone.ip + ':' + Phone.PORT + '/tops?kind=' + kind + '&server=' + encodeURIComponent(BASE) + '&username=' + U + '&password=' + P;
      return Phone.xhr(url, 300000).then(function (r) {
        if (r.error) throw new Error(r.error);
        return r.items || [];
      }, function (e) {
        Phone.ok = false;
        throw e;
      });
    },
    // Tjänstens titlar enligt TMDB, sorterade på telefonen (startar sorteringen första gången).
    svc: function svc(kind, code) {
      var url = 'http://' + Phone.ip + ':' + Phone.PORT + '/svc?kind=' + kind + '&svc=' + code + '&tmdb=' + encodeURIComponent(tmdbKey()) + '&server=' + encodeURIComponent(BASE) + '&username=' + U + '&password=' + P;
      return Phone.xhr(url, 300000).then(function (r) {
        if (r.error) throw new Error(r.error);
        return r;
      });
    },
    search: function search(kind, q, max) {
      var c = loadCreds() || {};
      var url = 'http://' + Phone.ip + ':' + Phone.PORT + '/search?kind=' + kind + '&q=' + encodeURIComponent(q) + '&max=' + max + '&server=' + encodeURIComponent(BASE) + '&username=' + U + '&password=' + P;
      return Phone.xhr(url, 300000).then(function (r) {
        if (r.error) throw new Error(r.error);
        return r.items || [];
      }, function (e) {
        Phone.ok = false;
        throw e;
      });
    }
  };

  /* Sökregister: katalogens titlar sparas på TV:n (IndexedDB) som två långa textsträngar –
     en med sökbara namn, en med kortdata – en rad per titel. Byggs en gång (var tredje dag) och
     söks sedan på under en sekund utan att tusentals objekt skapas i minnet. */
  var SIdx = {
    TTL: 3 * 86400000,
    mem: {},
    job: {},
    db: null,
    open: function open() {
      if (SIdx.db) return SIdx.db;
      SIdx.db = new Promise(function (res) {
        try {
          var r = window.indexedDB.open('iptv', 1);
          r.onupgradeneeded = function () {
            r.result.createObjectStore('kv');
          };
          r.onsuccess = function () {
            res(r.result);
          };
          r.onerror = function () {
            res(null);
          };
        } catch (e) {
          res(null);
        }
      });
      return SIdx.db;
    },
    load: function load(key) {
      return SIdx.open().then(function (db) {
        if (!db) return null;
        return new Promise(function (res) {
          try {
            var g = db.transaction('kv', 'readonly').objectStore('kv').get(key);
            g.onsuccess = function () {
              res(g.result || null);
            };
            g.onerror = function () {
              res(null);
            };
          } catch (e) {
            res(null);
          }
        });
      });
    },
    save: function save(key, val) {
      return SIdx.open().then(function (db) {
        if (!db) return;
        try {
          db.transaction('kv', 'readwrite').objectStore('kv').put(val, key);
        } catch (e) {}
      });
    },
    clear: function clear() {
      SIdx.mem = {};
      SIdx.open().then(function (db) {
        if (db) try {
          db.transaction('kv', 'readwrite').objectStore('kv').clear();
        } catch (e) {}
      });
    },
    clean: function clean(s) {
      return String(s == null ? '' : s).replace(/[\t\n\r]/g, ' ');
    },
    build: function build(kind, onProg, extra) {
      var keys = [],
        data = [],
        isM = kind === 'movie';
      return fullScan(kind, function (s) {
        if (extra) extra(s);
        keys.push(titleKey(s.name));
        data.push([isM ? s.stream_id : s.series_id, SIdx.clean(s.name), SIdx.clean(isM ? s.stream_icon : s.cover), s.category_id, s.rating || '', (isM ? s.added : s.last_modified) || '', isM ? s.container_extension || '' : ''].join('\t'));
      }, onProg).then(function () {
        var v = {
          t: Date.now(),
          n: keys.length,
          k: keys.join('\n'),
          d: data.join('\n')
        };
        keys = data = null;
        SIdx.save('sidx_' + kind, v);
        return v;
      });
    },
    get: function get(kind, onProg) {
      var m = SIdx.mem[kind];
      if (m && Date.now() - m.t < SIdx.TTL) return Promise.resolve(m);
      if (SIdx.job[kind]) return SIdx.job[kind];
      var job = SIdx.job[kind] = SIdx.load('sidx_' + kind).then(function (v) {
        if (v && v.k != null && Date.now() - v.t < SIdx.TTL) return v;
        return SIdx.build(kind, onProg);
      }).then(function (v) {
        SIdx.mem[kind] = v;
        return v;
      });
      var done = function done() {
        delete SIdx.job[kind];
      };
      job.then(done, done);
      return job;
    },
    // Sök utan att dela upp strängarna: hitta träffar i namnsträngen och räkna fram radnumren.
    find: function find(v, q, max, okCat) {
      var key = titleKey(q),
        K = v.k,
        D = v.d,
        lines = [],
        pos = 0,
        line = 0,
        p,
        nl,
        ls;
      if (!key) return [];
      while (lines.length < max * 3) {
        p = K.indexOf(key, pos);
        if (p < 0) break;
        while ((nl = K.indexOf('\n', pos)) >= 0 && nl < p) {
          line++;
          pos = nl + 1;
        }
        lines.push(line);
        ls = K.indexOf('\n', p);
        if (ls < 0) break;
        pos = ls + 1;
        line++;
      }
      var out = [],
        dl = 0,
        dp = 0,
        isM = v.kind === 'movie';
      for (var i = 0; i < lines.length; i++) {
        while (dl < lines[i]) {
          dp = D.indexOf('\n', dp) + 1;
          dl++;
        }
        var e = D.indexOf('\n', dp),
          f = D.substring(dp, e < 0 ? D.length : e).split('\t');
        if (okCat && !okCat[f[3]]) continue;
        var o = {
          name: f[1],
          category_id: f[3],
          rating: f[4]
        };
        if (isM) {
          o.stream_id = f[0];
          o.stream_icon = f[2];
          o.added = f[5];
          o.container_extension = f[6];
        } else {
          o.series_id = f[0];
          o.cover = f[2];
          o.last_modified = f[5];
        }
        out.push(o);
      }
      return dedupeTitles(out).slice(0, max);
    },
    search: function search(kind, q, max, onProg, okCat) {
      var local = function local() {
        return SIdx.get(kind, onProg).then(function (v) {
          v.kind = kind;
          return SIdx.find(v, q, max, okCat);
        });
      };
      return Phone.check().then(function (ok) {
        if (!ok) return local();
        if (onProg) onProg(-1);
        return ensureLib(kind).then(function (L) {
          return Phone.search(kind, q, max * 4).then(function (items) {
            var out = [];
            items.forEach(function (s) {
              if (vodOk(s, L.okCat) && (!okCat || okCat[s.category_id])) out.push(s);
            });
            return dedupeTitles(out).slice(0, max);
          });
        }).catch(function () {
          return local();
        }); // telefonen försvann: TV:n söker själv
      });
    }
  };
  function dedupeTitles(list) {
    var out = [],
      pos = {};
    list.forEach(function (s) {
      var k = titleKey(s.name) + year(s);
      if (!(k in pos)) {
        pos[k] = out.length;
        out.push(s);
        return;
      }
      if (/^4K/i.test(titlePrefix(out[pos[k]].name)) && !/^4K/i.test(titlePrefix(s.name))) out[pos[k]] = s;
    });
    return out;
  }

  /* Topplistor: Nytt, Bäst i år, På bio, Populärt. Byggs i första hand från leverantörens egna
     nyhets- och biokategorier (små hämtningar). Hela katalogen läses bara om sådana saknas. */
  var TOPS_TTL = 12 * 3600000;
  var CINEMA = /CINEMA|THEAT|\bBIO\b|BOX ?OFFICE|NOW PLAYING/i,
    NEWCAT = /\bNEW\b|\bNYA\b|NYTT|NYHET|LATEST|RECENT|PREMIER|RELEASE/i;
  function tmdbKey() {
    return C.tmdbApiKey || lsGet(TMDB_KEY, '');
  }
  function tmdbTrending(kind) {
    if (!tmdbKey()) return Promise.resolve(null);
    var url = 'https://api.themoviedb.org/3/trending/' + (kind === 'movie' ? 'movie' : 'tv') + '/week?api_key=' + encodeURIComponent(tmdbKey());
    return Promise.all([1, 2, 3].map(function (p) {
      return getJSON(url + '&page=' + p).catch(function () {
        return {};
      });
    })).then(function (res) {
      var rank = {},
        n = 0;
      res.forEach(function (d) {
        (d.results || []).forEach(function (t) {
          [t.title, t.original_title, t.name, t.original_name].forEach(function (c) {
            var k = c && titleKey(c);
            if (k && !(k in rank)) rank[k] = n;
          });
          n++;
        });
      });
      return n ? rank : null;
    });
  }
  function topsAcc(kind, cinemaCats, rank) {
    var yr = new Date().getFullYear(),
      nw = [],
      best = [],
      prev = [],
      yrAll = [],
      cin = [],
      tr = {},
      cmpN = byNew(kind),
      cmpR = byRate(kind);
    function cap(arr, cmp, max) {
      if (arr.length > max * 3) {
        arr.sort(cmp);
        arr.length = max;
      }
    }
    return {
      add: function add(s) {
        nw.push(s);
        cap(nw, cmpN, 500);
        var y = +year(s);
        if (y === yr) {
          yrAll.push(s);
          cap(yrAll, cmpN, 300);
        }
        if (parseFloat(s.rating) > 0) {
          if (y === yr) {
            best.push(s);
            cap(best, cmpR, 300);
          } else if (y === yr - 1) {
            prev.push(s);
            cap(prev, cmpR, 300);
          }
        }
        if (cinemaCats[s.category_id]) {
          cin.push(s);
          cap(cin, cmpN, 120);
        }
        if (rank) {
          var k = titleKey(s.name);
          if (k in rank && !tr[k]) tr[k] = s;
        }
      },
      done: function done(src) {
        // Årets med betyg först; för få? fyll på med förra årets bästa och sedan årets nyaste.
        var b = dedupeTitles(best.sort(cmpR));
        if (b.length < 40) b = b.concat(dedupeTitles(prev.sort(cmpR)));
        if (b.length < 40) b = b.concat(yrAll.sort(cmpN));
        var trend = rank ? Object.keys(tr).sort(function (x, y) {
          return rank[x] - rank[y];
        }).map(function (k) {
          return tr[k];
        }) : [];
        return {
          t: Date.now(),
          src: src,
          rated: best.length + prev.length,
          'new': dedupeTitles(nw.sort(cmpN).slice(0, 500)).slice(0, 200).map(lite),
          best: dedupeTitles(b).slice(0, 150).map(lite),
          cinema: dedupeTitles(cin.sort(cmpN)).slice(0, 40).map(lite),
          trend: trend.slice(0, 60).map(lite)
        };
      }
    };
  }
  var topsJob = {};
  function buildTops(kind, allowFull, onProg) {
    var c = lsGet('iptv_tops2_' + kind, null);
    // En sparad lista från bara nyhetskategorier räcker inte när hela katalogen får läsas och betygen var för få.
    if (c && Date.now() - c.t < TOPS_TTL && !(allowFull && c.src === 'cats' && (c.rated || 0) < 20)) return Promise.resolve(c);
    if (topsJob[kind]) return topsJob[kind];
    var job = topsJob[kind] = ensureLib(kind).then(function (L) {
      var cinemaCats = {},
        pick = [],
        yr = String(new Date().getFullYear());
      L.cats.forEach(function (ct) {
        var n = ct.category_name,
          cin = CINEMA.test(n);
        if (cin) cinemaCats[ct.category_id] = 1;
        if ((cin || NEWCAT.test(n) || n.indexOf(yr) >= 0) && pick.length < 6) pick.push(ct.category_id);
      });
      if (!pick.length && !allowFull && !(Phone.ok && !Phone.lite)) return c;
      return tmdbTrending(kind).then(function (rank) {
        var full = function full() {
          var acc = topsAcc(kind, cinemaCats, rank);
          return (allowFull ? Phone.check() : Promise.resolve(Phone.ok)).then(function (ok) {
            if (ok) return Phone.list(kind).then(function (items) {
              items.forEach(function (s) {
                if (vodOk(s, L.okCat)) acc.add(s);
              });
              return 'phone';
            }, function () {
              return SIdx.build(kind, onProg, acc.add).then(function (v) {
                SIdx.mem[kind] = v;
                return 'full';
              });
            });
            if (!allowFull) return 'cats';
            return SIdx.build(kind, onProg, acc.add).then(function (v) {
              SIdx.mem[kind] = v;
              return 'full';
            });
          }).then(function (src) {
            return acc.done(src);
          });
        };
        var run = pick.length ? fetchCats(L, pick, onProg).then(function (lists) {
          var acc = topsAcc(kind, cinemaCats, rank);
          mergeLists(lists).forEach(acc.add);
          var out = acc.done('cats');
          if (out.rated >= 20 || !(allowFull || Phone.ok && !Phone.lite)) return out;
          return full().then(function (f) {
            f.cinema = out.cinema.length ? out.cinema : f.cinema;
            return f;
          });
        }) : full();
        return run.then(function (out) {
          lsSet('iptv_tops2_' + kind, out);
          return out;
        });
      });
    });
    var clear = function clear() {
      delete topsJob[kind];
    };
    job.then(clear, clear);
    return job;
  }
  // Fortsätt titta / Senast tittade: starta direkt där du var (filmsidan hoppas över),
  // och när du stänger spelaren kommer du tillbaka dit du var.
  function resumeNow(it, kind) {
    Detail.autoplay = true;
    Detail.autoClose = true;
    openDetail(it, kind);
  }
  function resumeItems(L) {
    var key = L.kind === 'movie' ? 'stream_id' : 'series_id';
    return histAll().filter(function (h) {
      return h.type === L.kind;
    }).map(function (h) {
      var it = {
        name: h.name,
        stream_icon: h.img,
        _resume: h
      };
      it[key] = h.id;
      return it;
    });
  }
  function itemsFor(L, chip, onProg) {
    if (chip.type === 'resume') return Promise.resolve(resumeItems(L));
    if (chip.type === 'fav') return Promise.resolve(favs()[L.kind]);
    if (chip.type === 'new' || chip.type === 'best' || chip.type === 'trend') return buildTops(L.kind, true, onProg).then(function (c) {
      return c && c[chip.type] || [];
    });
    if (chip.type === 'search') return Promise.resolve(L.sres || []);
    if (chip.type === 'genre') return fetchCats(L, chip.ids.slice(0, CAT_KEEP), onProg).then(function (ls) {
      return dedupeTitles(mergeLists(ls).sort(byNew(L.kind)));
    });
    return Promise.resolve([]);
  }
  function gridMsg(html) {
    var g = $('#grid');
    if (g) VL.clear('grid', g, '<div class="empty">' + html + '</div>');
  }
  /* ---------------- Bläddra (mobil): Filmer/Serier som rader, som Netflix ----------------
     Toppbild, Fortsätt titta, Topp 10, Populärt, Nytt, Bäst, Tjänster och en rad per genre.
     "Kategorier" öppnar den gamla rutnätsvyn med alla leverantörens kategorier. */
  var Browse = {
    render: function render(L) {
      var kind = L.kind,
        rows = [],
        name = kind === 'movie' ? 'filmer' : 'serier',
        mk = function mk(arr) {
          return (arr || []).map(function (x) {
            var o = {};
            for (var k in x) o[k] = x[k];
            o._kind = kind;
            return o;
          });
        };
      var res = resumeItems(L);
      if (res.length) rows.push({
        label: 'Fortsätt titta',
        kind: kind,
        items: res.slice(0, 15).map(function (x) {
          x._kind = kind;
          return x;
        })
      });
      var t = lsGet('iptv_tops2_' + kind, null) || {};
      var top = t.trend && t.trend.length >= 5 ? t.trend : t.best && t.best.length >= 5 ? t.best : t['new'];
      if (top && top.length >= 5) rows.push({
        label: 'Topp 10 ' + name + ' i dag',
        t10: 1,
        kind: kind,
        items: mk(top.slice(0, 10))
      });
      if (t.trend && t.trend.length) rows.push({
        label: 'Populära ' + name,
        kind: kind,
        items: mk(t.trend.slice(10, 40))
      });
      if (kind === 'movie' && t.cinema && t.cinema.length) rows.push({
        label: 'På bio nu',
        kind: kind,
        items: mk(t.cinema)
      });
      if (t['new'] && t['new'].length) rows.push({
        label: 'Nya ' + name,
        kind: kind,
        items: mk(t['new'].slice(0, 30))
      });
      if (t.best && t.best.length) rows.push({
        label: 'Bäst betyg',
        kind: kind,
        items: mk(t.best.slice(0, 30))
      });
      var svcs = (Svc.list() || []).filter(function (s) {
        return s[kind] && s[kind].length;
      });
      if (svcs.length) rows.push({
        label: 'Tjänster',
        kind: 'svc',
        items: svcs
      });
      Home.rows = rows;
      var h = top && top[0] ? {
        item: mk([top[0]])[0],
        kind: kind,
        tag: 'Topp i dag · ' + (kind === 'movie' ? 'Film' : 'Serie')
      } : null;
      Home.hero = h;
      Home.draw('Hämtar ' + name + '…', true);
      var hm = $('#home');
      if (hm) hm.insertAdjacentHTML('afterbegin', '<div class="bsub"><span class="chip focusable" tabindex="-1" data-act="bcats">Kategorier ▾</span><span class="chip focusable" tabindex="-1" data-act="nav" data-sec="search">Sök</span></div>');
      if (h) heroArt(h.item, kind);
      if (!top && !L.btried) {
        L.btried = true;
        buildTops(kind, false).then(function () {
          if (S.section === kind && !L.grid) Browse.render(L);
        }, function () {});
      }
      Browse.genres(L, rows.length);
    },
    // Genrerader en i taget (leverantörens genrekategorier), läggs till längst ner utan att flytta dig.
    genres: function genres(L, start) {
      var kind = L.kind,
        token = L.btoken = {},
        alive = function alive() {
          return S.section === kind && !L.grid && L.btoken === token;
        };
      var chips = (L.chips || []).filter(function (c) {
        return c.type === 'genre';
      }).slice(0, 10);
      chips.reduce(function (p, c) {
        return p.then(function () {
          if (!alive()) return;
          return itemsFor(L, c).then(function (items) {
            if (!alive() || !items || items.length < 4) return;
            var ri = Home.rows.length,
              row = {
                label: c.label,
                kind: kind,
                items: dedupeTitles(items).slice(0, 20).map(function (x) {
                  var o = lite(x);
                  o._kind = kind;
                  return o;
                })
              };
            Home.rows.push(row);
            var hm = $('#home');
            if (!hm) return;
            var d = document.createElement('div');
            d.innerHTML = '<h3>' + esc(row.label) + '</h3><div class="hrow sx" id="hrow-' + ri + '" data-group="hrow-' + ri + '">' + row.items.map(function (s, j) {
              return cardHtml(s, j, 'hitem', null, false, null).replace('data-act="hitem"', 'data-act="hitem" data-r="' + ri + '"');
            }).join('') + '</div>';
            while (d.firstChild) hm.appendChild(d.firstChild);
          }, function () {});
        });
      }, Promise.resolve());
    }
  };
  function renderLib(kind) {
    var L = lib(kind);
    if (!L.loaded) {
      stateScreen(kind === 'movie' ? 'Hämtar filmer…' : 'Hämtar serier…', '', true);
      loadLib(L).then(function () {
        if (S.section === kind) renderLib(kind);
      }).catch(function (e) {
        stateScreen('Kunde inte hämta biblioteket', esc(e.message));
      });
      return;
    }
    if (IS_PHONE && !L.grid) {
      Browse.render(L);
      return;
    }
    main.innerHTML = '<div class="lib"><div class="hero"><div class="hero-bg" id="hero-bg"></div><div class="hero-in">' + '<div class="hero-title" id="hero-title"></div><div class="hero-meta" id="hero-meta"></div></div></div>' + '<div class="chips sx" data-group="chips">' + (IS_PHONE ? '<div class="chip focusable bback" tabindex="-1" data-act="bback">‹ Översikt</div>' : '') + L.chips.map(function (c, i) {
      return '<div class="chip focusable' + (c.type === 'svc' ? ' svc' : '') + '" tabindex="-1" data-act="chip" data-i="' + i + '"' + (c.color ? ' style="border-color:' + c.color + '"' : '') + '>' + esc(c.label) + '</div>';
    }).join('') + '</div>' + '<div class="gsearch hidden" id="gsearch"><input class="focusable" id="gq" type="text" placeholder="Sök bland ' + (kind === 'movie' ? 'filmer' : 'serier') + '"></div>' + '<div class="grid vl" id="grid" data-group="grid"></div></div>';
    var start = L.chipIdx;
    if (start < 0 || start >= L.chips.length) {
      start = 1;
      while (start < L.chips.length - 1 && L.chips[start].type === 'resume' && !resumeItems(L).length) start++;
    }
    L.chipIdx = -1;
    selectChip(start);
  }
  function bindSearch(input, fn) {
    if (input.getAttribute('data-bound')) return;
    input.setAttribute('data-bound', '1');
    var run = debounce(function () {
      fn(input.value);
    }, 600);
    input.addEventListener('input', run);
    input.addEventListener('keyup', function (e) {
      if (e.keyCode !== K.UP && e.keyCode !== K.DOWN) run();
    });
    input.addEventListener('change', function () {
      fn(input.value);
    });
  }
  var applyChip = debounce(function (L, i) {
    if (S[S.section] !== L || L.chipIdx !== i || !$('#grid')) return;
    var chip = L.chips[i],
      bar = $('#gsearch');
    bar.classList.toggle('hidden', chip.type !== 'search');
    if (chip.type !== 'search') L.sidx = null;
    if (chip.type === 'search') {
      bindSearch($('#gq'), function (q) {
        libSearch(L, q);
      });
      if (L.sres && L.sres.length) fillGrid(L, L.sres);else gridMsg('Skriv vad du letar efter ovanför.');
      return;
    }
    if (chip.type === 'svc') {
      L.items = [];
      gridMsg('Tryck OK eller klicka för att öppna ' + esc(chip.label) + '.');
      return;
    }
    gridMsg('<span id="grid-prog">Hämtar…</span>');
    itemsFor(L, chip, function (p) {
      var el = $('#grid-prog');
      if (el && L.chipIdx === i) el.textContent = 'Hämtar… ' + Math.round(p * 100) + ' %';
    }).then(function (items) {
      if (L.chipIdx !== i || S[S.section] !== L) return;
      if (chip.type === 'trend' && !items.length) {
        // TMDB svarar inte eller inget matchar: visa det nyaste i stället för en tom sida
        var nc = (L.chips || []).filter(function (x) {
          return x.type === 'new';
        })[0];
        if (nc) return itemsFor(L, nc).then(function (it2) {
          if (L.chipIdx === i && S[S.section] === L) fillGrid(L, it2);
        });
        gridMsg('Inga populära titlar hittades hos din leverantör just nu.');
        return;
      }
      fillGrid(L, items);
    }).catch(function (e) {
      if (L.chipIdx === i) gridMsg('Kunde inte hämta: ' + esc(e.message));
    });
  }, 300);
  function matchTitles(all, q, max) {
    var key = titleKey(q),
      out = [];
    for (var i = 0; i < all.length && out.length < max * 2; i++) if (titleKey(all[i].name).indexOf(key) >= 0) out.push(all[i]);
    return dedupeTitles(out).slice(0, max);
  }
  function libSearch(L, q) {
    q = String(q || '').trim();
    if (q.length < 2) {
      gridMsg('Skriv minst två tecken.');
      return;
    }
    gridMsg('<span id="grid-prog">Söker…</span>');
    var isSearch = function isSearch() {
      return S[S.section] === L && L.chips[L.chipIdx] && L.chips[L.chipIdx].type === 'search';
    };
    SIdx.search(L.kind, q, 150, function (p) {
      var el = $('#grid-prog');
      if (el) el.textContent = p < 0 ? 'Söker via telefonen…' : 'Bygger sökregister (bara första gången)… ' + Math.round(p * 100) + ' %';
    }).then(function (res) {
      if (!isSearch()) return;
      L.sres = res;
      if (!L.sres.length) {
        gridMsg('Inga träffar för "' + esc(q) + '".');
        return;
      }
      fillGrid(L, L.sres);
    }).catch(function (e) {
      if (isSearch()) gridMsg('Kunde inte söka: ' + esc(e.message));
    });
  }
  function selectChip(i) {
    var L = S[S.section];
    if (!L || !L.chips || L.chipIdx === i) return;
    L.chipIdx = i;
    $$('.chips .chip[data-act="chip"]').forEach(function (el) {
      el.classList.toggle('sel', +el.getAttribute('data-i') === i);
    });
    applyChip(L, i);
  }
  var GRID_VL = {
    rowH: 383,
    colW: 228,
    gap: 22,
    padX: 40,
    padY: 12,
    padB: 40,
    buf: 1,
    lead: 0
  };
  function fillGrid(L, items) {
    L.items = items;
    S.groupFocus.grid = null;
    var g = $('#grid');
    if (!g) return;
    if (!items.length) {
      var t = L.chips && L.chips[L.chipIdx] && L.chips[L.chipIdx].type;
      gridMsg(t === 'resume' ? 'Här visas det du har börjat titta på.' : t === 'fav' ? 'Inga favoriter än. Högerklicka på en titel, eller tryck på den gula knappen, för att lägga till den.' : 'Inget här ännu.');
      return;
    }
    var fs = {};
    VL.init('grid', g, items.length, function (j) {
      return cardHtml(L.items[j], j, 'item', L.kind, false, fs);
    }, {
      rowH: GRID_VL.rowH,
      colW: GRID_VL.colW,
      gap: GRID_VL.gap,
      padX: GRID_VL.padX,
      padY: GRID_VL.padY,
      padB: GRID_VL.padB,
      buf: GRID_VL.buf,
      lead: 0,
      refresh: function refresh() {
        fs = favSetOf(L.kind);
      }
    });
    focusItemInfo(items[0]);
  }
  function cardHtml(s, j, act, kind, eager, favSet) {
    var h = s._resume,
      extra = '',
      cap = displayTitle(s.name);
    if (h) {
      extra = '<div class="prog"><div style="width:' + (h.dur > 0 ? Math.min(100, h.pos / h.dur * 100) : 0) + '%"></div></div>';
      if (h.ep) cap = 'S' + h.ep.season + ' A' + h.ep.num + '  ' + cap;
    }
    var id = kind === 'movie' ? s.stream_id : s.series_id;
    return '<div class="card focusable' + (favSet && favSet[id] ? ' fav' : '') + '" tabindex="-1" data-act="' + act + '" data-i="' + j + '"' + (kind ? ' data-kind="' + kind + '"' : '') + '><div class="poster"><div class="ph">' + esc(cap) + '</div>' + img(s.stream_icon || s.cover, j, eager) + extra + '</div><div class="cap">' + esc(cap) + '</div></div>';
  }
  function favSetOf(kind) {
    var o = {};
    favs()[kind].forEach(function (x) {
      o[idOf(kind, x)] = 1;
    });
    return o;
  }
  function focusItem(i) {
    var L = S[S.section];
    if (L && L.items) heroLater(L.items[i]);
  }
  var heroLater = debounce(function (s) {
    focusItemInfo(s);
  }, 220);
  function focusItemInfo(s) {
    if (!s || !$('#hero-title')) return;
    var src = s.stream_icon || s.cover || '';
    if (!liteMode()) $('#hero-bg').style.backgroundImage = src ? 'url("' + sized(src, 'w780').replace(/"/g, '%22') + '")' : 'none';
    $('#hero-title').textContent = displayTitle(s.name);
    var r = parseFloat(s.rating),
      y = year(s),
      meta = '';
    if (r > 0) meta += '<span class="rate">★ ' + r.toFixed(1) + '</span>';
    if (y) meta += '<span>' + y + '</span>';
    var pre = titlePrefix(s.name);
    if (pre) meta += '<span class="tag">' + esc(pre) + '</span>';
    $('#hero-meta').innerHTML = meta;
  }

  /* ---------------- Sök ---------------- */
  function renderSearch() {
    main.innerHTML = '<div class="search"><h2>Sök</h2>' + '<input class="focusable" id="q" type="text" placeholder="Film, serie eller kanal" value="' + esc(S.search.q) + '">' + '<div class="sres sy" id="sres" data-group="sres"></div></div>';
    bindSearch($('#q'), doSearch);
    if (S.search.res && S.search.q.length >= 2) drawSearch();else searchStart();
  }
  /* Tom sökruta: senaste sökningar + populärt just nu (som Netflix) */
  function searchStart() {
    var box = $('#sres');
    if (!box) return;
    var rec = lsGet('iptv_srecent', []) || [],
      tm = lsGet('iptv_tops2_movie', null) || {},
      ts = lsGet('iptv_tops2_series', null) || {};
    var pick = function pick(t) {
      return (t.trend && t.trend.length ? t.trend : t.best && t.best.length ? t.best : t['new'] || []).slice(0, 9);
    };
    var pop = [],
      m = pick(tm),
      s = pick(ts);
    for (var i = 0; i < 9; i++) {
      if (m[i]) pop.push({
        it: m[i],
        kind: 'movie'
      });
      if (s[i]) pop.push({
        it: s[i],
        kind: 'series'
      });
    }
    S.search.pop = pop.slice(0, 18);
    box.innerHTML = (rec.length ? '<h3>Senaste sökningar</h3><div class="srec">' + rec.map(function (q, j) {
      return '<span class="chip focusable" tabindex="-1" data-act="srecent" data-i="' + j + '">' + esc(q) + '</span>';
    }).join('') + '<span class="chip focusable dim" tabindex="-1" data-act="srclear">Rensa</span></div>' : '') + (S.search.pop.length ? '<h3>Populärt just nu</h3><div class="srow">' + S.search.pop.map(function (p, j) {
      return cardHtml(p.it, j, 'spop', p.kind, true, favSetOf(p.kind));
    }).join('') + '</div>' : '');
  }
  function searchRemember(q) {
    q = String(q || '').trim();
    if (q.length < 2) return;
    var l = (lsGet('iptv_srecent', []) || []).filter(function (x) {
      return x.toLowerCase() !== q.toLowerCase();
    });
    l.unshift(q);
    lsSet('iptv_srecent', l.slice(0, 8));
  }
  function doSearch(q) {
    q = String(q || '').trim();
    // Samma sökning igen (t.ex. när rutan tappar fokus vid tryck på en träff): gör inget – annars försvann träffen man tryckte på.
    if (q && q === S.search.q && S.search.res && S.search.res.q === q) return;
    S.search.q = q;
    var box = $('#sres');
    if (!box) return;
    if (!q.length) {
      S.search.res = null;
      searchStart();
      return;
    }
    if (q.length < 2) {
      box.innerHTML = '<div class="empty">Skriv minst två tecken.</div>';
      return;
    }
    var token = S.search.token = {},
      res = S.search.res = {
        q: q,
        live: [],
        movie: [],
        series: [],
        pending: 3,
        note: ''
      };
    var alive = function alive() {
      return S.search.token === token && S.section === 'search';
    };
    var prog = function prog(what) {
      return function (p) {
        if (!alive()) return;
        res.note = p < 0 ? 'Söker via telefonen…' : 'Bygger sökregister för ' + what + ' (bara första gången)… ' + Math.round(p * 100) + ' %';
        drawSearch();
      };
    };
    var step = function step(kind) {
      return function () {
        if (!alive()) return;
        var liveLocal = function liveLocal() {
          return (S.live.loaded ? Promise.resolve() : loadLive()).then(function () {
            var up = q.toUpperCase(),
              live = [],
              all = S.live.all || [];
            for (var i = 0; i < all.length && live.length < 80; i++) if (all[i].name.toUpperCase().indexOf(up) >= 0) live.push(all[i]);
            return dedupeChannels(live).slice(0, 30);
          });
        };
        var p = kind === 'live' ? S.live.loaded ? liveLocal() : Phone.check().then(function (ok) {
          if (!ok) return liveLocal();
          return Phone.search('live', q, 200).then(function (items) {
            var ha = hideAdult();
            return dedupeChannels(items.filter(function (c) {
              return !isSeparator(c.name) && !(ha && ADULT.test(c.name));
            })).slice(0, 30);
          }, liveLocal);
        }) : SIdx.search(kind, q, 28, prog(kind === 'movie' ? 'filmer' : 'serier'));
        return p.then(function (r) {
          if (alive()) {
            res[kind] = r;
            res.pending--;
            res.note = '';
            drawSearch();
          }
        }, function () {
          if (alive()) {
            res.pending--;
            drawSearch();
          }
        });
      };
    };
    drawSearch();
    Phone.check().then(function (ok) {
      var steps = ['series', 'live', 'movie'].map(step);
      if (ok) steps.forEach(function (f) {
        f();
      }); // telefonen orkar allt samtidigt
      else steps.reduce(function (p, f) {
        return p.then(f);
      }, Promise.resolve());
    });
  }
  function drawSearch() {
    var r = S.search.res,
      box = $('#sres');
    if (!r || !box) return;
    var wait = r.pending > 0 ? '<div class="empty">' + esc(r.note || 'Söker…') + '</div>' : '';
    if (!r.live.length && !r.movie.length && !r.series.length) {
      box.innerHTML = wait || '<div class="empty">Inga träffar för "' + esc(S.search.q) + '".</div>';
      return;
    }
    var html = '';
    if (r.series.length) html += '<h3>Serier</h3><div class="srow">' + r.series.map(function (s, j) {
      return cardHtml(s, j, 'sitem', 'series', true, favSetOf('series'));
    }).join('') + '</div>';
    if (r.movie.length) html += '<h3>Filmer</h3><div class="srow">' + r.movie.map(function (s, j) {
      return cardHtml(s, j, 'sitem', 'movie', true, favSetOf('movie'));
    }).join('') + '</div>';
    if (r.live.length) html += '<h3>Kanaler</h3><div class="slist">' + r.live.map(function (c, j) {
      return '<div class="ch focusable" tabindex="-1" data-act="schannel" data-i="' + j + '"><span class="logo">' + img(c.stream_icon, j, true) + '</span><span class="name">' + esc(c.name) + '</span></div>';
    }).join('') + '</div>';
    box.innerHTML = html + wait;
  }

  /* ---------------- Detaljvy ---------------- */
  var Detail = {
    item: null,
    kind: null,
    info: null,
    seasons: [],
    seasonIdx: 0,
    episodes: [],
    hist: null
  };
  function openOverlay(html) {
    S.overlayReturn = document.activeElement;
    overlay.innerHTML = html;
    overlay.classList.remove('hidden');
    var f = overlay.querySelector('.focusable');
    if (f) focusEl(f);
  }
  function closeOverlay() {
    overlay.classList.remove('qfull');
    overlay.classList.remove('qsheet');
    Quran.fullOpen = false;
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
    S.groupFocus.seasons = S.groupFocus.episodes = S.groupFocus.btns = null;
    var L = S[S.section];
    if (L && L.chips && L.chips[L.chipIdx] && (L.chips[L.chipIdx].type === 'resume' || L.chips[L.chipIdx].type === 'fav')) {
      var ci = L.chipIdx;
      itemsFor(L, L.chips[ci]).then(function (items) {
        if (L.chipIdx !== ci || S[S.section] !== L) return;
        fillGrid(L, items);
        focusEl(VL.el('grid', 0) || $('.chip.sel') || $('.nav-item.active'));
      });
      return;
    }
    if (S.overlayReturn && document.contains(S.overlayReturn)) focusEl(S.overlayReturn);
  }
  function openDetail(item, kind) {
    if (!item) return;
    var isM = kind === 'movie';
    var autoplay = Detail.autoplay;
    Detail.autoplay = false;
    Detail.item = item;
    Detail.kind = kind;
    Detail.info = null;
    Detail.seasonIdx = 0;
    openOverlay('<div class="state"><div class="spinner"></div></div>');
    (isM ? api('get_vod_info', '&vod_id=' + item.stream_id) : api('get_series_info', '&series_id=' + item.series_id)).then(function (d) {
      if (overlay.classList.contains('hidden') || Detail.item !== item) return;
      Detail.info = d || {};
      tasteAdd(kind, withCat(item, Detail.info), 1, (Detail.info.info || {}).genre);
      histSetCat(kind, isM ? item.stream_id : item.series_id, withCat(item, Detail.info).category_id);
      renderDetail();
      if (autoplay) {
        if (Detail.hist) Detail.resume();else if (kind === 'movie') Detail.play(0);else Detail.autoClose = false;
      }
    }).catch(function (e) {
      overlay.innerHTML = '<div class="state"><h2>Kunde inte hämta information</h2><p>' + esc(e.message) + '</p><div class="btn focusable" tabindex="-1" data-act="close">Tillbaka</div></div>';
      focusEl($('.btn', overlay));
    });
  }
  /* "Mer som detta": samma kategori, bäst betyg först, utan den här titeln och utan sådant du ogillat. */
  /* Trailer: leverantörens YouTube-id, annars TMDB. Öppnas i YouTube (mobil/TV) eller webbläsaren. */
  var Trailer = {
    norm: function norm(v) {
      v = String(v || '').trim();
      if (!v) return '';
      var m = v.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
      if (m) return m[1];
      return /^[\w-]{11}$/.test(v) ? v : '';
    },
    tmdb: function tmdb(kind, it, d) {
      if (!tmdbKey()) return Promise.resolve('');
      var inf = d && d.info || {},
        tv = kind !== 'movie',
        id = inf.tmdb_id || inf.tmdb || d && d.movie_data && d.movie_data.tmdb_id;
      var api = function api(path) {
        return getJSON('https://api.themoviedb.org/3' + path + (path.indexOf('?') < 0 ? '?' : '&') + 'api_key=' + encodeURIComponent(tmdbKey()));
      };
      var find = id ? Promise.resolve(id) : api('/search/' + (tv ? 'tv' : 'movie') + '?query=' + encodeURIComponent(displayTitle(it.name || inf.name || '').replace(/\(\d{4}\)/, '').trim()) + (year(inf) || year(it) ? (tv ? '&first_air_date_year=' : '&year=') + (year(inf) || year(it)) : '')).then(function (r) {
        return ((r.results || [])[0] || {}).id;
      });
      var pick = function pick(r) {
        var v = (r.results || []).filter(function (x) {
          return x.site === 'YouTube' && /Trailer|Teaser/.test(x.type);
        });
        v.sort(function (a, b) {
          return (b.type === 'Trailer') - (a.type === 'Trailer') || (b.official === true) - (a.official === true);
        });
        return (v[0] || {}).key || '';
      };
      return find.then(function (tid) {
        if (!tid) return '';
        var base = '/' + (tv ? 'tv' : 'movie') + '/' + tid + '/videos';
        return api(base + '?language=sv-SE').then(pick).then(function (k) {
          return k || api(base + '?language=en-US').then(pick);
        });
      }).catch(function () {
        return '';
      });
    },
    play: function play(kind, it, d) {
      var inf = d && d.info || {};
      var own = Trailer.norm(inf.youtube_trailer || inf.trailer || d && d.movie_data && d.movie_data.youtube_trailer);
      toast('Hämtar trailer…', 1500);
      (own ? Promise.resolve(own) : Trailer.tmdb(kind, it, d)).then(function (id) {
        if (!id) {
          toast('Ingen trailer hittades');
          return;
        }
        Trailer.open(id);
      });
    },
    openUrl: function openUrl(url) {
      if (IS_APK && window.AndroidApp && window.AndroidApp.openUrl && !window.MacApp) {
        window.AndroidApp.openUrl(url);
        return;
      }
      if (window.MacApp && window.AndroidApp && window.AndroidApp.openWith) {
        window.AndroidApp.openWith(url, 'text/html', '');
        return;
      }
      if (typeof PalmServiceBridge !== 'undefined') {
        try {
          var b = new PalmServiceBridge();
          b.call('luna://com.webos.applicationManager/launch', JSON.stringify({
            id: 'com.webos.app.browser',
            params: {
              target: url
            }
          }));
          return;
        } catch (e) {}
      }
      try {
        window.open(url, '_blank');
      } catch (e) {
        location.href = url;
      }
    },
    open: function open(id) {
      var url = 'https://www.youtube.com/watch?v=' + id;
      if (IS_APK && window.AndroidApp && window.AndroidApp.openUrl && !window.MacApp) {
        window.AndroidApp.openUrl(url);
        return;
      }
      if (window.MacApp && window.AndroidApp && window.AndroidApp.openWith) {
        window.AndroidApp.openWith(url, 'text/html', 'Trailer');
        return;
      }
      if (typeof PalmServiceBridge !== 'undefined') {
        try {
          var b = new PalmServiceBridge();
          b.onservicecallback = function (m) {
            try {
              if (!JSON.parse(m).returnValue) toast('Kunde inte öppna YouTube på TV:n');
            } catch (e) {}
          };
          b.call('luna://com.webos.applicationManager/launch', JSON.stringify({
            id: 'youtube.leanback.v4',
            params: {
              contentTarget: 'v=' + id
            }
          }));
          return;
        } catch (e) {}
      }
      // Samsung (Tizen): tv:ns webbläsare stöds inte av YouTube. Öppna YouTube-appen, annars spela i appen.
      if (window.tizen) {
        try {
          var ac = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', url, null, null, [new tizen.ApplicationControlData('PAYLOAD', ['{"values": "v=' + id + '"}'])]);
          tizen.application.launchAppControl(ac, '111299001912', function () {}, function () {
            Trailer.embed(id);
          });
          return;
        } catch (e) {}
        Trailer.embed(id);
        return;
      }
      try {
        window.open(url, '_blank');
      } catch (e) {
        location.href = url;
      }
    },
    // Trailern spelas i appen i helskärm. Tillbaka stänger.
    embed: function embed(id) {
      Trailer.close();
      var d = document.createElement('div');
      d.id = 'ytov';
      d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000';
      d.innerHTML = '<iframe src="https://www.youtube.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&playsinline=1" style="width:100%;height:100%;border:0" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>' + '<div style="position:absolute;top:24px;right:36px;color:#fff;font-size:24px;opacity:.7">Tillbaka = stäng</div>';
      document.body.appendChild(d);
      // Fokus stannar i appen (inte i YouTube-rutan) så att Tillbaka alltid fungerar.
      var fr = d.querySelector('iframe');
      fr.setAttribute('tabindex', '-1');
      d.setAttribute('tabindex', '-1');
      var keep = function keep() {
        if ($('#ytov')) {
          try {
            window.focus();
            d.focus();
          } catch (e) {}
        }
      };
      fr.onload = function () {
        setTimeout(keep, 300);
      };
      setTimeout(keep, 300);
      if (!Trailer.blurOn) {
        Trailer.blurOn = true;
        window.addEventListener('blur', function () {
          setTimeout(function () {
            var o = $('#ytov');
            if (o) {
              try {
                window.focus();
                o.focus();
              } catch (e) {}
            }
          }, 50);
        });
      }
      if (!Trailer.keyOn) {
        Trailer.keyOn = true;
        window.addEventListener('keydown', function (e) {
          if (!$('#ytov')) return;
          var k = e.keyCode;
          if (k === 10009 || k === 461 || k === 27 || k === 8 || k === K.BACK) {
            Trailer.close();
            e.preventDefault();
            e.stopPropagation();
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          }
        }, true);
      }
    },
    close: function close() {
      var o = $('#ytov');
      if (o) o.parentNode.removeChild(o);
    }
  };
  function moreLikeThis(myItem, kind, mcat) {
    Detail.more = [];
    Detail.moreKind = kind;
    if (!mcat) return;
    var rt = lsGet('iptv_rate', {}) || {};
    ensureLib(kind).then(function (ML) {
      return ML.okCat[mcat] ? fetchCat(ML, mcat) : [];
    }).then(function (list) {
      var slot = $('#more-slot');
      if (!slot || Detail.item !== myItem) return;
      var me = titleKey(myItem.name);
      var more = dedupeTitles(list.filter(function (s) {
        return titleKey(s.name) !== me && !(rt[kind + ':' + idOf(kind, s)] < 0);
      })).sort(function (x, y) {
        return (parseFloat(y.rating) || 0) - (parseFloat(x.rating) || 0);
      }).slice(0, 15);
      Detail.more = more;
      if (more.length) slot.innerHTML = '<div class="more-h">Mer som detta</div><div class="more sx" data-group="more">' + more.map(function (s, j) {
        return cardHtml(s, j, 'more', kind, true, null);
      }).join('') + '</div>';
    }).catch(function () {});
  }
  function renderDetail() {
    var it = Detail.item,
      d = Detail.info,
      inf = d.info || {},
      isM = Detail.kind === 'movie';
    var poster = sized(inf.movie_image || inf.cover || it.stream_icon || it.cover || '', 'w342');
    var bd = inf.backdrop_path;
    bd = sized((bd && bd.length ? bd[0] : '') || poster, 'w1280');
    var r = parseFloat(inf.rating || it.rating),
      meta = '';
    if (r > 0) meta += '<span class="rate">★ ' + r.toFixed(1) + '</span>';
    var y = year(inf) || year(it);
    if (y) meta += '<span>' + y + '</span>';
    if (inf.duration) meta += '<span>' + esc(inf.duration) + '</span>';
    if (inf.genre) meta += '<span>' + esc(inf.genre) + '</span>';
    var hist = histGet(Detail.kind, isM ? it.stream_id : it.series_id),
      fav = isFav(Detail.kind, it);
    Detail.hist = hist;
    var rv = rateGet(Detail.kind, idOf(Detail.kind, Detail.item));
    var favBtn = '<div class="btn focusable" tabindex="-1" data-act="trailer">▶ Trailer</div>' + '<div class="btn focusable" tabindex="-1" data-act="fav">' + (fav ? '✓ Min lista' : '+ Min lista') + '</div>' + '<div class="btn rbtn focusable' + (rv > 0 ? ' sel' : '') + '" tabindex="-1" data-act="rate" data-v="1" title="Gillar">👍</div>' + '<div class="btn rbtn focusable' + (rv < 0 ? ' sel' : '') + '" tabindex="-1" data-act="rate" data-v="-1" title="Inte för mig">👎</div>' + (IS_PHONE ? '<div class="btn focusable" tabindex="-1" data-act="casttv">📺 Spela på TV</div>' : '') + (DL.can() && Detail.kind === 'movie' ? '<div class="btn focusable" tabindex="-1" data-act="dlmovie">' + (DL.find(DL.key('movie', it.stream_id)) ? '✓ Nedladdad' : '⬇ Ladda ner') + '</div>' : '');
    var html = (liteMode() ? '' : '<div class="det-bg" style="background-image:url(\'' + esc(bd) + '\')"></div>') + '<div class="xbtn focusable" tabindex="-1" data-act="close">✕</div>' + '<div class="det">' + (IS_PHONE ? '<div class="det-top" style="background-image:url(\'' + esc(bd) + '\')"></div>' : '') + '<div class="det-poster" style="background-image:url(\'' + esc(poster) + '\')"></div><div class="det-info">' + '<div class="det-title">' + esc(displayTitle(d.movie_data && d.movie_data.name || inf.name || it.name)) + '</div>' + '<div class="det-meta">' + meta + '</div><div class="det-plot">' + esc(inf.plot || inf.description || 'Ingen beskrivning.') + '</div>' + (inf.cast ? '<div class="det-cast">Medverkande: ' + esc(inf.cast) + '</div>' : '');
    if (isM) {
      html += '<div class="btns" data-group="btns">' + (hist && hist.pos > 30 ? '<div class="btn primary focusable" tabindex="-1" data-act="resume">Fortsätt från ' + fmtTime(hist.pos) + '</div>' + '<div class="btn focusable" tabindex="-1" data-act="play">Spela från början</div>' : '<div class="btn primary focusable" tabindex="-1" data-act="play">Spela upp</div>') + favBtn + '</div>';
      html += '<div id="more-slot"></div>';
    } else {
      html += '<div class="btns" data-group="btns">' + (hist && hist.ep ? '<div class="btn primary focusable" tabindex="-1" data-act="resume">Fortsätt säsong ' + esc(hist.ep.season) + ', avsnitt ' + esc(hist.ep.num) + (hist.pos > 30 ? ' (' + fmtTime(hist.pos) + ')' : '') + '</div>' : '') + favBtn + '</div>';
      var eps = d.episodes || {};
      NewEp.seen(it.series_id, NewEp.count(d));
      Detail.seasons = Object.keys(eps).sort(function (a, b) {
        return a - b;
      });
      html += '<div class="seasons sx" data-group="seasons">' + Detail.seasons.map(function (s, i) {
        return '<div class="chip focusable" tabindex="-1" data-act="season" data-i="' + i + '">Säsong ' + esc(s) + '</div>';
      }).join('') + '</div><div class="episodes sy" id="eps" data-group="episodes"></div>' + (IS_PHONE ? '<div id="more-slot"></div>' : '');
    }
    html += '</div></div>';
    overlay.innerHTML = html;
    moreLikeThis(it, Detail.kind, it.category_id || (d.movie_data || {}).category_id || inf.category_id);
    if (!isM) {
      var si = hist && hist.ep ? Detail.seasons.indexOf(String(hist.ep.season)) : -1;
      Detail.selectSeason(si >= 0 ? si : 0, true);
    }
    focusEl(overlay.querySelector('.btns .focusable') || overlay.querySelector('.focusable'));
  }
  Detail.selectSeason = function (i, force) {
    if (i === Detail.seasonIdx && !force) return;
    Detail.seasonIdx = i;
    $$('.seasons .chip', overlay).forEach(function (el, j) {
      el.classList.toggle('sel', j === i);
    });
    var eps = (Detail.info.episodes || {})[Detail.seasons[i]] || [];
    Detail.episodes = eps;
    S.groupFocus.episodes = null;
    var box = $('#eps');
    if (!box) return;
    box.scrollTop = 0;
    var prog = epAll();
    box.innerHTML = eps.length ? eps.map(function (e, j) {
      var inf = e.info || {},
        pr = prog[e.id],
        pct = pr && pr.d > 0 ? Math.min(100, pr.p / pr.d * 100) : 0,
        done = pct > 92;
      return '<div class="ep focusable' + (done ? ' seen' : '') + '" tabindex="-1" data-act="episode" data-i="' + j + '">' + '<div class="thumb" style="background-image:url(\'' + esc(sized(inf.movie_image || '', 'w300')) + '\')">' + (done ? '<span class="seen-mark">✓</span>' : pct > 0 ? '<div class="prog"><div style="width:' + pct + '%"></div></div>' : '') + '</div>' + '<div><div class="t">' + esc((e.episode_num || j + 1) + '. ' + (e.title || '')) + '</div>' + '<div class="d">' + esc(inf.plot || inf.duration || '') + '</div></div>' + (DL.can() ? '<div class="epdl focusable" tabindex="-1" data-act="epdl" data-i="' + j + '">' + (DL.find(DL.key('series', Detail.item.series_id, e.id)) ? '✓' : '⬇') + '</div>' : '') + '</div>';
    }).join('') : '<div class="empty">Inga avsnitt.</div>';
  };
  function posterOf(it) {
    return it.stream_icon || it.cover || '';
  }
  Detail.play = function (startAt) {
    var it = Detail.item,
      md = Detail.info.movie_data || {};
    var ext = md.container_extension || it.container_extension || 'mp4';
    Player.start({
      live: false,
      title: displayTitle(it.name),
      sub: year(it),
      startAt: startAt || 0,
      url: BASE + '/movie/' + U + '/' + P + '/' + it.stream_id + '.' + ext,
      hist: {
        type: 'movie',
        id: it.stream_id,
        name: it.name,
        img: posterOf(it),
        cat: withCat(it, Detail.info).category_id
      }
    });
  };
  Detail.playEpisode = function (j, startAt) {
    var e = Detail.episodes[j];
    if (!e) return;
    // Valt avsnitt direkt i listan: fortsätt där du var i just det avsnittet (om inte nästan färdigt).
    if (startAt == null) {
      var ep = epAll()[e.id];
      if (ep && ep.p > 30 && !(ep.d && ep.p > ep.d - 60)) startAt = ep.p - 5;
    }
    var season = Detail.seasons[Detail.seasonIdx],
      num = e.episode_num || j + 1,
      it = Detail.item;
    Player.start({
      live: false,
      title: displayTitle(it.name),
      startAt: startAt || 0,
      sub: 'Säsong ' + season + ', avsnitt ' + num + (e.title ? ' – ' + e.title : ''),
      url: BASE + '/series/' + U + '/' + P + '/' + e.id + '.' + (e.container_extension || 'mp4'),
      episodes: Detail.episodes,
      epIndex: j,
      seasonIdx: Detail.seasonIdx,
      hist: {
        type: 'series',
        id: it.series_id,
        name: it.name,
        img: posterOf(it),
        cat: withCat(it, Detail.info).category_id,
        ep: {
          id: e.id,
          season: season,
          num: num,
          title: e.title || ''
        }
      }
    });
  };
  Detail.resume = function () {
    var h = Detail.hist;
    if (!h) return;
    if (Detail.kind === 'movie') {
      Detail.play(h.pos > 30 ? h.pos - 5 : 0);
      return;
    }
    var si = Detail.seasons.indexOf(String(h.ep.season));
    if (si < 0) return;
    Detail.selectSeason(si, true);
    for (var j = 0; j < Detail.episodes.length; j++) if (Detail.episodes[j].id == h.ep.id) {
      Detail.playEpisode(j, h.pos > 30 ? h.pos - 5 : 0);
      return;
    }
  };

  /* ---------------- Spelare ---------------- */
  var Player = {
    open: false,
    opts: null,
    triedFallback: false,
    osdT: null,
    lastSave: 0,
    seeked: false,
    start: function start(o) {
      try {
        if (Quran.playing || Quran.paused) Quran.stop();
      } catch (e) {}
      if (IS_APK) try {
        window.AndroidApp.orient(10);
      } catch (e) {} // följer hur telefonen hålls (stående eller liggande)
      if (o.hist && Detail.item) {
        tasteAdd(o.hist.type, withCat(Detail.item, Detail.info), 3, Detail.info && (Detail.info.info || {}).genre);
        seenAdd(o.hist.type, o.hist.id);
      }
      if (this.open) this.saveProgress();else this.returnFocus = document.activeElement;
      this.opts = o;
      this.open = true;
      this.lastSave = 0;
      this.seeked = false;
      this.seekTries = 0;
      if (NV.can()) {
        if (window.MacApp) NV.enable();else if (!o.live && (o.local || NV.remembered(o))) NV.enable();else if (NV.on && (o.live || !NV.remembered(o))) NV.disable();
      }
      Subs.prepare(o);
      $('#player').classList.remove('hidden');
      this.load();
    },
    load: function load() {
      var o = this.opts;
      this.triedFallback = false;
      if (o.live) {
        var c = o.list[o.index],
          fmt = C.liveFormat || 'm3u8';
        o.title = o.index + 1 + '  ' + c.name;
        o.sub = o.label || '';
        o.url = liveUrl(c, fmt);
        o.fallback = liveUrl(c, fmt === 'm3u8' ? 'ts' : 'm3u8');
        $$('#ch-list .ch').forEach(function (el) {
          el.classList.toggle('playing', +el.getAttribute('data-i') === o.index);
        });
      }
      if (!o.live) {
        o.title = niceTitle(o.title || '');
        o.sub = niceSub(o.sub, o.title);
      }
      $('#osd-title').textContent = o.title || '';
      $('#osd-sub').textContent = o.sub || '';
      $('#osd-hint').textContent = o.live ? 'Upp/ned: byt kanal   Gul: favorit   Tillbaka: stäng' : (o.episodes ? 'Ned: avsnitt   P+/P−: nästa/föregående avsnitt   ' : '') + 'OK: paus   Vänster/höger: 10 s   Röd: undertext   Grön: ljud   Tillbaka: stäng';
      Tracks.reset();
      $('#player').classList.toggle('is-live', !!o.live);
      $('#player').classList.toggle('has-eps', !!(o.episodes && !o.live));
      $('#osd-time').textContent = '';
      if (o.live) liveHistPut(o.list[o.index]);
      if (o.live) lsSet('iptv_lastch', {
        list: o.list.slice(Math.max(0, o.index - 50), o.index + 50),
        index: Math.min(o.index, 50),
        label: o.label || ''
      });
      $('.osd-hit').style.display = o.live ? 'none' : '';
      $('#osd-fill').style.width = '0';
      $('#spinner').classList.remove('hidden');
      video.src = o.url;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      this.showOsd();
    },
    saveProgress: function saveProgress(finished) {
      var o = this.opts;
      if (!o || !o.hist) return;
      var pos = video.currentTime || 0,
        dur = video.duration || 0;
      if (this.ccPos != null) {
        pos = this.ccPos;
        dur = this.ccDur || 0;
      } // Chromecast spelar
      else if (CC.on && CC.opts === o) {
        pos = CC.pos;
        dur = CC.dur || dur;
      } else if (o.startAt && !this.seeked) pos = o.startAt;
      if (o.hist.ep && (pos > 10 || finished)) epPut(o.hist.ep.id, finished ? dur || pos : pos, isFinite(dur) ? dur : 0);
      if (finished || dur > 0 && pos / dur > 0.95) {
        if (o.hist.type === 'movie' || !(o.episodes && o.epIndex + 1 < o.episodes.length)) histRemove(o.hist.type, o.hist.id);
        return;
      }
      if (pos < 10 && !o.startAt) return;
      var e = {};
      for (var k in o.hist) e[k] = o.hist[k];
      e.pos = pos;
      e.dur = isFinite(dur) ? dur : 0;
      histPut(e);
    },
    stop: function stop(pushFwd) {
      TvEps.hide();
      if (MOSD.g && MOSD.g.ff) MOSD.ffStop(MOSD.g);
      if (IS_APK) try {
        appOrient();
      } catch (e) {}
      if (MOSD.el) {
        MOSD.on = false;
        MOSD.locked = false;
        MOSD.el.classList.remove('on');
        MOSD.el.classList.remove('locked');
      }
      if (IS_APK && MOSD.bright >= 0) {
        MOSD.bright = -1;
        try {
          window.AndroidApp.brightness(-1);
        } catch (e) {}
      }
      Player.bgNative = false;
      Player.userPaused = true;
      if (IS_APK) try {
        window.AndroidApp.state(0, 0, 0);
        lastState = '';
      } catch (e) {}
      setTimeout(function () {
        Sync.run();
      }, 800);
      if (pushFwd && this.opts) {
        var o = {},
          src = this.opts;
        for (var k in src) o[k] = src[k];
        if (!o.live) {
          o.startAt = video.currentTime || o.startAt || 0;
          Player.seeked = false;
          Player.seekTries = 0;
        }
        S.fwd.push({
          t: 'player',
          opts: o
        });
      }
      clearInterval(NextUp.t);
      $('#nextup').classList.add('hidden');
      this.saveProgress();
      video.pause();
      video.removeAttribute('src');
      video.load();
      NV.disable();
      this.open = false;
      $('#player').classList.add('hidden');
      if (Detail.autoClose) {
        Detail.autoClose = false;
        if (!overlay.classList.contains('hidden')) closeOverlay();
      } else if (this.returnFocus && document.contains(this.returnFocus)) focusEl(this.returnFocus);
      setTimeout(maybeRefresh, 500);
    },
    showOsd: function showOsd() {
      if (IS_PHONE) {
        MOSD.show();
        return;
      }
      var osd = $('#osd'),
        pl = $('#player');
      osd.classList.remove('off');
      pl.classList.remove('nocursor');
      clearTimeout(this.osdT);
      this.osdT = setTimeout(function () {
        if (!video.paused && !Scrub.on) {
          osd.classList.add('off');
          pl.classList.add('nocursor');
        }
      }, IS_PHONE ? 4000 : 3000);
    },
    // Efter en längre paus har leverantören ofta stängt anslutningen – då öppnas strömmen igen från samma ställe
    // i stället för att bara trycka play på en död ström.
    togglePause: function togglePause() {
      if (video.paused) {
        this.userPaused = false;
        if (this.pausedAt && Date.now() - this.pausedAt > 20000) this.reopen();else {
          var p = video.play();
          if (p && p['catch']) p['catch'](function () {
            Player.reopen();
          });
        }
      } else {
        this.userPaused = true;
        this.pausedAt = Date.now();
        video.pause();
      }
      this.showOsd();
      this.updatePlayBtn();
    },
    reopen: function reopen(atSec) {
      if (!this.open) return;
      var o = this.opts;
      if (!o.live) {
        o.startAt = atSec != null ? atSec : video.currentTime || this.lastPos || o.startAt || 0;
        this.seeked = false;
        this.seekTries = 0;
      }
      this.pausedAt = 0;
      this.triedFallback = false;
      $('#spinner').classList.remove('hidden');
      this.load();
    },
    updatePlayBtn: function updatePlayBtn() {
      $$('[data-p="pause"]').forEach(function (b) {
        b.textContent = video.paused ? '▶' : '❚❚';
      });
    },
    zap: function zap(d) {
      var o = this.opts,
        n = o.list.length;
      o.index = (o.index + d + n) % n;
      this.load();
    },
    key: function key(k) {
      var o = this.opts;
      if (TvEps.open) return TvEps.key(k);
      this.showOsd();
      if (NextUp.active()) {
        if (k === K.OK || k === K.PLAY) {
          NextUp.go();
          return true;
        }
        if (k === K.BACK || k === K.ESC || k === K.BS || k === K.STOP) {
          NextUp.cancel(true);
          return true;
        }
        return true;
      }
      if (k === K.BACK || k === K.ESC || k === K.BS || k === K.STOP) {
        this.stop();
        return true;
      }
      if (o.live) {
        if (k === K.UP || k === K.CHUP) {
          this.zap(-1);
          return true;
        }
        if (k === K.DOWN || k === K.CHDOWN) {
          this.zap(1);
          return true;
        }
        if (k === K.YELLOW) {
          toggleFav('live', o.list[o.index]);
          return true;
        }
        return k === K.OK || k === K.LEFT || k === K.RIGHT;
      }
      if (k === K.UP && Pill.kind) {
        Pill.go();
        return true;
      } // tv: pil upp = Hoppa över intro / Nästa avsnitt
      if (o.episodes) {
        if (k === K.DOWN) {
          TvEps.show();
          return true;
        } // ned = avsnittslista (som Netflix)
        if (k === K.CHUP || k === K.BLUE) {
          TvEps.step(1);
          return true;
        } // P+ / blå = nästa avsnitt
        if (k === K.CHDOWN) {
          TvEps.step(-1);
          return true;
        } // P− = föregående avsnitt
      }
      if (k === K.OK || k === K.PLAY || k === K.PAUSE) {
        if (video.paused) video.play();else video.pause();
        return true;
      }
      if (k === K.LEFT || k === K.RW) {
        accelSeek(-1);
        return true;
      }
      if (k === K.RIGHT || k === K.FF) {
        accelSeek(1);
        return true;
      }
      if (k === K.RED) {
        Tracks.sub();
        return true;
      }
      if (k === K.GREEN) {
        Tracks.audio();
        return true;
      }
      return k === K.UP || k === K.DOWN;
    }
  };
  video.addEventListener('playing', function () {
    $('#spinner').classList.add('hidden');
  });
  /* Snabbspolning som ökar: 10 s, sedan 20, 30 … (max 120) vid tryck i följd åt samma håll. */
  var Accel = {
    d: 0,
    step: 0,
    t: 0,
    tot: 0
  };
  function accelStep(dir) {
    var now = Date.now();
    if (dir !== Accel.d || now - Accel.t > 1500) {
      Accel.step = 0;
      Accel.tot = 0;
    }
    Accel.step = Math.min(Accel.step + 10, 120);
    Accel.d = dir;
    Accel.t = now;
    Accel.tot += Accel.step;
    return dir * Accel.step;
  }
  function accelSeek(dir) {
    var d = accelStep(dir);
    video.currentTime = Math.max(0, (video.currentTime || 0) + d);
    Player.seeked = true;
    var f = $('#seekflash');
    if (f) {
      f.textContent = dir < 0 ? '‹‹ ' + Accel.tot + ' s' : Accel.tot + ' s ››';
      f.className = (dir < 0 ? 'l' : 'r') + ' show';
      clearTimeout(f.t);
      f.t = setTimeout(function () {
        f.className = '';
      }, 1200);
    }
  }
  /* TV: avsnittslista i spelaren som på Netflix. Pil ned öppnar en rad med avsnittskort;
     vänster/höger väljer, upp/ned byter säsong, OK spelar, Tillbaka stänger. */
  var TvEps = {
    open: false,
    i: 0,
    si: 0,
    el: function el() {
      var e = $('#tveps');
      if (!e) {
        e = document.createElement('div');
        e.id = 'tveps';
        $('#player').appendChild(e);
        e.addEventListener('click', function (ev) {
          var c = ev.target.closest('[data-e]');
          if (c) {
            TvEps.i = +c.getAttribute('data-e');
            TvEps.play();
          } else if (ev.target.closest('[data-x]')) TvEps.hide();
        });
      }
      return e;
    },
    step: function step(d) {
      var o = Player.opts,
        j = o.epIndex + d;
      if (j < 0 || j >= o.episodes.length) {
        toast(d > 0 ? 'Sista avsnittet i säsongen' : 'Första avsnittet');
        return;
      }
      NextUp.cancel(false);
      Detail.playEpisode(j);
    },
    show: function show() {
      var o = Player.opts;
      if (!o || !o.episodes) return;
      TvEps.si = o.seasonIdx != null ? o.seasonIdx : Detail.seasonIdx;
      TvEps.i = o.epIndex || 0;
      if (Detail.seasonIdx !== TvEps.si && Detail.seasons) Detail.selectSeason(TvEps.si, true);
      TvEps.open = true;
      TvEps.render();
      $('#player').classList.add('eps-open');
      Player.showOsd();
    },
    hide: function hide() {
      TvEps.open = false;
      $('#player').classList.remove('eps-open');
      var e = $('#tveps');
      if (e) e.innerHTML = '';
    },
    render: function render() {
      var o = Player.opts,
        eps = Detail.episodes || [],
        prog = epAll(),
        seasons = Detail.seasons || [];
      var cur = TvEps.si === o.seasonIdx;
      TvEps.i = Math.max(0, Math.min(TvEps.i, eps.length - 1));
      TvEps.el().innerHTML = '<div class="te-head"><span class="te-s">' + (seasons.length > 1 ? '▲ ' : '') + 'Säsong ' + esc(seasons[TvEps.si] || '') + (seasons.length > 1 ? ' ▼' : '') + '</span><span class="te-n">' + eps.length + ' avsnitt</span><span class="te-x" data-x="1">✕</span></div><div class="te-row">' + eps.map(function (ep, j) {
        var p = prog[ep.id],
          pr = p && p.d ? Math.min(100, Math.round(p.p / p.d * 100)) : 0,
          img = ep.info && ep.info.movie_image;
        return '<div class="te-c' + (j === TvEps.i ? ' focused' : '') + (cur && j === o.epIndex ? ' now' : '') + '" data-e="' + j + '">' + '<div class="te-img"' + (img ? ' style="background-image:url(\'' + esc(img) + '\')"' : '') + '>' + (cur && j === o.epIndex ? '<span class="te-now">Spelas nu</span>' : '') + (pr ? '<i style="width:' + pr + '%"></i>' : '') + '</div>' + '<div class="te-t">' + (ep.episode_num || j + 1) + '. ' + esc(displayTitle(ep.title || '')) + '</div>' + (ep.info && ep.info.duration ? '<div class="te-d">' + esc(ep.info.duration) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
      var f = $('#tveps .te-c.focused');
      if (f) f.scrollIntoView({
        block: 'nearest',
        inline: 'center'
      });
    },
    play: function play() {
      var j = TvEps.i;
      TvEps.hide();
      if (TvEps.si === Player.opts.seasonIdx && j === Player.opts.epIndex) return;
      NextUp.cancel(false);
      Detail.playEpisode(j);
    },
    season: function season(d) {
      var n = (Detail.seasons || []).length,
        si = TvEps.si + d;
      if (si < 0 || si >= n) return;
      TvEps.si = si;
      Detail.selectSeason(si, true);
      TvEps.i = 0;
      TvEps.render();
    },
    key: function key(k) {
      Player.showOsd();
      if (k === K.BACK || k === K.ESC || k === K.BS || k === K.STOP) {
        TvEps.hide();
        return true;
      }
      if (k === K.LEFT) {
        TvEps.i--;
        TvEps.render();
        return true;
      }
      if (k === K.RIGHT) {
        TvEps.i++;
        TvEps.render();
        return true;
      }
      if (k === K.UP) {
        if ((Detail.seasons || []).length > 1 && TvEps.si > 0) TvEps.season(-1);else TvEps.hide();
        return true;
      }
      if (k === K.DOWN) {
        TvEps.season(1);
        return true;
      }
      if (k === K.OK || k === K.PLAY) {
        TvEps.play();
        return true;
      }
      return true;
    }
  };
  /* Inget ljud? Vissa filmer har Dolby/DTS-ljud som spelaren inte kan avkoda. Upptäck det och erbjud en lösning. */
  var NoAudio = {
    check: function check() {
      clearTimeout(NoAudio.t);
      var o = Player.opts;
      if (!o || o.live || NoAudio.done === o.url || video.webkitAudioDecodedByteCount === undefined) return;
      var t0 = video.currentTime;
      NoAudio.t = setTimeout(function () {
        if (!Player.open || Player.opts !== o || video.paused || video.muted || CC.on) return;
        if (video.currentTime - t0 < 4 || video.webkitAudioDecodedByteCount > 0) return;
        NoAudio.done = o.url;
        // Byt ALDRIG ljudspår själv (det bytte språk mitt i filmen). Tipsa bara.
        var at = Tracks.list('audioTracks');
        if (!IS_PHONE) return; // TV:n rapporterar inte ljudet pålitligt
        if (at.length > 1) {
          toast('Inget ljud? Välj ett annat ljudspår under Ljud', 5000);
          return;
        }
        if (NV.can() && !NV.on) {
          toast('Inget ljud – byter till telefonens spelare (Dolby)…', 4000);
          NV.switchNow(true);
          return;
        }
        if (IS_APK && window.AndroidApp.openWith) {
          MOSD.sheet([{
            title: 'Filmen saknar ljud i appen',
            wide: 1,
            opts: [{
              label: '↗ Öppna i VLC / annan app (rekommenderas)',
              sub: 'Ljudet är Dolby/DTS som appens spelare inte kan spela. VLC kan.',
              fn: function fn() {
                Player.saveProgress();
                video.pause();
                Player.userPaused = true;
                try {
                  window.AndroidApp.openWith(o.url, CC.type(o.url), o.title || '');
                } catch (e) {}
              }
            }, {
              label: '▭ Casta till Chromecast',
              sub: 'Chromecasten kan ofta spela ljudet',
              fn: function fn() {
                setTimeout(CC.pick, 50);
              }
            }, {
              label: 'Fortsätt utan ljud',
              fn: function fn() {}
            }]
          }]);
          MOSD.show && $('#m-sheet').classList.add('on');
        } else toast('Filmen har ett ljudformat (Dolby/DTS) som inte stöds här. Prova en annan version av filmen.', 7000);
      }, 7000);
    }
  };
  video.addEventListener('playing', function () {
    NoAudio.check();
  });
  video.addEventListener('loadedmetadata', function () {
    if (Player.opts && !Player.opts.live) setTimeout(Tracks.applyLang, 300);
  });
  video.addEventListener('waiting', function () {
    $('#spinner').classList.remove('hidden');
    Stall.arm();
  });
  /* Fastnar strömmen (laddar i mer än 15 s) hämtas den om från samma ställe. */
  /* Live-tv: tappas strömmen (fel, slut eller fastnar) ansluts den om tyst, upp till 8 gånger i rad. */
  var Live = {
    n: 0,
    t: null,
    retry: function retry() {
      if (!Player.open || !Player.opts || !Player.opts.live || Player.userPaused && video.paused && Live.n > 0) return false;
      if (++Live.n > 8) {
        Live.n = 0;
        return false;
      }
      clearTimeout(Live.t);
      $('#spinner').classList.remove('hidden');
      if (Live.n >= 3) toast('Återansluter…', 2000);
      Live.t = setTimeout(function () {
        if (Player.open && Player.opts.live) Player.load();
      }, Math.min(5000, 400 * Live.n));
      return true;
    }
  };
  video.addEventListener('playing', function () {
    setTimeout(function () {
      if (!video.paused && video.readyState >= 3) Live.n = 0;
    }, 8000);
  });
  video.addEventListener('ended', function () {
    if (Player.open && Player.opts && Player.opts.live) Live.retry();
  });
  var Stall = {
    t: null,
    n: 0,
    arm: function arm() {
      clearTimeout(Stall.t);
      Stall.t = setTimeout(function () {
        if (!Player.open || video.paused || video.readyState >= 3 || Player.bgNative) return;
        var o = Player.opts;
        if (o.live) {
          Live.retry();
          return;
        }
        if (++Stall.n > 3) return;
        toast('Strömmen hackar – hämtar om…', 3000);
        if (!o.live) {
          o.startAt = video.currentTime || o.startAt || 0;
          Player.seeked = false;
          Player.seekTries = 0;
        }
        Player.load();
      }, Player.opts && Player.opts.live ? 8000 : 15000);
    }
  };
  video.addEventListener('playing', function () {
    clearTimeout(Stall.t);
    Stall.n = 0;
  });
  /* Fortsätt-läge: TV:ns spelare struntar ibland i första hoppet (för tidigt i laddningen).
     Försök igen vid flera tillfällen tills positionen faktiskt sitter, högst 8 försök på 20 s. */
  function trySeek() {
    var o = Player.opts;
    if (!Player.open || !o || o.live || !o.startAt || Player.seeked) return;
    if (video.readyState < 1) return;
    var d = video.duration,
      tgt = o.startAt;
    if (isFinite(d) && d > 0 && tgt > d - 30) {
      Player.seeked = true;
      return;
    }
    if (video.currentTime >= tgt - 20) {
      Player.seeked = true;
      return;
    }
    if ((Player.seekTries = (Player.seekTries || 0) + 1) > 8) {
      Player.seeked = true;
      toast('Kunde inte hoppa till där du var');
      return;
    }
    try {
      video.currentTime = tgt;
    } catch (e) {}
  }
  ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'seeked'].forEach(function (ev) {
    video.addEventListener(ev, function () {
      setTimeout(trySeek, ev === 'seeked' ? 400 : 0);
    });
  });
  setInterval(trySeek, 2500);
  video.addEventListener('play', function () {
    Player.updatePlayBtn();
  });
  // Android-appen: tala om när något spelas, så att ljudet får fortsätta med skärmen avstängd.
  /* Telefonens mediaspelare (snabbinställningar/låsskärm): tala om vad som spelas, och ta emot knapptryck. */
  var lastState = '',
    lastStateT = 0;
  /* Låsskärmen för film/serie: undertitel (S5 · E9 · namn) och omslag. */
  function vidMeta() {
    try {
      if (!(window.AndroidApp && window.AndroidApp.mediaInfo)) return;
      var o = Player.opts || {},
        sub = o.sub || (o.live ? 'Live' : ''),
        img = o.hist && o.hist.img || o.live && o.list && o.list[o.index] && o.list[o.index].stream_icon || '';
      if (!/^https?:/.test(img)) img = 'icon';
      var k = sub + '|' + img;
      if (vidMeta.k === k) return;
      vidMeta.k = k;
      Quran._natT = '';
      window.AndroidApp.mediaInfo(sub || 'Askar TV', img);
    } catch (e) {}
  }
  function nativeState(force) {
    if (!IS_APK || Player.bgNative) return;
    vidMeta();
    var o = Player.opts || {},
      st = !Player.open ? 0 : Player.userPaused ? 1 : 2;
    var pos = o.live ? 0 : Math.round((video.currentTime || 0) * 1000),
      dur = o.live || !isFinite(video.duration) ? 0 : Math.round((video.duration || 0) * 1000);
    var key = st + ':' + dur;
    if (!force && key === lastState && Date.now() - lastStateT < 5000) return;
    lastState = key;
    lastStateT = Date.now();
    try {
      window.AndroidApp.state(st, pos, dur);
    } catch (e) {}
  }
  window.__androidCmd = function (op, ms) {
    if (!Player.open) {
      if (window.__qCmd) window.__qCmd(op, ms);
      return;
    }
    var o = Player.opts;
    if (op === 0 && video.paused) Player.togglePause();else if (op === 1 && !video.paused) Player.togglePause();else if (!o.live && op === 2) {
      try {
        video.currentTime = ms / 1000;
      } catch (e) {}
    } else if (!o.live && op === 3) accelSeek(-1);else if (!o.live && op === 4) accelSeek(1);
    nativeState(true);
  };
  video.addEventListener('seeked', function () {
    nativeState(true);
    if (Player.open && Player.opts && Player.opts.hist && Player.seeked) Player.saveProgress();
  });
  video.addEventListener('pause', function () {
    if (Player.open && Player.opts && Player.opts.hist && video.currentTime > 10) Player.saveProgress();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && Player.open && Player.opts && Player.opts.hist) {
      Player.saveProgress();
      Sync.run();
    }
  });
  video.addEventListener('durationchange', function () {
    nativeState(true);
  });
  var lastReport = 0;
  function nativeReport(force) {
    if (!IS_APK || Player.bgNative) return;
    var on = Player.open && (!video.paused || !Player.userPaused) && !video.ended && !!(video.currentSrc || video.src);
    if (on && !force && Date.now() - lastReport < 1000) return;
    lastReport = Date.now();
    try {
      window.AndroidApp.report(on ? video.currentSrc || video.src : '', on ? Math.round((Player.opts.live ? 0 : video.currentTime) * 1000) : 0, navigator.userAgent);
    } catch (e) {}
  }
  video.addEventListener('playing', function () {
    Player.userPaused = false;
    if (Player.rate && video.playbackRate !== Player.rate && !(MOSD.g && MOSD.g.ff)) video.playbackRate = Player.rate;
    nativeReport(true);
    if (IS_APK && !Player.askedNotify) {
      Player.askedNotify = true;
      try {
        window.AndroidApp.askNotify();
      } catch (e) {}
    }
    if (IS_APK) try {
      vidMeta();
      window.AndroidApp.media(($('#osd-title') || {}).textContent || 'Askar TV');
    } catch (e) {}
    nativeState(true);
  });
  video.addEventListener('timeupdate', function () {
    nativeReport(false);
    nativeState(false);
  });
  // Bara när DU pausar (eller filmen tar slut/stängs) räknas det som stopp. Pausar webbmotorn själv
  // för att skärmen släcks ska Android fortfarande veta att ljudet ska fortsätta.
  video.addEventListener('pause', function () {
    if (Player.userPaused || video.ended || !Player.open) {
      nativeReport(true);
      nativeState(true);
    }
  });
  ['ended', 'emptied', 'error'].forEach(function (ev) {
    video.addEventListener(ev, function () {
      nativeReport(true);
    });
  });
  video.addEventListener('pause', function () {
    Player.updatePlayBtn();
    Player.showOsd();
  });
  /* Mobil: dra i tidslinjen för att spola, dubbeltryck på vänster/höger sida = 10 s bakåt/framåt,
     ett tryck på bilden visar/döljer kontrollerna. */
  var Scrub = {
    on: false,
    frac: 0
  };
  function scrubAt(x) {
    var r = $('.osd-bar').getBoundingClientRect(),
      f = Math.max(0, Math.min(1, (x - r.left) / r.width));
    Scrub.frac = f;
    $('#osd-fill').style.width = f * 100 + '%';
    $('#osd-knob').style.left = f * 100 + '%';
    if (video.duration > 0) {
      $('#osd-time').textContent = fmtTime(f * video.duration) + ' / ' + fmtTime(video.duration);
      $('#scrub-tip').textContent = fmtTime(f * video.duration);
    }
  }
  $('#player').addEventListener('touchstart', function (e) {
    if (!Player.open || Player.opts.live || !e.target.closest('.osd-hit')) return;
    Scrub.on = true;
    $('#player').classList.add('scrubbing');
    clearTimeout(Player.osdT);
    scrubAt(e.touches[0].clientX);
    e.preventDefault();
  }, {
    passive: false
  });
  $('#player').addEventListener('touchmove', function (e) {
    if (!Scrub.on) return;
    scrubAt(e.touches[0].clientX);
    e.preventDefault();
  }, {
    passive: false
  });
  $('#player').addEventListener('touchend', function (e) {
    if (!Scrub.on) return;
    Scrub.on = false;
    $('#player').classList.remove('scrubbing');
    e.preventDefault();
    if (video.duration > 0) {
      video.currentTime = Scrub.frac * video.duration;
      Player.seeked = true;
    }
    Player.showOsd();
  });
  var lastTap = {
    t: 0,
    x: 0
  };
  function phoneTap(e) {
    var o = Player.opts,
      now = Date.now(),
      w = window.innerWidth,
      x = e.clientX;
    if (!o.live && now - lastTap.t < 300 && Math.abs(x - lastTap.x) < w / 4 && (x < w / 3 || x > w * 2 / 3)) {
      clearTimeout(lastTap.tm);
      lastTap.t = 0;
      var d = accelStep(x < w / 3 ? -1 : 1);
      video.currentTime = Math.max(0, video.currentTime + d);
      var f = $('#seekflash');
      f.textContent = d < 0 ? '‹‹ 10 s' : '10 s ››';
      f.className = d < 0 ? 'l show' : 'r show';
      clearTimeout(f.t);
      f.t = setTimeout(function () {
        f.className = '';
      }, 600);
      return;
    }
    lastTap = {
      t: now,
      x: x
    };
    clearTimeout(lastTap.tm);
    lastTap.tm = setTimeout(function () {
      var osd = $('#osd');
      if (osd.classList.contains('off')) Player.showOsd();else if (!video.paused || o.live) {
        osd.classList.add('off');
      }
    }, 250);
  }
  $('#player').addEventListener('click', function (e) {
    if (!Player.open) return;
    var b = e.target.closest('[data-p]'),
      o = Player.opts;
    if (IS_PHONE && !b && !e.target.closest('.osd-hit')) {
      phoneTap(e);
      return;
    }
    Player.showOsd();
    if (e.target.closest('.osd-hit')) {
      var r = $('.osd-bar').getBoundingClientRect();
      if (video.duration > 0) video.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * video.duration;
      return;
    }
    if (!b) {
      if (!o.live && !e.target.closest('#osd .osd-ctrl')) Player.togglePause();
      return;
    }
    var p = b.getAttribute('data-p');
    if (p === 'close') Player.stop(true);else if (p === 'pause') Player.togglePause();else if (p === 'rw') accelSeek(-1);else if (p === 'ff') accelSeek(1);else if (p === 'prev') Player.zap(-1);else if (p === 'next') Player.zap(1);else if (p === 'fav' && o.live) toggleFav('live', o.list[o.index]);else if (p === 'sub') Tracks.sub();else if (p === 'aud') Tracks.audio();else if (p === 'eps' && o.episodes) TvEps.show();else if (p === 'nextep' && o.episodes) TvEps.step(1);
  });
  $('#player').addEventListener('wheel', function (e) {
    if (!Player.open) return;
    e.preventDefault();
    if (Player.opts.live) {
      clearTimeout(Player.wheelT);
      var d = e.deltaY > 0 ? 1 : -1;
      Player.wheelT = setTimeout(function () {
        Player.zap(d);
      }, 150);
    } else video.currentTime = Math.max(0, video.currentTime + (e.deltaY > 0 ? -10 : 10));
    Player.showOsd();
  });
  video.addEventListener('timeupdate', function () {
    if (video.duration > 0) {
      if (Scrub.on) return;
      $('#osd-fill').style.width = video.currentTime / video.duration * 100 + '%';
      $('#osd-knob').style.left = video.currentTime / video.duration * 100 + '%';
      $('#osd-time').textContent = fmtTime(video.currentTime) + ' / ' + fmtTime(video.duration);
    }
    if (Player.open && Player.opts && Player.opts.hist && Date.now() - Player.lastSave > 5000) {
      Player.lastSave = Date.now();
      Player.saveProgress();
    }
  });
  var NextUp = {
    t: null,
    n: 0,
    show: function show() {
      var o = Player.opts,
        nx = o.episodes[o.epIndex + 1];
      NextUp.n = 10;
      var box = $('#nextup');
      box.innerHTML = '<div class="nu-t">Nästa avsnitt</div><div class="nu-n">' + esc((nx.episode_num || o.epIndex + 2) + '. ' + (nx.title || '')) + '</div>' + '<div class="nu-c" id="nu-c">Startar om 10 s</div><div class="pbtn big2" data-np="now">▶ Spela nu</div><div class="pbtn" data-np="cancel">Avbryt</div>';
      box.classList.remove('hidden');
      Player.showOsd();
      clearInterval(NextUp.t);
      NextUp.t = setInterval(function () {
        NextUp.n--;
        var c = $('#nu-c');
        if (c) c.textContent = 'Startar om ' + NextUp.n + ' s';
        if (NextUp.n <= 0) NextUp.go();
      }, 1000);
    },
    active: function active() {
      return !$('#nextup').classList.contains('hidden');
    },
    go: function go() {
      var o = Player.opts;
      NextUp.cancel(false);
      Detail.playEpisode(o.epIndex + 1);
    },
    cancel: function cancel(stop) {
      clearInterval(NextUp.t);
      $('#nextup').classList.add('hidden');
      if (stop) Player.stop();
    }
  };
  (function () {
    var sp = $('#skippill');
    var hit = function hit(e) {
      e.stopPropagation();
      e.preventDefault();
      Pill.go();
    };
    sp.addEventListener('click', hit);
    sp.addEventListener('touchstart', function (e) {
      e.stopPropagation();
    }, {
      passive: true
    });
    sp.addEventListener('touchend', hit);
  })();
  $('#nextup').addEventListener('click', function (e) {
    var b = e.target.closest('[data-np]');
    if (!b) return;
    e.stopPropagation();
    if (b.getAttribute('data-np') === 'now') NextUp.go();else NextUp.cancel(true);
  });
  video.addEventListener('ended', function () {
    var o = Player.opts;
    if (o && o.live) return; // live-tv: ansluts om (Live.retry)
    Player.saveProgress(true);
    if (o && o.episodes && o.epIndex + 1 < o.episodes.length) {
      NextUp.show();
      return;
    }
    Player.stop();
  });
  video.addEventListener('timeupdate', function () {
    if (video.currentTime > 0) Player.lastPos = video.currentTime;
    Pill.tick();
  });
  /* Netflix-knappar i hörnet: "Hoppa över intro" i början av ett avsnitt och "Nästa avsnitt" under eftertexterna.
     Appen lär sig var introt slutar för varje serie: när du själv spolar förbi det sparas stället. */
  var Pill = {
    kind: '',
    sid: function sid() {
      var o = Player.opts;
      return o && o.hist && o.hist.type === 'series' ? String(o.hist.id) : '';
    },
    introEnd: function introEnd() {
      var m = lsGet('iptv_intro', {}) || {};
      return m[Pill.sid()] || 85;
    },
    tick: function tick() {
      var o = Player.opts,
        el = $('#skippill');
      if (!el) return;
      var k = '';
      if (Player.open && o && !o.live && o.episodes && !CC.on) {
        var t = video.currentTime || 0,
          d = video.duration || 0,
          ie = Pill.introEnd();
        if (t >= 4 && t < ie - 4 && t < 300) k = 'intro';else if (isFinite(d) && d > 300 && d - t < 45 && d - t > 2 && o.epIndex + 1 < o.episodes.length && !NextUp.active()) k = 'next';
      }
      if (k === Pill.kind) return;
      Pill.kind = k;
      el.textContent = (k && !IS_PHONE ? '▲  ' : '') + (k === 'intro' ? 'Hoppa över intro' : k === 'next' ? 'Nästa avsnitt  ▸' : '');
      el.classList.toggle('on', !!k);
    },
    go: function go() {
      if (Pill.kind === 'intro') {
        Pill.skipping = true;
        video.currentTime = Pill.introEnd();
        Player.seeked = true;
      } else if (Pill.kind === 'next') {
        Player.saveProgress(true);
        NextUp.go();
      }
      Pill.kind = '';
      $('#skippill').classList.remove('on');
    },
    learnFrom: 0
  };
  video.addEventListener('seeking', function () {
    var sid = Pill.sid(),
      from = Player.lastPos || 0,
      to = video.currentTime || 0;
    if (Pill.skipping) {
      Pill.skipping = false;
      return;
    }
    if (sid && from < 150 && to - from >= 30 && to - from <= 200 && to < 300) {
      var m = lsGet('iptv_intro', {}) || {};
      m[sid] = Math.round(to);
      lsSet('iptv_intro', m);
    }
  });
  video.addEventListener('error', function () {
    if (!Player.open || !video.getAttribute('src')) return;
    var o = Player.opts;
    // Avbruten anslutning (t.ex. efter att appen legat i bakgrunden): öppna igen tyst, högst 2 gånger på en halv minut.
    var now = Date.now();
    if (!Player.errT || now - Player.errT > 30000) {
      Player.errT = now;
      Player.errN = 0;
    }
    if (o.live && Live.retry()) return;
    if (Player.errN < 2) {
      Player.errN++;
      setTimeout(function () {
        Player.reopen(Player.lastPos);
      }, 600);
      return;
    }
    if (o.fallback && !Player.triedFallback) {
      Player.triedFallback = true;
      video.src = o.fallback;
      video.play();
      return;
    }
    $('#spinner').classList.add('hidden');
    toast('Strömmen gick inte att spela upp', 4000);
    Acct.why().then(function (m) {
      if (m) toast(m, 7000);
    });
  });

  /* ---------------- Undertexter och ljudspår ---------------- */
  /* ---------------- Mobilspelare (Netflix-stil) ----------------
     Ett tryck visar/döljer kontrollerna direkt. Dubbeltryck på vänster/höger sida = 10 s per tryck
     (räknas ihop, hoppar en gång). Dra åt sidan var som helst på bilden, eller i tidslinjen, för att spola;
     filmen hoppar först när du släpper. */
  var MOSD = {
    el: null,
    on: false,
    hideT: null,
    acc: 0,
    accT: null,
    g: null,
    lastTap: {
      t: 0,
      x: 0
    },
    locked: false,
    bright: -1,
    init: function init() {
      if (!IS_PHONE) return;
      var el = MOSD.el = $('#mosd'),
        pl = $('#player');
      if (lsGet('iptv_vzoom', false)) document.body.classList.add('vzoom');
      pl.addEventListener('touchstart', MOSD.down, {
        passive: false
      });
      pl.addEventListener('touchmove', MOSD.move, {
        passive: false
      });
      pl.addEventListener('touchend', MOSD.up, {
        passive: false
      });
      ['timeupdate', 'progress', 'play', 'pause', 'durationchange'].forEach(function (ev) {
        video.addEventListener(ev, function () {
          if (MOSD.on) MOSD.update();
        });
      });
      video.addEventListener('pause', function () {
        if (Player.open && !Player.bgNative && !document.body.classList.contains('pip')) MOSD.show();
      });
      ['playing', 'seeked', 'canplay'].forEach(function (ev) {
        video.addEventListener(ev, function () {
          if (ev !== 'seeked' || video.readyState >= 3) MOSD.el.classList.remove('m-wait');
        });
      });
    },
    vod: function vod() {
      return Player.opts && !Player.opts.live;
    },
    orient: function orient(n) {
      if (IS_APK) try {
        window.AndroidApp.orient(n);
      } catch (e) {}
    },
    /* Håll inne på höger sida: 2x direkt, 3x efter 2 s, 5x efter 4 s. Släpp = vanlig fart. */
    ffStart: function ffStart(g) {
      g.ff = 1;
      g.ffAt = Date.now();
      g.ffRate0 = Player.rate || video.playbackRate || 1;
      var b = $('#m-ff');
      if (!b) {
        b = document.createElement('div');
        b.id = 'm-ff';
        $('#player').appendChild(b);
      }
      var set = function set() {
        var el = Date.now() - g.ffAt,
          r = el > 4000 ? 5 : el > 2000 ? 3 : 2;
        if (g.ffR !== r) {
          g.ffR = r;
          try {
            video.playbackRate = r;
          } catch (e) {}
          b.innerHTML = '<span>▶▶</span> ' + r + 'x';
        }
      };
      set();
      b.classList.add('show');
      g.ffIv = setInterval(set, 200);
      try {
        if (navigator.vibrate) navigator.vibrate(15);
      } catch (e) {}
    },
    ffStop: function ffStop(g) {
      clearTimeout(g.holdT);
      if (!g.ff) return;
      clearInterval(g.ffIv);
      g.ff = 0;
      try {
        video.playbackRate = g.ffRate0 || 1;
      } catch (e) {}
      var b = $('#m-ff');
      if (b) b.classList.remove('show');
    },
    show: function show() {
      if (!MOSD.el) return;
      MOSD.on = true;
      MOSD.el.classList.add('on');
      MOSD.update();
      MOSD.arm();
    },
    hide: function hide() {
      if (!MOSD.el || MOSD.g && MOSD.g.scrub) return;
      MOSD.on = false;
      MOSD.el.classList.remove('on');
    },
    arm: function arm() {
      clearTimeout(MOSD.hideT);
      MOSD.hideT = setTimeout(function () {
        if (!video.paused) MOSD.hide();
      }, 4000);
    },
    update: function update() {
      var o = Player.opts || {},
        el = MOSD.el;
      if (!el) return;
      el.classList.toggle('islive', !!o.live);
      el.classList.toggle('paused', video.paused);
      $('#m-title').textContent = ($('#osd-title') || {}).textContent || '';
      $('#m-sub').textContent = ($('#osd-sub') || {}).textContent || '';
      var nx = !o.live && o.episodes && o.epIndex + 1 < o.episodes.length;
      $('#m-nextep').style.display = nx ? '' : 'none';
      $('#m-eps').style.display = !o.live && o.episodes ? '' : 'none';
      $('[data-m="speed"]').style.display = o.live ? 'none' : '';
      $('[data-m="lock"]').style.display = o.live ? 'none' : '';
      el.classList.toggle('locked', !!MOSD.locked);
      $('#m-speedlbl').textContent = 'Hastighet (' + (video.playbackRate || 1) + 'x)';
      $('#m-bfill').style.height = Math.round((MOSD.bright < 0 ? 0.6 : MOSD.bright) * 100) + '%';
      if (o.live) {
        var c = o.list && o.list[o.index];
        $('#m-fav').textContent = c && isFav('live', c) ? '★ Favorit' : '☆ Favorit';
        return;
      }
      if (MOSD.g && MOSD.g.scrub) return;
      var d = video.duration || 0,
        t = video.currentTime || 0;
      MOSD.bar(d > 0 ? t / d : 0);
      try {
        var b = video.buffered;
        if (b.length && d > 0) $('#m-buf').style.width = b.end(b.length - 1) / d * 100 + '%';
      } catch (e) {}
      $('#m-rem').textContent = d > 0 ? fmtTime(Math.max(0, d - t)) : '';
    },
    bar: function bar(f) {
      f = Math.max(0, Math.min(1, f));
      $('#m-fill').style.width = f * 100 + '%';
      $('#m-knob').style.left = f * 100 + '%';
    },
    // Ett enda hopp när man släppt / slutat trycka (färre omladdningar = mindre väntan).
    seekTo: function seekTo(t) {
      var d = video.duration || 0;
      if (!(d > 0)) return;
      t = Math.max(0, Math.min(d - 1, t));
      try {
        video.currentTime = t;
      } catch (e) {}
      Player.seeked = true;
      Player.saveProgress && Player.saveProgress();
    },
    nudge: function nudge(s) {
      if (!MOSD.vod()) return;
      s = accelStep(s < 0 ? -1 : 1);
      MOSD.acc += s;
      clearTimeout(MOSD.accT);
      var r = $(s < 0 ? '#m-rl' : '#m-rr'),
        o = $(s < 0 ? '#m-rr' : '#m-rl');
      o.classList.remove('show');
      if (s < 0 !== MOSD.acc < 0) MOSD.acc = s;
      r.textContent = (MOSD.acc < 0 ? '‹‹ ' : '') + Math.abs(MOSD.acc) + ' s' + (MOSD.acc > 0 ? ' ››' : '');
      r.classList.add('show');
      clearTimeout(r.t);
      r.t = setTimeout(function () {
        r.classList.remove('show');
      }, 900);
      MOSD.accT = setTimeout(function () {
        var d = MOSD.acc;
        MOSD.acc = 0;
        MOSD.seekTo((video.currentTime || 0) + d);
      }, 450);
    },
    act: function act(m) {
      var o = Player.opts;
      if (m === 'close') {
        Player.stop(true);
        return;
      }
      if (m === 'pause') Player.togglePause();else if (m === 'rw') MOSD.nudge(-10);else if (m === 'ff') MOSD.nudge(10);else if (m === 'prev') Player.zap(-1);else if (m === 'next') Player.zap(1);else if (m === 'nextep') {
        NextUp.cancel(false);
        Detail.playEpisode(o.epIndex + 1);
      } else if (m === 'fav' && o.live) toggleFav('live', o.list[o.index]);else if (m === 'tracks') {
        Tracks.pick();
        return;
      } else if (m === 'speed') {
        MOSD.speedSheet();
        return;
      } else if (m === 'eps') {
        MOSD.epsSheet();
        return;
      } else if (m === 'zoom') {
        MOSD.zoom();
        MOSD.show();
        return;
      } else if (m === 'cast') {
        if (CC.on) CC.panel();else CC.pick();
        return;
      } else if (m === 'lock') {
        MOSD.locked = true;
        MOSD.orient(14);
        MOSD.on = false;
        MOSD.el.classList.remove('on');
        MOSD.el.classList.add('locked');
        MOSD.unlockHint();
        return;
      }
      MOSD.show();
    },
    /* Panel (samma som Ljud och undertext) – opts: [{label, sel, fn}] i en eller flera kolumner. */
    sheet: function sheet(cols) {
      var el = $('#m-sheet');
      if (!el) {
        el = document.createElement('div');
        el.id = 'm-sheet';
        MOSD.el.appendChild(el);
      }
      var fns = [];
      el.innerHTML = cols.map(function (c) {
        return '<div class="m-col' + (c.wide ? ' wide' : '') + '"><h4>' + esc(c.title) + '</h4>' + (c.chips ? '<div class="m-chips">' + c.chips.map(function (ch) {
          fns.push(ch.fn);
          return '<span class="m-chip' + (ch.sel ? ' sel' : '') + '" data-k="f" data-j="' + (fns.length - 1) + '">' + esc(ch.label) + '</span>';
        }).join('') + '</div>' : '') + c.opts.map(function (o) {
          fns.push(o.fn);
          return '<div class="m-opt' + (o.sel ? ' sel' : '') + '" data-k="f" data-j="' + (fns.length - 1) + '">' + (o.sel ? '✓ ' : '') + esc(o.label) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + (o.prog ? '<i style="width:' + o.prog + '%"></i>' : '') + '</div>';
        }).join('') + '</div>';
      }).join('') + '<div class="m-close" data-k="x">✕</div>';
      el.classList.add('on');
      clearTimeout(MOSD.hideT);
      var sy = 0,
        moved = false;
      el.ontouchstart = function (e) {
        e.stopPropagation();
        sy = e.touches[0].clientY;
        moved = false;
      };
      el.ontouchmove = function (e) {
        e.stopPropagation();
        if (Math.abs(e.touches[0].clientY - sy) > 10) moved = true;
      };
      el.ontouchend = function (e) {
        e.stopPropagation();
        if (moved) return;
        e.preventDefault();
        var o = e.target.closest('[data-k]');
        if (!o) return;
        var keep = false;
        if (o.getAttribute('data-k') === 'f') keep = fns[+o.getAttribute('data-j')]() === 'keep';
        if (!keep) {
          el.classList.remove('on');
          MOSD.show();
        }
      };
    },
    speedSheet: function speedSheet() {
      var cur = video.playbackRate || 1;
      MOSD.sheet([{
        title: 'Uppspelningshastighet',
        opts: [0.5, 0.75, 1, 1.25, 1.5].map(function (v) {
          return {
            label: v + 'x' + (v === 1 ? ' (normal)' : ''),
            sel: v === cur,
            fn: function fn() {
              video.playbackRate = v;
              Player.rate = v;
              toast('Hastighet ' + v + 'x');
            }
          };
        })
      }]);
    },
    // Avsnittslista direkt i spelaren (som Netflix): välj säsong och avsnitt utan att lämna filmen.
    epsSheet: function epsSheet() {
      var o = Player.opts,
        eps = lsGet ? epAll() : {};
      var _build = function build() {
        var cur = Detail.seasonIdx;
        MOSD.sheet([{
          title: 'Avsnitt',
          wide: 1,
          chips: (Detail.seasons || []).map(function (s, si) {
            return {
              label: 'Säsong ' + s,
              sel: si === cur,
              fn: function fn() {
                Detail.selectSeason(si, true);
                _build();
                return 'keep';
              }
            };
          }),
          opts: (Detail.episodes || []).map(function (ep, j) {
            var p = eps[ep.id],
              pr = p && p.d ? Math.min(100, Math.round(p.p / p.d * 100)) : 0;
            return {
              label: (ep.episode_num || j + 1) + '. ' + displayTitle(ep.title || ''),
              sel: cur === o.seasonIdx && j === o.epIndex,
              prog: pr,
              sub: ep.info && ep.info.duration ? ep.info.duration : '',
              fn: function fn() {
                Detail.playEpisode(j);
              }
            };
          })
        }]);
      };
      _build();
    },
    zoom: function zoom(on) {
      if (on == null) on = !document.body.classList.contains('vzoom');
      document.body.classList.toggle('vzoom', on);
      lsSet('iptv_vzoom', on);
      if (NV.on) NV.cmd('zoom', on ? 1 : 0);
      toast(on ? 'Fyller skärmen' : 'Hela bilden', 1200);
    },
    unlockHint: function unlockHint() {
      var u = $('#m-unlock');
      u.classList.add('show');
      clearTimeout(u.t);
      u.t = setTimeout(function () {
        u.classList.remove('show');
      }, 2500);
    },
    // Ljusstyrka: dra uppåt/nedåt på reglaget till vänster (bara appens fönster, som Netflix).
    brightAt: function brightAt(y) {
      var r = $('.m-btrack').getBoundingClientRect(),
        v = Math.max(0.02, Math.min(1, (r.bottom - y) / r.height));
      MOSD.bright = v;
      $('#m-bfill').style.height = Math.round(v * 100) + '%';
      try {
        window.AndroidApp.brightness(v);
      } catch (e) {}
    },
    down: function down(e) {
      if (Player.open && e.touches.length === 2 && !MOSD.locked) {
        // Två fingrar: nyp isär = fyll skärmen, nyp ihop = hela bilden (som Netflix)
        var p = e.touches;
        MOSD.g = {
          pinch: Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY)
        };
        e.preventDefault();
        return;
      }
      if (!Player.open || e.touches.length > 1) return;
      var t = e.touches[0];
      if (MOSD.locked) {
        e.preventDefault();
        if (e.target.closest('#m-unlock') && $('#m-unlock').classList.contains('show')) {
          MOSD.locked = false;
          MOSD.orient(10);
          MOSD.el.classList.remove('locked');
          $('#m-unlock').classList.remove('show');
          MOSD.show();
        } else MOSD.unlockHint();
        MOSD.g = null;
        return;
      }
      if (MOSD.on && e.target.closest('#m-bright')) {
        MOSD.g = {
          bright: 1
        };
        MOSD.brightAt(t.clientY);
        clearTimeout(MOSD.hideT);
        e.preventDefault();
        return;
      }
      MOSD.g = {
        x: t.clientX,
        y: t.clientY,
        t: Date.now(),
        tgt: e.target,
        bar: !!(MOSD.on && e.target.closest('.m-barhit')),
        scrub: false,
        moved: false,
        st: video.currentTime || 0
      };
      if (!MOSD.g.bar && MOSD.vod() && t.clientX > window.innerWidth * 0.62 && !(MOSD.on && e.target.closest('[data-m]'))) {
        var hg = MOSD.g;
        hg.holdT = setTimeout(function () {
          if (MOSD.g === hg && !hg.moved && !hg.scrub && Player.open) MOSD.ffStart(hg);
        }, 450);
      }
      if (MOSD.g.bar && MOSD.vod()) {
        MOSD.g.scrub = 'bar';
        MOSD.g.lx = t.clientX;
        MOSD.scrub(t.clientX, t.clientY);
      }
      e.preventDefault();
    },
    move: function move(e) {
      var g = MOSD.g;
      if (!g) return;
      if (g.bright) {
        MOSD.brightAt(e.touches[0].clientY);
        e.preventDefault();
        return;
      }
      if (g.pinch) {
        e.preventDefault();
        if (e.touches.length < 2 || g.didZoom) return;
        var q = e.touches,
          d = Math.hypot(q[0].clientX - q[1].clientX, q[0].clientY - q[1].clientY);
        if (d / g.pinch > 1.15) {
          MOSD.zoom(true);
          g.didZoom = 1;
        } else if (d / g.pinch < 0.87) {
          MOSD.zoom(false);
          g.didZoom = 1;
        }
        return;
      }
      if (g.ff) {
        e.preventDefault();
        return;
      }
      var t = e.touches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
        g.moved = true;
        clearTimeout(g.holdT);
      }
      if (!g.scrub && MOSD.vod() && Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.5 && video.duration > 0) {
        g.scrub = 'pan';
        g.t0 = video.currentTime;
        MOSD.show();
      }
      if (g.scrub) {
        MOSD.scrub(t.clientX, t.clientY);
        e.preventDefault();
      }
    },
    /* Finspolning: ju längre upp från linjen fingret är, desto långsammare (hel, halv, kvarts, tiondels fart). */
    speed: function speed(y) {
      var r = $('.m-bar').getBoundingClientRect(),
        up = r.top - y,
        h = window.innerHeight;
      return up < h * 0.12 ? 1 : up < h * 0.26 ? 0.5 : up < h * 0.42 ? 0.25 : 0.1;
    },
    scrub: function scrub(x, y) {
      var g = MOSD.g,
        d = video.duration || 0;
      if (!(d > 0)) return;
      var w = window.innerWidth,
        f,
        sp = 1;
      if (g.scrub === 'bar') {
        var r = $('.m-bar').getBoundingClientRect();
        if (g.f == null) f = (x - r.left) / r.width;else {
          sp = MOSD.speed(y);
          f = g.f + (x - g.lx) / r.width * sp;
        }
        g.lx = x;
      } else f = (g.t0 + (x - g.x) / w * Math.min(d, 600)) / d; // svep på bilden: hela bredden = 10 minuter
      f = Math.max(0, Math.min(1, f));
      g.f = f;
      MOSD.bar(f);
      MOSD.el.classList.add('scrubbing');
      MOSD.el.classList.remove('m-wait');
      var dt = f * d - g.st,
        sign = dt < 0 ? '−' : '+';
      $('#m-tip').innerHTML = '<b>' + fmtTime(f * d) + '</b><span>' + sign + fmtTime(Math.abs(dt)) + '</span>' + (sp < 1 ? '<i>' + (sp === 0.5 ? 'Halv fart' : sp === 0.25 ? 'Kvarts fart' : 'Finspolning') + '</i>' : g.scrub === 'bar' ? '<i class="hint">Dra uppåt för finspolning</i>' : '');
      $('#m-tip').classList.add('show');
      $('#m-rem').textContent = fmtTime(Math.max(0, d - f * d));
    },
    up: function up(e) {
      var g = MOSD.g;
      MOSD.g = null;
      if (!g) return;
      e.preventDefault();
      if (g.ff || g.holdT) {
        var wasFF = g.ff;
        MOSD.ffStop(g);
        if (wasFF) return;
      }
      if (g.bright) {
        MOSD.arm();
        return;
      }
      if (g.pinch) {
        if (e.touches.length) MOSD.g = g;
        return;
      }
      if (g.scrub) {
        MOSD.el.classList.remove('scrubbing');
        $('#m-tip').classList.remove('show');
        if (g.f != null && Math.abs(g.f * (video.duration || 0) - g.st) > 0.5) {
          MOSD.el.classList.add('m-wait');
          MOSD.seekTo(g.f * (video.duration || 0));
        }
        MOSD.show();
        return;
      }
      if (g.moved) return;
      var b = g.tgt.closest && g.tgt.closest('[data-m]');
      if (b && MOSD.on) {
        MOSD.act(b.getAttribute('data-m'));
        return;
      }
      // Mac: klick på bilden = paus/spela (som Netflix på datorn), knapparna visas när musen rör sig
      if (window.MacApp) {
        Player.togglePause();
        MOSD.show();
        return;
      }
      // dubbeltryck på sidorna spolar, annars visa/dölj kontrollerna direkt
      var now = Date.now(),
        w = window.innerWidth,
        x = g.x,
        side = x < w * 0.38 ? -1 : x > w * 0.62 ? 1 : 0,
        lt = MOSD.lastTap;
      if (side && MOSD.vod() && now - lt.t < 350 && lt.side === side) {
        lt.t = now;
        MOSD.nudge(side * 10);
        return;
      }
      MOSD.lastTap = {
        t: now,
        x: x,
        side: side
      };
      if (MOSD.acc) return;
      if (MOSD.on) MOSD.hide();else MOSD.show();
    }
  };

  /* ---------------- Nedladdningar (Android-appen) ----------------
     Androids nedladdningshanterare hämtar filen till appens mapp, även med appen stängd.
     Nedladdat spelas med telefonens spelare – utan nät. */
  var DL = {
    iv: null,
    can: function can() {
      return IS_APK && !!(window.AndroidApp && window.AndroidApp.dlStart);
    },
    all: function all() {
      return lsGet('iptv_dl', []) || [];
    },
    save: function save(l) {
      lsSet('iptv_dl', l);
    },
    key: function key(kind, id, epId) {
      return kind + ':' + id + (epId ? ':' + epId : '');
    },
    find: function find(k) {
      return DL.all().filter(function (d) {
        return d.k === k;
      })[0];
    },
    add: function add(m) {
      if (!DL.can()) return;
      var k = DL.key(m.kind, m.id, m.ep && m.ep.id);
      if (DL.find(k)) {
        toast('Finns redan i Nedladdningar');
        return;
      }
      var file = 'iptv_' + k.replace(/[^\w]+/g, '_') + '.' + (m.ext || 'mp4');
      var r = '';
      try {
        r = window.AndroidApp.dlStart(JSON.stringify({
          url: m.url,
          title: m.title,
          file: file,
          mobile: true
        }));
      } catch (e) {
        r = 'fel';
      }
      if (!/^\d+$/.test(r)) {
        toast('Kunde inte starta nedladdningen');
        return;
      }
      var l = DL.all();
      m.k = k;
      m.dlid = r;
      m.t = Date.now();
      l.unshift(m);
      DL.save(l);
      toast('⬇ Laddar ner – se Nedladdningar', 3000);
    },
    status: function status() {
      var l = DL.all();
      if (!l.length) return {};
      var m = {};
      try {
        JSON.parse(window.AndroidApp.dlStatus(l.map(function (d) {
          return d.dlid;
        }).join(',')) || '[]').forEach(function (s) {
          m[s.id] = s;
        });
      } catch (e) {}
      return m;
    },
    remove: function remove(k) {
      var l = DL.all(),
        d = DL.find(k);
      if (!d) return;
      try {
        window.AndroidApp.dlRemove(String(d.dlid));
      } catch (e) {}
      DL.save(l.filter(function (x) {
        return x.k !== k;
      }));
    },
    gb: function gb(b) {
      return (b / 1e9).toFixed(b > 1e10 ? 0 : 1).replace('.', ',');
    },
    render: function render() {
      clearInterval(DL.iv);
      var draw = function draw() {
        if (S.section !== 'dl') {
          clearInterval(DL.iv);
          return;
        }
        var l = DL.all(),
          st = DL.status(),
          busy = false,
          free = '';
        try {
          free = (+window.AndroidApp.dlFree()).toFixed(0) + ' GB ledigt på ' + (window.MacApp ? 'datorn' : 'telefonen');
        } catch (e) {}
        main.innerHTML = '<div class="dlpage sy"><h2>Nedladdningar</h2><div class="dlfree">' + esc(free) + '</div>' + (l.length ? l.map(function (d, j) {
          var s = st[d.dlid] || {},
            txt,
            cls = '';
          if (s.st === 8 && s.exists !== false) {
            txt = 'Klar' + (s.total > 0 ? ' · ' + DL.gb(s.total) + ' GB' : '');
            cls = 'ok';
          } else if (s.st === 16 || s.st === 8 && s.exists === false) {
            txt = 'Misslyckades – ta bort och försök igen';
            cls = 'bad';
          } else if (s.st === 4) {
            txt = 'Pausad (väntar på wifi/nät)';
            busy = true;
          } else if (s.st === 2 && s.total > 0) {
            txt = Math.floor(s.done / s.total * 100) + ' %  ·  ' + DL.gb(s.done) + ' av ' + DL.gb(s.total) + ' GB';
            busy = true;
          } else if (s.st) {
            txt = 'Väntar…';
            busy = true;
          } else txt = 'Okänd (borttagen?)';
          var pct = s.total > 0 ? Math.floor(s.done / s.total * 100) : 0;
          return '<div class="dlrow focusable ' + cls + '" tabindex="-1" data-act="dlplay" data-i="' + j + '">' + '<div class="dlimg" style="background-image:url(\'' + esc(d.img || '') + '\')">' + (cls === 'ok' ? '<span>▶</span>' : '') + '</div>' + '<div class="dlinfo"><div class="dlt">' + esc(displayTitle(d.name)) + '</div>' + (d.ep ? '<div class="dls">Säsong ' + esc(d.ep.season) + ', avsnitt ' + esc(d.ep.num) + (d.ep.title ? ' – ' + esc(d.ep.title) : '') + '</div>' : '') + '<div class="dlst">' + esc(txt) + '</div>' + (cls ? '' : '<div class="dlbar"><i style="width:' + pct + '%"></i></div>') + '</div>' + '<div class="dlx focusable" tabindex="-1" data-act="dldel" data-i="' + j + '">✕</div></div>';
        }).join('') : '<div class="empty">Inga nedladdningar än.<br>Tryck ⬇ Ladda ner på en film eller ett avsnitt för att titta utan nät.</div>') + '</div>';
        if (!busy) clearInterval(DL.iv);
      };
      draw();
      DL.iv = setInterval(draw, 2000);
    },
    play: function play(j) {
      var d = DL.all()[j];
      if (!d) return;
      var s = DL.status()[d.dlid] || {};
      if (s.st !== 8 || !s.path) {
        toast(s.st === 16 ? 'Nedladdningen misslyckades' : 'Inte klar än');
        return;
      }
      var h = histGet(d.kind, d.id),
        start = 0;
      if (d.ep) {
        var ep = epAll()[d.ep.id];
        if (ep && ep.p > 30 && !(ep.d && ep.p > ep.d - 60)) start = ep.p - 5;
      } else if (h && h.pos > 30) start = h.pos - 5;
      Player.start({
        live: false,
        local: true,
        title: displayTitle(d.name),
        sub: d.ep ? 'Säsong ' + d.ep.season + ', avsnitt ' + d.ep.num + ' · nedladdad' : 'Nedladdad',
        startAt: start,
        url: s.path,
        hist: {
          type: d.kind,
          id: d.id,
          name: d.name,
          img: d.img,
          cat: d.cat || '',
          ep: d.ep || undefined
        }
      });
    }
  };

  /* ---------------- Telefonens egen spelare (Android-appen) ----------------
     Webbspelaren kan inte avkoda Dolby-ljud (AC3/E-AC3). Telefonens spelare kan det ofta.
     Då spelas filmen av Android bakom appen, och videoelementet "låtsas" vara spelaren så att
     alla knappar, spolning, fortsätt-titta och synk fungerar precis som vanligt. */
  var NV = {
    on: false,
    url: '',
    t: 0,
    tAt: 0,
    playing: false,
    dur: NaN,
    ready: false,
    ended: false,
    buf: 0,
    rate: 1,
    audio: [],
    cmd: function cmd(c, v) {
      try {
        window.AndroidApp.nv(c, v == null ? '' : String(v));
      } catch (e) {}
    },
    fire: function fire(n) {
      var ev = document.createEvent('Event');
      ev.initEvent(n, false, false);
      video.dispatchEvent(ev);
    },
    cur: function cur() {
      return NV.t + (NV.playing && NV.ready ? Math.min(1, (Date.now() - NV.tAt) / 1000) * NV.rate : 0);
    },
    can: function can() {
      return IS_APK && !!(window.AndroidApp && window.AndroidApp.nv);
    },
    key: function key(o) {
      return o && o.hist ? o.hist.type + ':' + o.hist.id : '';
    },
    remembered: function remembered(o) {
      var m = lsGet('iptv_nv', {}) || {};
      return !!m[NV.key(o)];
    },
    remember: function remember(o, on) {
      var m = lsGet('iptv_nv', {}) || {},
        k = NV.key(o);
      if (!k) return;
      if (on) m[k] = 1;else delete m[k];
      lsSet('iptv_nv', m);
    },
    enable: function enable() {
      if (NV.on || !NV.can()) return;
      NV.on = true;
      var P = HTMLMediaElement.prototype;
      try {
        P.pause.call(video);
        video.removeAttribute('src');
        P.load.call(video);
      } catch (e) {}
      var def = function def(k, get, set) {
        Object.defineProperty(video, k, {
          configurable: true,
          get: get,
          set: set || function () {}
        });
      };
      def('currentTime', NV.cur, function (v) {
        v = Math.max(0, +v || 0);
        NV.t = v;
        NV.tAt = Date.now();
        NV.ended = false;
        NV.cmd('seek', v);
        NV.fire('seeking');
      });
      def('duration', function () {
        return NV.dur;
      });
      def('paused', function () {
        return !NV.playing;
      });
      def('ended', function () {
        return NV.ended;
      });
      def('readyState', function () {
        return NV.ready ? 4 : 0;
      });
      def('networkState', function () {
        return 2;
      });
      def('webkitAudioDecodedByteCount', function () {
        return 1;
      });
      def('src', function () {
        return NV.url;
      }, function (u) {
        NV.open(u);
      });
      def('currentSrc', function () {
        return NV.url;
      });
      def('playbackRate', function () {
        return NV.rate;
      }, function (r) {
        NV.rate = +r || 1;
        NV.cmd('speed', NV.rate);
        NV.fire('ratechange');
      });
      def('buffered', function () {
        var e = (NV.dur || 0) * NV.buf / 100;
        return {
          length: e > 0 ? 1 : 0,
          start: function start() {
            return 0;
          },
          end: function end() {
            return e;
          }
        };
      });
      def('audioTracks', function () {
        return NV.audio;
      });
      video.play = function () {
        NV.playing = true;
        NV.ended = false;
        NV.tAt = Date.now();
        NV.cmd('play');
        NV.fire('play');
        return Promise.resolve();
      };
      video.pause = function () {
        if (NV.playing) {
          NV.t = NV.cur();
          NV.playing = false;
          NV.cmd('pause');
          NV.fire('pause');
        }
      };
      video.load = function () {
        if (!video.getAttribute('src')) NV.disable();
      };
      document.body.classList.add('nvmode');
      document.documentElement.classList.add('nvmode');
      NV.cmd('zoom', document.body.classList.contains('vzoom') ? 1 : 0);
    },
    disable: function disable() {
      if (!NV.on) return;
      NV.on = false;
      NV.ready = false;
      NV.playing = false;
      NV.url = '';
      ['currentTime', 'duration', 'paused', 'ended', 'readyState', 'networkState', 'webkitAudioDecodedByteCount', 'src', 'currentSrc', 'playbackRate', 'buffered', 'audioTracks'].forEach(function (k) {
        try {
          delete video[k];
        } catch (e) {}
      });
      delete video.play;
      delete video.pause;
      delete video.load;
      NV.cmd('release');
      document.body.classList.remove('nvmode');
      document.documentElement.classList.remove('nvmode');
      var s = $('#nvsub');
      if (s) s.textContent = '';
    },
    open: function open(u) {
      var o = Player.opts || {};
      NV.url = u;
      NV.ready = false;
      NV.ended = false;
      NV.dur = NaN;
      NV.buf = 0;
      NV.audio = [];
      NV.t = !o.live && o.startAt && !Player.seeked ? o.startAt : 0;
      NV.tAt = Date.now();
      NV.playing = true;
      NV.cmd('open', JSON.stringify({
        url: u,
        start: NV.t,
        live: !!o.live
      }));
      NV.fire('loadstart');
      NV.fire('waiting');
    },
    // Byt mitt i filmen (från samma sekund)
    switchNow: function switchNow(on) {
      var o = Player.opts;
      if (!Player.open || !o || o.live) return;
      var at = video.currentTime || 0;
      if (on) NV.enable();else NV.disable();
      NV.remember(o, on);
      Player.reopen(at);
    },
    // Undertexter ritas själv (videoelementet är dolt i det här läget)
    subs: function subs() {
      var el = $('#nvsub');
      if (!el) return;
      var tr = Tracks.list('textTracks').filter(function (t) {
          return t.mode === 'showing';
        })[0],
        txt = '';
      if (tr && tr.cues) {
        var t = NV.cur();
        for (var i = 0; i < tr.cues.length; i++) {
          var c = tr.cues[i];
          if (c.startTime <= t && c.endTime > t) {
            txt += (txt ? '\n' : '') + (c.text || '').replace(/<[^>]+>/g, '');
          }
        }
      }
      if (el.textContent !== txt) el.textContent = txt;
    },
    fail: function fail(msg) {
      var o = Player.opts;
      if (window.MacApp) {
        if (Player.open) {
          $('#spinner').classList.add('hidden');
          toast('Strömmen gick inte att spela upp – prova igen om en stund');
        }
        return;
      }
      NV.remember(o, false);
      if (!Player.open) return;
      MOSD.sheet([{
        title: 'Telefonens spelare klarade inte filmen',
        wide: 1,
        opts: [{
          label: '↗ Öppna i VLC / annan app',
          sub: 'VLC spelar alla ljudformat (gratis i Play Butik)',
          fn: function fn() {
            Player.saveProgress();
            var u = NV.url;
            video.pause();
            Player.userPaused = true;
            try {
              window.AndroidApp.openWith(u, CC.type(u), o.title || '');
            } catch (e) {}
          }
        }, {
          label: 'Tillbaka till appens spelare',
          fn: function fn() {
            NV.switchNow(false);
          }
        }]
      }]);
    }
  };
  window.__nv = function (type, d) {
    if (!NV.on) return;
    if (type === 'ready') {
      NV.ready = true;
      NV.dur = d && d.d > 0 ? d.d : Infinity;
      NV.audio = (d && d.audio || []).map(function (a, j) {
        var tr = {
          label: a.lang && a.lang !== 'und' ? a.lang : 'Ljud ' + (j + 1),
          language: a.lang || '',
          _en: j === 0
        };
        Object.defineProperty(tr, 'enabled', {
          get: function get() {
            return tr._en;
          },
          set: function set(v) {
            tr._en = !!v;
            if (v) {
              NV.audio.forEach(function (x) {
                if (x !== tr) x._en = false;
              });
              NV.cmd('audio', a.i);
            }
          }
        });
        return tr;
      });
      if (NV.rate !== 1) NV.cmd('speed', NV.rate);
      ['loadedmetadata', 'durationchange', 'loadeddata', 'canplay'].forEach(NV.fire);
    } else if (type === 'time') {
      NV.t = d.t;
      NV.tAt = Date.now();
      if (!!d.p !== NV.playing && NV.ready) {
        NV.playing = !!d.p;
        NV.fire(d.p ? 'playing' : 'pause');
      }
      NV.fire('timeupdate');
      NV.subs();
    } else if (type === 'playing') {
      NV.playing = true;
      NV.tAt = Date.now();
      NV.fire('playing');
    } else if (type === 'pause') {
      NV.playing = false;
    } else if (type === 'waiting') NV.fire('waiting');else if (type === 'seeked') {
      NV.t = +d;
      NV.tAt = Date.now();
      NV.fire('seeked');
      NV.fire('timeupdate');
    } else if (type === 'buf') NV.buf = +d || 0;else if (type === 'ended') {
      NV.ended = true;
      NV.playing = false;
      NV.fire('ended');
    } else if (type === 'error') NV.fail(d);
  };

  /* ---------------- Chromecast (mobilappen) ----------------
     Appen hittar Chromecast i nätet och skickar filmens adress dit. Telefonen blir fjärrkontroll. */
  var CC = {
    on: false,
    dev: null,
    opts: null,
    pos: 0,
    dur: 0,
    ps: '',
    devs: [],
    lastSave: 0,
    type: function type(url) {
      var e = (String(url).split('?')[0].match(/\.(\w+)$/) || [])[1] || '';
      return {
        m3u8: 'application/x-mpegurl',
        ts: 'video/mp2t',
        mkv: 'video/x-matroska',
        webm: 'video/webm',
        avi: 'video/x-msvideo'
      }[e.toLowerCase()] || 'video/mp4';
    },
    // Panel: Chromecast-enheter + Min IPTV på LG-tv:n + Öppna i annan app
    pick: function pick() {
      var o = Player.opts;
      if (!o) return;
      var draw = function draw(searching) {
        var opts = CC.devs.map(function (d) {
          return {
            label: '▭ ' + d.name,
            sub: 'Chromecast',
            fn: function fn() {
              CC.start(d);
            }
          };
        });
        if (searching) opts.push({
          label: 'Söker efter Chromecast…',
          sub: 'Telefonen och Chromecasten måste vara på samma wifi',
          fn: function fn() {
            return 'keep';
          }
        });else if (!CC.devs.length) opts.push({
          label: 'Hittade ingen Chromecast',
          sub: 'Tryck för att söka igen',
          fn: function fn() {
            CC.pick();
            return 'keep';
          }
        });
        opts.push({
          label: '📺 Askar TV på LG-tv:n',
          sub: 'Tv:n fortsätter där du är',
          fn: function fn() {
            Player.saveProgress();
            var c = o.live ? o.list[o.index] : Detail.item;
            video.pause();
            Player.userPaused = true;
            Cast.send(Cast.item(o.live ? 'live' : o.hist.type, c));
          }
        });
        opts.push({
          label: '↗ Öppna i annan app',
          sub: 'T.ex. VLC eller Web Video Caster',
          fn: function fn() {
            Player.saveProgress();
            video.pause();
            Player.userPaused = true;
            try {
              window.AndroidApp.openWith(o.url, CC.type(o.url), o.title || '');
            } catch (e) {}
          }
        });
        MOSD.sheet([{
          title: 'Spela upp på',
          wide: 1,
          opts: opts
        }]);
      };
      CC.devs = [];
      draw(true);
      window.__castDevices = function (l) {
        CC.devs = l || [];
        if ($('#m-sheet.on')) draw(true);
      };
      try {
        window.AndroidApp.castScan();
      } catch (e) {}
      setTimeout(function () {
        if ($('#m-sheet.on') && /Spela upp på/.test($('#m-sheet').textContent)) draw(false);
      }, 6500);
    },
    start: function start(d) {
      var o = Player.opts;
      if (!o) return;
      var start = o.live ? 0 : video.currentTime || o.startAt || 0;
      video.pause();
      Player.userPaused = true;
      CC.on = true;
      CC.dev = d;
      CC.opts = o;
      CC.pos = start;
      CC.dur = video.duration || 0;
      CC.ps = 'BUFFERING';
      var c = o.live ? o.list[o.index] : Detail.item || {};
      try {
        window.AndroidApp.castPlay(JSON.stringify({
          host: d.host,
          port: d.port,
          url: o.url,
          title: o.title || '',
          img: c && (c.stream_icon || c.cover) || '',
          type: CC.type(o.url),
          live: !!o.live,
          start: start
        }));
      } catch (e) {}
      CC.panel();
    },
    panel: function panel() {
      var el = $('#m-cast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'm-cast';
        MOSD.el.appendChild(el);
        el.innerHTML = '<div class="cc-dev" id="cc-dev"></div><div class="cc-title" id="cc-title"></div><div class="cc-st" id="cc-st"></div>' + '<div class="cc-btns"><div class="cc-b" data-c="rw">↺ 10</div><div class="cc-b big" data-c="pp" id="cc-pp">❚❚</div><div class="cc-b" data-c="ff">10 ↻</div></div>' + '<div class="cc-bar" id="cc-bar"><div class="cc-fill" id="cc-fill"></div></div><div class="cc-time" id="cc-time"></div>' + '<div class="cc-row"><div class="cc-stop" data-c="stop">Sluta casta</div><div class="cc-stop" data-c="min">Stäng</div></div>';
        el.ontouchstart = function (e) {
          e.stopPropagation();
        };
        el.ontouchmove = function (e) {
          e.stopPropagation();
        };
        el.ontouchend = function (e) {
          e.stopPropagation();
          e.preventDefault();
          var b = e.target.closest('[data-c]'),
            bar = e.target.closest('#cc-bar');
          if (bar && CC.dur) {
            var r = bar.getBoundingClientRect(),
              t = Math.max(0, Math.min(1, (e.changedTouches[0].clientX - r.left) / r.width)) * CC.dur;
            CC.pos = t;
            CC.cmd('seek', t);
            CC.draw();
            return;
          }
          if (!b) return;
          var c = b.getAttribute('data-c');
          if (c === 'pp') {
            CC.ps = CC.ps === 'PAUSED' ? 'PLAYING' : 'PAUSED';
            CC.cmd(CC.ps === 'PAUSED' ? 'pause' : 'play');
          } else if (c === 'rw' || c === 'ff') {
            CC.pos = Math.max(0, CC.pos + (c === 'rw' ? -10 : 10));
            CC.cmd('seek', CC.pos);
          } else if (c === 'stop') CC.stop(true);else if (c === 'min') {
            el.classList.remove('on');
            Player.stop(true);
            return;
          }
          CC.draw();
        };
      }
      el.classList.add('on');
      CC.draw();
    },
    draw: function draw() {
      var el = $('#m-cast');
      if (!el || !CC.on) return;
      $('#cc-dev').textContent = 'Spelas på ' + (CC.dev ? CC.dev.name : 'Chromecast');
      $('#cc-title').textContent = CC.opts && CC.opts.title || '';
      $('#cc-st').textContent = {
        BUFFERING: 'Laddar…',
        PAUSED: 'Pausad',
        IDLE: '',
        PLAYING: ''
      }[CC.ps] || (CC.ps ? '' : 'Ansluter…');
      $('#cc-pp').textContent = CC.ps === 'PAUSED' ? '▶' : '❚❚';
      var live = CC.opts && CC.opts.live;
      $('#cc-bar').style.display = live || !CC.dur ? 'none' : '';
      $('#cc-fill').style.width = CC.dur ? Math.min(100, CC.pos / CC.dur * 100) + '%' : '0';
      $('#cc-time').textContent = live ? 'Live' : CC.dur ? fmtT(CC.pos) + ' / ' + fmtT(CC.dur) : '';
    },
    cmd: function cmd(c, v) {
      try {
        window.AndroidApp.castCmd(c, v == null ? '' : String(v));
      } catch (e) {}
    },
    save: function save(fin) {
      if (!CC.opts || CC.opts.live) return;
      Player.saveProgress.call({
        opts: CC.opts,
        seeked: true,
        ccPos: CC.pos,
        ccDur: CC.dur
      }, fin);
    },
    // Sluta casta: fortsätt på telefonen där Chromecasten var
    stop: function stop(resume) {
      var was = CC.on,
        at = CC.pos,
        o = CC.opts;
      CC.save();
      CC.on = false;
      CC.cmd('stop');
      var el = $('#m-cast');
      if (el) el.classList.remove('on');
      if (was && resume && Player.open && Player.opts === o && !o.live) {
        Player.userPaused = false;
        Player.reopen(at);
      } else if (was && resume && Player.open) {
        Player.userPaused = false;
        video.play();
      }
    }
  };
  window.__castState = function (st, x) {
    if (st === 'status') {
      var s = {};
      try {
        s = JSON.parse(x);
      } catch (e) {}
      if (s.ps) CC.ps = s.ps;
      if (s.t != null) CC.pos = s.t;
      if (s.d) CC.dur = s.d;
      if (s.ps === 'IDLE' && s.idle === 'FINISHED') {
        CC.save(true);
        CC.on = false;
        var el = $('#m-cast');
        if (el) el.classList.remove('on');
        toast('Filmen är slut på Chromecasten');
        return;
      }
      if (s.ps === 'IDLE' && s.idle === 'ERROR') {
        toast('Chromecasten kan inte spela det här formatet. Prova "Öppna i annan app".', 6000);
        CC.stop(true);
        return;
      }
      if (Date.now() - CC.lastSave > 15000) {
        CC.lastSave = Date.now();
        CC.save();
      }
      CC.draw();
    } else if (st === 'error') {
      if (CC.on) {
        toast('Chromecast: kunde inte spela (' + String(x).slice(0, 40) + ')', 6000);
        CC.stop(true);
      }
    } else if (st === 'ended') {
      if (CC.on && x !== 'stopped') {
        toast('Chromecasten kopplades från');
        CC.stop(true);
      }
    } else if (CC.on) {
      CC.ps = '';
      CC.draw();
    }
  };
  function fmtT(s) {
    s = Math.max(0, Math.floor(s || 0));
    var h = Math.floor(s / 3600),
      m = Math.floor(s % 3600 / 60),
      x = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2);
  }

  /* ---------------- Undertexter från OpenSubtitles ---------------- */
  function osCfg() {
    var c = lsGet('iptv_os', {}) || {},
      o = {};
    for (var k in c) o[k] = c[k];
    if (!o.key) o.key = C.osApiKey || '';
    return o;
  }
  // Nätanrop med egna rubriker. I Android-appen via telefonen (där får User-Agent sättas), annars vanligt XHR.
  var NetQ = {
    n: 0,
    wait: {}
  };
  window.__httpDone = function (id, code, text) {
    var w = NetQ.wait[id];
    delete NetQ.wait[id];
    if (w) w(code, text);
  };
  function httpReq(method, url, headers, body) {
    return new Promise(function (resolve, reject) {
      var done = function done(code, text) {
        if (code >= 200 && code < 300) resolve(text);else reject(new Error(code + ' ' + String(text || '').slice(0, 160)));
      };
      if (IS_APK && window.AndroidApp && window.AndroidApp.http) {
        var id = 'h' + ++NetQ.n;
        NetQ.wait[id] = done;
        try {
          window.AndroidApp.http(id, method, url, JSON.stringify(headers || {}), body || '');
          return;
        } catch (e) {
          delete NetQ.wait[id];
        }
      }
      var x = new XMLHttpRequest();
      x.open(method, url, true);
      x.timeout = 30000;
      for (var k in headers) if (k !== 'User-Agent') try {
        x.setRequestHeader(k, headers[k]);
      } catch (e) {}
      x.onload = function () {
        done(x.status, x.responseText);
      };
      x.onerror = x.ontimeout = function () {
        reject(new Error('Nätverksfel'));
      };
      x.send(body || null);
    });
  }
  var LANGN = {
    sv: 'Svenska',
    ar: 'Arabiska',
    en: 'Engelska',
    de: 'Tyska',
    ru: 'Ryska',
    fr: 'Franska',
    es: 'Spanska',
    tr: 'Turkiska',
    fa: 'Persiska',
    da: 'Danska',
    no: 'Norska',
    fi: 'Finska'
  };
  var Subs = {
    list: [],
    token: null,
    base: 'https://api.opensubtitles.com/api/v1',
    gen: 0,
    req: function req(method, path, body) {
      var c = osCfg(),
        h = {
          'Api-Key': c.key,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'User-Agent': 'MinIPTV v4.23',
          'X-User-Agent': 'MinIPTV v4.23'
        };
      if (Subs.token) h.Authorization = 'Bearer ' + Subs.token;
      return httpReq(method, Subs.base + path, h, body ? JSON.stringify(body) : '').then(function (t) {
        return JSON.parse(t);
      });
    },
    login: function login() {
      var c = osCfg();
      if (Subs.token || !c.user || !c.pass) return Promise.resolve();
      return Subs.req('POST', '/login', {
        username: c.user,
        password: c.pass
      }).then(function (r) {
        Subs.token = r.token || null;
      }, function () {});
    },
    clear: function clear() {
      Subs.gen++;
      Subs.list = [];
      $$('video track').forEach(function (t) {
        t.parentNode.removeChild(t);
      });
    },
    // Sök när en film/ett avsnitt startar. Inget laddas ner förrän du väljer en undertext.
    prepare: function prepare(o) {
      Subs.clear();
      var c = osCfg();
      if (!c.key || o.live || !o.hist) return;
      var g = Subs.gen,
        inf = Detail.info && Detail.info.info || {},
        it = Detail.item || {},
        langs = c.langs || 'sv,ar,en';
      var q = ['languages=' + encodeURIComponent(langs)],
        tm = +(inf.tmdb_id || inf.tmdb || 0);
      if (o.hist.type === 'series' && o.hist.ep) {
        q.push('season_number=' + (+o.hist.ep.season || 1), 'episode_number=' + (+o.hist.ep.num || 1));
        q.push(tm ? 'parent_tmdb_id=' + tm : 'query=' + encodeURIComponent(searchTitle(it.name).toLowerCase()));
        q.push('type=episode');
      } else {
        q.push(tm ? 'tmdb_id=' + tm : 'query=' + encodeURIComponent(searchTitle(it.name).toLowerCase()));
        if (!tm && year(it)) q.push('year=' + year(it));
        q.push('type=movie');
      }
      Subs.req('GET', '/subtitles?' + q.sort().join('&')).then(function (r) {
        if (g !== Subs.gen) return;
        var per = {},
          order = langs.split(',');
        Subs.list = (r.data || []).map(function (d) {
          var a = d.attributes || {},
            f = (a.files || [])[0];
          return f ? {
            lang: a.language,
            file: f.file_id,
            rel: a.release || '',
            dl: a.download_count || 0
          } : null;
        }).filter(function (s) {
          return s && order.indexOf(s.lang) >= 0;
        }).sort(function (x, y) {
          return order.indexOf(x.lang) - order.indexOf(y.lang) || y.dl - x.dl;
        }).filter(function (s) {
          per[s.lang] = (per[s.lang] || 0) + 1;
          return per[s.lang] <= 2;
        });
        Tracks.update();
      }, function (e) {
        try {
          console.log('[subs] ' + e.message);
        } catch (x) {}
      });
    },
    name: function name(s) {
      var n = 0;
      Subs.list.some(function (x) {
        if (x.lang === s.lang) n++;
        return x === s;
      });
      return (LANGN[s.lang] || s.lang) + (n > 1 ? ' – alternativ ' + n : '') + ' (online)';
    },
    load: function load(i) {
      var s = Subs.list[i];
      if (!s) return;
      if (s.track) {
        Tracks.show(s.track);
        return;
      }
      var g = Subs.gen;
      toast('Hämtar undertext på ' + (LANGN[s.lang] || s.lang) + '…', 6000);
      Subs.login().then(function () {
        return Subs.req('POST', '/download', {
          file_id: s.file
        });
      }).then(function (r) {
        if (!r.link) throw new Error(r.message || 'Ingen länk');
        return httpReq('GET', r.link, {});
      }).then(function (srt) {
        if (g !== Subs.gen) return;
        var tr = document.createElement('track');
        tr.kind = 'subtitles';
        tr.label = Subs.name(s);
        tr.srclang = s.lang;
        tr.src = URL.createObjectURL(new Blob([srtToVtt(srt)], {
          type: 'text/vtt'
        }));
        video.appendChild(tr);
        s.track = tr.track || tr;
        setTimeout(function () {
          Tracks.show(s.track);
        }, 50);
        toast('Undertext: ' + (LANGN[s.lang] || s.lang));
      })['catch'](function (e) {
        var m = String(e.message || e);
        toast(/^40[13]/.test(m) ? 'OpenSubtitles: kontrollera nyckel/inloggning i Konto' : /^406|limit|quota/i.test(m) ? 'OpenSubtitles: dagens nedladdningar är slut' : 'Kunde inte hämta undertexten', 4000);
      });
    }
  };
  function searchTitle(n) {
    return displayTitle(n || '').replace(/\(\d{4}\)|\[.*?\]|\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
  }
  function srtToVtt(s) {
    s = String(s || '').replace(/^﻿/, '').replace(/\r/g, '');
    if (/^WEBVTT/.test(s)) return s;
    return 'WEBVTT\n\n' + s.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/<\/?font[^>]*>/gi, '');
  }
  var Tracks = {
    reset: function reset() {
      setTimeout(Tracks.update, 1500);
    },
    list: function list(kind) {
      var t = video[kind];
      return t && t.length ? Array.prototype.slice.call(t) : [];
    },
    update: function update() {
      var s = Tracks.list('textTracks').length,
        au = Tracks.list('audioTracks').length;
      var bs = $('[data-p="sub"]'),
        ba = $('[data-p="aud"]');
      if (bs) bs.style.display = s || Subs.list.length ? '' : 'none';
      if (ba) ba.style.display = au > 1 ? '' : 'none';
    },
    label: function label(t, j) {
      return t.label || t.language || 'Spår ' + (j + 1);
    },
    show: function show(tr) {
      Tracks.list('textTracks').forEach(function (t) {
        t.mode = t === tr ? 'showing' : 'disabled';
      });
    },
    sub: function sub() {
      var tt = Tracks.list('textTracks');
      var cur = -1;
      tt.forEach(function (t, j) {
        if (t.mode === 'showing') cur = j;
      });
      // Tv: efter sista spåret hämtas nästa språk från OpenSubtitles (om nyckel finns).
      var nl = -1;
      Subs.list.forEach(function (s, i) {
        if (nl < 0 && !s.track && !Subs.list.slice(0, i).some(function (p) {
          return p.lang === s.lang;
        })) nl = i;
      });
      if (cur + 1 >= tt.length && nl >= 0) {
        Subs.load(nl);
        return;
      }
      if (!tt.length) {
        toast(osCfg().key ? 'Hittade inga undertexter' : 'Filmen har inga undertexter');
        return;
      }
      var next = cur + 1 >= tt.length ? -1 : cur + 1;
      tt.forEach(function (t, j) {
        t.mode = j === next ? 'showing' : 'disabled';
      });
      toast(next < 0 ? 'Undertext: av' : 'Undertext: ' + Tracks.label(tt[next], next));
    },
    /* Valt ljudspråk sparas och används på nästa film/avsnitt, så språket inte hoppar. */
    keepLang: function keepLang(t) {
      if (t && t.language) lsSet('iptv_alang', t.language);
    },
    applyLang: function applyLang() {
      var l = lsGet('iptv_alang', ''),
        at = Tracks.list('audioTracks');
      if (!l || at.length < 2) return;
      var j = -1;
      at.forEach(function (t, i) {
        if (j < 0 && t.language === l) j = i;
      });
      if (j >= 0 && !at[j].enabled) at.forEach(function (t, i) {
        t.enabled = i === j;
      });
    },
    audio: function audio() {
      var at = Tracks.list('audioTracks');
      if (at.length < 2) {
        toast('Filmen har bara ett ljudspår');
        return;
      }
      var cur = 0;
      at.forEach(function (t, j) {
        if (t.enabled) cur = j;
      });
      var next = (cur + 1) % at.length;
      at.forEach(function (t, j) {
        t.enabled = j === next;
      });
      Tracks.keepLang(at[next]);
      toast('Ljud: ' + Tracks.label(at[next], next));
    },
    // Mobil: panel med alla ljudspår och undertexter (som Netflix "Ljud och undertext").
    pick: function pick() {
      var at = Tracks.list('audioTracks'),
        tt = Tracks.list('textTracks'),
        el = $('#m-sheet');
      if (!el) {
        el = document.createElement('div');
        el.id = 'm-sheet';
        MOSD.el.appendChild(el);
      }
      var sc = -1;
      tt.forEach(function (t, j) {
        if (t.mode === 'showing') sc = j;
      });
      var opt = function opt(k, j, lb, on) {
        return '<div class="m-opt' + (on ? ' sel' : '') + '" data-k="' + k + '" data-j="' + j + '">' + (on ? '✓ ' : '') + esc(lb) + '</div>';
      };
      el.innerHTML = '<div class="m-col"><h4>Ljud</h4>' + (at.length ? at.map(function (t, j) {
        return opt('a', j, Tracks.label(t, j), t.enabled);
      }).join('') : opt('a', 0, 'Standard', true)) + (NV.can() && !window.MacApp && !(Player.opts || {}).live ? '<div class="m-opt dim2" data-k="nv" data-j="0">' + (NV.on ? '↺ Appens spelare' : '🔊 Inget ljud? Telefonens spelare') + '</div><div class="m-opt dim2" data-k="vlc" data-j="0">↗ Öppna i VLC</div>' : '') + '</div>' + '<div class="m-col"><h4>Undertext</h4>' + opt('s', -1, 'Av', sc < 0) + tt.map(function (t, j) {
        return opt('s', j, Tracks.label(t, j), j === sc);
      }).join('') + Subs.list.map(function (s, i) {
        return s.track ? '' : opt('o', i, '⇩ ' + Subs.name(s), false);
      }).join('') + (!osCfg().key ? '<div class="m-opt dim">Fler undertexter: lägg in OpenSubtitles-nyckel i Konto</div>' : '') + '</div>' + '<div class="m-close" data-k="x">✕</div>';
      el.classList.add('on');
      clearTimeout(MOSD.hideT);
      el.ontouchend = function (e) {
        var o = e.target.closest('[data-k]');
        e.stopPropagation();
        e.preventDefault();
        if (!o) return;
        var k = o.getAttribute('data-k'),
          j = +o.getAttribute('data-j');
        if (k === 'a' && at.length) {
          at.forEach(function (t, i) {
            t.enabled = i === j;
          });
          Tracks.keepLang(at[j]);
        }
        if (k === 's') tt.forEach(function (t, i) {
          t.mode = i === j ? 'showing' : 'disabled';
        });
        if (k === 'o') Subs.load(j);
        if (k === 'nv') {
          el.classList.remove('on');
          NV.switchNow(!NV.on);
          return;
        }
        if (k === 'vlc') {
          var o2 = Player.opts;
          Player.saveProgress();
          var u2 = video.currentSrc || video.src || o2.url;
          video.pause();
          Player.userPaused = true;
          try {
            window.AndroidApp.openWith(u2, CC.type(u2), o2.title || '');
          } catch (e) {}
        }
        el.classList.remove('on');
        MOSD.show();
      };
      el.ontouchstart = function (e) {
        e.stopPropagation();
      };
    }
  };
  MOSD.init();
  video.addEventListener('loadedmetadata', function () {
    Tracks.update();
  });

  /* ---------------- Tv-guide (rutnät) ---------------- */
  var Guide = {
    list: [],
    rows: 0,
    data: {},
    queue: [],
    busy: 0,
    ws: 0,
    we: 0,
    ppm: 6.2,
    label: '',
    open: function open(list, label, start) {
      Detail.item = null;
      var now = Date.now(),
        half = 1800000;
      Guide.list = list;
      Guide.label = label;
      Guide.rows = 0;
      Guide.data = {};
      Guide.queue = [];
      Guide.ws = Math.floor(now / half) * half - half;
      Guide.we = Guide.ws + 4 * 3600000;
      var ticks = '';
      for (var t = Guide.ws; t < Guide.we; t += half) ticks += '<span style="left:' + Guide.x(t) + 'px">' + hhmm(new Date(t)) + '</span>';
      openOverlay('<div class="xbtn focusable" tabindex="-1" data-act="close">✕</div><div class="guide"><div class="g-top"><h2>Tv-guide – ' + esc(label) + '</h2><div class="g-info" id="g-info"></div></div><div class="g-times"><div class="g-chh"></div><div class="g-tl">' + ticks + '<i class="g-now" style="left:' + Guide.x(now) + 'px"></i></div></div><div class="g-body sy" id="g-body" data-group="guide"></div></div>');
      Guide.more(Math.max(12, (start || 0) + 8));
      var row = $('#g-row-' + (start || 0));
      focusEl(row ? row.querySelector('.gp.now') || row.querySelector('.gp') : $('#g-body .gp'));
    },
    x: function x(t) {
      return Math.round((t - Guide.ws) / 60000 * Guide.ppm);
    },
    more: function more(upto) {
      var body = $('#g-body');
      if (!body) return;
      var end = Math.min(Guide.list.length, upto || Guide.rows + 12),
        html = '';
      for (var r = Guide.rows; r < end; r++) {
        var c = Guide.list[r];
        html += '<div class="g-row" id="g-row-' + r + '"><div class="g-ch">' + (c.stream_icon ? '<img src="' + esc(c.stream_icon) + '" onerror="this.style.visibility=\'hidden\'">' : '') + '<span>' + esc(c.name) + '</span></div><div class="g-progs" id="gp-' + r + '">' + Guide.block(r, -1, Guide.ws, Guide.we, 'Hämtar…', true) + '</div></div>';
        Guide.queue.push(r);
      }
      body.insertAdjacentHTML('beforeend', html);
      Guide.rows = end;
      Guide.pump();
    },
    block: function block(r, k, s, e, title, now) {
      var l = Math.max(0, Guide.x(s)),
        w = Math.max(8, Math.min(Guide.x(Guide.we), Guide.x(e)) - l - 4);
      return '<div class="gp focusable' + (now ? ' now' : '') + '" tabindex="-1" data-act="gprog" data-r="' + r + '" data-k="' + k + '" style="left:' + l + 'px;width:' + w + 'px">' + esc(title) + '</div>';
    },
    pump: function pump() {
      while (Guide.busy < 4 && Guide.queue.length) {
        var r = Guide.queue.shift(),
          c = Guide.list[r];
        Guide.busy++;
        (function (r, c) {
          api('get_short_epg', '&stream_id=' + c.stream_id + '&limit=10').then(function (d) {
            var l = (d && d.epg_listings || []).map(function (p) {
              return {
                s: p.start_timestamp * 1000,
                e: p.stop_timestamp * 1000,
                t: b64(p.title),
                d: b64(p.description),
                start: p.start
              };
            }).filter(function (p) {
              return p.e > Guide.ws && p.s < Guide.we;
            });
            Guide.data[r] = l;
            Guide.draw(r);
          }).catch(function () {
            Guide.data[r] = [];
            Guide.draw(r);
          }).then(function () {
            Guide.busy--;
            Guide.pump();
          });
        })(r, c);
      }
    },
    draw: function draw(r) {
      var box = $('#gp-' + r);
      if (!box) return;
      var had = document.activeElement && document.activeElement.getAttribute('data-r') == r;
      var l = Guide.data[r],
        now = Date.now();
      box.innerHTML = l.length ? l.map(function (p, k) {
        return Guide.block(r, k, p.s, p.e, p.t, p.s <= now && p.e > now);
      }).join('') : Guide.block(r, -1, Guide.ws, Guide.we, 'Ingen tablå – tryck OK för att titta', true);
      if (had) focusEl(box.querySelector('.gp.now') || box.querySelector('.gp'));
    },
    prog: function prog(r, k) {
      var l = Guide.data[r];
      return l && k >= 0 ? l[k] : null;
    },
    focus: function focus(r, k) {
      if (r >= Guide.rows - 4) Guide.more();
      var c = Guide.list[r],
        p = Guide.prog(r, k),
        info = $('#g-info');
      if (!info) return;
      info.innerHTML = p ? '<b>' + esc(p.t) + '</b> <span>' + hhmm(new Date(p.s)) + '–' + hhmm(new Date(p.e)) + '  ' + esc(c.name) + '</span><div>' + esc(p.d) + '</div>' : '<b>' + esc(c.name) + '</b>';
    },
    activate: function activate(r, k) {
      var c = Guide.list[r],
        p = Guide.prog(r, k),
        now = Date.now();
      if (!p || p.s <= now && p.e > now) {
        Player.start({
          live: true,
          list: Guide.list,
          index: r,
          label: Guide.label
        });
        return;
      }
      if (p.s > now) {
        toast('Börjar ' + hhmm(new Date(p.s)));
        return;
      }
      if (c.ar) Archive.playProg(c, p);else toast('Kanalen har inget tv-arkiv');
    }
  };
  function openGuide(list, label, start) {
    if (list && list.length) Guide.open(list, label, start);
  }

  /* ---------------- Tv-arkiv (catch-up) ---------------- */
  var Archive = {
    ch: null,
    days: [],
    progs: [],
    dayIdx: 0,
    open: function open(c) {
      Detail.item = null;
      Archive.ch = c;
      openOverlay('<div class="xbtn focusable" tabindex="-1" data-act="close">✕</div><div class="arch"><h2>Tv-arkiv – ' + esc(c.name) + '</h2><div id="arch-in" class="empty">Hämtar program…</div></div>');
      api('get_simple_data_table', '&stream_id=' + c.stream_id).then(function (d) {
        var now = Date.now(),
          from = now - (c.ar || 1) * 86400000;
        var l = (d && d.epg_listings || []).map(function (p) {
          return {
            s: p.start_timestamp * 1000,
            e: p.stop_timestamp * 1000,
            t: b64(p.title),
            d: b64(p.description),
            start: p.start
          };
        }).filter(function (p) {
          return p.e < now && p.s > from;
        }).sort(function (x, y) {
          return y.s - x.s;
        });
        var byDay = {},
          days = [];
        l.forEach(function (p) {
          var k = new Date(p.s).toDateString();
          if (!byDay[k]) {
            byDay[k] = [];
            days.push(k);
          }
          byDay[k].push(p);
        });
        Archive.days = days.map(function (k, j) {
          var dt = new Date(k),
            lbl = j === 0 && dt.toDateString() === new Date().toDateString() ? 'Idag' : dt.toDateString() === new Date(now - 86400000).toDateString() ? 'Igår' : ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'][dt.getDay()] + ' ' + dt.getDate() + '/' + (dt.getMonth() + 1);
          return {
            label: lbl,
            progs: byDay[k]
          };
        });
        var box = $('#arch-in');
        if (!box) return;
        if (!Archive.days.length) {
          box.textContent = 'Inga sparade program hittades för kanalen.';
          return;
        }
        box.className = '';
        box.innerHTML = '<div class="seasons sx" data-group="adays">' + Archive.days.map(function (dd, j) {
          return '<div class="chip focusable" tabindex="-1" data-act="aday" data-i="' + j + '">' + dd.label + '</div>';
        }).join('') + '</div><div class="episodes sy" id="arch-list" data-group="aprogs"></div>';
        Archive.dayIdx = -1;
        Archive.day(0);
        focusEl($('#arch-list .ep') || $('#arch-in .chip'));
      }).catch(function () {
        var box = $('#arch-in');
        if (box) box.textContent = 'Kunde inte hämta tv-arkivet.';
      });
    },
    day: function day(j) {
      if (j === Archive.dayIdx) return;
      Archive.dayIdx = j;
      $$('#arch-in .chip').forEach(function (el, x) {
        el.classList.toggle('sel', x === j);
      });
      Archive.progs = Archive.days[j].progs;
      var box = $('#arch-list');
      if (!box) return;
      box.scrollTop = 0;
      box.innerHTML = Archive.progs.map(function (p, k) {
        return '<div class="ep focusable" tabindex="-1" data-act="aprog" data-i="' + k + '"><div class="atime">' + hhmm(new Date(p.s)) + '</div>' + '<div><div class="t">' + esc(p.t) + '</div><div class="d">' + esc(p.d) + '</div></div></div>';
      }).join('');
    },
    play: function play(k) {
      var p = Archive.progs[k];
      if (p) Archive.playProg(Archive.ch, p);
    },
    url: function url(c, p, ext) {
      var m = String(p.start || '').match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/),
        st;
      if (m) st = m[1] + ':' + m[2] + '-' + m[3];else {
        var d = new Date(p.s);
        st = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ':' + ('0' + d.getHours()).slice(-2) + '-' + ('0' + d.getMinutes()).slice(-2);
      }
      var dur = Math.max(1, Math.round((p.e - p.s) / 60000));
      return BASE + '/timeshift/' + U + '/' + P + '/' + dur + '/' + st + '/' + c.stream_id + '.' + ext;
    },
    playProg: function playProg(c, p) {
      Player.start({
        live: false,
        title: p.t,
        sub: c.name + '  ' + hhmm(new Date(p.s)) + '–' + hhmm(new Date(p.e)),
        url: Archive.url(c, p, 'ts'),
        fallback: Archive.url(c, p, 'm3u8')
      });
    }
  };
  function openArchive(c) {
    if (c) Archive.open(c);
  }

  /* ---------------- Tjänster ---------------- */
  var Svc = {
    update: function update(kind, cats) {
      var m = lsGet('iptv_svcs2', null) || {};
      (C.streamingServices || []).forEach(function (sv) {
        var ms = (sv.keywords || []).map(matcher),
          more = (sv.more || []).map(matcher),
          ids = [],
          extra = [];
        var others = (C.streamingServices || []).filter(function (o) {
          return o !== sv;
        }).map(function (o) {
          return (o.keywords || []).map(matcher);
        });
        cats.forEach(function (c) {
          var n = c.category_name;
          if (anyMatch(ms, n)) ids.push(c.category_id);else if (more.length && anyMatch(more, n) && !others.some(function (om) {
            return anyMatch(om, n);
          })) extra.push(c.category_id);
        });
        ids = ids.concat(extra);
        if (!m[sv.name]) m[sv.name] = {};
        m[sv.name][kind] = ids;
      });
      m['_' + kind] = Date.now();
      lsSet('iptv_svcs2', m);
    },
    list: function list() {
      var m = lsGet('iptv_svcs2', null);
      if (!m) return null;
      return (C.streamingServices || []).map(function (sv, i) {
        var e = m[sv.name] || {};
        return {
          i: i,
          name: sv.name,
          color: sv.color || '#f5b041',
          movie: e.movie || [],
          series: e.series || []
        };
      }).filter(function (s) {
        return s.movie.length || s.series.length;
      });
    },
    ensure: function ensure() {
      var m = lsGet('iptv_svcs2', null) || {},
        week = 7 * 86400000,
        need = ['movie', 'series'].filter(function (k) {
          return !(Date.now() - (m['_' + k] || 0) < week);
        });
      return need.reduce(function (p, k) {
        return p.then(function () {
          var L = S[k] && S[k].loaded ? null : libState(k);
          return L ? loadLib(L).catch(function () {}) : null;
        });
      }, Promise.resolve()).then(function () {
        return Svc.list() || [];
      });
    },
    tiles: function tiles(list, r) {
      return list.map(function (sv) {
        return '<div class="stile focusable" tabindex="-1" data-act="svc" data-i="' + sv.i + '"' + (r != null ? ' data-r="' + r + '"' : '') + ' style="border-color:' + sv.color + ';background:linear-gradient(135deg,' + rgba(sv.color, .55) + ' 0,' + rgba(sv.color, .14) + ' 100%)">' + '<b>' + esc(sv.name) + '</b><span>' + (sv.movie.length && sv.series.length ? 'Filmer och serier' : sv.movie.length ? 'Filmer' : 'Serier') + '</span></div>';
      }).join('');
    },
    render: function render() {
      main.innerHTML = '<div class="svcpage"><h2>Tjänster</h2><div class="stiles" id="stiles" data-group="svcs"><div class="empty">Hämtar tjänster…</div></div></div>';
      Svc.ensure().then(function (list) {
        var box = $('#stiles');
        if (!box) return;
        box.innerHTML = list.length ? Svc.tiles(list) : '<div class="empty">Hittade inga av tjänsterna i config.js hos din leverantör.</div>';
        if (groupOf(document.activeElement) !== 'nav') focusEl(box.querySelector('.focusable'));
      });
    }
  };

  /* Ett rum per tjänst: egen sida med rader (Nytt, Bäst betyg, tjänstens kategorier), egen sökning
     och Visa alla. Raderna sparas små på TV:n så att rummet öppnas direkt nästa gång. */
  // Tjänstens kod hos telefonservern (samma namn som TMDB:s leverantörer).
  /* Tjänsternas utbud från TMDB, direkt i appen (behöver ingen telefonserver).
     Hämtar de mest populära titlarna per tjänst (svensk katalog), matchar mot leverantörens
     katalog på titel + år och sparar resultatet en vecka. */
  var TSvc = {
    TTL: 7 * 86400000,
    PAGES: 25,
    mem: {},
    RE: {
      netflix: /^netflix$/i,
      shahid: /shahid/i,
      viaplay: /^viaplay$/i,
      tv4: /^tv4/i,
      prime: /^amazon prime video$/i,
      hbo: /^(hbo )?max$/i,
      disney: /^disney plus$/i,
      apple: /^apple tv\+?( plus)?$/i,
      skyshowtime: /skyshowtime/i
    },
    api: function api(path) {
      return getJSON('https://api.themoviedb.org/3' + path + (path.indexOf('?') < 0 ? '?' : '&') + 'api_key=' + encodeURIComponent(tmdbKey()));
    },
    set: function set(kind, code) {
      var ck = 'tsvc_' + kind + '_' + code,
        tv = kind === 'series',
        rg = code === 'shahid' ? 'SA' : 'SE';
      if (TSvc.mem[ck]) return Promise.resolve(TSvc.mem[ck]);
      return SIdx.load(ck).then(function (v) {
        if (v && v.s && Date.now() - v.t < TSvc.TTL) return TSvc.mem[ck] = v.s;
        return TSvc.api('/watch/providers/' + (tv ? 'tv' : 'movie') + '?watch_region=' + rg).then(function (r) {
          var ids = (r.results || []).filter(function (x) {
            return TSvc.RE[code] && TSvc.RE[code].test(x.provider_name || '');
          }).map(function (x) {
            return x.provider_id;
          });
          var set = {},
            rank = 0;
          if (!ids.length) return set;
          var q = '/discover/' + (tv ? 'tv' : 'movie') + '?watch_region=' + rg + '&with_watch_providers=' + ids.join('|') + '&with_watch_monetization_types=flatrate|free|ads&sort_by=popularity.desc&language=en-US&page=';
          var add = function add(r2) {
            (r2.results || []).forEach(function (m) {
              var y = String(m.release_date || m.first_air_date || '').slice(0, 4);
              rank++;
              [m.title || m.name, m.original_title || m.original_name].forEach(function (t) {
                var k = t && titleKey(t);
                if (!k) return;
                if (!set[k + '|' + y]) set[k + '|' + y] = rank;
                if (k.length >= 5 && !set[k + '|']) set[k + '|'] = rank;
              });
            });
          };
          var pages = [];
          for (var p = 1; p <= TSvc.PAGES; p++) pages.push(p);
          // 5 sidor åt gången; sidorna läggs in i ordning så populärast kommer först
          var chunks = [];
          while (pages.length) chunks.push(pages.splice(0, 5));
          return chunks.reduce(function (pr, ch) {
            return pr.then(function () {
              return Promise.all(ch.map(function (n) {
                return TSvc.api(q + n).catch(function () {
                  return {};
                });
              })).then(function (rs) {
                rs.forEach(add);
              });
            });
          }, Promise.resolve()).then(function () {
            SIdx.save(ck, {
              t: Date.now(),
              s: set
            });
            return TSvc.mem[ck] = set;
          });
        });
      });
    },
    items: function items(kind, code) {
      if (!tmdbKey()) return Promise.resolve([]);
      return Promise.all([TSvc.set(kind, code), SIdx.get(kind)]).then(function (a) {
        var set = a[0],
          v = a[1],
          isM = kind === 'movie',
          out = [];
        if (!v || !v.k || !Object.keys(set).length) return out;
        var K = v.k.split('\n'),
          D = v.d.split('\n');
        for (var i = 0; i < K.length; i++) {
          var k = K[i];
          if (!k) continue;
          var f = D[i].split('\t'),
            ym = f[1].match(/(19|20)\d{2}/),
            y = ym ? ym[0] : '';
          var r = y ? set[k + '|' + y] || set[k + '|' + (+y - 1)] || set[k + '|' + (+y + 1)] : set[k + '|'];
          if (!r) continue;
          var o = {
            name: f[1],
            category_id: f[3],
            rating: f[4],
            _r: r
          };
          if (isM) {
            o.stream_id = f[0];
            o.stream_icon = f[2];
            o.added = f[5];
            o.container_extension = f[6];
          } else {
            o.series_id = f[0];
            o.cover = f[2];
            o.last_modified = f[5];
          }
          out.push(o);
        }
        out.sort(function (x, y2) {
          return x._r - y2._r;
        });
        return dedupeTitles(out);
      });
    }
  };
  function svcCode(name) {
    var m = [[/netflix/i, 'netflix'], [/shahid/i, 'shahid'], [/viaplay/i, 'viaplay'], [/tv4/i, 'tv4'], [/prime/i, 'prime'], [/hbo|^max$/i, 'hbo'], [/disney/i, 'disney'], [/apple/i, 'apple'], [/skyshowtime/i, 'skyshowtime']];
    for (var i = 0; i < m.length; i++) if (m[i][0].test(name)) return m[i][1];
    return '';
  }
  function rgba(hex, al) {
    var h = String(hex || '#f5b041').replace('#', '');
    if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + al + ')';
  }
  var Room = {
    bd: {},
    open: function open(svcIdx, kind) {
      Svc.ensure().then(function (list) {
        var svc = list.filter(function (s) {
          return s.i === svcIdx;
        })[0];
        if (!svc) {
          toast('Tjänsten finns inte hos din leverantör');
          return;
        }
        if (!kind || !svc[kind] || !svc[kind].length) kind = svc.movie.length ? 'movie' : 'series';
        S.room = {
          svc: svc,
          kind: kind,
          mode: 'rows',
          rows: [],
          items: []
        };
        S.section = null;
        showSection('room', false);
      });
    },
    render: function render() {
      var R = S.room,
        svc = R.svc,
        tab = function tab(v, label) {
          return '<div class="chip focusable" tabindex="-1" data-act="rtab" data-v="' + v + '">' + label + '</div>';
        };
      var c = svc.color,
        css = '.room .card:focus .poster{box-shadow:0 0 0 5px ' + c + ',0 18px 40px rgba(0,0,0,.6)}body.lite .room .card:focus .poster{box-shadow:none;outline:5px solid ' + c + '}' + '.room .chip.sel{background:' + c + ';color:#fff}.room .chip:focus{box-shadow:0 0 0 4px ' + c + '}.room .hbtn:focus{box-shadow:0 0 0 5px ' + c + '}.room .rows h3 i{background:' + c + '}.rhero-tag{color:' + c + '}';
      main.innerHTML = '<style>' + css + '</style><div class="room" style="background:linear-gradient(180deg,' + rgba(c, .30) + ' 0,' + rgba(c, .06) + ' 260px,#0b1020 620px)">' + '<div class="room-top"><div class="room-name">' + esc(svc.name) + '</div>' + '<div class="room-tabs" data-group="rtabs">' + (svc.movie.length ? tab('movie', 'Filmer') : '') + (svc.series.length ? tab('series', 'Serier') : '') + tab('search', 'Sök') + tab('back', 'Alla tjänster') + '</div></div>' + '<div class="gsearch hidden" id="rsearch"><input class="focusable" id="rq" type="text" placeholder="Sök i ' + esc(svc.name) + '"></div>' + '<div class="room-body" id="room-body"></div></div>';
      Room.load(true);
    },
    marks: function marks(v) {
      $$('.room-tabs .chip').forEach(function (el) {
        el.classList.toggle('sel', el.getAttribute('data-v') === v);
      });
    },
    tab: function tab(v) {
      var R = S.room;
      if (v === 'back') {
        showSection('svc', true);
        return;
      }
      if (v === 'search') {
        Room.searchMode();
        return;
      }
      R.kind = v;
      R.all = null;
      R.docRow = null;
      R.gbusy = false;
      Room.load(true);
    },
    msg: function msg(html) {
      var b = $('#room-body');
      if (b) {
        VL.clear('grid');
        b.innerHTML = '<div class="empty" id="room-prog">' + html + '</div>';
      }
    },
    load: function load(focus) {
      var R = S.room;
      if (!R || !$('#room-body')) return;
      R.mode = 'rows';
      R.token = {};
      $('#rsearch').classList.add('hidden');
      Room.marks(R.kind);
      var ck = 'iptv_room_v6_' + R.svc.name + '_' + R.kind,
        c = lsGet(ck, null),
        token = R.token;
      R.ck = ck;
      if (c && Date.now() - c.t < (c.partial ? 120000 : TOPS_TTL) && c.rows.length) {
        R.rows = c.rows.filter(function (r) {
          return !r.gen;
        });
        Room.drawRows(focus);
        Room.genres(R);
        return;
      }
      Room.msg('Hämtar ' + esc(R.svc.name) + '…');
      Room.fetchAll(R).then(function (lists) {
        if (S.room !== R || R.token !== token) return;
        R.rows = Room.makeRows(R, lists);
        R.all = mergeLists(lists);
        var tp = R.tprog,
          partial = !!(tp && !tp.ready);
        lsSet(ck, {
          t: Date.now(),
          rows: R.rows,
          partial: partial
        });
        if (tp && tp.err) toast(tp.err, 5000);else if (partial && tp.total) toast('Telefonen sorterar in fler titlar i tjänsterna: ' + Math.round(tp.done / tp.total * 100) + ' %. Fler dyker upp efter hand.', 5000);
        Room.drawRows(focus);
        Room.genres(R);
      }).catch(function (e) {
        if (S.room === R && R.token === token) Room.msg('Kunde inte hämta: ' + esc(e.message));
      });
    },
    fetchAll: function fetchAll(R) {
      return ensureLib(R.kind).then(function (L) {
        var ids = R.svc[R.kind].slice(0, 80);
        return fetchCats(L, ids, function (p) {
          var el = $('#room-prog');
          if (el && S.room === R) el.textContent = 'Hämtar ' + R.svc.name + '… ' + Math.round(p * 100) + ' %';
        }).then(function (lists) {
          lists.forEach(function (l) {
            l.name = L.catName[l.id] || '';
          });
          return Room.extra(R, L, lists);
        });
      });
    },
    // Påfyllning: titlar som ligger i vanliga kategorier men som TMDB säger finns på tjänsten.
    extra: function extra(R, L, lists) {
      var code = svcCode(R.svc.name);
      if (!code || !tmdbKey()) return lists;
      var merge = function merge(items) {
        var idk = R.kind === 'movie' ? 'stream_id' : 'series_id',
          have = {};
        lists.forEach(function (l) {
          l.items.forEach(function (s) {
            have[s[idk]] = 1;
          });
        });
        var add = items.filter(function (s) {
          return !have[s[idk]] && vodOk(s, L.okCat);
        });
        if (add.length) lists.push({
          id: 'tmdb',
          name: '',
          extra: 1,
          items: add
        });
        return lists;
      };
      return Phone.check().then(function (ok) {
        if (!ok) return TSvc.items(R.kind, code).then(merge, function () {
          return lists;
        }); // utan telefonserver: appen frågar TMDB själv
        return Phone.svc(R.kind, code).then(function (r) {
          R.tprog = r;
          var idk = R.kind === 'movie' ? 'stream_id' : 'series_id',
            have = {};
          lists.forEach(function (l) {
            l.items.forEach(function (s) {
              have[s[idk]] = 1;
            });
          });
          var add = (r.items || []).filter(function (s) {
            return !have[s[idk]] && vodOk(s, L.okCat);
          });
          if (add.length) lists.push({
            id: 'tmdb',
            name: '',
            extra: 1,
            items: add
          });
          return lists;
        }, function () {
          return lists;
        });
      });
    },
    label: function label(R, name) {
      var s = displayTitle(name);
      (C.streamingServices[R.svc.i].keywords || []).forEach(function (k) {
        if (k.charAt(0) !== '/') s = s.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
      });
      s = s.replace(/[\s\-–|:]+/g, ' ').trim();
      var sv = {
        MOVIES: 'Filmer',
        MOVIE: 'Filmer',
        FILM: 'Filmer',
        FILMS: 'Filmer',
        SERIES: 'Serier',
        SERIE: 'Serier',
        'TV SHOWS': 'Serier',
        SHOWS: 'Serier',
        VIP: 'Utvalt',
        KIDS: 'Barn',
        ARABIC: 'Arabiskt'
      };
      if (sv[s.toUpperCase()]) return sv[s.toUpperCase()];
      if (!s) return R.kind === 'movie' ? 'Filmer' : 'Serier';
      return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    },
    makeRows: function makeRows(R, lists) {
      var all = mergeLists(lists),
        rows = [],
        cmpN = byNew(R.kind),
        cmpR = byRate(R.kind);
      var top = function top(arr, cmp) {
        return dedupeTitles(arr.slice().sort(cmp).slice(0, 70)).slice(0, 18).map(lite);
      };
      var uniq = function uniq(arr) {
        return dedupeTitles(arr).length;
      };
      if (!all.length) return rows;
      var rated = all.filter(function (s) {
        return parseFloat(s.rating) > 0;
      });
      // Topp 10: höga betyg bland det nyaste (två senaste åren), annars högst betyg, annars nyast.
      var yr0 = new Date().getFullYear(),
        fresh = rated.filter(function (s) {
          return +year(s) >= yr0 - 1;
        });
      var t10 = fresh.length >= 10 ? top(fresh, cmpR) : rated.length >= 10 ? top(rated, cmpR) : top(all, cmpN);
      if (t10.length >= 5) rows.push({
        label: 'Topp 10 i ' + R.svc.name + ' just nu',
        t10: 1,
        all: {
          t: 'best'
        },
        n: uniq(rated.length >= 10 ? rated : all),
        items: t10.slice(0, 10)
      });
      rows.push({
        label: 'Nytt',
        all: {
          t: 'new'
        },
        n: uniq(all),
        items: top(all, cmpN)
      });
      if (rated.length >= 8) rows.push({
        label: 'Bäst betyg',
        all: {
          t: 'best'
        },
        n: uniq(rated),
        items: top(rated, cmpR)
      });
      // ---- Fler rader att skrolla igenom (inspirerat av tjänsternas egna appar) ----
      var ik = R.kind === 'movie' ? 'stream_id' : 'series_id',
        dk = dateKey(R.kind),
        now = Date.now() / 1000;
      var mkRow = function mkRow(label, arr, cmp, extra) {
        arr = dedupeTitles(arr);
        if (arr.length < 5) return;
        var o = {
          label: label,
          all: {
            t: 'ids',
            ids: arr.slice(0, 800).map(function (s) {
              return s[ik];
            })
          },
          n: arr.length,
          items: dedupeTitles(arr.slice().sort(cmp).slice(0, 70)).slice(0, 18).map(lite)
        };
        for (var k in extra || {}) o[k] = extra[k];
        rows.push(o);
      };
      var tp = lsGet('iptv_tops2_' + R.kind, null) || {},
        mine = {};
      all.forEach(function (s) {
        mine[s[ik]] = 1;
      });
      if (tp.trend && tp.trend.length) mkRow('Populärt just nu', tp.trend.filter(function (s) {
        return mine[s[ik]];
      }).map(function (s, j) {
        var o = lite(s);
        o._rk = j;
        return o;
      }), function (a, b) {
        return a._rk - b._rk;
      });
      var fresh2 = all.filter(function (s) {
        return +s[dk] > now - 30 * 86400;
      });
      mkRow(R.kind === 'movie' ? 'Nyinkomna filmer' : 'Nya avsnitt varje vecka', fresh2, cmpN, {
        wide: R.kind === 'series' ? 1 : 0
      });
      var yr2 = new Date().getFullYear();
      [yr2, yr2 - 1].forEach(function (y) {
        mkRow('Från ' + y, all.filter(function (s) {
          return +year(s) === y;
        }), cmpR);
      });
      mkRow('Dolda pärlor', rated.filter(function (s) {
        return parseFloat(s.rating) >= 7.3 && +year(s) && +year(s) < yr2 - 3;
      }), cmpR);
      // Samlingar: titlar i samma serie (t.ex. "Johan Falk", "Fast & Furious")
      var col = {};
      all.forEach(function (s) {
        var b = displayTitle(s.name).replace(/\s*[:\-–].*$/, '').replace(/\s+(\d{1,2}|II|III|IV|V|VI)$/i, '').trim();
        if (b.length >= 3) (col[b.toLowerCase()] = col[b.toLowerCase()] || {
          name: b,
          items: []
        }).items.push(s);
      });
      Object.keys(col).map(function (k) {
        return col[k];
      }).filter(function (c) {
        return dedupeTitles(c.items).length >= 3;
      }).sort(function (a, b) {
        return b.items.length - a.items.length;
      }).slice(0, 4).forEach(function (c) {
        var l = dedupeTitles(c.items);
        if (l.length >= 3) rows.push({
          label: c.name + ' – samling',
          all: {
            t: 'ids',
            ids: l.map(function (s) {
              return s[ik];
            })
          },
          n: l.length,
          items: l.slice().sort(cmpN).slice(0, 18).map(lite)
        });
      });
      // Språk (från titelns landskod)
      var LN = {
          EN: 'På engelska',
          AR: 'På arabiska',
          SE: 'Svenskt',
          SV: 'Svenskt',
          TR: 'Turkiskt',
          FR: 'Franskt',
          ES: 'Spanskt',
          IT: 'Italienskt',
          KR: 'Koreanskt',
          KO: 'Koreanskt',
          JP: 'Japanskt',
          IN: 'Indiskt',
          HI: 'Indiskt',
          NO: 'Norskt',
          DK: 'Danskt',
          FI: 'Finskt',
          IR: 'Persiskt',
          NL: 'Nederländskt',
          PL: 'Polskt'
        },
        byL = {};
      all.forEach(function (s) {
        var p = titlePrefix(s.name).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2),
          n = LN[p];
        if (n) (byL[n] = byL[n] || []).push(s);
      });
      var langs = Object.keys(byL);
      if (langs.length > 1) langs.sort(function (a, b) {
        return byL[b].length - byL[a].length;
      }).slice(0, 4).forEach(function (n) {
        mkRow(n, byL[n], cmpN);
      });
      mkRow('Klassiker', rated.filter(function (s) {
        return +year(s) && +year(s) < 2000;
      }), cmpR);
      [2010, 2000].forEach(function (d) {
        mkRow((d + '').slice(2) === '10' ? '2010-talet' : '2000-talet', all.filter(function (s) {
          var y = +year(s);
          return y >= d && y < d + 10;
        }), cmpR);
      });
      var used = {};
      rows.forEach(function (r) {
        used[r.label] = 1;
      });
      if (lists.length > 1) lists.forEach(function (l) {
        if (l.extra) {
          var ik = R.kind === 'movie' ? 'stream_id' : 'series_id';
          rows.push({
            label: 'Mer på ' + R.svc.name,
            all: {
              t: 'ids',
              ids: dedupeTitles(l.items).slice(0, 1500).map(function (s) {
                return s[ik];
              })
            },
            n: uniq(l.items),
            items: top(l.items, cmpN)
          });
          return;
        }
        var lb = Room.label(R, l.name);
        if (!l.items.length || used[lb]) return;
        used[lb] = 1;
        rows.push({
          label: lb,
          all: {
            t: 'cat',
            id: l.id
          },
          n: uniq(l.items),
          items: top(l.items, cmpN)
        });
      });
      return rows;
    },
    drawRows: function drawRows(focus) {
      var R = S.room,
        body = $('#room-body');
      if (!body) return;
      VL.clear('grid');
      if (!R.rows.length) {
        Room.msg('Inget innehåll hittades för ' + esc(R.svc.name) + '.');
        return;
      }
      R.rows = R.rows.filter(function (r) {
        return !r.cont;
      });
      var ok = {};
      R.svc[R.kind].forEach(function (id) {
        ok[id] = 1;
      });
      var cont = histAll().filter(function (h) {
        return h.type === R.kind && h.cat && ok[h.cat];
      }).slice(0, 15).map(histItem);
      var okc = {};
      R.svc[R.kind].forEach(function (id) {
        okc[id] = 1;
      });
      var myl = favs()[R.kind].filter(function (x) {
        return okc[x.category_id];
      });
      if (myl.length) R.rows.splice(0, 0, {
        label: 'Min lista',
        cont: 1,
        n: 0,
        items: myl.slice(0, 18)
      });
      if (cont.length) R.rows.unshift({
        label: 'Fortsätt titta',
        cont: 1,
        wide: 1,
        n: 0,
        items: cont
      });
      var base = R.rows.filter(function (r) {
        return !r.cont;
      });
      var hs = R.hero = base[0] && base[0].items[0];
      R.heroes = IS_PHONE && base[0] ? base[0].items.slice(0, 5) : null;
      // Breda "Utvalt"-kort efter var fjärde rad (bara mobil)
      var html = R.rows.map(function (r, ri) {
        var h = Room.rowHtml(r, ri);
        if (IS_PHONE && ri > 0 && ri % 4 === 3 && r.items[2]) h += Room.banHtml(r.items[2], ri, 2);
        return h;
      }).join('');
      body.innerHTML = '<div class="rows sy" id="rows">' + (R.heroes ? Room.carHtml(R.heroes) : Room.heroHtml(hs)) + html + '</div>';
      if (focus && groupOf(document.activeElement) !== 'nav') focusEl(body.querySelector('.focusable'));
      if (R.heroes) Room.carArt(R.heroes);else Room.heroArt(hs);
      Room.banArt();
    },
    rowHtml: function rowHtml(r, ri) {
      var R = S.room,
        dk = dateKey(R.kind),
        now = Date.now() / 1000;
      return '<h3' + (r.all ? ' class="rhl" data-r="' + ri + '"' : '') + '><i></i>' + esc(r.label) + (r.all && IS_PHONE ? ' <b class="arr">→</b>' : '') + '</h3><div class="hrow sx' + (r.t10 ? ' t10' : '') + (r.wide && IS_PHONE ? ' wide' : '') + '" id="rrow-' + ri + '" data-group="rrow-' + ri + '">' + r.items.map(function (s, j) {
        var h = cardHtml(s, j, 'ritem', R.kind, ri < 2, null).replace('data-act="ritem"', 'data-act="ritem" data-r="' + ri + '"');
        // Märke på nya titlar (som "Ny film" / "Nytt avsnitt")
        if (IS_PHONE && !r.t10 && +s[dk] > now - 14 * 86400) h = h.replace('<div class="poster">', '<div class="poster"><span class="cbadge">' + (R.kind === 'movie' ? 'Ny film' : 'Nytt avsnitt') + '</span>');
        return r.t10 ? h.replace('class="card ', 'class="card t10card ').replace('<div class="poster">', '<span class="t10n">' + (j + 1) + '</span><div class="poster">') : h;
      }).join('') + (r.all ? '<div class="card allcard focusable" tabindex="-1" data-act="rall" data-r="' + ri + '" data-i="' + r.items.length + '"><div class="poster"><div class="ph">Se alla' + (r.n ? '<br><small>' + r.n + ' titlar</small>' : '') + '</div></div></div>' : '') + '</div>';
    },
    /* Genrerader i varje tjänst (som i tjänstens egen app): genren för varje titel läses från
       leverantören (serielistan har den direkt, filmer via filminfo – hämtas i bakgrunden och sparas).
       Raderna fylls på efter hand medan genrerna hämtas. */
    GEN: [['Action', /action|أكشن|اكشن|حركة/i], ['Drama', /drama|دراما/i], ['Komedi', /comed|komedi|كوميدي|كوميديا/i], ['Thriller', /thrill|suspense|إثارة|اثارة|تشويق/i], ['Skräck', /horror|skräck|رعب/i], ['Krim', /crime|krim|جريمة|جرائم/i], ['Romantik', /roman|رومانس|رومانسي|رومانسية/i], ['Äventyr', /adventure|äventyr|مغامرة|مغامرات/i], ['Barn & familj', /family|kids|famil|barn|animation|animerad|عائلي|أطفال|اطفال|رسوم|كرتون/i], ['Sci-fi & fantasy', /sci-?fi|science|fantasy|خيال/i], ['Mysterium', /myster|غموض/i], ['Historia & krig', /histor|war|krig|تاريخ|حرب/i], ['Dokumentär', /documen|dokument|وثائقي/i], ['Reality', /reality|واقع/i], ['Musik', /music|musik|موسيق/i]],
    gmap: function gmap() {
      return lsGet('iptv_vg', {}) || {};
    },
    gkey: function gkey(kind, s) {
      return (kind === 'movie' ? 'm' : 's') + (kind === 'movie' ? s.stream_id : s.series_id);
    },
    genreRowsFrom: function genreRowsFrom(R, all) {
      var gm = Room.gmap(),
        kind = R.kind,
        idk = kind === 'movie' ? 'stream_id' : 'series_id',
        out = [];
      Room.GEN.forEach(function (g) {
        var list = all.filter(function (s) {
          var gs = s.genre || gm[Room.gkey(kind, s)];
          return gs && g[1].test(gs);
        });
        list = dedupeTitles(list);
        if (list.length >= 5) out.push({
          label: g[0],
          gen: 1,
          all: {
            t: 'ids',
            ids: list.slice(0, 800).map(function (s) {
              return s[idk];
            })
          },
          n: list.length,
          items: dedupeTitles(list.slice().sort(byNew(kind))).slice(0, 18).map(lite)
        });
      });
      return out.sort(function (a, b) {
        return b.n - a.n;
      });
    },
    /* Dokumentärer: tjänstens titlar med dokumentärgenre/-kategori, plus titlar som också ligger i
       leverantörens dokumentärkategorier (matchas på namn). Sparas ett halvdygn per tjänst. */
    DOC: /docu|dokument|وثائقي|документ/i,
    docs: function docs(R, all) {
      var kind = R.kind,
        ck = 'iptv_docs_' + R.svc.name + '_' + kind,
        c = lsGet(ck, null),
        idk = kind === 'movie' ? 'stream_id' : 'series_id';
      var alive = function alive() {
        return S.room === R && R.kind === kind;
      };
      var mk = function mk(ids) {
        var by = {};
        all.forEach(function (s) {
          by[s[idk]] = s;
        });
        var list = dedupeTitles(ids.map(function (id) {
          return by[id];
        }).filter(Boolean));
        R.docRow = list.length >= 3 ? {
          label: kind === 'movie' ? 'Dokumentärfilmer' : 'Dokumentärserier',
          gen: 1,
          doc: 1,
          all: {
            t: 'ids',
            ids: list.slice(0, 800).map(function (s) {
              return s[idk];
            })
          },
          n: list.length,
          items: dedupeTitles(list.slice().sort(byNew(kind))).slice(0, 18).map(lite)
        } : null;
        Room.showGenres(R, all);
      };
      if (c && Date.now() - c.t < 12 * 3600000) return Promise.resolve(mk(c.ids));
      return ensureLib(kind).then(function (L) {
        var own = {},
          byKey = {},
          hit = {},
          ids = [],
          gm = Room.gmap();
        var add = function add(s) {
          if (!hit[s[idk]]) {
            hit[s[idk]] = 1;
            ids.push(s[idk]);
          }
        };
        R.svc[kind].forEach(function (id) {
          own[id] = 1;
        });
        all.forEach(function (s) {
          var k = titleKey(s.name);
          if (k) (byKey[k] = byKey[k] || []).push(s);
          if (Room.DOC.test((s.genre || gm[Room.gkey(kind, s)] || '') + ' ' + (L.catName[s.category_id] || '') + ' ' + s.name)) add(s);
        });
        var cats = L.cats.filter(function (x) {
          return !own[x.category_id] && Room.DOC.test(x.category_name);
        }).slice(0, 6);
        return cats.reduce(function (p, x) {
          return p.then(function () {
            if (!alive()) return;
            return apiScan(kind === 'movie' ? 'get_vod_streams' : 'get_series', '&category_id=' + encodeURIComponent(x.category_id), function (it) {
              var m = it && it.name && byKey[titleKey(it.name)];
              if (m) m.forEach(add);
            }).catch(function () {});
          });
        }, Promise.resolve()).then(function () {
          if (!alive()) return;
          lsSet(ck, {
            t: Date.now(),
            ids: ids.slice(0, 800)
          });
          mk(ids);
        });
      }).catch(function () {});
    },
    showGenres: function showGenres(R, all) {
      if (S.room !== R || R.mode !== 'rows') return;
      var base = R.rows.filter(function (r) {
          return !r.gen;
        }),
        have = {},
        box = $('#genrerows');
      base.forEach(function (r) {
        have[r.label.toLowerCase()] = 1;
      });
      var out = Room.genreRowsFrom(R, all).filter(function (r) {
        return !have[r.label.toLowerCase()] && !(R.docRow && r.label === 'Dokumentär');
      });
      if (R.docRow) out.splice(Math.min(2, out.length), 0, R.docRow);
      R.rows = base.concat(out);
      if (!box) {
        var rows = $('#rows');
        if (!rows) return;
        box = document.createElement('div');
        box.id = 'genrerows';
        rows.appendChild(box);
      }
      var sy = $('#rows') ? $('#rows').scrollTop : 0;
      box.innerHTML = out.map(function (r, k) {
        return Room.rowHtml(r, base.length + k);
      }).join('');
      if ($('#rows')) $('#rows').scrollTop = sy;
    },
    genres: function genres(R) {
      if (R.gbusy) return;
      R.gbusy = true;
      var kind = R.kind,
        alive = function alive() {
          return S.room === R && R.kind === kind;
        };
      Room.allItems(R).then(function (all) {
        if (!alive()) return;
        Room.showGenres(R, all);
        Room.docs(R, all);
        // Titlar som saknar genre: de nyaste och bäst betygsatta först, högst 160 per besök, två åt gången.
        var gm = Room.gmap(),
          miss = dedupeTitles(all.filter(function (s) {
            return !s.genre && gm[Room.gkey(kind, s)] == null;
          }));
        var a = miss.slice().sort(byNew(kind)).slice(0, 100),
          b = miss.filter(function (s) {
            return parseFloat(s.rating) > 0;
          }).sort(byRate(kind)).slice(0, 60),
          seen = {},
          q = [];
        a.concat(b).forEach(function (s) {
          var k = Room.gkey(kind, s);
          if (!seen[k]) {
            seen[k] = 1;
            q.push(s);
          }
        });
        var done = 0,
          put = {};
        var save = function save() {
          var m = Room.gmap(),
            ks = Object.keys(m);
          for (var k in put) m[k] = put[k];
          if (ks.length > 8000) ks.slice(0, ks.length - 6000).forEach(function (k) {
            delete m[k];
          });
          lsSet('iptv_vg', m);
          put = {};
        };
        var _worker = function worker() {
          if (!alive() || !q.length) return Promise.resolve();
          var s = q.shift();
          return api(kind === 'movie' ? 'get_vod_info' : 'get_series_info', kind === 'movie' ? '&vod_id=' + s.stream_id : '&series_id=' + s.series_id).then(function (d) {
            put[Room.gkey(kind, s)] = String((d && d.info || {}).genre || '');
          }, function () {}).then(function () {
            if (++done % 20 === 0) {
              save();
              Room.showGenres(R, all);
            }
            return _worker();
          });
        };
        return Promise.all([_worker(), _worker()]).then(function () {
          save();
          Room.showGenres(R, all);
        });
      }).then(function () {
        R.gbusy = false;
      }, function () {
        R.gbusy = false;
      });
    },
    /* Genrerader (Action, Drama, Komedi …): titlar i tjänsten som också finns i leverantörens
       genrekategorier, eller som ligger i en tjänstekategori med genren i namnet. Körs i
       bakgrunden en gång per rum och halvdygn; genrelistorna läses post för post och sparas inte. */
    addGenres: function addGenres(R) {
      if (R.gbusy) return;
      R.gbusy = true;
      var kind = R.kind,
        idk = kind === 'movie' ? 'stream_id' : 'series_id';
      var alive = function alive() {
        return S.room === R && R.kind === kind;
      };
      ensureLib(kind).then(function (L) {
        return Room.allItems(R).then(function (all) {
          var own = {},
            byKey = {},
            have = {},
            out = [];
          R.svc[kind].forEach(function (id) {
            own[id] = 1;
          });
          all.forEach(function (s) {
            var k = titleKey(s.name);
            if (k) (byKey[k] = byKey[k] || []).push(s);
          });
          R.rows.forEach(function (r) {
            have[r.label.toLowerCase()] = 1;
          });
          var gens = (C.genres || []).filter(function (g) {
            return !/svensk|arab/i.test(g.name);
          }).slice(0, 10);
          return gens.reduce(function (p, g) {
            return p.then(function () {
              if (!alive() || have[g.name.toLowerCase()]) return;
              var ms = (g.keywords || []).map(matcher),
                hit = {},
                list = [];
              var add = function add(s) {
                if (!hit[s[idk]]) {
                  hit[s[idk]] = 1;
                  list.push(s);
                }
              };
              all.forEach(function (s) {
                if (anyMatch(ms, L.catName[s.category_id] || '')) add(s);
              });
              var gids = L.cats.filter(function (c) {
                return !own[c.category_id] && anyMatch(ms, c.category_name);
              }).slice(0, 3).map(function (c) {
                return c.category_id;
              });
              return gids.reduce(function (p2, id) {
                return p2.then(function () {
                  if (!alive()) return;
                  return apiScan(kind === 'movie' ? 'get_vod_streams' : 'get_series', '&category_id=' + encodeURIComponent(id), function (x) {
                    var m = x && x.name && byKey[titleKey(x.name)];
                    if (m) m.forEach(add);
                  }).catch(function () {});
                });
              }, Promise.resolve()).then(function () {
                list = dedupeTitles(list);
                if (list.length >= 4) out.push({
                  label: g.name,
                  all: {
                    t: 'ids',
                    ids: list.slice(0, 800).map(function (s) {
                      return s[idk];
                    })
                  },
                  n: list.length,
                  items: dedupeTitles(list.slice().sort(byNew(kind))).slice(0, 18).map(lite)
                });
              });
            });
          }, Promise.resolve()).then(function () {
            if (!alive()) return;
            var base = R.rows.filter(function (r) {
              return !r.cont;
            }).concat(out);
            var tp2 = R.tprog;
            lsSet(R.ck, {
              t: Date.now(),
              rows: base,
              g: 1,
              partial: !!(tp2 && !tp2.ready)
            });
            var box = $('#rows'),
              start = R.rows.length;
            R.rows = R.rows.concat(out);
            if (box && R.mode === 'rows' && out.length) {
              var d = document.createElement('div');
              d.innerHTML = out.map(function (r, k) {
                return Room.rowHtml(r, start + k);
              }).join('');
              while (d.firstChild) box.appendChild(d.firstChild);
            }
          });
        });
      }).then(function () {
        R.gbusy = false;
      }, function () {
        R.gbusy = false;
      });
    },
    // Mobil: svepbar toppbild med 5 titlar och prickar (som TV4 Play/Netflix).
    carHtml: function carHtml(list) {
      var R = S.room;
      return '<div class="rcar" id="rcar">' + list.map(function (s, j) {
        var y = year(s),
          r = parseFloat(s.rating) || 0;
        return '<div class="rslide"><div class="rs-img" id="rs-img-' + j + '" style="background-image:url(\'' + esc(sized(s.stream_icon || s.cover || '', 'w780')) + '\')"></div>' + '<div class="rs-fade"></div><div class="rs-txt"><div class="rs-tag">' + (j === 0 ? 'Nr 1 i ' + esc(R.svc.name) : 'Topp ' + (j + 1)) + '</div>' + '<div class="rs-title">' + esc(displayTitle(s.name)) + '</div><div class="rs-plot" id="rs-plot-' + j + '">' + [y, r ? '★ ' + r.toFixed(1) : ''].filter(Boolean).join('  ·  ') + '</div>' + '<div class="rs-btns"><div class="rs-play focusable" tabindex="-1" data-act="rcplay" data-i="' + j + '">▶  Titta nu</div>' + '<div class="rs-ic focusable" tabindex="-1" data-act="rcinfo" data-i="' + j + '">ⓘ</div>' + '<div class="rs-ic focusable" tabindex="-1" data-act="rclist" data-i="' + j + '">' + (isFav(R.kind, s) ? '✓' : '+') + '</div></div></div></div>';
      }).join('') + '</div><div class="rdots" id="rdots">' + list.map(function (s, j) {
        return '<i' + (j ? '' : ' class="on"') + '></i>';
      }).join('') + '</div>';
    },
    carArt: function carArt(list) {
      var R = S.room,
        isM = R.kind === 'movie';
      list.forEach(function (s, j) {
        var id = isM ? s.stream_id : s.series_id,
          key = R.kind + id;
        var put = function put(b) {
          if (S.room !== R) return;
          var im = $('#rs-img-' + j),
            pl = $('#rs-plot-' + j);
          if (im && b.img) im.style.backgroundImage = "url('" + b.img + "')";
          if (pl && b.plot) pl.textContent = b.plot;
        };
        if (Room.bd[key]) {
          put(Room.bd[key]);
          return;
        }
        setTimeout(function () {
          api(isM ? 'get_vod_info' : 'get_series_info', isM ? '&vod_id=' + id : '&series_id=' + id).then(function (d) {
            var inf = d && d.info || {},
              bp = inf.backdrop_path;
            var b = {
              img: (Array.isArray(bp) ? bp[0] : bp) || inf.movie_image || inf.cover || '',
              plot: inf.plot || inf.description || ''
            };
            Room.bd[key] = b;
            put(b);
          }, function () {});
        }, j * 250);
      });
      var car = $('#rcar');
      if (!car) return;
      car.addEventListener('scroll', debounce(function () {
        var k = Math.round(car.scrollLeft / Math.max(1, car.firstChild.offsetWidth + 20));
        $$('#rdots i').forEach(function (d, j) {
          d.classList.toggle('on', j === k);
        });
      }, 60));
    },
    banArt: function banArt() {
      var R = S.room,
        isM = R.kind === 'movie';
      $$('.rban .rb-img').forEach(function (im, n) {
        var key = im.getAttribute('data-bk'),
          id = key.replace(/^\D+/, '');
        var put = function put(b) {
          if (b.img) im.style.backgroundImage = "url('" + b.img + "')";
        };
        if (Room.bd[key]) {
          put(Room.bd[key]);
          return;
        }
        setTimeout(function () {
          if (S.room !== R) return;
          api(isM ? 'get_vod_info' : 'get_series_info', isM ? '&vod_id=' + id : '&series_id=' + id).then(function (d) {
            var inf = d && d.info || {},
              bp = inf.backdrop_path;
            Room.bd[key] = {
              img: (Array.isArray(bp) ? bp[0] : bp) || '',
              plot: inf.plot || ''
            };
            put(Room.bd[key]);
          }, function () {});
        }, 1500 + n * 400);
      });
    },
    // Brett "Utvalt"-kort mellan raderna.
    banHtml: function banHtml(s, ri, j) {
      return '<div class="rban focusable" tabindex="-1" data-act="ritem" data-r="' + ri + '" data-i="' + j + '"><div class="rb-img" data-bk="' + (S.room.kind + (s.stream_id || s.series_id)) + '" style="background-image:url(\'' + esc(sized(s.stream_icon || s.cover || '', 'w780')) + '\')"></div>' + '<div class="rb-fade"></div><div class="rb-txt"><span>Utvalt</span><b>' + esc(displayTitle(s.name)) + '</b></div></div>';
    },
    // Stor toppbild: titel, år, betyg, kort handling och två knappar.
    heroHtml: function heroHtml(s) {
      if (!s) return '';
      var R = S.room,
        y = year(s),
        r = parseFloat(s.rating) || 0;
      return '<div class="rhero"><div class="rhero-img" id="rhero-img" style="background-image:url(\'' + esc(sized(s.stream_icon || s.cover || '', 'w780')) + '\')"></div><div class="rhero-fade"></div>' + '<div class="rhero-txt"><div class="rhero-tag">Nr 1 i ' + esc(R.svc.name) + ' · ' + (R.kind === 'movie' ? 'Film' : 'Serie') + '</div>' + '<div class="rhero-title">' + esc(displayTitle(s.name)) + '</div>' + '<div class="rhero-meta">' + [y, r ? '★ ' + r.toFixed(1) : ''].filter(Boolean).join('   ·   ') + '</div>' + '<div class="rhero-plot" id="rhero-plot"></div>' + '<div class="rhero-btns" data-group="rhero"><div class="hbtn play focusable" tabindex="-1" data-act="rhplay">▶  Spela</div>' + '<div class="hbtn focusable" tabindex="-1" data-act="rhinfo">Mer info</div></div></div></div>';
    },
    // Hämtar bred bakgrundsbild och handling för toppbilden (ett anrop, sparas i minnet).
    heroArt: function heroArt(s) {
      if (!s) return;
      var R = S.room,
        isM = R.kind === 'movie',
        id = isM ? s.stream_id : s.series_id,
        key = R.kind + id;
      var put = function put(b) {
        if (S.room !== R) return;
        var im = $('#rhero-img'),
          pl = $('#rhero-plot');
        if (im && b.img) im.style.backgroundImage = "url('" + b.img + "')", im.classList.add('wide');
        if (pl) pl.textContent = b.plot || '';
      };
      if (Room.bd[key]) {
        put(Room.bd[key]);
        return;
      }
      api(isM ? 'get_vod_info' : 'get_series_info', isM ? '&vod_id=' + id : '&series_id=' + id).then(function (d) {
        var inf = d && d.info || {},
          bp = inf.backdrop_path;
        var b = {
          img: (Array.isArray(bp) ? bp[0] : bp) || '',
          plot: inf.plot || inf.description || ''
        };
        Room.bd[key] = b;
        put(b);
      }, function () {});
    },
    gridShell: function gridShell(title) {
      var R = S.room;
      $('#room-body').innerHTML = '<div class="room-sub" data-group="rsub"><div class="chip focusable" tabindex="-1" data-act="rback">‹ ' + esc(R.svc.name) + '</div><span>' + esc(title) + '</span></div>' + '<div class="grid vl" id="grid" data-group="grid"></div>';
      gridMsg('<span id="room-prog">Hämtar…</span>');
    },
    allItems: function allItems(R) {
      if (R.all) return Promise.resolve(R.all);
      return Room.fetchAll(R).then(function (lists) {
        R.all = mergeLists(lists);
        return R.all;
      });
    },
    showAll: function showAll(ri) {
      var R = S.room,
        row = R.rows[ri],
        a = row.all,
        token = R.token = {};
      R.mode = 'grid';
      Room.gridShell(row.label);
      focusEl($('.room-sub .chip'));
      var p = a.t === 'cat' ? ensureLib(R.kind).then(function (L) {
        return fetchCat(L, a.id);
      }).then(function (l) {
        return dedupeTitles(l.slice().sort(byNew(R.kind)));
      }) : Room.allItems(R).then(function (all) {
        if (a.t === 'best') return dedupeTitles(all.filter(function (s) {
          return parseFloat(s.rating) > 0;
        }).sort(byRate(R.kind)));
        if (a.t === 'ids') {
          var want = {};
          a.ids.forEach(function (x) {
            want[x] = 1;
          });
          return dedupeTitles(all.filter(function (s) {
            return want[R.kind === 'movie' ? s.stream_id : s.series_id];
          }).sort(byNew(R.kind)));
        }
        if (a.t === 'year') return dedupeTitles(all.filter(function (s) {
          return +year(s) === a.y;
        }).sort(byRate(R.kind)));
        return dedupeTitles(all.slice().sort(byNew(R.kind)));
      });
      p.then(function (items) {
        if (S.room !== R || R.token !== token) return;
        fillGrid(R, items);
        if (groupOf(document.activeElement) === 'rsub') focusEl(VL.el('grid', 0));
      }).catch(function (e) {
        if (S.room === R && R.token === token) gridMsg('Kunde inte hämta: ' + esc(e.message));
      });
    },
    searchMode: function searchMode() {
      var R = S.room;
      R.mode = 'search';
      R.token = {};
      Room.marks('search');
      $('#rsearch').classList.remove('hidden');
      $('#room-body').innerHTML = '<div class="grid vl" id="grid" data-group="grid"></div>';
      gridMsg('Skriv vad du letar efter ovanför.');
      bindSearch($('#rq'), Room.search);
      focusEl($('#rq'));
    },
    search: function search(q) {
      var R = S.room;
      if (!R || R.mode !== 'search') return;
      q = String(q || '').trim();
      if (q.length < 2) {
        gridMsg('Skriv minst två tecken.');
        return;
      }
      gridMsg('<span id="room-prog">Söker…</span>');
      var ok = {};
      R.svc[R.kind].forEach(function (id) {
        ok[id] = 1;
      });
      SIdx.search(R.kind, q, 150, function (p) {
        var el = $('#room-prog');
        if (el) el.textContent = p < 0 ? 'Söker via telefonen…' : 'Bygger sökregister (bara första gången)… ' + Math.round(p * 100) + ' %';
      }, ok).then(function (res) {
        if (S.room !== R || R.mode !== 'search') return;
        if (!res.length) {
          gridMsg('Inga träffar för "' + esc(q) + '" i ' + esc(R.svc.name) + '.');
          return;
        }
        fillGrid(R, res);
      }).catch(function (e) {
        gridMsg('Kunde inte söka: ' + esc(e.message));
      });
    }
  };

  /* ---------------- Synk TV ⇄ mobil ----------------
     Skickar det som ändrats sedan sist och får tillbaka allt sammanslaget från telefonservern.
     Utan server: ingenting händer, appen fungerar som vanligt. */
  var Sync = {
    busy: false,
    run: function run() {
      if (Sync.busy) return Promise.resolve(false);
      return Phone.any().then(function (ok) {
        if (!ok || Sync.busy) return false;
        Sync.busy = true;
        var last = rawGet('iptv_sync_last', 0) || 0,
          m = rawGet('iptv_sync_m', {}) || {},
          data = {},
          start = Date.now();
        Object.keys(m).forEach(function (k) {
          if (m[k] > last) {
            var v = localStorage.getItem(k);
            if (v != null) data[k] = {
              v: v,
              t: m[k]
            };
          }
        });
        // Hämta först vad servern har och slå ihop med det lokala, så att inget skrivs över.
        return Phone.xhr(Phone.url('/sync'), 10000).then(function (srv) {
          var sd = srv && srv.data || {};
          Object.keys(data).forEach(function (k) {
            if (sd[k] && typeof sd[k].v === 'string') data[k] = Sync.merge(k, sd[k], data[k]);
          });
          return Phone.xhr(Phone.url('/sync'), 10000, JSON.stringify({
            data: data
          }));
        }).then(function (r) {
          if (!r || !r.data) {
            Sync.err = 'telefonservern är för gammal – kör uppdatera.sh';
            Sync.busy = false;
            Sync.show();
            return false;
          }
          Sync.okAt = Date.now();
          Sync.err = '';
          var m2 = rawGet('iptv_sync_m', {}) || {},
            changed = {};
          Object.keys(r && r.data || {}).forEach(function (k) {
            var s = r.data[k];
            if (!syncKey(k) || !s || typeof s.v !== 'string') return;
            if ((m2[k] || 0) > start) return; // ändrat här medan synken pågick: skickas nästa gång
            if (localStorage.getItem(k) !== s.v) {
              try {
                localStorage.setItem(k, s.v);
                changed[k] = 1;
              } catch (e) {}
            }
            m2[k] = Math.min(s.t || 0, start);
          });
          try {
            localStorage.setItem('iptv_sync_m', JSON.stringify(m2));
            localStorage.setItem('iptv_sync_last', String(start));
          } catch (e) {}
          Sync.busy = false;
          Sync.after(changed);
          Sync.show();
          return true;
        }, function () {
          Sync.busy = false;
          Phone.ok = false;
          Sync.err = 'tappade kontakten med telefonservern';
          Sync.show();
          return false;
        });
      });
    },
    // Samma regler som i Termux-servern: listor slås ihop post för post (nyast vinner), annars senaste ändringen.
    merge: function merge(key, srv, loc) {
      var parse = function parse(s, d) {
        try {
          var v = JSON.parse(s);
          return v == null ? d : v;
        } catch (e) {
          return d;
        }
      };
      var t = Math.max(srv.t || 0, loc.t || 0) + 1;
      var union = function union(keyf, cap) {
        var m = {};
        parse(srv.v, []).concat(parse(loc.v, [])).forEach(function (x) {
          if (!x) return;
          var k = keyf(x),
            o = m[k];
          if (!o || (x.t || 0) > (o.t || 0)) m[k] = x;
        });
        return {
          t: t,
          v: JSON.stringify(Object.keys(m).map(function (k) {
            return m[k];
          }).sort(function (x, y) {
            return (y.t || 0) - (x.t || 0);
          }).slice(0, cap))
        };
      };
      if (/_iptv_history$/.test(key)) return union(function (h) {
        return h.type + ':' + h.id;
      }, 60);
      if (/_iptv_livehist$/.test(key)) return union(function (h) {
        return h.stream_id;
      }, 15);
      if (/_iptv_eps$/.test(key)) {
        var a = parse(srv.v, {}),
          b = parse(loc.v, {});
        Object.keys(b).forEach(function (k) {
          if (!a[k] || (b[k].t || 0) >= (a[k].t || 0)) a[k] = b[k];
        });
        return {
          t: t,
          v: JSON.stringify(a)
        };
      }
      return (loc.t || 0) >= (srv.t || 0) ? loc : srv;
    },
    // Visas under Konto, så att man ser om TV och mobil faktiskt synkar.
    text: function text() {
      if (Sync.okAt) {
        var d = new Date(Sync.okAt);
        return '✓ Synk fungerar' + (Phone.lite ? ' (via appen)' : ' (via Termux)') + ' – senast ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      }
      return '✕ Synkar inte: ' + (Sync.err || (IS_APK ? 'telefonservern i Termux är inte igång' : window.IOSApp ? 'öppna Askar TV på Android-telefonen på samma wifi' : 'hittar inte telefonservern (skriv tv i Termux)'));
    },
    show: function show() {
      var el = $('#syncstat');
      if (el && (window.IOSApp || window.MacApp) && !Sync.okAt) {
        el.style.display = 'none';
        return;
      }
      if (el) {
        el.style.display = '';
        el.textContent = Sync.text();
        el.className = 'syncstat' + (Sync.okAt && !Sync.err ? ' ok' : '');
      }
    },
    // Visa nyheter från den andra enheten utan att störa det man håller på med.
    after: function after(ch) {
      var mine = function mine(k) {
        return ch[pk(k)];
      };
      if (mine('iptv_favs') && S.live && S.live.folders && S.live.folders.length) S.live.folders[0] = favFolder();
      if ((mine('iptv_history') || mine('iptv_eps') || mine('iptv_favs')) && S.section === 'home' && !Player.open && overlay.classList.contains('hidden') && Home.canRedraw()) Home.render();
    },
    start: function start() {
      setInterval(function () {
        Sync.run();
      }, 30000);
      Sync.termux();
    },
    /* Mobilappen startar servern i Termux automatiskt (kräver lov "Kör kommandon i Termux" en gång). */
    termux: function termux() {
      if (!IS_APK) return;
      var own = function own() {
        // appens egen synkserver – fungerar utan Termux
        try {
          window.AndroidApp.startSync();
        } catch (e) {}
        setTimeout(function () {
          Phone.any(true).then(function (ok) {
            if (ok) Sync.run();else {
              Sync.err = 'kunde inte starta synken i appen';
              Sync.show();
            }
          });
        }, 800);
      };
      Phone.any(true).then(function (ok) {
        if (ok) {
          if (!Phone.lite) lsSet('iptv_termux_ok', true);
          Sync.run();
          return;
        }
        // Termux startas bara automatiskt om den har fungerat förut (annars visar Termux felrutor). Annars appens egen synk.
        own();
        return; // Termux startas aldrig automatiskt längre (gav felrutor). Appens egen synk räcker.
        var r = '';
        try {
          r = window.AndroidApp.startServer ? window.AndroidApp.startServer() : 'saknas';
        } catch (e) {
          r = 'fel';
        }
        if (r !== 'ok') {
          own();
          return;
        }
        // Termux startar (ger sök och TMDB också); svarar den inte inom 4 s tar appen över själv
        setTimeout(function () {
          Phone.check(true).then(function (full) {
            if (full) Sync.run();else {
              lsSet('iptv_termux_ok', false);
              own();
            }
          });
        }, 4000);
      });
    }
  };

  /* ---------------- Spela på TV ----------------
     Mobilen lägger ett kommando hos telefonservern; TV:n frågar var 3:e sekund och startar det. */
  var Cast = {
    since: Date.now(),
    send: function send(o) {
      o.profile = profile;
      toast('Skickar till TV:n…');
      return Sync.run().then(function () {
        return Phone.any();
      }).then(function (ok) {
        if (!ok) {
          toast('Telefonservern är inte igång – skriv tv i Termux', 5000);
          return;
        }
        return Phone.xhr(Phone.url('/cast'), 5000, JSON.stringify(o)).then(function () {
          toast('▶ Startar på TV:n: ' + displayTitle(o.name), 4000);
        }, function () {
          toast('Kunde inte nå TV:n', 4000);
        });
      });
    },
    item: function item(kind, it) {
      return {
        kind: kind,
        id: idOf(kind, it),
        name: it.name,
        icon: it.stream_icon || it.cover || '',
        cat: it.category_id || '',
        ext: it.container_extension || ''
      };
    },
    poll: function poll() {
      if (IS_PHONE) return;
      setInterval(function () {
        if (!Phone.ok || Cast.busy) return;
        Cast.busy = true;
        Phone.xhr(Phone.url('/cast?since=' + Cast.since), 2500).then(function (r) {
          Cast.busy = false;
          if (r && r.cast && r.cast.t > Cast.since) {
            Cast.since = r.cast.t;
            Cast.play(r.cast);
          }
        }, function () {
          Cast.busy = false;
        });
      }, 3000);
    },
    play: function play(c) {
      if (Profile.el) Profile.choose(Math.max(0, PROFILES.map(function (p) {
        return p.id;
      }).indexOf(c.profile)));else if (c.profile && c.profile !== profile) {
        Profile.set(c.profile);
        toast('Profil: ' + ((Profile.cur() || {}).name || ''));
      }
      Sync.run().then(function () {
        if (c.kind === 'live') {
          Player.start({
            live: true,
            list: [{
              stream_id: c.id,
              name: c.name,
              stream_icon: c.icon
            }],
            index: 0,
            label: 'Från mobilen'
          });
          return;
        }
        var it = {
          name: c.name,
          stream_icon: c.icon,
          category_id: c.cat,
          container_extension: c.ext
        };
        it[c.kind === 'movie' ? 'stream_id' : 'series_id'] = c.id;
        if (Player.open) Player.stop();
        Detail.autoplay = true;
        openDetail(it, c.kind);
      });
    }
  };

  /* Bred bakgrundsbild + handling till en toppbild (ett anrop, sparas i minnet). */
  var heroArtCache = {};
  function heroArt(s, kind) {
    var isM = kind === 'movie',
      id = isM ? s.stream_id : s.series_id,
      key = kind + id;
    var put = function put(b) {
      var im = $('#rhero-img'),
        pl = $('#rhero-plot');
      if (im && b.img) {
        im.style.backgroundImage = "url('" + b.img + "')";
        im.classList.add('wide');
      }
      if (pl) pl.textContent = b.plot || '';
    };
    if (!id) return;
    if (heroArtCache[key]) {
      put(heroArtCache[key]);
      return;
    }
    api(isM ? 'get_vod_info' : 'get_series_info', isM ? '&vod_id=' + id : '&series_id=' + id).then(function (d) {
      var inf = d && d.info || {},
        bp = inf.backdrop_path;
      heroArtCache[key] = {
        img: (Array.isArray(bp) ? bp[0] : bp) || '',
        plot: inf.plot || inf.description || ''
      };
      put(heroArtCache[key]);
    }, function () {});
  }

  /* ---------------- Nytt och populärt ---------------- */
  var Hot = {
    render: function render() {
      var draw = function draw() {
        if (S.section !== 'hot') return;
        var tm = lsGet('iptv_tops2_movie', null) || {},
          ts = lsGet('iptv_tops2_series', null) || {},
          rows = [];
        var mk = function mk(kind, arr) {
          return (arr || []).map(function (x) {
            var o = {};
            for (var k in x) o[k] = x[k];
            o._kind = kind;
            return o;
          });
        };
        var top = function top(t) {
          return t.trend && t.trend.length >= 5 ? t.trend : t.best && t.best.length >= 5 ? t.best : null;
        };
        [['movie', tm, 'filmer'], ['series', ts, 'serier']].forEach(function (x) {
          var l = top(x[1]),
            nw = !l;
          l = l || x[1]['new'];
          if (l && l.length >= 5) rows.push({
            label: 'Topp 10 ' + (nw ? 'nya ' : '') + x[2] + ' i dag',
            t10: 1,
            kind: x[0],
            items: mk(x[0], l.slice(0, 10))
          });
        });
        if (tm.trend && tm.trend.length) rows.push({
          label: 'Populära filmer just nu',
          kind: 'movie',
          max: 30,
          items: mk('movie', tm.trend)
        });
        if (tm.cinema && tm.cinema.length) rows.push({
          label: 'På bio nu',
          kind: 'movie',
          max: 30,
          items: mk('movie', tm.cinema)
        });
        if (tm['new'] && tm['new'].length) rows.push({
          label: 'Nya filmer',
          kind: 'movie',
          max: 40,
          items: mk('movie', tm['new'])
        });
        if (ts['new'] && ts['new'].length) rows.push({
          label: 'Nya serier och avsnitt',
          kind: 'series',
          max: 40,
          items: mk('series', ts['new'])
        });
        Home.rows = rows;
        Home.draw('Hämtar det nyaste…');
      };
      draw();
      buildTops('movie', false).then(function () {
        return buildTops('series', false);
      }).then(function () {
        if (!Home.rows.length) draw();
      }, function () {});
    }
  };

  /* ---------------- Min lista (favoriter) ---------------- */
  /* Nya avsnitt i serier från Min lista: räkna avsnitt högst var 6:e timme och märk de som fått fler. */
  var NewEp = {
    busy: false,
    map: function map() {
      return lsGet('iptv_epn', {}) || {};
    },
    isNew: function isNew(sid) {
      var m = NewEp.map()[sid];
      return !!(m && m.nw);
    },
    seen: function seen(sid, total) {
      var m = NewEp.map();
      if (m[sid] && (m[sid].nw || m[sid].n !== total)) {
        m[sid] = {
          n: total,
          t: Date.now()
        };
        lsSet('iptv_epn', m);
      }
    },
    count: function count(d) {
      var n = 0,
        e = d && d.episodes || {};
      for (var k in e) n += (e[k] || []).length;
      return n;
    },
    check: function check() {
      if (NewEp.busy) return Promise.resolve(false);
      var list = favs().series.slice(0, 20),
        m = NewEp.map(),
        changed = false;
      list = list.filter(function (s) {
        var x = m[s.series_id];
        return !x || Date.now() - x.t > 6 * 3600000;
      });
      if (!list.length) return Promise.resolve(false);
      NewEp.busy = true;
      return list.reduce(function (p, s) {
        return p.then(function () {
          return api('get_series_info', '&series_id=' + s.series_id).then(function (d) {
            var n = NewEp.count(d),
              x = m[s.series_id];
            m[s.series_id] = {
              n: n,
              t: Date.now(),
              nw: x ? x.nw || x.n > 0 && n > x.n : false
            };
            if (m[s.series_id].nw && !(x && x.nw)) changed = true;
          }, function () {});
        });
      }, Promise.resolve()).then(function () {
        lsSet('iptv_epn', m);
        NewEp.busy = false;
        return changed;
      }, function () {
        NewEp.busy = false;
        return false;
      });
    },
    badge: function badge() {
      $$('#home .card').forEach(function (c) {
        var it = Home.item(+c.getAttribute('data-r'), +c.getAttribute('data-i'));
        if (it && it._kind === 'series' && NewEp.isNew(it.series_id) && !c.querySelector('.newep')) {
          var p = c.querySelector('.poster');
          if (p) p.insertAdjacentHTML('beforeend', '<span class="newep">Nytt avsnitt</span>');
        }
      });
    }
  };
  var MyList = {
    render: function render() {
      var f = favs(),
        rows = [];
      var mk = function mk(kind, it) {
        var o = {};
        for (var k in it) o[k] = it[k];
        o._kind = kind;
        return o;
      };
      if (f.movie.length) rows.push({
        label: 'Filmer',
        kind: 'movie',
        max: 60,
        items: f.movie.map(function (x) {
          return mk('movie', x);
        })
      });
      if (f.series.length) rows.push({
        label: 'Serier',
        kind: 'series',
        max: 60,
        items: f.series.map(function (x) {
          return mk('series', x);
        })
      });
      if (f.live.length) rows.push({
        label: 'Kanaler',
        kind: 'live',
        max: 60,
        items: f.live.map(function (x) {
          var o = mk('live', x);
          o._live = 1;
          return o;
        })
      });
      Home.rows = rows;
      Home.draw('Din lista är tom. Lägg till filmer, serier och kanaler med + Min lista på filmsidan.');
      NewEp.badge();
      NewEp.check().then(function (ch) {
        if (ch && S.section === 'mylist') MyList.render();
      });
      if (DL.can()) {
        var n = DL.all().length,
          hm = $('#home');
        if (hm) hm.insertAdjacentHTML('afterbegin', '<div class="dlentry focusable" tabindex="-1" data-act="nav" data-sec="dl"><span>⬇</span><div><b>Nedladdningar</b><small>' + (n ? n + ' st' : 'Titta utan nät') + '</small></div><i>›</i></div>');
      }
    }
  };

  /* ---------------- Rekommendationer ---------------- */
  // Hämtar profilens 2 mest sedda kategorier per typ och väljer osedda titlar med högst poäng.
  var Recs = {
    TTL: 6 * 3600000,
    // Visas direkt även om smaken ändrats lite; räknas om i bakgrunden.
    cached: function cached() {
      var r = lsGet('iptv_recs', null);
      return r && r.items && r.items.length ? r.items : null;
    },
    stale: function stale() {
      var r = lsGet('iptv_recs', null),
        t = lsGet('iptv_taste', null);
      if (!t || !t.n) return !!histAll().length;
      return !r || Date.now() - r.t > Recs.TTL || t.n - (r.n || 0) >= 2;
    },
    // Första gången: lär smaken från det som redan finns i Senast tittade (max 6 uppslag).
    seed: function seed() {
      var t = lsGet('iptv_taste', null);
      if (t && t.n) return Promise.resolve();
      return histAll().slice(0, 6).reduce(function (p, h) {
        return p.then(function () {
          var isM = h.type === 'movie';
          return api(isM ? 'get_vod_info' : 'get_series_info', isM ? '&vod_id=' + h.id : '&series_id=' + h.id).then(function (d) {
            tasteAdd(h.type, withCat({
              name: h.name,
              category_id: h.category_id
            }, d), 2, ((d || {}).info || {}).genre);
          }, function () {});
        });
      }, Promise.resolve());
    },
    build: function build() {
      if (!Recs.stale()) return Promise.resolve(Recs.cached());
      return Recs.seed().then(Recs.make);
    },
    make: function make() {
      var t = lsGet('iptv_taste', null);
      if (!t || !t.n) return null;
      var seen = {},
        out = {
          movie: [],
          series: []
        };
      (lsGet('iptv_seen', []) || []).forEach(function (k) {
        seen[k] = 1;
      });
      histAll().forEach(function (h) {
        seen[h.type + ':' + h.id] = 1;
      });
      var rt = lsGet('iptv_rate', {}) || {};
      Object.keys(rt).forEach(function (k) {
        if (rt[k] < 0) seen[k] = 1;
      });
      var cats = Object.keys(t.cat).sort(function (x, y) {
        return t.cat[y] - t.cat[x];
      });
      var preBest = Object.keys(t.pre).sort(function (x, y) {
        return t.pre[y] - t.pre[x];
      })[0] || '';
      return ['movie', 'series'].reduce(function (p, kind) {
        return p.then(function () {
          var ids = cats.filter(function (c) {
            return c.indexOf(kind + ':') === 0;
          }).slice(0, 2).map(function (c) {
            return c.slice(kind.length + 1);
          });
          if (!ids.length) return;
          return ensureLib(kind).then(function (L) {
            ids = ids.filter(function (id) {
              return L.okCat[id];
            });
            return fetchCats(L, ids).then(function (lists) {
              var yr = new Date().getFullYear(),
                dk = dateKey(kind);
              var items = dedupeTitles(mergeLists(lists).filter(function (s) {
                return !seen[kind + ':' + (kind === 'movie' ? s.stream_id : s.series_id)];
              }));
              items.forEach(function (s) {
                var y = +year(s),
                  r = parseFloat(s.rating) || 0;
                s._score = r + (y >= yr - 1 ? 3 : y >= yr - 3 ? 1 : 0) + (preBest && titlePrefix(s.name) === preBest ? 1.5 : 0) + (+s[dk] || 0) / 1e10;
              });
              out[kind] = items.sort(function (x, y) {
                return y._score - x._score;
              }).slice(0, 12).map(function (s) {
                var o = lite(s);
                o._kind = kind;
                return o;
              });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        var m = out.movie,
          s = out.series,
          mix = [];
        for (var i = 0; i < 12 && (m[i] || s[i]); i++) {
          if (m[i]) mix.push(m[i]);
          if (s[i]) mix.push(s[i]);
        }
        lsSet('iptv_recs', {
          t: Date.now(),
          n: t.n,
          items: mix.slice(0, 18)
        });
        return mix;
      });
    }
  };

  /* ---------------- Profiler ---------------- */
  var Profile = {
    el: null,
    next: null,
    set: function set(id) {
      profile = id;
      lsSet('iptv_profile_last', id);
      try {
        sessionStorage.setItem('iptv_profile', id);
      } catch (e) {}
      try {
        document.body.classList.toggle('kids', kidsOn());
      } catch (e) {}
      var p = Profile.cur(),
        b = $('.brand');
      Profile.navItem(p);
      if (b && p) b.innerHTML = 'Askar TV <span class="pbadge" style="background:' + p.color + '">' + esc(p.name.charAt(0)) + '</span>';
      Profile.fab();
    },
    // TV: "Byt profil" i menyn till vänster, ovanför Konto
    navItem: function navItem(p) {
      if (IS_PHONE || PROFILES.length < 2) return;
      var n = $('#navprof');
      if (!n) {
        var acc = $('.nav-item[data-sec="account"]');
        if (!acc) return;
        n = document.createElement('div');
        n.id = 'navprof';
        n.className = 'nav-item focusable';
        n.setAttribute('tabindex', '-1');
        n.setAttribute('data-act', 'switchprof');
        acc.parentNode.insertBefore(n, acc);
      }
      n.innerHTML = '<span class="pbadge" style="background:' + (p ? p.color : '#888') + '">' + esc(p ? p.name.charAt(0) : '?') + '</span><span>Byt profil</span>';
    },
    cur: function cur() {
      for (var i = 0; i < PROFILES.length; i++) if (PROFILES[i].id === profile) return PROFILES[i];
      return null;
    },
    // Befintlig historik från tiden före profiler blir Josefs.
    migrate: function migrate() {
      try {
        if (localStorage.getItem('iptv_profiles_v')) return;
        Object.keys(PER).forEach(function (k) {
          var v = localStorage.getItem(k);
          if (v != null) {
            localStorage.setItem('p_josef_' + k, v);
            localStorage.removeItem(k);
          }
        });
        localStorage.setItem('iptv_profiles_v', '1');
      } catch (e) {}
    },
    // Historik som sparats utan profil (t.ex. direkt efter inloggning i äldre versioner) flyttas in i profilen.
    adopt: function adopt() {
      try {
        Object.keys(PER).forEach(function (k) {
          var raw = localStorage.getItem(k);
          if (raw == null) return;
          var fk = 'p_' + profile + '_' + k,
            cur = localStorage.getItem(fk);
          if (cur == null) localStorage.setItem(fk, raw);else if (k === 'iptv_history' || k === 'iptv_livehist') {
            var m = {},
              idk = k === 'iptv_history' ? function (h) {
                return h.type + ':' + h.id;
              } : function (h) {
                return h.stream_id;
              };
            JSON.parse(raw).concat(JSON.parse(cur)).forEach(function (h) {
              var x = idk(h);
              if (!m[x] || (h.t || 0) > (m[x].t || 0)) m[x] = h;
            });
            localStorage.setItem(fk, JSON.stringify(Object.keys(m).map(function (x) {
              return m[x];
            }).sort(function (p, q) {
              return (q.t || 0) - (p.t || 0);
            }).slice(0, 60)));
          } else if (k === 'iptv_eps') {
            var e1 = JSON.parse(raw),
              e2 = JSON.parse(cur);
            Object.keys(e1).forEach(function (x) {
              if (!e2[x] || (e1[x].t || 0) > (e2[x].t || 0)) e2[x] = e1[x];
            });
            localStorage.setItem(fk, JSON.stringify(e2));
          }
          syncMark(fk);
          mirror(fk, localStorage.getItem(fk));
          localStorage.removeItem(k);
        });
      } catch (e) {}
    },
    pick: function pick(then) {
      Profile.next = then;
      var last = function () {
        try {
          return JSON.parse(localStorage.getItem('iptv_profile_last'));
        } catch (e) {
          return null;
        }
      }() || PROFILES[0].id;
      var el = Profile.el = document.createElement('div');
      el.id = 'profiles';
      el.setAttribute('data-group', 'profiles');
      el.innerHTML = '<h1>Vem tittar?</h1><div class="pl">' + PROFILES.map(function (p, i) {
        return '<div class="ptile focusable" tabindex="-1" data-act="profile" data-i="' + i + '"><div class="pav" style="background:' + p.color + '">' + esc(p.name.charAt(0)) + '</div><div class="pname">' + esc(p.name) + '</div></div>';
      }).join('') + '</div>';
      document.body.appendChild(el);
      var idx = 0;
      PROFILES.forEach(function (p, i) {
        if (p.id === last) idx = i;
      });
      focusEl(el.querySelectorAll('.ptile')[idx]);
    },
    choose: function choose(i) {
      var p = PROFILES[i];
      if (!p) return;
      Profile.set(p.id);
      if (Profile.el) {
        Profile.el.parentNode.removeChild(Profile.el);
        Profile.el = null;
      }
      var f = Profile.next;
      Profile.next = null;
      if (f) f();
    },
    // Byte under användning: allt personligt laddas om.
    // Profilrad (Konto): tryck på en profil för att byta direkt
    row: function row() {
      return '<label>Vem tittar?</label><div class="prof-row">' + PROFILES.map(function (p) {
        return '<div class="btn focusable prof-chip' + (p.id === profile ? ' on' : '') + '" tabindex="-1" data-act="setprof" data-id="' + p.id + '">' + '<span class="pbadge" style="background:' + p.color + '">' + esc(p.name.charAt(0)) + '</span>' + esc(p.name) + '</div>';
      }).join('') + '</div>';
    },
    go: function go(id) {
      if (!id || id === profile) return;
      if (Player.open) Player.stop();
      if (!overlay.classList.contains('hidden')) closeOverlay();
      Profile.set(id);
      Profile.adopt();
      Profile.fab();
      if (S.live.folders && S.live.folders.length) S.live.folders[0] = favFolder();
      S.movie = null;
      S.series = null;
      S.room = null;
      Home.started = false;
      S.fwd = [];
      S.section = null;
      showSection('home', false);
      focusEl($('.nav-item.active'));
      toast('Profil: ' + ((Profile.cur() || {}).name || ''));
    },
    // Mobilen: profilknapp uppe till höger (som Netflix)
    fab: function fab() {
      if (!IS_PHONE) return;
      var p = Profile.cur(),
        f = $('#pfab');
      if (!p) return;
      if (!f) {
        f = document.createElement('div');
        f.id = 'pfab';
        document.body.appendChild(f);
        f.addEventListener('click', function () {
          Profile.switchTo();
        });
      }
      f.style.background = p.color;
      f.textContent = p.name.charAt(0);
    },
    switchTo: function switchTo() {
      if (Player.open) Player.stop();
      if (!overlay.classList.contains('hidden')) closeOverlay();
      Profile.pick(function () {
        if (S.live.folders && S.live.folders.length) S.live.folders[0] = favFolder();
        S.movie = null;
        S.series = null;
        S.room = null;
        Home.started = false;
        S.fwd = [];
        S.section = null;
        showSection('home', false);
        focusEl($('.nav-item.active'));
      });
    }
  };

  /* ---------------- Hem ---------------- */
  // Hem läser bara små sparade listor och startar aldrig en läsning av hela katalogen.
  /* Utvalda titlar: egna rader på startsidan som söker i leverantörens utbud efter sökord.
     Redigeras i config.js (picks), annars används standardlistan nedan. */
  var Picks = {
    cache: null,
    busy: false,
    done: false,
    defs: function defs() {
      return Array.isArray(C.picks) ? C.picks : [{
        label: 'Black Crows',
        kind: 'both',
        terms: ['black crows', 'غرابيب سود', 'gharabeeb', 'ghrabib soud', 'crows']
      }, {
        label: 'Money Talks',
        kind: 'movie',
        terms: ['money talks']
      }, {
        label: 'فاصل من اللحظات اللذيذة',
        kind: 'both',
        terms: ['فاصل من اللحظات']
      }, {
        label: 'Kuwaitiska serier',
        kind: 'series',
        exact: true,
        terms: ['درب الزلق', 'خالتي قماشة', 'على الدنيا السلام', 'ساهر الليل', 'امنا رويحة الجنة', 'جود', 'دار غريب', 'الصفقة', 'كان انسان', 'الخافي اعظم']
      }, {
        label: 'Irakiska serier',
        kind: 'series',
        exact: true,
        terms: ['العتاك', 'حلم وخيال', 'ذئاب الليل', 'ليل البنفسج', 'عرش الشيطان', 'بيت ام ليلة', 'النقيب', 'زهرة عمري', 'خان الذهب', 'الجنة والنار']
      }];
    },
    // Varje rad söks för sig (alla samtidigt) och visas så fort den är klar.
    one: function one(d) {
      var kinds = d.kind === 'both' ? ['series', 'movie'] : [d.kind || 'series'];
      var jobs = [];
      kinds.forEach(function (kind) {
        (d.terms || []).forEach(function (term) {
          jobs.push(SIdx.search(kind, term, 16).then(function (r) {
            var tk = titleKey(term),
              out = [];
            (r || []).forEach(function (x) {
              if (d.exact && titleKey(x.name) !== tk) return; // exakt titel (korta namn matchar annars för mycket)
              x._kind = kind;
              out.push(x);
            });
            return out;
          }, function () {
            return [];
          }));
        });
      });
      return Promise.all(jobs).then(function (parts) {
        var seen = {},
          out = [];
        parts.forEach(function (list) {
          list.forEach(function (x) {
            var k = x.series_id || x.stream_id || x.name;
            if (k && !seen[k]) {
              seen[k] = 1;
              out.push(x);
            }
          });
        });
        return out.length ? {
          label: d.label,
          kind: 'mixed',
          items: out.slice(0, 20)
        } : null;
      });
    },
    build: function build(onRow) {
      if (Picks.busy) return Promise.resolve(Picks.cache || []);
      Picks.busy = true;
      var defs = Picks.defs(),
        got = [];
      Picks.cache = [];
      return Promise.all(defs.map(function (d, i) {
        return Picks.one(d).then(function (row) {
          got[i] = row;
          Picks.cache = got.filter(Boolean); // behåll ordningen från listan
          if (row && onRow) onRow();
        }, function () {});
      })).then(function () {
        Picks.busy = false;
        Picks.done = true;
        return Picks.cache;
      });
    }
  };
  var Home = {
    rows: [],
    build: function build() {
      var rows = [],
        svcs = Svc.list() || [];
      var hist = histAll().map(histItem);
      // Live-tv visas inte i Senast tittade, om inte varianten vill det (recentLive)
      var lh = C.recentLive ? (lsGet('iptv_livehist', []) || []).map(function (x) {
        var o = {};
        for (var q in x) o[q] = x[q];
        o._live = 1;
        return o;
      }) : [];
      var recent = hist.concat(lh).sort(function (x, y) {
        return (y._resume && y._resume.t || y.t || 0) - (x._resume && x._resume.t || x.t || 0);
      });
      if (recent.length) rows.push({
        label: 'Senast tittade',
        kind: 'mixed',
        items: recent.slice(0, 15)
      });
      var rc = Recs.cached();
      if (rc && rc.length) rows.push({
        label: 'Rekommenderat för dig',
        kind: 'mixed',
        items: rc
      });
      if (Picks.cache && Picks.cache.length) Picks.cache.forEach(function (r) {
        rows.push(r);
      });
      var nep = favs().series.filter(function (s) {
        return NewEp.isNew(s.series_id);
      }).map(function (s) {
        var o = {};
        for (var k in s) o[k] = s[k];
        o._kind = 'series';
        return o;
      });
      if (nep.length) rows.push({
        label: 'Nya avsnitt i Min lista',
        kind: 'series',
        items: nep
      });
      if (svcs.length) rows.push({
        label: 'Tjänster',
        kind: 'svc',
        items: svcs
      });
      var tm = lsGet('iptv_tops2_movie', null),
        ts = lsGet('iptv_tops2_series', null);
      if (tm && tm.cinema && tm.cinema.length) rows.push({
        label: 'På bio nu',
        kind: 'movie',
        items: tm.cinema
      });
      [['movie', tm, 'filmer'], ['series', ts, 'serier']].forEach(function (x) {
        var t = x[1];
        if (!t) return;
        var src = t.trend && t.trend.length >= 6 ? t.trend : t.best && t.best.length >= 8 ? t.best : t['new'];
        if (src && src.length) rows.push({
          label: (src === t.trend ? 'Populära ' : src === t.best ? 'Bästa ' : 'Nya ') + x[2] + ' just nu',
          kind: x[0],
          items: src
        });
      });
      Home.rows = rows;
      // Toppbild: det första rekommenderade, annars bästa filmen just nu.
      var hs = rc && rc.length ? {
        item: rc[0],
        kind: rc[0]._kind || 'movie',
        tag: 'Rekommenderat för dig'
      } : function () {
        var l = tm && (tm.trend && tm.trend.length && tm.trend || tm.best && tm.best.length && tm.best || tm.cinema && tm.cinema.length && tm.cinema || tm['new']);
        return l && l.length ? {
          item: l[0],
          kind: 'movie',
          tag: 'Topp i dag'
        } : null;
      }();
      Home.hero = hs;
    },
    render: function render() {
      Home.build();
      Home.draw('Hämtar startsidan…', true);
      if (Home.hero) heroArt(Home.hero.item, Home.hero.kind);
      NewEp.badge();
      if (!Picks.done && !Picks.busy) {
        setTimeout(function () {
          var redraw = function redraw() {
            if (S.section === 'home' && Home.canRedraw()) Home.render();
          };
          Picks.build(redraw).then(redraw);
        }, 2500);
      }
      if (!Home.epChecked) {
        Home.epChecked = true;
        setTimeout(function () {
          NewEp.check().then(function (ch) {
            if (ch && S.section === 'home' && Home.canRedraw()) Home.render();
          });
        }, 8000);
      }
      if (Home.started) {
        // Ny smak sedan sist: räkna om rekommendationerna i bakgrunden (en åt gången).
        var tt = lsGet('iptv_taste', null);
        if (Recs.stale() && !Recs.busy) {
          Recs.busy = true;
          var had = !!Recs.cached();
          Recs.build().then(function (r) {
            Recs.busy = false;
            if (!had && r && r.length && S.section === 'home' && Home.canRedraw()) Home.render();
          }, function () {
            Recs.busy = false;
          });
        }
        return;
      }
      Home.started = true;
      // Bakgrund: tjänstelistan och topplistor från nyhets-/biokategorier. Aldrig hela katalogen.
      Phone.check().then(function () {
        return Svc.ensure();
      }, function () {
        return Svc.ensure();
      }).then(function () {
        return buildTops('movie', false);
      }).then(function () {
        return buildTops('series', false);
      }, function () {}).then(function () {
        return Recs.build();
      }, function () {
        return Recs.build();
      }).then(function () {
        if (S.section === 'home' && Home.canRedraw()) Home.render();
      }, function () {});
    },
    heroHtml: function heroHtml() {
      var h = Home.hero;
      if (!h) return '';
      var s = h.item,
        y = year(s),
        r = parseFloat(s.rating) || 0;
      return '<div class="rhero hhero"><div class="rhero-img" id="rhero-img" style="background-image:url(\'' + esc(sized(s.stream_icon || s.cover || '', 'w780')) + '\')"></div><div class="rhero-fade"></div>' + '<div class="rhero-txt"><div class="rhero-tag">' + esc(h.tag) + '</div><div class="rhero-title">' + esc(displayTitle(s.name)) + '</div>' + '<div class="rhero-meta">' + [y, r ? '★ ' + r.toFixed(1) : '', h.kind === 'series' ? 'Serie' : 'Film'].filter(Boolean).join('   ·   ') + '</div>' + '<div class="rhero-plot" id="rhero-plot"></div><div class="rhero-btns" data-group="rhero">' + '<div class="hbtn play focusable" tabindex="-1" data-act="hhplay">▶  ' + (s._resume ? 'Fortsätt' : 'Spela') + '</div>' + '<div class="hbtn focusable" tabindex="-1" data-act="hhlist">' + (isFav(h.kind, s) ? '✓ Min lista' : '+ Min lista') + '</div>' + '<div class="hbtn focusable" tabindex="-1" data-act="hhinfo">ⓘ Info</div></div></div></div>';
    },
    draw: function draw(emptyText, withHero) {
      main.innerHTML = '<div class="home sy" id="home">' + (withHero ? Home.heroHtml() : '') + Quran.homeCard() + (Home.rows.length ? Home.rows.map(function (r, ri) {
        if (r.t10) return '<h3>' + esc(r.label) + '</h3><div class="hrow sx t10" id="hrow-' + ri + '" data-group="hrow-' + ri + '">' + r.items.slice(0, 10).map(function (s, j) {
          return cardHtml(s, j, 'hitem', null, ri < 3, null).replace('data-act="hitem"', 'data-act="hitem" data-r="' + ri + '"').replace('class="card ', 'class="card t10card ').replace('<div class="poster">', '<span class="t10n">' + (j + 1) + '</span><div class="poster">');
        }).join('') + '</div>';
        var rec = r.label === 'Senast tittade' && !IS_PHONE,
          ed = rec && Home.edit;
        return '<h3>' + esc(r.label) + (ed ? ' – välj det du vill ta bort' : '') + '</h3><div class="hrow sx' + (r.kind === 'svc' ? ' srow2' : '') + (ed ? ' hediting' : '') + '" id="hrow-' + ri + '" data-group="hrow-' + ri + '">' + (r.kind === 'svc' ? Svc.tiles(r.items, ri) : r.items.slice(0, r.max || 15).map(function (s, j) {
          if (s._live) return '<div class="card livecard focusable" tabindex="-1" data-act="hitem" data-r="' + ri + '" data-i="' + j + '"><div class="poster">' + '<div class="ph">' + esc(s.name) + '</div>' + img(s.stream_icon, j, ri < 3) + '<span class="livetag">LIVE</span></div><div class="cap">' + esc(s.name) + '</div></div>';
          return cardHtml(s, j, 'hitem', null, ri < 3 && j < 7, null).replace('data-act="hitem"', 'data-act="hitem" data-r="' + ri + '"');
        }).join('') + (rec ? '<div class="card hedit focusable" tabindex="-1" data-act="hedit" data-r="' + ri + '"><div class="poster"><div class="ph">' + (ed ? '✓ Klar' : '✕ Ta bort') + '</div></div><div class="cap">' + (ed ? 'Klar' : 'Ta bort titlar') + '</div></div>' : '')) + '</div>';
      }).join('') : '<div class="empty">' + esc(emptyText) + '</div>') + '</div>';
    },
    // Rita om utan att flytta användaren: i menyn, tom sida, eller på Senast tittade (raden ovanför den nya).
    canRedraw: function canRedraw() {
      var g = groupOf(document.activeElement);
      return g === 'nav' || !$('#home .focusable') || g === 'hrow-0' && Home.rows[0] && Home.rows[0].label === 'Senast tittade';
    },
    item: function item(r, i) {
      var row = Home.rows[r];
      return row && row.items[i];
    },
    edit: false,
    // TV: "Ta bort" sist i Senast tittade slår på läget där OK tar bort en titel.
    toggleEdit: function toggleEdit(r) {
      Home.edit = !Home.edit;
      Home.redrawAt(r, -1);
    },
    redrawAt: function redrawAt(r, i) {
      Home.render();
      setTimeout(function () {
        var row = $('#hrow-' + r);
        if (!row) row = $('#hrow-0');
        var cs = row ? row.querySelectorAll('.focusable') : [];
        if (cs.length) focusEl(i < 0 ? cs[cs.length - 1] : cs[Math.min(i, cs.length - 1)]);
      }, 50);
    },
    removeRecent: function removeRecent(r, i) {
      var s = Home.item(r, i);
      if (!s) return;
      if (s._live) {
        lsSet('iptv_livehist', (lsGet('iptv_livehist', []) || []).filter(function (x) {
          return x.stream_id != s.stream_id;
        }));
      } else histRemove(s._kind, s._kind === 'movie' ? s.stream_id : s.series_id);
      toast('Borttagen från Senast tittade');
      if (!histAll().length && !(C.recentLive && (lsGet('iptv_livehist', []) || []).length)) Home.edit = false;
      Home.redrawAt(r, i);
    },
    activate: function activate(r, i) {
      var row = Home.rows[r],
        s = Home.item(r, i);
      if (!s) return;
      if (Home.edit && row.label === 'Senast tittade') {
        Home.removeRecent(r, i);
        return;
      }
      if (s._live) {
        var chans = row.items.filter(function (x) {
          return x._live;
        });
        Player.start({
          live: true,
          list: chans,
          index: Math.max(0, chans.indexOf(s)),
          label: row.label
        });
        return;
      }
      if (s._resume) resumeNow(s, s._kind || row.kind);else openDetail(s, s._kind || row.kind);
    }
  };
  function clearCaches() {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (/^iptv_(tops|room_|svcs|live_cache|new_|best_|home_|cinema|trend_)|^p_\w+_iptv_recs$/.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    SIdx.clear();
  }
  // Ändrade dolda-listor i config.js: gamla sparade listor och sökregistret byggs om automatiskt.
  function checkHideSig() {
    var sig = JSON.stringify(['k2', C.vodHide || [], C.vodHideTitle || [], C.hideAdult !== false]);
    if (lsGet('iptv_hidesig', '') !== sig) {
      clearCaches();
      lsSet('iptv_hidesig', sig);
    }
  }
  function refreshContent() {
    clearCaches();
    resetData();
    Home.started = false;
    S.section = null;
    toast('Innehållet hämtas på nytt');
    showSection('home', false);
    focusEl($('.nav-item.active'));
  }

  /* ---------------- Konto och inloggning ---------------- */
  function isPlaceholder(c) {
    return !c || !c.server || /DIN-SERVER/.test(c.server) || /DITT_/.test(c.username || '') || /DITT_/.test(c.password || '');
  }
  /* Hemligheter från config.js sparas i appen, så att uppdateringar (som byggs utan dem) fortsätter fungera. */
  // Inbyggda nycklar ligger lätt förvrängda i config.js (base64 baklänges) så att de inte syns i klartext.
  function unX(s) {
    try {
      return s ? atob(String(s).split('').reverse().join('')) : '';
    } catch (e) {
      return '';
    }
  }
  function keepSecrets() {
    // Google-röstnyckeln: se till att den synkas till dina andra enheter och sparas på disk.
    var gk = rawGet('iptv_gtts_key', '');
    if (gk) {
      if (!(rawGet('iptv_sync_m', {}) || {}).iptv_gtts_key) syncMark('iptv_gtts_key');
      mirror('iptv_gtts_key', JSON.stringify(gk));
    }
    if (!isPlaceholder(C)) {
      var cur = lsGet(CRED_KEY, null) || {};
      if (cur.server !== C.server || cur.username !== C.username || cur.password !== C.password) {
        lsSet(CRED_KEY, {
          server: C.server,
          username: C.username,
          password: C.password
        });
        try {
          mirror(CRED_KEY, JSON.stringify({
            server: C.server,
            username: C.username,
            password: C.password
          }));
        } catch (e) {}
      }
      // Reservservrar: spara så att de finns kvar även efter en publik uppdatering (där config saknar dem)
      if (C.backupServers && C.backupServers.length) lsSet('iptv_backups', C.backupServers);
    }
    var tk = C.tmdbApiKey || unX(C.tmdbApiKeyX);
    if (tk && !lsGet(TMDB_KEY, '')) lsSet(TMDB_KEY, tk);
    var os = lsGet('iptv_os', {}) || {};
    if (C.osApiKey && !os.key) {
      os.key = C.osApiKey;
      lsSet('iptv_os', os);
    }
  }
  /* Uppdateringar: appen kollar själv om det finns en nyare version och frågar om den ska installeras. */
  /* Egna Koran-appen: menyn längst ner/på sidan har Koranen, Du'a och Bön i stället för TV-delarna. */
  var KoranNav = {
    init: function init() {
      document.title = 'Askar Koran';
      document.body.classList.add('koranapp');
      var sb = $('#sidebar');
      if (!sb) return;
      var ic = {
        home: '<path d="M12 6c-2-1.6-5-2-8-1.6v13c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6v-13c-3-.4-6 0-8 1.6z M12 6v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
        duas: '<path d="M12 3l2.4 5.6L20 9.3l-4.3 3.9 1.2 5.8L12 16l-4.9 3 1.2-5.8L4 9.3l5.6-.7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
        salah: '<circle cx="12" cy="5" r="2.2" fill="currentColor"/><path d="M12 8v6M12 14l-3 7M12 14l3 7M12 9.5l-4 4M12 9.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      };
      var names = {
        home: 'Koranen',
        duas: 'Du\'a',
        salah: 'Bön'
      };
      sb.innerHTML = ['home', 'duas', 'salah'].map(function (k) {
        return '<div class="nav-item focusable' + (k === 'home' ? ' active' : '') + '" tabindex="-1" data-act="nav" data-sec="quran" data-q="' + k + '"><svg viewBox="0 0 24 24">' + ic[k] + '</svg><span>' + names[k] + '</span></div>';
      }).join('');
    },
    mark: function mark(k) {
      var items = document.querySelectorAll('#sidebar .nav-item');
      for (var i = 0; i < items.length; i++) {
        var on = items[i].getAttribute('data-q') === k;
        items[i].classList.toggle('active', on);
        items[i].classList.toggle('active2', on);
      }
    },
    go: function go(k) {
      showSection('quran', true);
      if (k === 'duas') Duas.list();else if (k === 'salah') KoranNav.salah();
      KoranNav.mark(k);
    },
    salah: function salah() {
      Quran.view = 'duas';
      var h = '<div class="qr sy" id="qr-scroll"><div class="q2-top"><div><small>Lär dig be</small><h1>Bön</h1></div></div>' + '<div class="q2-row" data-group="qguides" style="flex-wrap:wrap">' + GUIDES.map(function (g, k) {
        return '<div class="q2-d q2-g focusable" tabindex="-1" data-act="q-dua" data-id="' + g.id + '"><div class="q2-dart" style="' + Quran.grad(k * 97 + 60) + '">' + Figure.svg(k ? 'w-face' : 'sujud') + '</div><b>' + esc(g.name) + '</b><small>' + esc(g.sub) + '</small></div>';
      }).join('') + '</div>' + '<div class="du-intro" style="margin-top:20px"><b>Antal raka\'at</b><br>Fajr 2 · Dhuhr 4 · Asr 4 · Maghrib 3 · Isha 4</div>' + '<div class="du-intro">I böner med 3 eller 4 raka\'at läser man tashahhud efter andra rak\'an och avslutar med tashahhud och salam i sista rak\'an. I tredje och fjärde rak\'an läser man al-Fatiha eller tre gånger Tasbihat al-arba\'a.</div></div>';
      main.innerHTML = h;
      focusEl($('#main .q2-g'));
    }
  };
  var UPD_BASE = 'https://raw.githubusercontent.com/josefaskarvigsse-sudo/askar-tv-update/main/';
  // Koran-appen (egen app) hämtar sina egna filer från samma ställe.
  var UPD_JSON = C.koranApp ? 'koran-version.json' : 'version.json',
    UPD_APK = C.koranApp ? 'Askar-Koran.apk' : 'Askar-TV.apk',
    APP_NAME = C.koranApp ? 'Askar Koran' : 'Askar TV';
  var Upd = {
    check: function check(manual) {
      if (!(IS_APK && window.AndroidApp && window.AndroidApp.updInstall && !window.MacApp && window.APK_VC)) {
        if (manual) toast('Uppdateringar sköts inte härifrån på den här enheten');
        return;
      }
      httpReq('GET', UPD_BASE + UPD_JSON + '?t=' + Date.now(), {}, '').then(function (t) {
        var v = JSON.parse(t);
        if (!(v.vc > window.APK_VC)) {
          if (manual) toast('Du har senaste versionen (' + (window.APK_V || '') + ')');
          return;
        }
        if (!manual && lsGet('iptv_upd_skip', 0) === v.vc) return;
        Upd.ask(v);
      }).catch(function () {
        if (manual) toast('Kunde inte kolla efter uppdatering');
      });
    },
    ask: function ask(v) {
      var d = document.createElement('div');
      d.id = 'upd-dlg';
      d.innerHTML = '<div class="ud-box"><div class="ud-t">Ny version av ' + APP_NAME + '</div><div class="ud-s">Version ' + esc(v.v) + (v.note ? ' – ' + esc(v.note) : '') + '</div><div class="ud-b"><button class="focusable ud-yes">Uppdatera</button><button class="focusable ud-no">Senare</button></div></div>';
      document.body.appendChild(d);
      d.querySelector('.ud-yes').onclick = function () {
        d.remove();
        var r = '';
        try {
          r = window.AndroidApp.updInstall(UPD_BASE + UPD_APK + '?v=' + v.vc);
        } catch (e) {
          r = 'fel';
        }
        toast(r === 'ok' ? 'Laddar ner uppdateringen… installationen öppnas strax' : 'Kunde inte starta nedladdningen', 5000);
      };
      d.querySelector('.ud-no').onclick = function () {
        lsSet('iptv_upd_skip', v.vc);
        d.remove();
      };
    }
  };
  /* "Nytt i versionen": visas en gång efter varje uppdatering (Android). */
  var NEWS = [['4.64.4', ['Samsung: snabbare – animationer och tunga effekter avstängda']], ['4.64.3', ['Samsung: trailers öppnas i YouTube-appen eller spelas direkt i appen']], ['4.64.2', ['Koranen: samma fem röster som i Gnista (Zubenelgenubi, Algieba, Zephyr, Leda och Charon)', 'Rättat felet 401 när rösten hämtades']], ['4.64.1', ['Ta bort titlar från Senast tittade på tv:n (Ta bort sist i raden)', 'Byt profil direkt i menyn till vänster', 'Snabbspolning som ökar: 10 s, sedan 20, 30 … när du trycker flera gånger i följd']], ['4.64.0', ['Större sökruta i tjänsterna och i Filmer/Serier', 'Stöd för egna profiler och barnprofil (bara barnfilmer och barnserier)']], ['4.63.2', ['Sport: ny grupp Svensk hockey överst med TV4 Hockey och SHL-, Allsvenskan- och Hockeyettan-matcher', 'Fungerar även på Samsung-tv (Tizen)']], ['4.63.1', ['Livligare uppläsning: rösterna läser i Googles naturliga tempo och med bättre satsmelodi', 'Nytt läge i Koranen: Bara svenska (ljudbok) – översättningen läses i hela stycken med naturligt flyt']], ['4.63.0', ['Nya röster i Koranen: Zubenelgenubi, Algieba och Zephyr (plus Leda) – lugnt, normalt tempo']], ['4.62.6', ['Raderna på startskärmen (Money Talks, Kuwaitiska och Irakiska serier m.fl.) visas nu snabbare – var och en så fort den är klar']], ['4.62.5', ['Ny rad på startskärmen: Irakiska serier – 10 klassiker och nya favoriter']], ['4.62.4', ['Ny rad på startskärmen: Kuwaitiska serier – 10 klassiker och nyare favoriter']], ['4.62.3', ['Ny rad på startskärmen: فاصل من اللحظات اللذيذة']], ['4.62.2', ['Ny rad på startskärmen: Money Talks (1997)']], ['4.62.1', ['Röstprovet använder nu Gemini API – lägg in en Gemini-nyckel från aistudio.google.com i Röstprov']], ['4.62.0', ['Koranen har fått en enklare och tydligare startsida: stora knappar för Du\'a och Lär dig be, och surorna med nummer och svensk betydelse', 'Nytt: Röstprov – lyssna på Googles mest mänskliga röster och välj upp till 6. Koranen → ⚙ → Röstprov']], ['4.61.0', ['Upprepa som i Spotify: av, upprepa suran eller upprepa versen (bra för memorering)', 'Lägg suror i kö med ＋ i listan – de spelas efter varandra', 'Rättat: "(s)" efter Profetens namn läses nu "frid vare med honom", inte bokstaven S']], ['4.60.0', ['Ny rad på startsidan: Black Crows (serien غرابيب سود) om den finns hos din leverantör. Fler titlar kan läggas till i config.js under picks']], ['4.59.0', ['Nytt: Lär dig be – bönen steg för steg (shia) och wudu, med animerad figur, arabiska, uttal, svenska och uppläsning']], ['4.58.0', ["Svensk översättning under alla långa du'a (Kumayl, Nudba, Tawassul, Ziyarat Ashura, al-ʿAhd och al-Sabah)", "Välj visning i du'a: allt, bara arabiska eller uttal + svenska – uppläsningen följer valet", "Tryck på du'a-spelaren längst ner för att öppna den i helskärm", 'Rösterna är alltid gratis, och telefonens egen röst tar över (även på arabiska) när gratisdelen är slut']], ['4.57.0', ["Du'a kan läsas upp som Koranen: tryck ▶ Lyssna eller på ett stycke", 'Uttal med svenska bokstäver under varje stycke, t.ex. "Allahomma salli \'ala Mohammad"']], ['4.56.0', ['Ny helskärmsspelare för Koranen: färg efter suran, hela versen syns och går att scrolla, grön spelaknapp', 'Den vita markeringsrutan visas inte längre på telefonen']], ['4.55.0', ["Du'a Kumayl, Tawassul, Nudba, Ziyarat Ashura, al-ʿAhd och al-Sabah finns nu i appen med hela den arabiska texten ur Mafatih al-Jinan"]], ['4.54.0', ['Koranen har fått en ny startsida i Spotify-stil med omslag, snabbval och miniplayer', 'Fyra nya, mer levande svenska röster: Sulafat, Aoede, Achird och Charon – och renare ljud utan brus', 'Håll inne på högra sidan av videon för att spola fram 2x, 3x och 5x', 'Appen vrider sig efter hur du håller telefonen, Lås-knappen låser rotationen', 'Låsskärmen och notisen: snygg spelare med omslag och rena titlar (t.ex. S5 · E9 · Bad Choice Road)', 'Bild-i-bild har knappar för −10 s, spela/paus och +10 s']], ['4.53.0', ['Koranen på låsskärmen som i Spotify: omslag, läsarens namn, spela/paus och föregående/nästa vers', 'Rättat: kontrollerna på låsskärmen och bakgrundsuppspelningen fungerade inte sedan 4.36']], ['4.52.0', ['Fortsätt lyssna på Koranen direkt från startsidan', 'Spela-knappen finns kvar på låsskärmen efter att du stoppat – tryck så fortsätter du där du slutade']], ['4.51.0', ['Koranen: bara två svenska röster – Leda (kvinna) och Algieba (man)']], ['4.49.0', ['Tydligt besked när någon annan tittar på kontot', 'Påminnelse när abonnemanget snart går ut', 'Reservserver används automatiskt om huvudservern inte svarar']], ['4.48.0', ['Koranen: Lugnt läge – stor text i helskärm, perfekt på TV:n']], ['4.47.0', ["Du'a och ziyarat med räknare för Tasbih al-Zahra"]], ['4.46.0', ['Trailer i detaljvyn', 'Koranen: fortsätt där du slutade', 'Sovtimer upp till 3 timmar', 'Koranen finns i appen och sparas i telefonen på wifi']]];
  function showNews() {
    var v = window.APK_V;
    if (!v) return;
    var seen = lsGet('iptv_seenv', '') || '4.45.0';
    lsSet('iptv_seenv', v);
    if (seen === v) return;
    var items = [];
    NEWS.forEach(function (n) {
      if (n[0] > seen && n[0] <= v) items = items.concat(n[1]);
    });
    if (!items.length) return;
    var d = document.createElement('div');
    d.id = 'upd-dlg';
    d.innerHTML = '<div class="ud-box"><div class="ud-t">Nytt i Askar TV ' + esc(v) + '</div><ul class="ud-list">' + items.slice(0, 8).map(function (x) {
      return '<li>' + esc(x) + '</li>';
    }).join('') + '</ul><div class="ud-b"><button class="focusable ud-yes">Okej</button></div></div>';
    document.body.appendChild(d);
    d.querySelector('.ud-yes').onclick = function () {
      d.remove();
    };
  }
  window.__upd = function (st) {
    if (st === 'fel') toast('Uppdateringen kunde inte laddas ner – försök igen senare', 5000);
  };
  function loadCreds() {
    if (!isPlaceholder(C)) return {
      server: C.server,
      username: C.username,
      password: C.password
    };
    var s = lsGet(CRED_KEY, null);
    return s && s.server ? s : null;
  }
  function setCreds(c) {
    BASE = String(c.server || '').trim().replace(/\/+$/, '');
    if (BASE && !/^https?:\/\//i.test(BASE)) BASE = 'http://' + BASE;
    U = encodeURIComponent(String(c.username || '').trim());
    P = encodeURIComponent(String(c.password || '').trim());
  }
  /* Konto: varför strömmen inte gick att spela (upptaget/utgånget), påminnelse innan abonnemanget går ut. */
  var Acct = {
    why: function why() {
      return api('').then(function (d) {
        var u = d && d.user_info || {};
        if (u.user_info) u = u.user_info;
        S.userInfo = u.auth != null ? u : S.userInfo;
        if (u.status && u.status !== 'Active') return 'Abonnemanget är inte aktivt (' + u.status + ') – förnya hos säljaren';
        if (+u.exp_date && u.exp_date * 1000 < Date.now()) return 'Abonnemanget har gått ut – förnya hos säljaren';
        var a = +u.active_cons || 0,
          m = +u.max_connections || 0;
        if (m && a >= m) return 'Någon annan tittar just nu (' + a + ' av ' + m + ' strömmar används) – stäng den andra och försök igen';
        return '';
      }).catch(function () {
        return 'Servern svarar inte just nu – försök igen om en stund';
      });
    },
    remind: function remind() {
      var u = S.userInfo;
      if (!u || !+u.exp_date) return;
      var days = Math.ceil((u.exp_date * 1000 - Date.now()) / 86400000),
        today = new Date().toDateString();
      if (days > 7 || lsGet('iptv_expwarn', '') === today) return;
      lsSet('iptv_expwarn', today);
      setTimeout(function () {
        toast(days <= 0 ? 'Abonnemanget har gått ut – förnya hos säljaren' : 'Abonnemanget går ut om ' + days + (days === 1 ? ' dag' : ' dagar') + ' – förnya hos säljaren', 8000);
      }, 4000);
    }
  };
  function tryLogin(c, noBackup) {
    setCreds(c);
    return api('').then(function (d) {
      if (!d || !d.user_info || +d.user_info.auth !== 1) throw new Error('Inloggningen nekades. Kontrollera användarnamn och lösenord.');
      if (d.user_info.status && d.user_info.status !== 'Active') throw new Error('Kontot är inte aktivt (status: ' + d.user_info.status + ').');
      S.userInfo = d.user_info;
      Acct.remind();
    }, function (e) {
      // Servern svarar inte: prova reservservrarna (samma konto) innan vi ger upp.
      var bkSrc = C.backupServers && C.backupServers.length ? C.backupServers : lsGet('iptv_backups', []) || [];
      var bk = bkSrc.filter(function (b) {
        return b && b.replace(/\/+$/, '') !== String(c.server || '').replace(/\/+$/, '');
      });
      if (!noBackup && bk.length) {
        return bk.reduce(function (p, b) {
          return p.catch(function () {
            return tryLogin({
              server: b,
              username: c.username,
              password: c.password
            }, true).then(function () {
              toast('Huvudservern svarar inte – använder reservservern', 4000);
            });
          });
        }, Promise.reject(e)).catch(function () {
          setCreds(c);
          throw new Error('Kunde inte nå servern. Kontrollera serveradressen. (' + e.message + ')');
        });
      }
      throw new Error('Kunde inte nå servern. Kontrollera serveradressen. (' + e.message + ')');
    });
  }
  function accountInfo() {
    var u = S.userInfo;
    if (!u) return '';
    var exp = +u.exp_date ? new Date(u.exp_date * 1000) : null;
    var expTxt = exp ? exp.getFullYear() + '-' + ('0' + (exp.getMonth() + 1)).slice(-2) + '-' + ('0' + exp.getDate()).slice(-2) : 'Ingen gräns';
    var days = exp ? Math.ceil((exp - Date.now()) / 86400000) : null;
    return '<div class="acct"><div><span>Status</span><b>' + (u.status === 'Active' ? 'Aktivt' : esc(u.status)) + '</b></div>' + '<div><span>Går ut</span><b>' + expTxt + (days != null ? ' (' + days + ' dagar kvar)' : '') + '</b></div>' + '<div><span>Samtidiga strömmar</span><b>' + esc(u.active_cons || 0) + ' av ' + esc(u.max_connections || '?') + ' används</b></div>' + '<div><span>Telefonserver</span><b id="phone-st">' + (Phone.ok ? 'Ansluten (' + esc(Phone.ip) + ')' : 'Inte ansluten') + '</b></div></div>';
  }
  function phoneStatus() {
    Phone.check(true).then(function (ok) {
      var el = $('#phone-st');
      if (el) el.textContent = ok ? 'Ansluten (' + Phone.ip + ')' : 'Inte ansluten';
    });
  }
  function renderLogin(msg) {
    var c = loadCreds() || {
      server: /DIN-SERVER/.test(C.server || '') ? '' : C.server || ''
    };
    S.section = 'account';
    $$('.nav-item').forEach(function (n) {
      n.classList.toggle('active', n.getAttribute('data-sec') === 'account');
    });
    main.innerHTML = '<div class="login sy"><h2>Konto</h2>' + Profile.row() + accountInfo() + '<div class="syncstat" id="syncstat">' + esc(Sync.text()) + '</div>' + '<label>Server (t.ex. http://exempel.com:8080)</label><input class="focusable" id="f-server" type="url" value="' + esc(c.server || '') + '">' + '<label>Användarnamn</label><input class="focusable" id="f-user" type="text" value="' + esc(c.username || '') + '">' + '<label>Lösenord</label><input class="focusable" id="f-pass" type="password" value="' + esc(c.password || '') + '">' + '<label>TMDB-nyckel: fler titlar i tjänsterna + Populärt just nu (valfritt, gratis på themoviedb.org)</label><input class="focusable" id="f-tmdb" type="text" value="' + esc(lsGet(TMDB_KEY, '')) + '">' + '<label>Undertexter från OpenSubtitles (valfritt): API-nyckel</label><input class="focusable" id="f-osk" type="text" value="' + esc(osCfg().key || '') + '">' + '<label>OpenSubtitles användarnamn</label><input class="focusable" id="f-osu" type="text" value="' + esc(osCfg().user || '') + '">' + '<label>OpenSubtitles lösenord</label><input class="focusable" id="f-osp" type="password" value="' + esc(osCfg().pass || '') + '">' + '<label>Undertextspråk i ordning (t.ex. sv,ar,en)</label><input class="focusable" id="f-osl" type="text" value="' + esc(osCfg().langs || 'sv,ar,en') + '">' + '<div class="btn primary focusable" tabindex="-1" data-act="login">Spara och logga in</div>' + '<div class="btn focusable" tabindex="-1" data-act="restart">Frigör minne (starta om appen)</div>' + '<div class="btn focusable" tabindex="-1" data-act="refresh">Uppdatera innehåll</div>' + '<div class="btn focusable" tabindex="-1" data-act="switchprof">Byt profil (' + esc((Profile.cur() || {}).name || '') + ')</div>' + '<div class="btn focusable" tabindex="-1" data-act="perf">Mätläge: ' + (Perf.on ? 'på' : 'av') + '</div>' + '<div class="login-msg" id="login-msg">' + esc(msg || '') + '</div></div>';
  }
  function resetData() {
    S.live = {
      loaded: false,
      loading: false,
      all: [],
      folders: [],
      folderIdx: 0,
      groupIdx: -1,
      list: [],
      rendered: 0
    };
    S.movie = null;
    S.series = null;
    S.search = {
      q: '',
      res: null
    };
  }
  function doLogin() {
    var c = {
      server: $('#f-server').value,
      username: $('#f-user').value,
      password: $('#f-pass').value
    };
    var tk = $('#f-tmdb').value.trim();
    lsSet(TMDB_KEY, tk);
    if ($('#f-osk')) {
      lsSet('iptv_os', {
        key: $('#f-osk').value.trim(),
        user: $('#f-osu').value.trim(),
        pass: $('#f-osp').value,
        langs: ($('#f-osl').value || 'sv,ar,en').replace(/\s/g, '').toLowerCase()
      });
      Subs.token = null;
    }
    if (!c.server || !c.username || !c.password) {
      $('#login-msg').textContent = 'Fyll i server, användarnamn och lösenord.';
      return;
    }
    $('#login-msg').textContent = 'Loggar in…';
    tryLogin(c).then(function () {
      lsSet(CRED_KEY, c);
      try {
        localStorage.removeItem(LIVE_CACHE);
      } catch (e) {}
      resetData();
      S.section = null;
      // Efter inloggning: välj profil först (annars sparades historiken utan profil och syntes inte sedan).
      if (!profile) {
        startApp();
        return;
      }
      showSection('live', false);
      focusEl($('.nav-item'));
    }).catch(function (e) {
      $('#login-msg').textContent = e.message;
    });
  }
  function launchParams() {
    try {
      var p = window.PalmSystem && window.PalmSystem.launchParams;
      return typeof p === 'string' ? JSON.parse(p || '{}') : p || {};
    } catch (e) {
      return {};
    }
  }

  /* ---------------- Start ---------------- */
  if (liteMode()) document.body.classList.add('lite');
  // Samsung (Tizen) har svag processor: inga animationer, skuggor eller suddningar.
  if (window.tizen) document.body.classList.add('tizen');
  function clock() {
    $('#clock').textContent = hhmm(new Date());
  }
  clock();
  setInterval(clock, 15000);
  function startApp() {
    Profile.migrate();
    checkHideSig();
    if (!startApp.bg) {
      startApp.bg = true;
      Sync.start();
      Cast.poll();
      setTimeout(function () {
        Sync.run();
      }, 1500);
    }
    var keep = null;
    try {
      keep = sessionStorage.getItem('iptv_profile');
    } catch (e) {}
    var st0 = lsGet(STATE_KEY, null);
    if (!profile && keep && st0 && Date.now() - st0.t < 60000) Profile.set(keep);
    if (!profile) {
      Profile.pick(startApp);
      return;
    }
    Profile.adopt();
    var st = lsGet(STATE_KEY, null),
      sec = C.startSection || 'home';
    if (st && Date.now() - st.t < 60000 && /^(home|live|movie|series|svc|search|account|mylist|hot|dl)$/.test(st.section)) sec = st.section;
    try {
      localStorage.removeItem(STATE_KEY);
    } catch (e) {}
    if (S.offline) {
      S.offline = false;
      sec = 'dl';
    }
    showSection(sec, false);
    focusEl($('.nav-item.active') || $('.nav-item'));
  }
  /* ---------------- Koranen ----------------
     Recitation vers för vers (alquran.cloud), svensk översättning av Knut Bernström, tafsir per sura
     (svensk sammanfattning baserad på al-Mizan, quran_tafsir.js). Tre lägen:
       q   = bara Koranen
       qt  = Koranen + svensk översättning uppläst efter varje vers
       qtt = som qt, men surans tafsir läses först
     Svenska rösterna kommer från Google Cloud Text-to-Speech (egen API-nyckel). Saknas nyckel används
     enhetens egen talsyntes om den finns (iPhone/Mac). */
  var QAPI = 'https://api.alquran.cloud/v1/';
  /* Koranens text och översättning följer med appen (quran_text.js) och laddas först när fliken öppnas.
     Ljudet: läsaren sparas i telefonen i bakgrunden (bara på wifi) och spelas därifrån; annars från nätet. */
  var QREC_BR = {
    'ar.parhizgar': 48,
    'ar.abdulbasitmurattal': 64,
    'ar.minshawi': 128,
    'ar.husary': 64,
    'ar.alafasy': 64
  };
  var QData = {
    p: null,
    ensure: function ensure() {
      if (window.QURAN_TEXT && window.QURAN_TAFSIR && window.QURAN_PASSAGES && window.DUAS_LONG) return Promise.resolve();
      if (QData.p) return QData.p;
      var one = function one(f) {
        return new Promise(function (ok, no) {
          var sc = document.createElement('script');
          sc.src = f;
          sc.onload = ok;
          sc.onerror = function () {
            no(new Error(f));
          };
          document.head.appendChild(sc);
        });
      };
      QData.p = Promise.all(['quran_text.js', 'quran_tafsir.js', 'quran_passages.js', 'duas_long.js'].map(one)).catch(function (e) {
        QData.p = null;
        throw e;
      });
      return QData.p;
    },
    off: null,
    offset: function offset(n) {
      // global versnummer före sura n
      if (!QData.off) {
        QData.off = [0];
        window.QURAN_TEXT.s.forEach(function (x, i) {
          QData.off[i + 1] = QData.off[i] + x[3];
        });
      }
      return QData.off[n - 1];
    }
  };
  var QPack = {
    st: null,
    base: '',
    on: function on() {
      return IS_APK && window.AndroidApp && window.AndroidApp.qpackStart && !window.MacApp;
    },
    url: function url(rec, g) {
      return 'https://cdn.islamic.network/quran/audio/' + (QREC_BR[rec] || 64) + '/' + rec + '/' + g + '.mp3';
    },
    status: function status() {
      if (!QPack.on()) return null;
      try {
        QPack.st = JSON.parse(window.AndroidApp.qpackStatus());
        if (!QPack.base) QPack.base = window.AndroidApp.qpackBase();
      } catch (e) {
        QPack.st = null;
      }
      return QPack.st;
    },
    src: function src(rec, g) {
      var st = QPack.st;
      if (st && QPack.base && st.rec === rec && g <= st.done) return 'file://' + QPack.base + rec + '/' + g + '.mp3';
      return QPack.url(rec, g);
    },
    start: function start() {
      if (!QPack.on()) return;
      var rec = Quran.cfg().rec;
      try {
        window.AndroidApp.qpackStart(rec, QPack.url(rec, '{n}'));
      } catch (e) {}
      QPack.status();
    },
    line: function line() {
      var st = QPack.status();
      if (!st || !st.rec) return '';
      if (st.done >= st.total) return '<div class="qr-pack ok">✓ Hela Koranen med ' + esc(Quran.recName()) + ' finns sparad i telefonen – fungerar utan internet</div>';
      var pc = Math.floor(st.done / st.total * 100);
      return '<div class="qr-pack"><div class="qr-pack-t">Sparar Koranen i telefonen: ' + pc + ' %' + (st.wifi ? '' : ' – väntar på wifi') + '</div><div class="qr-pack-bar"><i style="width:' + pc + '%"></i></div></div>';
    }
  };
  var QRECITERS = [{
    id: 'ar.parhizgar',
    name: 'Shahriar Parhizgar'
  }, {
    id: 'ar.abdulbasitmurattal',
    name: 'Abdul Basit'
  }, {
    id: 'ar.minshawi',
    name: 'Minshawi'
  }, {
    id: 'ar.husary',
    name: 'Husary'
  }, {
    id: 'ar.alafasy',
    name: 'Alafasy'
  }];
  var QMODES = [{
    id: 'q',
    name: 'Endast Koranen'
  }, {
    id: 'qt',
    name: 'Med översättning'
  }, {
    id: 'qtt',
    name: 'Översättning + tafsir'
  }, {
    id: 'qp',
    name: 'Stycke för stycke'
  }, {
    id: 'sv',
    name: 'Bara svenska (ljudbok)'
  }];
  /* Röstprov: samma text med olika Gemini-röster och modeller, så Josef kan välja röster
     innan hela Koran-sektionen spelas in. Använder appens Google-nyckel. Ingen reservröst här –
     man ska höra exakt den röst som står på knappen. Proven sparas i telefonen (kostar bara första gången). */
  var QPROV = {
    TEXT: 'I Guds namn, den Nåderike, den Barmhärtige. All lov och pris tillhör Gud, världarnas Herre, ' + 'den Nåderike, den Barmhärtige, Härskaren på Domens dag. Dig allena tillber vi, och Dig allena ber vi om hjälp. ' + 'Led oss på den raka vägen. Profeten, frid vare med honom och hans familj, sade att den här suran är Bokens moder.',
    PROMPT: 'Läs på svenska, lugnt, varmt och vördnadsfullt, som en uppläsning av en helig text. ' + 'Naturligt tempo med små pauser mellan meningarna. Inte dramatiskt.',
    MODELS: {
      flash: ['gemini-3.8-flash-tts', 'Flash'],
      lite: ['gemini-3.8-flash-lite-tts', 'Flash-Lite'],
      pro: ['gemini-2.5-pro-preview-tts', 'Pro'],
      f31: ['gemini-3.1-flash-tts-preview', '3.1 Flash']
    },
    // Gemini API (generativelanguage) – fungerar med en vanlig API-nyckel från aistudio.google.com.
    key: function key() {
      return String(lsGet('iptv_gem_key', '') || '').trim() || QTTS.key();
    },
    toWav: function toWav(b64) {
      if (/^UklGR/.test(b64)) return 'data:audio/wav;base64,' + b64; // har redan WAV-huvud
      var raw = atob(b64),
        n = raw.length,
        sr = 24000;
      var u32 = function u32(v) {
        return String.fromCharCode(v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255);
      };
      var u16 = function u16(v) {
        return String.fromCharCode(v & 255, v >> 8 & 255);
      };
      var h = 'RIFF' + u32(36 + n) + 'WAVEfmt ' + u32(16) + u16(1) + u16(1) + u32(sr) + u32(sr * 2) + u16(2) + u16(16) + 'data' + u32(n);
      return 'data:audio/wav;base64,' + btoa(h + raw);
    },
    findData: function findData(o) {
      var best = '';
      if (o && _typeof2(o) === 'object') {
        for (var k in o) {
          var v = o[k],
            c = k === 'data' && typeof v === 'string' ? v : QPROV.findData(v);
          if (c && c.length > best.length) best = c;
        }
      }
      return best;
    },
    gem: function gem(model, voice) {
      var base = 'https://generativelanguage.googleapis.com/v1beta/',
        q = '?key=' + encodeURIComponent(QPROV.key()),
        h = {
          'Content-Type': 'application/json'
        };
      var b1 = JSON.stringify({
        model: model,
        input: [{
          type: 'user_input',
          content: [{
            type: 'text',
            text: QPROV.TEXT,
            annotations: [{
              type: 'speech_metadata',
              style: QPROV.PROMPT
            }]
          }]
        }],
        response_format: {
          type: 'audio'
        },
        generation_config: {
          speech_config: [{
            voice: voice
          }]
        }
      });
      var b2 = JSON.stringify({
        contents: [{
          parts: [{
            text: QPROV.PROMPT + '\n\n' + QPROV.TEXT
          }]
        }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voice
              }
            }
          }
        }
      });
      var pick = function pick(t) {
        var d = QPROV.findData(JSON.parse(t));
        if (!d) throw new Error('Inget ljud i svaret');
        return d;
      };
      return httpReq('POST', base + 'interactions' + q, h, b1).then(pick).catch(function (e1) {
        if (/^40[13]/.test(String(e1.message))) throw e1;
        return httpReq('POST', base + 'models/' + model + ':generateContent' + q, h, b2).then(pick);
      }).then(QPROV.toWav);
    },
    // [id, röst, kön, modell]
    LIST: [['sulafat', 'Sulafat', 'Kvinna · varm', 'flash'], ['achernar', 'Achernar', 'Kvinna · mjuk', 'flash'], ['vindemiatrix', 'Vindemiatrix', 'Kvinna · lugn', 'flash'], ['algieba', 'Algieba', 'Man · mjuk', 'flash'], ['gacrux', 'Gacrux', 'Man · mogen', 'flash'], ['charon', 'Charon', 'Man · tydlig', 'flash'], ['m-lite', 'Sulafat', 'Jämför modell', 'lite'], ['m-pro', 'Sulafat', 'Jämför modell', 'pro'], ['m-f31', 'Sulafat', 'Jämför modell', 'f31']],
    au: null,
    busy: null,
    row: function row(id) {
      for (var i = 0; i < QPROV.LIST.length; i++) if (QPROV.LIST[i][0] === id) return QPROV.LIST[i];
      return null;
    },
    picks: function picks() {
      var p = lsGet('iptv_qprov_pick', []);
      return Array.isArray(p) ? p : [];
    },
    html: function html() {
      var pk = QPROV.picks();
      var rows = QPROV.LIST.map(function (r) {
        var m = QPROV.MODELS[r[3]],
          on = pk.indexOf(r[0]) >= 0,
          cmp = r[0].indexOf('m-') === 0;
        return '<div class="qp-row">' + '<div class="btn focusable qp-play" tabindex="-1" data-act="q-prov" data-id="' + r[0] + '" id="qp-' + r[0] + '">▶</div>' + '<div class="qp-t"><b>' + esc(r[1]) + (cmp ? ' · ' + esc(m[1]) : '') + '</b><small>' + esc(cmp ? 'Samma röst, annan modell' : r[2] + ' · ' + m[1]) + '</small></div>' + (cmp ? '' : '<div class="btn focusable qp-pick' + (on ? ' on' : '') + '" tabindex="-1" data-act="q-provpick" data-id="' + r[0] + '">' + (on ? '✓ Vald' : 'Välj') + '</div>') + '</div>';
      }).join('');
      var names = pk.map(function (id) {
        var r = QPROV.row(id);
        return r ? r[1] : id;
      });
      return '<div class="qp" data-group="qprov"><h3>Röstprov – välj röster</h3>' + '<p>Tryck ▶ för att höra samma text med olika röster. Välj upp till 6. Varje prov kostar under 10 öre och sparas i telefonen, så det kostar bara första gången.</p>' + '<div class="qp-key"><input class="focusable" id="qgemkey" type="text" placeholder="Gemini-nyckel (från aistudio.google.com)" value="' + esc(String(lsGet('iptv_gem_key', '') || '')) + '">' + '<div class="btn primary focusable" tabindex="-1" data-act="q-gemkey">Spara</div></div>' + '<p class="qp-hint">Nyckeln skapar du på <b>aistudio.google.com</b> → <b>Get API key</b> → <b>Create API key</b> (välj ditt projekt "Askar TV"). Klistra in den här.</p>' + rows + '<p class="qp-sum" id="qp-sum">' + (names.length ? 'Dina val: <b>' + esc(names.join(', ')) + '</b> – berätta för Claude vilka du valde och vilken modell som lät bäst.' : 'Inga röster valda än.') + '</p></div>';
    },
    stop: function stop() {
      try {
        if (QPROV.au) QPROV.au.pause();
      } catch (e) {}
      $$('.qp-play.on').forEach(function (b) {
        b.classList.remove('on');
        b.textContent = '▶';
      });
    },
    play: function play(id) {
      var r = QPROV.row(id),
        b = $('#qp-' + id);
      if (!r) return;
      if (b && b.classList.contains('on')) {
        QPROV.stop();
        return;
      }
      if (!QPROV.key()) {
        toast('Klistra in din Gemini-nyckel i rutan ovanför listan');
        return;
      }
      try {
        if (Quran.playing) Quran.pause();
      } catch (e) {}
      QPROV.stop();
      var model = QPROV.MODELS[r[3]][0];
      var k = QTTS.hash('prov2|' + model + '|' + r[1] + '|' + QPROV.TEXT);
      if (b) {
        b.classList.add('on');
        b.textContent = '…';
      }
      QPROV.busy = id;
      QTTS.idbGet(k).then(function (hit) {
        if (hit) return hit;
        return QPROV.gem(model, r[1]).then(function (u) {
          QTTS.idbPut(k, u);
          return u;
        });
      }).then(function (u) {
        if (QPROV.busy !== id) return;
        var au = QPROV.au || (QPROV.au = new Audio());
        au.onended = function () {
          QPROV.stop();
        };
        au.src = u;
        if (b) b.textContent = '■';
        var pr = au.play();
        if (pr && pr.catch) pr.catch(function () {
          QPROV.stop();
        });
      }).catch(function (e) {
        QPROV.stop();
        var m = String(e && e.message || e),
          gm = '';
        try {
          gm = JSON.parse(m.replace(/^\d+\s*/, '')).error.message;
        } catch (x) {}
        toast('Google: ' + (gm || m).slice(0, 220), 12000);
      });
    },
    pick: function pick(id) {
      var pk = QPROV.picks(),
        i = pk.indexOf(id);
      if (i >= 0) pk.splice(i, 1);else {
        if (pk.length >= 6) {
          toast('Max 6 röster – ta bort en först');
          return;
        }
        pk.push(id);
      }
      lsSet('iptv_qprov_pick', pk);
      var fid = id;
      var box = $('#qp-box');
      if (box) {
        box.innerHTML = QPROV.html();
        var e = $('#qp-box [data-act="q-provpick"][data-id="' + fid + '"]');
        if (e) focusEl(e);
      }
    }
  };
  var QVOICE_PREF = [
  // [etikett, föredragna Chirp3-röster, kön, talhastighet]
  ['Zubenelgenubi', ['Zubenelgenubi'], 'MALE', 1], ['Algieba', ['Algieba'], 'MALE', 1], ['Zephyr', ['Zephyr'], 'FEMALE', 1], ['Leda', ['Leda'], 'FEMALE', 1], ['Charon', ['Charon'], 'MALE', 1]];
  var QVOICE_RE = /Zubenelgenubi|Algieba|Zephyr|Leda|Charon/;
  var QTTS = {
    voices: null,
    mem: {},
    memK: [],
    db: null,
    // Nyckeln i config.js gäller först och sparas i appen, så den finns kvar efter en uppdatering utan config.
    // En egen nyckel som inte är en Cloud-nyckel (AIza…) ignoreras, t.ex. en Gemini-nyckel (ger fel 401).
    key: function key() {
      var c = String(C.googleTtsKey || unX(C.googleTtsKeyX) || '').trim(),
        u = String(lsGet('iptv_gtts_key', '') || '').trim();
      if (!/^AIza[0-9A-Za-z_-]{30,}$/.test(u)) u = '';
      try {
        if (c) localStorage.setItem('iptv_gtts_cfg', c);else c = String(localStorage.getItem('iptv_gtts_cfg') || '');
      } catch (e) {}
      return c || u;
    },
    rank: function rank(n) {
      return /Chirp3-HD/.test(n) ? 5 : /Chirp-HD/.test(n) ? 4 : /Neural2/.test(n) ? 3 : /Wavenet/.test(n) ? 2 : /Standard/.test(n) ? 1 : 0;
    },
    // Tre röster: lugn, inspirerande, varm. Bästa tillgängliga svenska röster väljs automatiskt.
    loadVoices: function loadVoices() {
      if (QTTS.voices) return Promise.resolve(QTTS.voices);
      if (QTTS.vp) return QTTS.vp;
      QTTS.vp = QTTS.loadVoices2().then(function (v) {
        QTTS.vp = null;
        return v;
      });
      return QTTS.vp;
    },
    loadVoices2: function loadVoices2() {
      var cached = lsGet('iptv_qvoices5', null);
      if (cached && cached.length === QVOICE_PREF.length) {
        QTTS.voices = cached;
        return Promise.resolve(cached);
      }
      if (!QTTS.key()) return Promise.resolve(QTTS.fallbackVoices());
      return httpReq('GET', 'https://texttospeech.googleapis.com/v1/voices?languageCode=sv-SE&key=' + encodeURIComponent(QTTS.key()), {}, '').then(function (t) {
        var all = (JSON.parse(t).voices || []).filter(function (v) {
          return (v.languageCodes || []).indexOf('sv-SE') >= 0;
        });
        all.sort(function (a, b) {
          return QTTS.rank(b.name) - QTTS.rank(a.name);
        });
        QTTS.saveAll(all);
        var used = {},
          out = [];
        QVOICE_PREF.forEach(function (p) {
          var pick = null;
          p[1].forEach(function (nm) {
            if (pick) return;
            all.forEach(function (v) {
              if (!pick && !used[v.name] && v.name.indexOf('Chirp3-HD-' + nm) >= 0) pick = v;
            });
          });
          if (!pick) all.forEach(function (v) {
            if (!pick && !used[v.name] && v.ssmlGender === p[2]) pick = v;
          });
          if (!pick) all.forEach(function (v) {
            if (!pick && !used[v.name]) pick = v;
          });
          if (pick) {
            used[pick.name] = 1;
            // Reserv med större gratiskvot (WaveNet/Standard, 4 miljoner tecken/mån) när HD-kvoten är slut.
            var alt = null;
            [/Wavenet/, /Standard/].forEach(function (re) {
              all.forEach(function (v) {
                if (!alt && !used[v.name] && re.test(v.name) && v.ssmlGender === p[2]) alt = v;
              });
              all.forEach(function (v) {
                if (!alt && !used[v.name] && re.test(v.name)) alt = v;
              });
            });
            if (alt) used[alt.name] = 1;
            out.push({
              label: p[0],
              name: pick.name,
              rate: p[3],
              alt: alt && alt.name !== pick.name ? {
                label: p[0],
                name: alt.name,
                rate: p[3]
              } : null
            });
          }
        });
        if (out.length < QVOICE_PREF.length) return QTTS.fallbackVoices();
        QTTS.voices = out;
        lsSet('iptv_qvoices5', out);
        return out;
      }).catch(function () {
        return QTTS.fallbackVoices();
      });
    },
    // Alla svenska röster (för att kunna välja och provlyssna själv).
    saveAll: function saveAll(all) {
      QTTS.all = all.map(function (v) {
        return {
          n: v.name,
          g: v.ssmlGender
        };
      });
      lsSet('iptv_qvall', QTTS.all);
    },
    allList: function allList() {
      return QTTS.all || (QTTS.all = lsGet('iptv_qvall', null));
    },
    allVoices: function allVoices() {
      if (QTTS.allList()) return Promise.resolve(QTTS.all);
      if (!QTTS.key()) return Promise.resolve([]);
      return httpReq('GET', 'https://texttospeech.googleapis.com/v1/voices?languageCode=sv-SE&key=' + encodeURIComponent(QTTS.key()), {}, '').then(function (t) {
        QTTS.saveAll((JSON.parse(t).voices || []).filter(function (v) {
          return (v.languageCodes || []).indexOf('sv-SE') >= 0;
        }));
        return QTTS.all;
      }).catch(function () {
        return [];
      });
    },
    typeOf: function typeOf(n) {
      return /Chirp3-HD/.test(n) ? 'HD (flerspråkig)' : /Wavenet/.test(n) ? 'WaveNet (svensk)' : /Neural2/.test(n) ? 'Neural2 (svensk)' : /Standard/.test(n) ? 'Standard (svensk)' : 'Övrig';
    },
    nice: function nice(n) {
      return n.replace(/^sv-SE-/, '').replace('Chirp3-HD-', '').replace('Wavenet-', 'WaveNet ').replace('Standard-', 'Standard ').replace('Neural2-', 'Neural2 ');
    },
    fallbackVoices: function fallbackVoices() {
      return QVOICE_PREF.map(function (p) {
        return {
          label: p[0],
          name: 'sv-SE-Chirp3-HD-' + p[0],
          rate: p[3]
        };
      });
    },
    hash: function hash(s) {
      var h = 5381;
      for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0;
      return h.toString(36) + '.' + s.length;
    },
    idb: function idb() {
      if (QTTS.db) return QTTS.db;
      QTTS.db = new Promise(function (res) {
        try {
          var r = indexedDB.open('askar_quran', 1);
          r.onupgradeneeded = function () {
            r.result.createObjectStore('tts');
          };
          r.onsuccess = function () {
            res(r.result);
          };
          r.onerror = function () {
            res(null);
          };
        } catch (e) {
          res(null);
        }
      });
      return QTTS.db;
    },
    idbGet: function idbGet(k) {
      return QTTS.idb().then(function (db) {
        if (!db) return null;
        return new Promise(function (res) {
          try {
            var q = db.transaction('tts', 'readonly').objectStore('tts').get(k);
            q.onsuccess = function () {
              res(q.result || null);
            };
            q.onerror = function () {
              res(null);
            };
          } catch (e) {
            res(null);
          }
        });
      });
    },
    idbPut: function idbPut(k, v) {
      QTTS.idb().then(function (db) {
        if (!db) return;
        try {
          db.transaction('tts', 'readwrite').objectStore('tts').put(v, k);
        } catch (e) {}
      });
    },
    remember: function remember(k, v) {
      QTTS.mem[k] = v;
      QTTS.memK.push(k);
      if (QTTS.memK.length > 40) delete QTTS.mem[QTTS.memK.shift()];
    },
    // Ger en ljudadress (data:audio/mpeg) för texten med vald röst. Sparas i telefonen så att samma
    // vers inte behöver hämtas igen.
    /* Spärr så att Googles gratiskvot aldrig överskrids – även om tre telefoner delar samma nyckel.
       Gratis per månad hos Google: Chirp 3 HD 1 000 000 tecken, WaveNet/Standard 4 000 000 tecken.
       Varje telefon får högst en tredjedel: 300 000 HD-tecken och 1 200 000 WaveNet-tecken per kalendermånad.
       Sparade (redan upplästa) stycken räknas inte. När spärren nås används telefonens egen röst (gratis). */
    CAPS: {
      hd: 300000,
      wn: 1200000
    },
    tier: function tier(name) {
      return /Wavenet|Standard/.test(name) ? 'wn' : 'hd';
    },
    usage: function usage() {
      var d = new Date(),
        m = d.getFullYear() + '-' + (d.getMonth() + 1),
        u = lsGet('iptv_qtts_usage', null) || {};
      if (u.m !== m) u = {
        m: m,
        hd: 0,
        wn: 0
      };
      return u;
    },
    left: function left(v, n) {
      var u = QTTS.usage(),
        t = QTTS.tier(v.name);
      return (u[t] || 0) + n <= QTTS.CAPS[t];
    },
    count: function count(v, n) {
      var u = QTTS.usage(),
        t = QTTS.tier(v.name);
      u[t] = (u[t] || 0) + n;
      lsSet('iptv_qtts_usage', u);
    },
    enc: function enc() {
      return IS_APK ? 'OGG_OPUS' : 'MP3';
    },
    tidy: function tidy(t) {
      t = String(t || '').replace(/\s+/g, ' ').trim();
      if (!t) return t;
      t = t.charAt(0).toUpperCase() + t.slice(1);
      t = t.replace(/[,;:–-]+$/, '').replace(/([A-Za-zÅÄÖåäöÉéÜü0-9)])$/, '$1.');
      return t;
    },
    cached: function cached(text, v) {
      text = QTTS.tidy(text);
      var k = QTTS.hash(QTTS.enc() + '|' + (v.model || '') + v.name + '|' + v.rate + '|' + text);
      if (QTTS.mem[k]) return Promise.resolve(QTTS.mem[k]);
      return QTTS.idbGet(k).then(function (hit) {
        if (hit) QTTS.remember(k, hit);
        return hit;
      });
    },
    get: function get(text, voice0) {
      return QTTS.cached(text, voice0).then(function (hit) {
        if (hit) return hit;
        var voice = QTTS.left(voice0, text.length) ? voice0 : voice0.alt && QTTS.left(voice0.alt, text.length) ? voice0.alt : null;
        if (!voice) throw new Error('KVOT');
        return voice === voice0 ? QTTS.synth(text, voice) : QTTS.cached(text, voice).then(function (h2) {
          return h2 || QTTS.synth(text, voice);
        });
      });
    },
    synth: function synth(text, voice) {
      text = QTTS.tidy(text);
      var k = QTTS.hash(QTTS.enc() + '|' + (voice.model || '') + voice.name + '|' + voice.rate + '|' + text);
      return Promise.resolve().then(function () {
        var lang = voice.name.slice(0, 5);
        var body = function body(withRate) {
          if (voice.model) return JSON.stringify({
            input: {
              prompt: voice.prompt || '',
              text: text
            },
            voice: {
              languageCode: voice.glang || lang,
              name: voice.label,
              model_name: voice.model
            },
            audioConfig: {
              audioEncoding: QTTS.enc()
            }
          });
          var ac = {
            audioEncoding: QTTS.enc(),
            sampleRateHertz: 24000
          };
          if (withRate && voice.rate && voice.rate !== 1) ac.speakingRate = voice.rate;
          return JSON.stringify({
            input: {
              text: text
            },
            voice: {
              languageCode: lang,
              name: voice.name
            },
            audioConfig: ac
          });
        };
        var url = 'https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(QTTS.key());
        var h = {
          'Content-Type': 'application/json'
        };
        return httpReq('POST', url, h, body(true)).catch(function (e) {
          if (voice.model) throw e;
          if (/^400/.test(e.message)) return httpReq('POST', url, h, body(false));
          throw e;
        }).catch(function (e) {
          // Gemini-rösten nekad (t.ex. inte aktiverad i Google-projektet): använd Chirp HD resten av sessionen.
          if (!voice.model) throw e;
          QTTS.gemFail = true;
          var hd = {
            label: voice.label,
            name: voice.name,
            rate: voice.rate
          };
          return QTTS.synth(text, hd).then(function (u) {
            throw {
              hdUrl: u
            };
          });
        }).then(function (t) {
          var a = JSON.parse(t).audioContent;
          if (!a) throw new Error('Tomt svar');
          var u = (QTTS.enc() === 'OGG_OPUS' ? 'data:audio/ogg;codecs=opus;base64,' : 'data:audio/mpeg;base64,') + a;
          QTTS.count(voice, text.length);
          QTTS.remember(k, u);
          QTTS.idbPut(k, u);
          return u;
        });
      }).catch(function (e) {
        if (e && e.hdUrl) return e.hdUrl;
        throw e;
      });
    },
    gemOn: function gemOn() {
      return false; // Gemini-rösterna har ingen gratisnivå – används aldrig, så appen är alltid gratis
    },
    human: function human(v, lang) {
      var ar = lang === 'ar',
        base = ar ? {
          label: v.label,
          name: 'ar-XA-Chirp3-HD-' + v.label,
          rate: 1
        } : v;
      if (!QTTS.gemOn() || !QVOICE_RE.test(v.label)) return base;
      return {
        label: v.label,
        name: base.name,
        rate: 1,
        alt: base.alt,
        model: 'gemini-2.5-flash-tts',
        glang: ar ? 'ar-001' : 'sv-SE',
        prompt: ar ? 'اقرأ بصوت هادئ وخاشع وبتأنٍّ ووضوح، كمن يقرأ دعاءً.' : 'Läs lugnt, varmt och naturligt med korta pauser, som en inlevelsefull berättare som läser en helig text.'
      };
    },
    arVoice: function arVoice() {
      return QTTS.human(Quran.baseVoice(), 'ar');
    },
    // Enhetens egen svenska röst (används när Google-nyckel saknas).
    // Telefonens egna röster: Android-skalet exponerar AndroidApp.ttsSpeak/ttsStop (anropar window.__ttsDone(id)
    // när uppläsningen är klar). I webbläsare (iPhone/Mac/TV) används speechSynthesis.
    nativeTts: function nativeTts() {
      return IS_APK && !!(window.AndroidApp && window.AndroidApp.ttsSpeak);
    },
    canLocal: function canLocal() {
      return QTTS.nativeTts() || !IS_APK && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
    },
    stopLocal: function stopLocal() {
      try {
        if (QTTS.nativeTts()) window.AndroidApp.ttsStop();else if ('speechSynthesis' in window) speechSynthesis.cancel();
      } catch (e) {}
    },
    speakLocal: function speakLocal(text, vi, done, lang) {
      lang = lang || 'sv-SE';
      if (QTTS.nativeTts()) {
        var id = 't' + Date.now() + Math.random().toString(36).slice(2, 6);
        QTTS.waits = QTTS.waits || {};
        QTTS.waits[id] = done;
        try {
          window.AndroidApp.ttsSpeak(id, text, lang, [0.85, 0.95, 0.9][vi] || 0.9, vi | 0);
        } catch (e) {
          delete QTTS.waits[id];
          done();
        }
        return;
      }
      try {
        var u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.rate = [0.85, 0.95, 0.9][vi] || 0.9;
        var vs = speechSynthesis.getVoices().filter(function (v) {
          return v.lang && v.lang.slice(0, 2).toLowerCase() === lang.slice(0, 2);
        });
        if (vs.length) u.voice = vs[vi % vs.length];
        u.onend = u.onerror = function () {
          done();
        };
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      } catch (e) {
        done();
      }
    }
  };
  /* ---------- Du'a och ziyarat ----------
     Korta du'a finns i appen (arabiska, uttal, svensk översättning). Långa du'a öppnas från duas.org tills en
     granskad textkälla finns. Dagens förslag efter veckodag. */
  /* Arabisk text med vokaltecken -> uttal med svenska bokstäver (t.ex. "Allahomma salli 'ala Mohammad"). */
  function arToSv(text) {
    var C = {
      'ب': 'b',
      'ت': 't',
      'ث': 'th',
      'ج': 'dj',
      'ح': 'h',
      'خ': 'kh',
      'د': 'd',
      'ذ': 'dh',
      'ر': 'r',
      'ز': 'z',
      'س': 's',
      'ش': 'sh',
      'ص': 's',
      'ض': 'd',
      'ط': 't',
      'ظ': 'z',
      'ع': "'",
      'غ': 'gh',
      'ف': 'f',
      'ق': 'q',
      'ك': 'k',
      'ک': 'k',
      'ل': 'l',
      'م': 'm',
      'ن': 'n',
      'ه': 'h',
      'و': 'w',
      'ي': 'j',
      'ی': 'j',
      'ى': 'j',
      'ة': 't',
      'ء': "'",
      'أ': "'",
      'إ': "'",
      'ؤ': "'",
      'ئ': "'",
      'ا': '',
      'ٱ': '',
      'آ': "'"
    };
    var V = {
      'َ': 'a',
      'ِ': 'i',
      'ُ': 'o',
      'ً': 'an',
      'ٍ': 'in',
      'ٌ': 'on'
    };
    var HAR = /[ً-ْٰ]/;
    var t = String(text || '').replace(/ـ/g, '').replace(/[ۖ-ࣰۭ-ࣲ]/g, function (c) {
      return {
        'ࣰ': 'ً',
        'ࣱ': 'ٌ',
        'ࣲ': 'ٍ'
      }[c] || '';
    }).replace(/ۡ/g, 'ْ');
    var out = [],
      prevEndsVowel = false,
      first = true;
    t.split(/(\s+|[،؛؟.:!()«»"]+)/).forEach(function (w) {
      if (!w) return;
      if (/^\s+$/.test(w)) {
        out.push(' ');
        return;
      }
      if (!/[ء-يٱکی]/.test(w)) {
        var p = w.replace(/،/g, ',').replace(/؛/g, ';').replace(/؟/g, '?');
        out.push(p.trim());
        if (/[.:!?]/.test(p)) first = true;
        prevEndsVowel = false;
        return;
      }
      var bare = w.replace(/[ً-ْٰ]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/ک/g, 'ك').replace(/[ىی]/g, 'ي');
      var s = '';
      // Allah-ord
      var m = bare.match(/^(و|ف)?(ب|ل)?ا?لل?ه(م)?$/) || bare.match(/^(و|ف)?(ب|ل)?الله$/);
      if (m && /له/.test(bare)) {
        var pre = (m[1] ? m[1] === 'و' ? 'wa' : 'fa' : '') + (m[2] ? m[2] === 'ب' ? 'bi' : 'li' : '');
        var endV = w.match(/[َُِ](?=[^ً-ْ]*$)/);
        var att = !pre && prevEndsVowel && !first;
        if (m[3]) s = pre + (pre ? 'llahomma' : 'Allahomma');else s = pre + (pre || att ? 'llah' : 'Allah') + (endV ? V[endV[0]] : '');
        if (att && !m[3]) {
          var pj = out.length - 1;
          while (pj >= 0 && out[pj] === ' ') pj--;
          out[pj] += s;
          out.length = pj + 1;
          prevEndsVowel = /[aio]$/.test(s);
          return;
        }
        out.push(s);
        prevEndsVowel = /[aio]$/.test(s);
        first = false;
        return;
      }
      var MAQ = /^(و|ف)?(على|علي|الى|الي|إلى|حتى|حتي|متى|متي|لدى|لدي|موسى|موسي|عيسى|عيسي|يحيى|يحيي|تعالى|تعالي|مصطفى|مصطفي|اولى|اولي|ادنى|ادني|اعلى|اعلي|هدى|هدي)$/.test(bare.replace(/ى/g, 'ي'));
      w = w.replace(/[اٱ][\u064b-\u0652\u0670]*ل[\u064b-\u0652\u0670\u0651]*ل[\u064b-\u0652\u0670\u0651]*ه/g, function (x, off) {
        return off ? "\uE000" : x;
      });
      var L = w.split(''),
        i,
        ch,
        nx,
        res = '',
        skipShadda = false;
      var lastVowel = function lastVowel() {
        return /[aio]$/.test(res);
      };
      for (i = 0; i < L.length; i++) {
        ch = L[i];
        if (HAR.test(ch) || ch === "\u0651") continue;
        if (ch === "\uE000") {
          res += /[aio]$/.test(res) ? 'llah' : 'allah';
          var em = '',
            eq = i + 1;
          while (eq < L.length && HAR.test(L[eq])) {
            em += L[eq];
            eq++;
          }
          var ev = em.match(/[\u064e\u0650\u064f]/);
          if (ev) res += V[ev[0]];
          i = eq - 1;
          continue;
        }
        var j = i + 1,
          marks = '';
        while (j < L.length && (HAR.test(L[j]) || L[j] === 'ّ')) {
          marks += L[j];
          j++;
        }
        var sh = marks.indexOf('ّ') >= 0,
          vm = marks.match(/[ً-ِ]/),
          dag = marks.indexOf('ٰ') >= 0,
          suk = marks.indexOf('ْ') >= 0;
        var atStart = res === '';
        if (ch === 'ا' || ch === 'ٱ') {
          if (atStart) {
            // hamzat al-wasl / al-
            var nxt = L[j],
              nm = '',
              k = j + 1;
            while (k < L.length && (HAR.test(L[k]) || L[k] === 'ّ')) {
              nm += L[k];
              k++;
            }
            if (nxt === 'ل' && !/[َُِ]/.test(nm)) {
              var sun = L[k] && /[تثدذرزسشصضطظلن]/.test(L[k]);
              var shNext = false,
                q = k + 1;
              while (q < L.length && (HAR.test(L[q]) || L[q] === 'ّ')) {
                if (L[q] === 'ّ') shNext = true;
                q++;
              }
              var cons = sun && shNext ? (C[L[k]] || '').charAt(0) : 'l';
              if (prevEndsVowel && !first && out.length > 1) {
                var pi = out.length - 1;
                while (pi >= 0 && out[pi] === ' ') pi--;
                out[pi] += cons;
                if (sun && shNext) skipShadda = true;
              } else {
                res += 'a';
                if (!(sun && shNext)) res += 'l';
              }
              i = k - 1;
              continue;
            }
            res += vm ? V[vm[0]] : prevEndsVowel ? '' : 'i';
            continue;
          }
          var an = L[j],
            am = '',
            ak = j + 1;
          while (ak < L.length && (HAR.test(L[ak]) || L[ak] === "\u0651")) {
            am += L[ak];
            ak++;
          }
          if (!vm && an === 'ل' && !/[\u064e\u0650\u064f]/.test(am) && ak < L.length) {
            var asun = /[تثدذرزسشصضطظلن]/.test(L[ak]),
              ash = false,
              aq = ak + 1;
            while (aq < L.length && (HAR.test(L[aq]) || L[aq] === "\u0651")) {
              if (L[aq] === "\u0651") ash = true;
              aq++;
            }
            if (!(asun && ash)) res += 'l';
            i = ak - 1;
            continue;
          }
          if (vm) res += V[vm[0]];else if (!lastVowel()) res += 'a';
          continue;
        }
        if (ch === 'آ') {
          res += atStart ? 'a' : "'a";
          continue;
        }
        if (dag && (ch === 'و' || ch === 'ی' || ch === 'ى' || ch === 'ي')) {
          res += 'a';
          continue;
        }
        var c = C[ch];
        if (c == null) {
          continue;
        }
        // långa vokaler och diftonger
        if (ch === 'و' && !vm && !sh && /o$/.test(res)) {
          continue;
        }
        if ((ch === 'ي' || ch === 'ی' || ch === 'ى') && !vm && !sh && /i$/.test(res)) {
          continue;
        }
        if ((ch === 'ى' || (ch === 'ی' || ch === 'ي') && j >= L.length) && !vm && !sh && (/a$/.test(res) || MAQ)) {
          if (!/a$/.test(res)) res += 'a';
          continue;
        }
        if ((ch === 'ی' || ch === 'ي') && !vm && !sh && !suk && !atStart && /[^aio]$/.test(res) && !/[اٱ]/.test(L[j] || '')) {
          res += 'i';
          continue;
        }
        if (ch === 'و' && !vm && !sh && !suk && !atStart && /[^aio']$/.test(res) && j < L.length && !/[اٱ]/.test(L[j] || '')) {
          res += 'o';
          continue;
        }
        if (ch === 'ة') {
          res += vm ? 't' + V[vm[0]] : lastVowel() ? '' : 'a';
          continue;
        }
        if (/^[أإؤئء]$/.test(ch) && atStart) c = '';
        if (ch === 'إ' && !vm) vm = ['ِ'];
        if (ch === 'أ' && !vm && atStart) vm = ['َ'];
        if (sh && !skipShadda) c = c.charAt(0) + c;
        skipShadda = false;
        res += c;
        if (vm) res += V[vm[0]];
        if (dag && !vm) res += 'a';
      }
      if (!res) return;
      if (first) {
        res = res.charAt(0).toUpperCase() + res.slice(1);
        first = false;
      }
      out.push(res);
      prevEndsVowel = /[aio]$/.test(res);
    });
    return out.join('').replace(/\s+([,.;:?!])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  }
  var DUAS = [{
    id: 'faraj',
    name: "Du'a al-Faraj",
    sub: 'Ilahi ʿazuma al-balaʾ – vid svårigheter, för Imam al-Mahdis återkomst',
    when: 'Alltid',
    ar: 'إِلٰهِي عَظُمَ الْبَلَاءُ، وَبَرِحَ الْخَفَاءُ، وَانْكَشَفَ الْغِطَاءُ، وَانْقَطَعَ الرَّجَاءُ، وَضَاقَتِ الْأَرْضُ، وَمُنِعَتِ السَّمَاءُ، وَأَنْتَ الْمُسْتَعَانُ، وَإِلَيْكَ الْمُشْتَكَى، وَعَلَيْكَ الْمُعَوَّلُ فِي الشِّدَّةِ وَالرَّخَاءِ.|اللّٰهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ، أُولِي الْأَمْرِ الَّذِينَ فَرَضْتَ عَلَيْنَا طَاعَتَهُمْ، وَعَرَّفْتَنَا بِذٰلِكَ مَنْزِلَتَهُمْ، فَفَرِّجْ عَنَّا بِحَقِّهِمْ فَرَجًا عَاجِلًا قَرِيبًا كَلَمْحِ الْبَصَرِ أَوْ هُوَ أَقْرَبُ.|يَا مُحَمَّدُ يَا عَلِيُّ، يَا عَلِيُّ يَا مُحَمَّدُ، اكْفِيَانِي فَإِنَّكُمَا كَافِيَانِ، وَانْصُرَانِي فَإِنَّكُمَا نَاصِرَانِ.|يَا مَوْلَانَا يَا صَاحِبَ الزَّمَانِ، الْغَوْثَ الْغَوْثَ الْغَوْثَ، أَدْرِكْنِي أَدْرِكْنِي أَدْرِكْنِي، السَّاعَةَ السَّاعَةَ السَّاعَةَ، الْعَجَلَ الْعَجَلَ الْعَجَلَ، يَا أَرْحَمَ الرَّاحِمِينَ، بِحَقِّ مُحَمَّدٍ وَآلِهِ الطَّاهِرِينَ.',
    tr: "Ilāhī ʿaẓuma l-balāʾ, wa bariḥa l-khafāʾ, wa-nkashafa l-ghiṭāʾ, wa-nqaṭaʿa r-rajāʾ, wa ḍāqati l-arḍ, wa muniʿati s-samāʾ, wa anta l-mustaʿān, wa ilayka l-mushtakā, wa ʿalayka l-muʿawwalu fi sh-shiddati wa r-rakhāʾ.|Allāhumma ṣalli ʿalā Muḥammadin wa āli Muḥammad, ulī l-amri lladhīna faraḍta ʿalaynā ṭāʿatahum, wa ʿarraftanā bi-dhālika manzilatahum, fa-farrij ʿannā bi-ḥaqqihim farajan ʿājilan qarīban ka-lamḥi l-baṣari aw huwa aqrab.|Yā Muḥammadu yā ʿAlī, yā ʿAlīyu yā Muḥammad, ikfiyānī fa-innakumā kāfiyān, wa-nṣurānī fa-innakumā nāṣirān.|Yā mawlānā yā ṣāḥiba z-zamān, al-ghawth al-ghawth al-ghawth, adriknī adriknī adriknī, as-sāʿah as-sāʿah as-sāʿah, al-ʿajal al-ʿajal al-ʿajal, yā arḥama r-rāḥimīn, bi-ḥaqqi Muḥammadin wa ālihi ṭ-ṭāhirīn.",
    sv: 'Min Gud, prövningen har blivit stor, det dolda har blivit uppenbart, slöjan har dragits undan, hoppet har brustit, jorden har blivit trång och himlen har hållits tillbaka. Du är den vars hjälp söks, till Dig klagar vi, och på Dig förlitar vi oss i svårighet och i lätthet.|O Gud, välsigna Muhammad och Muhammads ätt, de som har befälet, vars lydnad Du har ålagt oss och vars rang Du därigenom har låtit oss känna. Skänk oss för deras skull en snabb och nära lättnad, som en blinkning med ögat eller ännu närmare.|O Muhammad, o Ali, o Ali, o Muhammad – var mig nog, ty ni två räcker; hjälp mig, ty ni två är hjälpare.|O vår herre, o tidens herre: hjälp, hjälp, hjälp! Nå mig, nå mig, nå mig! Nu, nu, nu! Skynda, skynda, skynda! O Du den mest barmhärtige av de barmhärtiga, för Muhammads och hans renas ätts skull.'
  }, {
    id: 'salamati',
    name: 'Du\'a för Imam al-Zaman',
    sub: 'Allāhumma kun li-waliyyik – bön för Imam al-Mahdis beskydd',
    when: 'Dagligen',
    ar: 'اللّٰهُمَّ كُنْ لِوَلِيِّكَ الْحُجَّةِ بْنِ الْحَسَنِ، صَلَوَاتُكَ عَلَيْهِ وَعَلَى آبَائِهِ، فِي هٰذِهِ السَّاعَةِ وَفِي كُلِّ سَاعَةٍ، وَلِيًّا وَحَافِظًا، وَقَائِدًا وَنَاصِرًا، وَدَلِيلًا وَعَيْنًا، حَتَّى تُسْكِنَهُ أَرْضَكَ طَوْعًا، وَتُمَتِّعَهُ فِيهَا طَوِيلًا.',
    tr: 'Allāhumma kun li-waliyyika l-Ḥujjati bni l-Ḥasan, ṣalawātuka ʿalayhi wa ʿalā ābāʾih, fī hādhihi s-sāʿati wa fī kulli sāʿah, waliyyan wa ḥāfiẓā, wa qāʾidan wa nāṣirā, wa dalīlan wa ʿaynā, ḥattā tuskinahu arḍaka ṭawʿā, wa tumattiʿahu fīhā ṭawīlā.',
    sv: 'O Gud, var för Din vän al-Hujja, son till al-Hasan – Dina välsignelser över honom och hans fäder – i denna stund och i varje stund, en beskyddare och väktare, en ledare och hjälpare, en vägvisare och ett vakande öga, tills Du låter honom bo på Din jord i frid och låter honom länge njuta av den.'
  }, {
    id: 'salawat',
    name: 'Salawat',
    sub: 'Välsignelse över Profeten och hans ätt',
    when: 'Alltid',
    count: 100,
    ar: 'اللّٰهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ وَعَجِّلْ فَرَجَهُمْ',
    tr: 'Allāhumma ṣalli ʿalā Muḥammadin wa āli Muḥammad wa ʿajjil farajahum',
    sv: 'O Gud, välsigna Muhammad och Muhammads ätt, och påskynda deras lättnad.'
  }, {
    id: 'zahra',
    name: 'Tasbih al-Zahra',
    sub: 'Efter bönen: 34 + 33 + 33, med räknare',
    when: 'Efter varje bön',
    tasbih: [['اللّٰهُ أَكْبَرُ', 'Allāhu akbar', 'Gud är störst', 34], ['الْحَمْدُ لِلّٰهِ', 'Al-ḥamdu lillāh', 'All lov tillhör Gud', 33], ['سُبْحَانَ اللّٰهِ', 'Subḥāna llāh', 'Ära vare Gud', 33]]
  }, {
    id: 'husayn',
    name: 'Kort ziyarat till Imam Husayn',
    sub: 'Hälsning till Imam Husayn och hans följeslagare',
    when: 'Dagligen',
    ar: 'السَّلَامُ عَلَى الْحُسَيْنِ، وَعَلَى عَلِيِّ بْنِ الْحُسَيْنِ، وَعَلَى أَوْلَادِ الْحُسَيْنِ، وَعَلَى أَصْحَابِ الْحُسَيْنِ.',
    tr: "As-salāmu ʿala l-Ḥusayn, wa ʿalā ʿAliyyi bni l-Ḥusayn, wa ʿalā awlādi l-Ḥusayn, wa ʿalā aṣḥābi l-Ḥusayn.",
    sv: 'Frid över al-Husayn, över Ali son till al-Husayn, över al-Husayns barn och över al-Husayns följeslagare.'
  }, {
    id: 'kumayl',
    name: "Du'a Kumayl",
    sub: 'Imam Alis bön om förlåtelse och barmhärtighet',
    when: 'Torsdag kväll',
    day: 4,
    long: 1,
    intro: 'Imam Alis bön som han lärde Kumayl ibn Ziyad. Den läses torsdag kväll (natten till fredag) och på mitten av Shaʿban.'
  }, {
    id: 'tawassul',
    name: "Du'a Tawassul",
    sub: 'Bön genom Profeten och de tolv imamerna',
    when: 'Tisdag kväll',
    day: 2,
    long: 1,
    intro: 'Man vänder sig till Gud genom Profeten, Fatima och de tolv imamerna och ber var och en att be för en.'
  }, {
    id: 'nudba',
    name: "Du'a Nudba",
    sub: 'Längtan efter Imam al-Mahdi',
    when: 'Fredag morgon',
    day: 5,
    long: 1,
    intro: 'En bön av längtan efter Imam al-Mahdi. Den läses på fredagar och vid de fyra högtiderna (Fitr, Adha, Ghadir och fredag).'
  }, {
    id: 'ashura',
    name: 'Ziyarat Ashura',
    sub: 'Hälsningen till Imam Husayn',
    when: 'Muharram och dagligen',
    long: 1,
    intro: 'Den kända ziyarat till Imam Husayn. Den kan läsas på avstånd, särskilt på Ashura och gärna dagligen.'
  }, {
    id: 'ahd',
    name: "Du'a al-ʿAhd",
    sub: 'Löftet till Imam al-Mahdi',
    when: 'Varje morgon',
    long: 1,
    intro: 'Löftet till Imam al-Mahdi. Enligt Imam al-Sadiq räknas den som läser den 40 morgnar till hans hjälpare.'
  }, {
    id: 'sabah',
    name: "Du'a al-Sabah",
    sub: 'Imam Alis morgonbön',
    when: 'Morgon',
    long: 1,
    intro: 'Imam Alis morgonbön, läses efter morgonbönen.'
  }];
  /* ---------- Uppläsning av du'a (som Koranens spelare) ----------
     Arabiskan läses med Googles arabiska röst (samma röstnamn som den svenska), sedan svenskan om den finns. */
  var DuaPlay = {
    on: false,
    paused: false,
    idx: 0,
    steps: [],
    x: null,
    au: null,
    tok: 0,
    lastK: -1,
    btns: function btns() {
      var dv = Duas.view(),
        pill = function pill(v, t) {
          return '<div class="du-vp focusable' + (dv === v ? ' on' : '') + '" tabindex="-1" data-act="q-duaview" data-v="' + v + '">' + t + '</div>';
        };
      return '<div class="du-views" data-group="duview">' + pill('all', 'Allt') + pill('ar', 'Bara arabiska') + pill('trsv', 'Uttal + svenska') + '</div><div class="qr-btns du-btns"><div class="btn primary focusable" tabindex="-1" data-act="q-duaplay" id="du-play">▶ Lyssna</div><div class="du-voice">Röst: ' + esc(Quran.baseVoice().label) + (QTTS.key() ? ' · gratis' : ' · telefonens röst') + '</div></div>';
    },
    barHtml: function barHtml() {
      return '<div class="du-barwrap"><div id="du-bar" class="qr-bar q2-mini du-bar hidden" data-group="dubar"><div class="qr-barline"><i id="du-fill"></i></div><div class="q2-art q2-xs" style="' + Quran.grad(9) + '"><span>✦</span></div><div class="qr-bar-t focusable" tabindex="-1" data-act="q-duafull"><b id="du-bt"></b><span id="du-bs"></span></div><div class="q2-mb q2-hide-p focusable" tabindex="-1" data-act="q-duaprev">⏮</div><div class="q2-mb q2-mp focusable" tabindex="-1" data-act="q-duatog" id="du-tog">❚❚</div><div class="q2-mb focusable" tabindex="-1" data-act="q-duanext">⏭</div><div class="q2-mb q2-x focusable" tabindex="-1" data-act="q-duastop">✕</div></div></div>';
    },
    build: function build(x) {
      var st = [];
      var dv = Duas.view(),
        wantAr = dv !== 'trsv',
        wantSv = dv !== 'ar';
      var A = x.long ? window.DUAS_LONG[x.id] || [] : x.ar ? x.ar.split('|') : [];
      var V = x.long ? (window.DUAS_LONG_SV || {})[x.id] || [] : (x.sv || '').split('|');
      A.forEach(function (a, k) {
        if (a && a.charAt(0) === '*') return;
        if (!a && !V[k]) return;
        if (a && (wantAr || !V[k])) st.push({
          k: k,
          t: 'ar',
          text: a
        });
        if (V[k] && (wantSv || !a)) st.push({
          k: k,
          t: 'sv',
          text: V[k]
        });
      });
      return st;
    },
    voice: function voice(t) {
      return t === 'sv' ? Quran.voice() : QTTS.arVoice();
    },
    src: function src(st) {
      return QTTS.loadVoices().then(function () {
        return QTTS.get(st.text, DuaPlay.voice(st.t));
      });
    },
    start: function start(x, fromK) {
      if (!x) return;
      if (Quran.playing || Quran.paused) {
        Quran._dismiss = true;
        Quran.stop();
      }
      DuaPlay.x = x;
      DuaPlay.steps = DuaPlay.build(x);
      var i = 0;
      if (fromK) while (i < DuaPlay.steps.length && DuaPlay.steps[i].k < fromK) i++;
      DuaPlay.idx = i;
      DuaPlay.on = true;
      DuaPlay.paused = false;
      if (!DuaPlay.au) {
        var a = DuaPlay.au = new Audio();
        a.preload = 'auto';
        a.addEventListener('ended', function () {
          if (DuaPlay.on) DuaPlay.skip(1, true);
        });
        a.addEventListener('timeupdate', function () {
          var f = $('#du-fill'),
            n = DuaPlay.steps.length || 1;
          if (f && a.duration) f.style.width = ((DuaPlay.idx + a.currentTime / a.duration) / n * 100).toFixed(1) + '%';
        });
      }
      DuaPlay.play();
    },
    play: function play() {
      var st = DuaPlay.steps[DuaPlay.idx];
      if (!st) {
        DuaPlay.stop();
        toast('Du\'an är slut');
        return;
      }
      var tok = ++DuaPlay.tok;
      DuaPlay.paint();
      if (!QTTS.key() || DuaPlay.local) {
        DuaPlay.speakLocal(st, tok);
        return;
      }
      DuaPlay.src(st).then(function (u) {
        if (tok !== DuaPlay.tok) return;
        var a = DuaPlay.au;
        a.src = u;
        a.playbackRate = 1;
        if (!DuaPlay.paused) {
          var pr = a.play();
          if (pr && pr.catch) pr.catch(function () {});
        }
        DuaPlay.sync();
        var nx = DuaPlay.steps[DuaPlay.idx + 1],
          nx2 = DuaPlay.steps[DuaPlay.idx + 2];
        if (nx) DuaPlay.src(nx).then(function () {
          if (nx2) DuaPlay.src(nx2).catch(function () {});
        }).catch(function () {});
      }).catch(function (e) {
        if (tok !== DuaPlay.tok) return;
        if (/KVOT/.test(e && e.message)) {
          DuaPlay.local = true;
          toast('Månadens gratisdel är slut – telefonens röst läser i stället');
          DuaPlay.speakLocal(st, tok);
          return;
        }
        toast('Kunde inte läsa upp stycket – hoppar vidare');
        setTimeout(function () {
          if (tok === DuaPlay.tok) DuaPlay.skip(1, true);
        }, 900);
      });
    },
    speakLocal: function speakLocal(st, tok) {
      if (DuaPlay.paused) return;
      DuaPlay.sync();
      QTTS.speakLocal(st.text, Quran.cfg().voice | 0, function () {
        if (tok === DuaPlay.tok && DuaPlay.on && !DuaPlay.paused) DuaPlay.skip(1, true);
      }, st.t === 'ar' ? 'ar' : 'sv-SE');
    },
    skip: function skip(d, auto) {
      if (!DuaPlay.on) return;
      try {
        if (window.AndroidApp && window.AndroidApp.ttsStop) window.AndroidApp.ttsStop();else if (window.speechSynthesis) speechSynthesis.cancel();
      } catch (e) {}
      if (auto || d > 0) {
        if (!auto) {
          var k0 = (DuaPlay.steps[DuaPlay.idx] || {}).k;
          while (DuaPlay.idx < DuaPlay.steps.length && DuaPlay.steps[DuaPlay.idx].k === k0) DuaPlay.idx++;
        } else DuaPlay.idx++;
      } else {
        var k = (DuaPlay.steps[DuaPlay.idx] || {}).k,
          i = DuaPlay.idx;
        while (i > 0 && DuaPlay.steps[i - 1].k === k) i--;
        if (i > 0) {
          var pk = DuaPlay.steps[i - 1].k;
          i--;
          while (i > 0 && DuaPlay.steps[i - 1].k === pk) i--;
        }
        DuaPlay.idx = i;
      }
      DuaPlay.paused = false;
      DuaPlay.play();
    },
    toggle: function toggle() {
      if (!DuaPlay.on) return;
      var a = DuaPlay.au;
      DuaPlay.paused = !DuaPlay.paused;
      var loc = !QTTS.key() || DuaPlay.local;
      try {
        if (loc) {
          if (DuaPlay.paused) {
            if (window.AndroidApp && window.AndroidApp.ttsStop) window.AndroidApp.ttsStop();else speechSynthesis.cancel();
          } else DuaPlay.play();
        } else if (DuaPlay.paused) a.pause();else {
          var pr = a.play();
          if (pr && pr.catch) pr.catch(function () {});
        }
      } catch (e) {}
      DuaPlay.paint();
      DuaPlay.sync();
    },
    stop: function stop() {
      DuaPlay.tok++;
      var was = DuaPlay.on;
      DuaPlay.on = false;
      DuaPlay.paused = false;
      try {
        if (DuaPlay.au) DuaPlay.au.pause();
      } catch (e) {}
      try {
        if (window.AndroidApp && window.AndroidApp.ttsStop) window.AndroidApp.ttsStop();else if (window.speechSynthesis) speechSynthesis.cancel();
      } catch (e) {}
      DuaPlay.local = false;
      DuaPlay.lastK = -1;
      if (DuaFull.isOpen()) DuaFull.close();
      DuaPlay.paint();
      if (was) try {
        if (IS_APK && window.AndroidApp.state) window.AndroidApp.state(0, 0, 0);
      } catch (e) {}
    },
    sync: function sync() {
      if (!IS_APK || !window.AndroidApp || !window.AndroidApp.media) return;
      try {
        var st = DuaPlay.steps[DuaPlay.idx] || {},
          n = DuaPlay.build(DuaPlay.x).length;
        vidMeta.k = '';
        Quran._natT = '';
        if (window.AndroidApp.mediaInfo) window.AndroidApp.mediaInfo(DuaPlay.x.name, 'quran_art');
        window.AndroidApp.media(DuaPlay.x.name + ' – stycke ' + ((st.k | 0) + 1));
        window.AndroidApp.state(DuaPlay.paused ? 1 : 2, 0, 0);
      } catch (e) {}
    },
    paint: function paint(jump) {
      var x = DuaPlay.x,
        here = DuaPlay.on && x && Duas.cur === x && Quran.view === 'dua';
      var b = $('#du-play');
      if (b) b.textContent = DuaPlay.on && x === Duas.cur ? DuaPlay.paused ? '▶ Fortsätt' : '❚❚ Pausa' : '▶ Lyssna';
      var bar = $('#du-bar');
      if (bar) {
        bar.classList.toggle('hidden', !here);
        if (here) {
          var st = DuaPlay.steps[DuaPlay.idx] || {};
          $('#du-bt').textContent = x.name;
          $('#du-bs').textContent = (st.t === 'sv' ? 'Svenska' : 'Arabiska') + ' · stycke ' + ((st.k | 0) + 1) + ' · ' + Quran.baseVoice().label;
          $('#du-tog').textContent = DuaPlay.paused ? '▶' : '❚❚';
        }
      }
      DuaFull.paint();
      var cur = document.querySelectorAll('#main .du-p.du-cur');
      for (var i = 0; i < cur.length; i++) cur[i].classList.remove('du-cur');
      if (!here) return;
      var k = (DuaPlay.steps[DuaPlay.idx] || {}).k,
        el = $('#main .du-p[data-k="' + k + '"]');
      Figure.paint(k);
      if (el) {
        el.classList.add('du-cur');
        if (k !== DuaPlay.lastK || jump) {
          DuaPlay.lastK = k;
          try {
            el.scrollIntoView({
              behavior: 'smooth',
              block: 'center'
            });
          } catch (e) {
            el.scrollIntoView();
          }
        }
      }
    }
  };
  /* ---------- Lär dig be: bön (shia, ja'fari) och wudu ----------
     Varje steg: ställning för figuren (pose), rubrik, arabisk text (kan vara tom) och svensk text.
     Visas och läses upp med samma spelare som du'a. Svensk text skriven med AI-hjälp. */
  var FATIHA = 'بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيمِ، اَلْحَمْدُ لِلّٰهِ رَبِّ الْعَالَمِينَ، الرَّحْمٰنِ الرَّحِيمِ، مَالِكِ يَوْمِ الدِّينِ، إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ، اِهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ، صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ.';
  var IKHLAS = 'بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيمِ، قُلْ هُوَ اللهُ أَحَدٌ، اَللهُ الصَّمَدُ، لَمْ يَلِدْ وَلَمْ يُولَدْ، وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ.';
  var GUIDES = [{
    id: 'salah',
    guide: 1,
    name: 'Så ber man',
    when: 'Steg för steg',
    sub: 'Morgonbönen (fajr), två raka\'at – shia (ja\'fari)',
    intro: 'Så här ber man de två raka\'aten i morgonbönen. Övriga böner: dhuhr 4, asr 4, maghrib 3 och isha 4 raka\'at. I böner med 3 eller 4 raka\'at läser man tashahhud efter andra rak\'an, och i tredje och fjärde rak\'an läser man al-Fatiha eller tre gånger: Subhanallahi walhamdulillahi wa la ilaha illallahu wallahu akbar. Fajr, maghrib och isha läses högt i de två första raka\'aten (för män), dhuhr och asr tyst. Tryck ▶ Lyssna så visar figuren varje ställning medan texten läses.',
    steps: [['stand', 'Avsikt (niyya)', '', 'Stå vänd mot qibla. Bestäm i ditt hjärta: jag ber morgonbönen, två raka\'at, för att närma mig Gud. Avsikten behöver inte sägas högt.'], ['takbir', 'Takbirat al-ihram', 'اَللهُ أَكْبَرُ', 'Lyft händerna till öronen och säg: Gud är störst. Nu har bönen börjat. Låt sedan händerna vila längs sidorna.'], ['stand', 'Al-Fatiha', FATIHA, 'I Guds, den Nåderikes, den Barmhärtiges namn. Lov och pris tillhör Gud, världarnas Herre, den Nåderike, den Barmhärtige, Härskaren på Domens dag. Dig dyrkar vi och Dig ber vi om hjälp. Led oss på den raka vägen, deras väg som Du har skänkt Din nåd, inte deras som vredgat Dig och inte deras som gått vilse.'], ['stand', 'En sura till (al-Ikhlas)', IKHLAS, 'I Guds, den Nåderikes, den Barmhärtiges namn. Säg: Han är Gud, Den Ende, Gud, den Evige. Han har inte avlat och inte blivit avlad, och ingen är Hans like.'], ['ruku', 'Ruku\'', 'سُبْحَانَ رَبِّيَ الْعَظِيمِ وَبِحَمْدِهِ', 'Böj dig fram med händerna på knäna och ryggen rak, och säg: Ära vare min Herre, den Väldige, och lov vare Honom.'], ['stand', 'Res dig upp', 'سَمِعَ اللهُ لِمَنْ حَمِدَهُ', 'Res dig upp och stå stilla en stund. Man kan säga: Gud hör den som prisar Honom.'], ['sujud', 'Första sujud', 'سُبْحَانَ رَبِّيَ الْأَعْلَى وَبِحَمْدِهِ', 'Gå ner i sujud. Pannan vilar på en turba – naturlig jord, sten eller trä – och sju delar rör marken: pannan, båda handflatorna, båda knäna och båda stortårna. Säg: Ära vare min Herre, den Högste, och lov vare Honom.'], ['sit', 'Sitt mellan sujud', 'أَسْتَغْفِرُ اللهَ رَبِّي وَأَتُوبُ إِلَيْهِ', 'Sätt dig upp och sitt stilla en stund. Man kan säga: Jag ber Gud, min Herre, om förlåtelse och vänder mig till Honom.'], ['sujud', 'Andra sujud', 'سُبْحَانَ رَبِّيَ الْأَعْلَى وَبِحَمْدِهِ', 'Gå ner i den andra sujud och säg samma sak igen.'], ['stand', 'Andra rak\'an', 'بِحَوْلِ اللهِ وَقُوَّتِهِ أَقُومُ وَأَقْعُدُ', 'Res dig till den andra rak\'an. Medan du reser dig kan du säga: Med Guds kraft och styrka står jag upp och sätter mig. Läs sedan al-Fatiha och en sura till, precis som i första rak\'an.'], ['qunut', 'Qunut', 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', 'Lyft händerna framför ansiktet med handflatorna uppåt och be. Till exempel: Vår Herre, ge oss det goda i denna värld och det goda i nästa, och skydda oss från eldens straff.'], ['ruku', 'Ruku\'', 'سُبْحَانَ رَبِّيَ الْعَظِيمِ وَبِحَمْدِهِ', 'Ruku\' som i första rak\'an, och res dig sedan upp igen.'], ['sujud', 'Två sujud', 'سُبْحَانَ رَبِّيَ الْأَعْلَى وَبِحَمْدِهِ', 'Två sujud med en kort stund sittande emellan, precis som i första rak\'an.'], ['sit', 'Tashahhud', 'أَشْهَدُ أَنْ لَا إِلٰهَ إِلَّا اللهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ، اَللّٰهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ', 'Sitt kvar och läs: Jag vittnar att det inte finns någon gud utom Gud, Den Ende, utan medgud, och jag vittnar att Muhammad är Hans tjänare och sändebud. O Gud, välsigna Muhammad och Muhammads familj.'], ['sit', 'Salam', 'اَلسَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ، اَلسَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللهِ الصَّالِحِينَ، اَلسَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ', 'Avsluta bönen: Frid vare med dig, o Profet, och Guds barmhärtighet och välsignelser. Frid vare med oss och med Guds rättfärdiga tjänare. Frid vare med er, och Guds barmhärtighet och välsignelser.'], ['sittakbir', 'Efter bönen', 'اَللهُ أَكْبَرُ، اَللهُ أَكْبَرُ، اَللهُ أَكْبَرُ', 'Lyft händerna och säg Gud är störst tre gånger. Läs gärna Tasbih al-Zahra: 34 gånger Allahu akbar, 33 gånger Alhamdulillah och 33 gånger Subhanallah.']]
  }, {
    id: 'wudu',
    guide: 1,
    name: 'Wudu – tvagning',
    when: 'Före bönen',
    sub: 'Steg för steg – shia (ja\'fari)',
    intro: 'Wudu görs före bönen. Vattnet ska vara rent, och man tvättar uppifrån och ner. Fötterna och huvudet tvättas inte utan stryks (masah) med den fukt som finns kvar i händerna. Tryck ▶ Lyssna så visar figuren varje steg.',
    steps: [['w-hands', 'Avsikt (niyya)', '', 'Bestäm i hjärtat att du gör wudu för att närma dig Gud. Det är rekommenderat att först tvätta händerna och skölja munnen och näsan tre gånger.'], ['w-face', 'Ansiktet', 'اَللّٰهُمَّ بَيِّضْ وَجْهِي يَوْمَ تَسْوَدُّ فِيهِ الْوُجُوهُ', 'Tvätta ansiktet uppifrån och ner: från hårfästet till hakan, och i bredd det som ryms mellan tummen och långfingret. Man kan be: O Gud, låt mitt ansikte lysa den dag då ansiktena mörknar.'], ['w-rarm', 'Höger arm', 'اَللّٰهُمَّ أَعْطِنِي كِتَابِي بِيَمِينِي', 'Tvätta höger arm från armbågen ner till fingertopparna. Börja vid armbågen och låt vattnet gå nedåt. Man kan be: O Gud, ge mig min bok i min högra hand.'], ['w-larm', 'Vänster arm', 'اَللّٰهُمَّ لَا تُعْطِنِي كِتَابِي بِشِمَالِي', 'Tvätta vänster arm på samma sätt, från armbågen ner till fingertopparna. Man kan be: O Gud, ge mig inte min bok i min vänstra hand.'], ['w-head', 'Stryk över huvudet', 'اَللّٰهُمَّ غَشِّنِي بِرَحْمَتِكَ وَبَرَكَاتِكَ', 'Stryk med fukten som finns kvar i höger hand över den främre fjärdedelen av huvudet. Ta inget nytt vatten. Man kan be: O Gud, omslut mig med Din barmhärtighet och Dina välsignelser.'], ['w-rfoot', 'Höger fot', 'اَللّٰهُمَّ ثَبِّتْ قَدَمَيَّ عَلَى الصِّرَاطِ', 'Stryk med höger hand, med fukten som finns kvar, över höger fot från tårna upp till fotleden. Man kan be: O Gud, låt mina fötter stå fast på bron.'], ['w-lfoot', 'Vänster fot', '', 'Stryk med vänster hand över vänster fot på samma sätt. Nu är wudu klar och du kan be.']]
  }];
  GUIDES.forEach(function (g) {
    g.ar = g.steps.map(function (s) {
      return s[2];
    }).join('|');
    g.sv = g.steps.map(function (s) {
      return s[3];
    }).join('|');
  });
  /* Figuren: enkel, ansiktslös och vänd mot qibla (höger). Varje ställning är en uppsättning linjer. */
  var POSES = {
    stand: 'M100 56V126M100 126L86 205M100 126L114 205M100 66L80 126M100 66L120 126',
    takbir: 'M100 56V126M100 126L89 205M100 126L111 205M100 66L80 80L84 40M100 66L120 80L116 40',
    qunut: 'M100 56V126M100 126L89 205M100 126L111 205M100 68L122 88L134 58M100 68L114 94L128 66',
    ruku: 'M96 124L158 118M96 124L94 205M96 124L101 205M150 120L104 160M144 121L100 162',
    sujud: 'M86 150L142 182M86 150L98 196L62 200M86 150L104 196L68 202M136 178L146 200M130 175L140 200',
    sit: 'M88 168L93 98M88 168L132 196L72 202M88 168L126 198L66 204M93 108L124 182M93 108L118 186',
    sittakbir: 'M88 168L93 98M88 168L132 196L72 202M88 168L126 198L66 204M93 108L78 120L82 84M93 108L108 120L104 84'
  };
  var POSE_HEAD = {
    stand: [100, 40],
    takbir: [100, 40],
    qunut: [100, 40],
    ruku: [174, 116],
    sujud: [156, 192],
    sit: [95, 82],
    sittakbir: [95, 82]
  };
  var WUDU_SPOT = {
    'w-hands': [120, 126, 'Händerna'],
    'w-face': [100, 40, 'Ansiktet'],
    'w-rarm': [112, 98, 'Höger arm'],
    'w-larm': [88, 98, 'Vänster arm'],
    'w-head': [100, 28, 'Huvudet'],
    'w-rfoot': [112, 200, 'Höger fot'],
    'w-lfoot': [88, 200, 'Vänster fot']
  };
  var Figure = {
    svg: function svg(pose) {
      var w = WUDU_SPOT[pose],
        p = w ? 'stand' : POSES[pose] ? pose : 'stand',
        hd = POSE_HEAD[p];
      return '<svg viewBox="0 0 220 220" class="fig-svg"><line x1="20" y1="208" x2="200" y2="208" class="fig-ground"/>' + (p === 'sujud' ? '<rect x="146" y="200" width="22" height="7" rx="3" class="fig-turba"/>' : '') + '<path d="' + POSES[p] + '" class="fig-body"/><circle cx="' + hd[0] + '" cy="' + hd[1] + '" r="14" class="fig-head"/>' + (w ? '<circle cx="' + w[0] + '" cy="' + w[1] + '" r="20" class="fig-spot"/>' : '') + '</svg>';
    },
    label: function label(x, k) {
      var s = x.steps[k] || [];
      return s[1] || '';
    },
    paint: function paint(k) {
      var el = $('#fig'),
        x = Duas.cur;
      if (!el || !x || !x.guide) return;
      if (k == null || !x.steps[k]) k = 0;
      if (Figure.k === k && el.innerHTML) return;
      Figure.k = k;
      var pose = x.steps[k][0];
      el.innerHTML = '<div class="fig-in">' + Figure.svg(pose) + '</div><div class="fig-cap"><small>Steg ' + (k + 1) + ' av ' + x.steps.length + '</small><b>' + esc(Figure.label(x, k)) + '</b></div>';
    }
  };
  /* Helskärmsspelare för du'a (som Koranens): omslag, stycket som läses, förlopp och knappar. */
  var DuaFull = {
    el: null,
    open: function open() {
      if (!DuaPlay.on) return;
      if (!DuaFull.el) {
        var d = document.createElement('div');
        d.id = 'duf';
        d.className = 'duf';
        document.body.appendChild(d);
        DuaFull.el = d;
        d.addEventListener('click', function (e) {
          var t = e.target.closest('[data-act]');
          if (t) {
            e.stopPropagation();
            Quran.act(t.getAttribute('data-act'), 0, t);
          }
        });
      }
      DuaFull.el.classList.add('on');
      DuaFull.lastK = -1;
      DuaFull.paint();
      focusEl($('#duf .duf-play'));
    },
    close: function close() {
      if (DuaFull.el) DuaFull.el.classList.remove('on');
      focusEl($('#du-bar .qr-bar-t') || $('#main .focusable'));
    },
    isOpen: function isOpen() {
      return !!(DuaFull.el && DuaFull.el.classList.contains('on'));
    },
    paint: function paint() {
      if (!DuaFull.isOpen()) return;
      if (!DuaPlay.on) {
        DuaFull.close();
        return;
      }
      var x = DuaPlay.x,
        st = DuaPlay.steps[DuaPlay.idx] || {},
        k = st.k | 0,
        dv = Duas.view();
      var A = x.long ? window.DUAS_LONG[x.id] || [] : x.ar.split('|');
      var V = x.long ? (window.DUAS_LONG_SV || {})[x.id] || [] : (x.sv || '').split('|');
      var n = 0,
        pos = 0;
      A.forEach(function (a, i) {
        if (a && a.charAt(0) !== '*' || !a && V[i]) {
          n++;
          if (i <= k) pos = n;
        }
      });
      var hu = ((x.id || '').length * 53 + 20) % 360;
      DuaFull.el.style.background = 'linear-gradient(180deg,hsl(' + hu + ',38%,28%) 0%,hsl(' + hu + ',30%,13%) 45%,#0a0d18 100%)';
      if (DuaFull.lastK !== k || DuaFull.lastV !== dv) {
        DuaFull.lastK = k;
        DuaFull.lastV = dv;
        DuaFull.el.innerHTML = '<div class="duf-top"><div class="duf-x focusable" tabindex="-1" data-act="q-duafclose">⌄</div><div class="duf-tt"><small>Spelas från du\'a</small><b>' + esc(x.name) + '</b></div></div>' + (x.guide ? '<div class="duf-art duf-fig" style="' + Quran.grad(hu) + '">' + Figure.svg(x.steps[k][0]) + '<i>' + esc(x.steps[k][1]) + '</i></div>' : '<div class="duf-art" style="' + Quran.grad(hu) + '"><span>✦</span><i>' + esc(x.name) + '</i></div>') + '<div class="duf-txt" id="duf-txt">' + (dv !== 'trsv' && A[k] ? '<div class="duf-ar" dir="rtl">' + esc(A[k]) + '</div>' : '') + (dv !== 'ar' || !A[k] ? (A[k] ? '<div class="duf-tr">' + esc(arToSv(A[k])) + '</div>' : '') + (V[k] ? '<div class="duf-sv">' + esc(V[k]) + '</div>' : '') : '') + '</div>' + '<div class="duf-prog"><div class="duf-line"><i id="duf-fill" style="width:' + (pos / (n || 1) * 100).toFixed(1) + '%"></i></div><div class="duf-pt"><span>Stycke ' + pos + '</span><span>av ' + n + '</span></div></div>' + '<div class="duf-ctrl" data-group="dufctrl"><div class="duf-b focusable" tabindex="-1" data-act="q-duaprev">⏮</div><div class="duf-b duf-play focusable" tabindex="-1" data-act="q-duatog" id="duf-tog"></div><div class="duf-b focusable" tabindex="-1" data-act="q-duanext">⏭</div><div class="duf-b duf-s focusable" tabindex="-1" data-act="q-duastop">■</div></div>' + '<div class="duf-views">' + ['all', 'ar', 'trsv'].map(function (v) {
          return '<div class="du-vp focusable' + (dv === v ? ' on' : '') + '" tabindex="-1" data-act="q-duaview" data-v="' + v + '">' + {
            all: 'Allt',
            ar: 'Bara arabiska',
            trsv: 'Uttal + svenska'
          }[v] + '</div>';
        }).join('') + '</div>';
      }
      var tg = $('#duf-tog');
      if (tg) tg.textContent = DuaPlay.paused ? '▶' : '❚❚';
      var t = $('#duf-txt');
      if (t) {
        var ar = t.querySelector('.duf-ar'),
          sv = t.querySelector('.duf-sv'),
          tr = t.querySelector('.duf-tr');
        if (ar) ar.classList.toggle('dim', st.t === 'sv');
        if (sv) sv.classList.toggle('dim', st.t === 'ar');
        if (tr) tr.classList.toggle('dim', st.t === 'sv');
      }
    }
  };
  var Duas = {
    view: function view() {
      var v = Quran.cfg().dview;
      return v === 'ar' || v === 'trsv' ? v : 'all';
    },
    cur: null,
    cnt: 0,
    step: 0,
    today: function today() {
      var d = new Date(),
        wd = d.getDay(),
        h = d.getHours(),
        ev = h >= 15;
      // Kvällen före räknas till nästa dag (torsdag kväll = natten till fredag)
      if (wd === 4 && ev) return 'kumayl';
      if (wd === 2 && ev) return 'tawassul';
      if (wd === 5 && h < 15) return 'nudba';
      try {
        if (/^1\b|Muharram|Muḥarram/.test(new Intl.DateTimeFormat('en-u-ca-islamic', {
          month: 'long'
        }).format(d))) return 'ashura';
      } catch (e) {}
      return h < 12 ? 'ahd' : 'faraj';
    },
    get: function get(id) {
      return DUAS.concat(GUIDES).filter(function (x) {
        return x.id === id;
      })[0];
    },
    list: function list() {
      Quran.view = 'duas';
      var t = Duas.get(Duas.today());
      var h = '<div class="qr sy" id="qr-scroll"><div class="qr-rhead"><div class="btn focusable" tabindex="-1" data-act="q-back">‹ Koranen</div><div><h1>Du\'a och ziyarat</h1><p>Arabiska, uttal och svensk översättning</p></div></div>' + (t ? '<div class="qr-resume du-today focusable" tabindex="-1" data-act="q-dua" data-id="' + t.id + '"><div class="qr-resume-i">✦</div><div><b>Idag: ' + esc(t.name) + '</b><span>' + esc(t.when + ' · ' + t.sub) + '</span></div></div>' : '') + '<div class="qr-grid" data-group="qlist">' + DUAS.map(function (x) {
        return '<div class="qr-s focusable" tabindex="-1" data-act="q-dua" data-id="' + x.id + '"><div class="qr-num">' + (x.long ? '☾' : x.tasbih ? '◎' : '✦') + '</div><div class="qr-nm"><b>' + esc(x.name) + '</b><small>' + esc(x.when + ' · ' + x.sub) + '</small></div></div>';
      }).join('') + '</div><div class="qr-src">Svensk översättning och uttal är skrivna med AI-hjälp – kontrollera gärna mot Mafatih al-Jinan. Långa du\'a visas med arabisk originaltext ur Mafatih al-Jinan.</div></div>';
      main.innerHTML = h;
      focusEl($('#main .du-today') || $('#main .qr-s'));
    },
    open: function open(id) {
      var x = Duas.get(id);
      if (!x) return;
      if (x.long && !window.DUAS_LONG) {
        toast('Laddar…');
        QData.ensure().then(function () {
          Duas.open(id);
        }).catch(function () {
          toast('Kunde inte ladda du\'a');
        });
        return;
      }
      Duas.cur = x;
      Duas.cnt = 0;
      Duas.step = 0;
      Quran.view = 'dua';
      var dv = Duas.view();
      var h = '<div class="qr sy du du-v-' + dv + '" id="qr-scroll"><div class="qr-rhead"><div class="btn focusable" tabindex="-1" data-act="' + (x.guide ? 'q-back' : 'q-duas') + '">‹ ' + (x.guide ? 'Koranen' : 'Du\'a') + '</div><div><h1>' + esc(x.name) + '</h1><p>' + esc(x.when + ' · ' + x.sub) + '</p></div></div>';
      if (x.guide) {
        Figure.k = -1;
        h += '<div class="du-intro">' + esc(x.intro || '') + '</div><div id="fig" class="fig"></div>' + DuaPlay.btns() + x.steps.map(function (st, k) {
          return '<div class="du-p du-step focusable" tabindex="-1" data-act="q-duafrom" data-k="' + k + '"><div class="du-stt"><i>' + (k + 1) + '</i>' + esc(st[1]) + '</div>' + (st[2] ? '<div class="du-ar" dir="rtl">' + esc(st[2]) + '</div><div class="du-tr">' + esc(arToSv(st[2])) + '</div>' : '') + '<div class="du-sv">' + esc(st[3]) + '</div></div>';
        }).join('');
      } else if (x.long) {
        var SV = (window.DUAS_LONG_SV || {})[x.id] || [];
        h += '<div class="du-intro">' + esc(x.intro || '') + '</div>' + DuaPlay.btns() + (window.DUAS_LONG[x.id] || []).map(function (a, k) {
          return a.charAt(0) === '*' ? '<div class="du-note" dir="rtl">' + esc(a.slice(1)) + '</div>' : '<div class="du-p du-long focusable" tabindex="-1" data-act="q-duafrom" data-k="' + k + '"><div class="du-ar" dir="rtl">' + esc(a) + '</div><div class="du-tr">' + esc(arToSv(a)) + '</div>' + (SV[k] ? '<div class="du-sv">' + esc(SV[k]) + '</div>' : '') + '</div>';
        }).join('');
      } else if (x.tasbih) {
        h += '<div class="du-tas focusable" tabindex="-1" data-act="q-tas" id="du-tas"></div><div class="qr-btns"><div class="btn focusable" tabindex="-1" data-act="q-tasreset">Börja om</div></div>';
      } else {
        var A = x.ar.split('|'),
          V = x.sv.split('|');
        h += DuaPlay.btns() + A.map(function (a, i) {
          return '<div class="du-p focusable" tabindex="-1" data-act="q-duafrom" data-k="' + i + '"><div class="du-ar" dir="rtl">' + esc(a) + '</div><div class="du-tr">' + esc(arToSv(a)) + '</div><div class="du-sv">' + esc(V[i] || '') + '</div></div>';
        }).join('');
        if (x.count) h += '<div class="du-tas focusable" tabindex="-1" data-act="q-cnt" id="du-cnt"></div>';
      }
      h += '<div class="qr-src">' + (x.long ? 'Arabisk originaltext ur Mafatih al-Jinan (Shaykh Abbas Qummi). Svensk översättning skriven med AI-hjälp – kontrollera gärna.' : 'Svensk översättning och uttal: skrivna med AI-hjälp. Kontrollera gärna mot Mafatih al-Jinan.') + '</div></div>';
      main.innerHTML = h + DuaPlay.barHtml();
      Duas.paint();
      Figure.paint(0);
      DuaPlay.paint(true);
      focusEl($('#du-play') || $('#main .du-tas') || $('#main .du-p') || $('#main .focusable'));
    },
    paint: function paint() {
      var x = Duas.cur,
        e;
      if (!x) return;
      if (x.tasbih && (e = $('#du-tas'))) {
        var st = x.tasbih[Math.min(Duas.step, x.tasbih.length - 1)],
          done = Duas.step >= x.tasbih.length;
        e.innerHTML = done ? '<div class="du-big">✓</div><div class="du-tr">Klart – 100 lovprisningar</div>' : '<div class="du-ar du-big" dir="rtl">' + esc(st[0]) + '</div><div class="du-tr">' + esc(st[1] + ' – ' + st[2]) + '</div><div class="du-n">' + Duas.cnt + ' / ' + st[3] + '</div><div class="du-hint">Tryck för att räkna</div>';
      }
      if (x.count && (e = $('#du-cnt'))) e.innerHTML = '<div class="du-n">' + Duas.cnt + ' / ' + x.count + '</div><div class="du-hint">Tryck för att räkna</div>';
    },
    tap: function tap() {
      var x = Duas.cur;
      if (!x) return;
      try {
        if (navigator.vibrate) navigator.vibrate(15);
      } catch (e) {}
      if (x.tasbih) {
        if (Duas.step >= x.tasbih.length) return;
        Duas.cnt++;
        if (Duas.cnt >= x.tasbih[Duas.step][3]) {
          Duas.step++;
          Duas.cnt = 0;
          try {
            if (navigator.vibrate) navigator.vibrate([60, 60, 60]);
          } catch (e) {}
        }
      } else if (x.count) {
        Duas.cnt = Duas.cnt >= x.count ? 1 : Duas.cnt + 1;
      }
      Duas.paint();
    }
  };
  /* ---------- Lugnt läge (TV/helskärm) ----------
     Stor arabisk vers i mitten, svensk översättning under, mörk lugn bakgrund som långsamt skiftar.
     OK = paus, vänster/höger = föregående/nästa, Tillbaka = stäng. */
  var QCalm = {
    on: false,
    open: function open() {
      if (!Quran.cur) {
        toast('Starta en sura först');
        return;
      }
      var e = $('#qcalm');
      if (!e) {
        e = document.createElement('div');
        e.id = 'qcalm';
        document.body.appendChild(e);
        e.addEventListener('click', function (ev) {
          if (ev.target.closest('[data-x]')) QCalm.close();else Quran.toggle();
          QCalm.paint();
        });
      }
      QCalm.on = true;
      e.classList.add('on');
      QCalm.paint();
    },
    close: function close() {
      QCalm.on = false;
      var e = $('#qcalm');
      if (e) e.classList.remove('on');
    },
    paint: function paint() {
      if (!QCalm.on) return;
      var e = $('#qcalm'),
        s = Quran.cur,
        st = Quran.steps[Quran.si] || {};
      if (!e || !s) return;
      var i = st.i != null ? st.i : 0,
        m = Quran.meta(s.n);
      var lab = st.t === 'taf' ? 'Tafsir' : st.t === 'pt' ? 'Förklaring' : st.t === 'bism' ? 'Bismillah' : 'Vers ' + (i + 1) + ' av ' + s.ar.length;
      var ar = st.t === 'bism' ? 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ' : s.ar[i] || '';
      var sv = st.t === 'bism' ? 'I Guds, den Nåderikes, den Barmhärtiges namn' : s.sv[i] || '';
      e.innerHTML = '<div class="qc-top"><span>' + esc(s.n + '. ' + m.en) + ' · ' + esc(lab) + '</span><span class="qc-x" data-x="1">✕</span></div>' + '<div class="qc-mid"><div class="qc-ar" dir="rtl">' + esc(ar) + '</div>' + (Quran.cfg().mode !== 'q' || true ? '<div class="qc-sv">' + esc(sv) + '</div>' : '') + '</div>' + '<div class="qc-bot">' + (Quran.paused ? '❚❚ Pausad – tryck OK för att fortsätta' : esc(Quran.recName())) + '</div>';
      var a = e.querySelector('.qc-ar'),
        n = ar.length;
      if (a) a.style.fontSize = (n > 600 ? 34 : n > 350 ? 44 : n > 180 ? 56 : 70) + 'px';
    }
  };
  var Quran = {
    list: null,
    view: 'list',
    sura: null,
    // {n, ar:[], sv:[], au:[]}
    cache: {},
    playing: false,
    paused: false,
    steps: [],
    si: 0,
    gen: 0,
    audio: null,
    cfg: function cfg() {
      var c = lsGet('iptv_quran', null) || {};
      return {
        mode: c.mode || 'qt',
        rec: c.rec || 'ar.parhizgar',
        voice: c.voice == null ? 0 : +c.voice,
        next: c.next !== false,
        speed: +c.speed || 1,
        bal: c.bal == null ? 0.6 : +c.bal,
        vname: c.vname || '',
        dview: c.dview || 'all',
        repeat: c.repeat === 'sura' || c.repeat === 'one' ? c.repeat : 'off'
      };
    },
    queue: lsGet('iptv_qqueue', []) || [],
    saveQueue: function saveQueue() {
      lsSet('iptv_qqueue', Quran.queue);
    },
    enqueue: function enqueue(n) {
      n = +n;
      if (!n) return;
      Quran.queue.push(n);
      Quran.saveQueue();
      var m = Quran.meta(n) || {};
      toast('Lade till ' + (m.en || 'sura ' + n) + ' i kön (' + Quran.queue.length + ')');
      Quran.refreshBar();
    },
    setCfg: function setCfg(k, v) {
      var c = Quran.cfg();
      c[k] = v;
      lsSet('iptv_quran', c);
      if (k === 'rec') setTimeout(QPack.start, 500);
    },
    el: function el() {
      if (!Quran.audio) {
        var a = document.createElement('audio');
        a.id = 'qaudio';
        a.preload = 'auto';
        document.body.appendChild(a);
        a.addEventListener('ended', function () {
          if (a.getAttribute('data-gen') === 'sample') {
            if (Quran._afterSample) Quran._afterSample();
            return;
          }
          if (Quran.playing && a.getAttribute('data-gen') == Quran.gen) Quran.advance();
        });
        a.addEventListener('timeupdate', function () {
          Quran.progress();
        });
        a.addEventListener('error', function () {
          if (!Quran.playing || !a.getAttribute('src') || a.getAttribute('data-gen') != Quran.gen) return;
          toast('Kunde inte spela ljudet – hoppar vidare');
          setTimeout(function () {
            if (Quran.playing) Quran.advance();
          }, 800);
        });
        Quran.audio = a;
      }
      return Quran.audio;
    },
    loadList: function loadList() {
      if (Quran.list) return Promise.resolve(Quran.list);
      if (window.QURAN_TEXT) {
        Quran.list = window.QURAN_TEXT.s.map(function (x, i) {
          return {
            n: i + 1,
            ar: x[0],
            en: x[1],
            tr: x[2],
            v: x[3],
            mk: !!x[4]
          };
        });
        return Promise.resolve(Quran.list);
      }
      var c = lsGet('iptv_qlist', null);
      if (c && c.length === 114) {
        Quran.list = c;
        return Promise.resolve(c);
      }
      return httpReq('GET', QAPI + 'surah', {}, '').then(function (t) {
        var d = JSON.parse(t).data || [];
        Quran.list = d.map(function (s) {
          return {
            n: s.number,
            ar: s.name,
            en: s.englishName,
            tr: s.englishNameTranslation,
            v: s.numberOfAyahs,
            mk: s.revelationType === 'Meccan'
          };
        });
        lsSet('iptv_qlist', Quran.list);
        return Quran.list;
      });
    },
    loadSura: function loadSura(n, rec) {
      var k = n + '|' + rec;
      if (Quran.cache[k]) return Promise.resolve(Quran.cache[k]);
      if (!window.QURAN_TEXT) return QData.ensure().then(function () {
        return Quran.loadSura(n, rec);
      });
      var T = window.QURAN_TEXT,
        off = QData.offset(n);
      QPack.status();
      var s0 = {
        n: n,
        rec: rec,
        ar: T.a[n - 1].slice(),
        sv: T.v[n - 1].slice(),
        au: []
      };
      for (var g = 0; g < s0.ar.length; g++) s0.au.push(QPack.src(rec, off + g + 1));
      Quran.cache[k] = s0;
      return Promise.resolve(s0);
      return httpReq('GET', QAPI + 'surah/' + n + '/editions/quran-uthmani,sv.bernstrom,' + rec, {}, '').then(function (t) {
        var d = JSON.parse(t).data;
        var s = {
          n: n,
          rec: rec,
          ar: [],
          sv: [],
          au: []
        };
        d[0].ayahs.forEach(function (a, i) {
          var tx = a.text;
          // Bismillah står först i vers 1 (utom sura 1 och 9) – visas som rubrik i stället.
          if (i === 0 && n !== 1 && n !== 9 && /^بِسْمِ/.test(tx)) tx = tx.split(' ').slice(4).join(' ');
          s.ar.push(tx);
        });
        d[1].ayahs.forEach(function (a) {
          s.sv.push(a.text);
        });
        d[2].ayahs.forEach(function (a) {
          s.au.push(a.audio || (a.audioSecondary || [])[0] || '');
        });
        var keys = Object.keys(Quran.cache);
        if (keys.length > 3) delete Quran.cache[keys[0]];
        Quran.cache[k] = s;
        return s;
      });
    },
    meta: function meta(n) {
      return (Quran.list || [])[n - 1] || {
        n: n,
        en: 'Sura ' + n,
        ar: '',
        tr: '',
        v: 0
      };
    },
    // Tafsiren delas i korta stycken (en mening/punkt i taget) så att uppläsningen startar snabbt och
    // inga för långa texter skickas till rösttjänsten.
    tafsirParts: function tafsirParts(n) {
      var t = window.QURAN_TAFSIR && window.QURAN_TAFSIR[n];
      if (!t) return [];
      var m = Quran.meta(n),
        raw = ['Tafsir för sura ' + n + ', ' + m.en + '. ' + t.t, t.b].concat(t.p, ['Al-Mizan lyfter fram: ' + t.m]),
        out = [];
      raw.forEach(function (x) {
        x = String(x || '').trim();
        if (!x) return;
        while (x.length > 450) {
          var cut = x.lastIndexOf('. ', 450);
          if (cut < 120) cut = x.lastIndexOf(', ', 450);
          if (cut < 120) cut = 450;
          out.push(x.slice(0, cut + 1).trim());
          x = x.slice(cut + 1).trim();
        }
        if (x) out.push(x);
      });
      return out;
    },
    passages: function passages(n) {
      return window.QURAN_PASSAGES && window.QURAN_PASSAGES[n] || [];
    },
    // Ord med bara VERSALER (t.ex. "I GUDS, DEN NÅDERIKES") bokstaveras av rösten: gör dem till vanliga ord.
    speakable: function speakable(t) {
      t = String(t || '').split(' ').map(function (w) {
        var letters = w.replace(/[^A-Za-zÅÄÖÉÜåäöéü]/g, '');
        if (letters.length < 2 || letters !== letters.toUpperCase()) return w;
        var l = w.toLowerCase();
        if (/^(gud|herr|allah|koran|muhammad|abraham|mose|jesus|maria|noa)/.test(l.replace(/^[^a-zåäöéü]+/, ''))) l = l.replace(/[a-zåäöéü]/, function (c) {
          return c.toUpperCase();
        });
        return l;
      }).join(' ');
      return t.replace(/^([^A-Za-zÅÄÖÉÜåäöéü]*)([a-zåäöéü])/, function (m, p, c) {
        return p + c.toUpperCase();
      });
    },
    honor: function honor(t) {
      // Honorifika förkortningar ska läsas ut, inte bokstaveras: (s) -> frid vare med honom osv.
      return String(t || '').replace(/\(\s*s\s*\)/gi, ' frid vare med honom och hans familj ').replace(/\(\s*(as|a|ra|r|af)\s*\)/gi, ' frid vare med honom ').replace(/\s{2,}/g, ' ');
    },
    stepText: function stepText(st, s) {
      if (st.t === 'taf') return Quran.honor(Quran.tafsirParts(s.n)[st.k] || '');
      if (st.t === 'pt') {
        var p = Quran.passages(s.n)[st.k];
        return p ? Quran.honor((p[0] === p[1] ? 'Förklaring av vers ' + p[0] + '. ' : 'Förklaring av verserna ' + p[0] + ' till ' + p[1] + '. ') + p[2]) : '';
      }
      if (st.j != null && st.j > st.i) {
        var parts = [];
        for (var q = st.i; q <= st.j; q++) if (s.sv[q]) parts.push(Quran.speakable(s.sv[q]));
        return Quran.honor(parts.join(' '));
      }
      return Quran.honor(Quran.speakable(s.sv[st.i] || ''));
    },
    tafsirText: function tafsirText(n) {
      var t = window.QURAN_TAFSIR && window.QURAN_TAFSIR[n];
      if (!t) return '';
      return t.t + ' ' + t.b + ' ' + t.p.join(' ') + ' ' + t.m;
    },
    /* ---------- Vyer ---------- */
    render: function render() {
      if (Quran.view === 'read' && Quran.sura) return Quran.renderRead();
      stateScreen('Öppnar Koranen…', '', true);
      QData.ensure().then(Quran.loadList).then(function () {
        if (S.section !== 'quran') return;
        Quran.renderList();
      }).catch(function () {
        if (S.section === 'quran') stateScreen('Kunde inte öppna Koranen', 'Starta om appen och försök igen.');
      });
    },
    chipsHtml: function chipsHtml() {
      var c = Quran.cfg(),
        sum = Quran.modeName() + ' · ' + Quran.recName() + (c.mode !== 'q' ? ' · Röst: ' + Quran.voice().label : '') + ((c.speed || 1) !== 1 ? ' · ' + Quran.speedLabel(c.speed) : '');
      return '<div class="qr-chips" data-group="qchips"><div class="qr-setbtn focusable" tabindex="-1" data-act="q-menu"><i>⚙</i><div><b>Uppspelning</b><span>' + esc(sum) + '</span></div><em>›</em></div></div>';
    },
    barHtml: function barHtml() {
      if (!Quran.playing && !Quran.paused) return '';
      var st = Quran.steps[Quran.si] || {},
        m = Quran.meta(Quran.curN);
      var what = st.t === 'taf' ? 'Tafsir' : st.t === 'pt' ? 'Förklaring' : st.t === 'sv' ? 'Vers ' + (st.i + 1) + (st.j > st.i ? '–' + (st.j + 1) : '') + ' – svenska' : st.t === 'bism' ? 'Bismillah' : 'Vers ' + (st.i + 1);
      return '<div class="qr-bar q2-mini" data-group="qbar"><div class="qr-barline"><i id="qr-barfill"></i></div>' + Quran.art(m.n, 'xs') + '<div class="qr-bar-t focusable" tabindex="-1" data-act="q-full"><b>' + esc(m.en) + '</b><span>' + esc(what) + ' · ' + esc(Quran.recName()) + '</span></div>' + '<div class="q2-mb q2-hide-p focusable" tabindex="-1" data-act="q-prev">⏮</div>' + '<div class="q2-mb q2-mp focusable" tabindex="-1" data-act="q-toggle">' + (Quran.paused ? '▶' : '❚❚') + '</div>' + '<div class="q2-mb focusable" tabindex="-1" data-act="q-nextv">⏭</div>' + '<div class="q2-mb q2-x focusable" tabindex="-1" data-act="q-stop">✕</div>' + (!IS_PHONE && (Quran.view !== 'read' || !Quran.sura || Quran.sura.n !== Quran.curN) ? '<div class="btn focusable" tabindex="-1" data-act="q-goto">Visa text</div>' : '') + '</div>';
    },
    homeCard: function homeCard() {
      var q = lsGet('iptv_qlast', null);
      if (!q || !q.n || Date.now() - (q.t || 0) > 30 * 86400000 || Quran.playing) return '';
      var nm = q.nm || (window.QURAN_TEXT ? window.QURAN_TEXT.s[q.n - 1][1] : Quran.list && Quran.list[q.n - 1] ? Quran.list[q.n - 1].en : 'Sura ' + q.n);
      return '<div class="qr-resume qhome focusable" tabindex="-1" data-act="hqresume"><div class="qr-resume-i">▶</div><div><b>Fortsätt lyssna på Koranen</b><span>' + esc(q.n + '. ' + nm) + ' · vers ' + (q.i + 1) + '</span></div></div>';
    },
    resumeHtml: function resumeHtml() {
      var q = lsGet('iptv_qlast', null);
      if (!q || !q.n || !Quran.list || !Quran.list[q.n - 1]) return '';
      var m = Quran.list[q.n - 1];
      return '<div class="qr-resume focusable" tabindex="-1" data-act="q-resume"><div class="qr-resume-i">▶</div><div><b>Fortsätt lyssna</b><span>' + esc(m.n + '. ' + m.en) + ' · vers ' + (q.i + 1) + ' av ' + m.v + '</span></div></div>';
    },
    resume: function resume() {
      var q = lsGet('iptv_qlast', null);
      if (!q) return;
      Quran.loadSura(q.n, Quran.cfg().rec).then(function (s) {
        Quran.sura = s;
        Quran.view = 'read';
        if (S.section === 'quran') Quran.renderRead();
        Quran.start(s, q.i || 0);
      });
    },
    // Svenska betydelser av surornas namn (visas i listan i stället för engelska).
    SV_NAMES: ["Öppningen", "Kon", "Imrans familj", "Kvinnorna", "Det dukade bordet", "Boskapen", "Höjderna", "Krigsbytet", "Ångern", "Jona", "Hud", "Josef", "Åskan", "Abraham", "Klippbygden", "Bina", "Nattresan", "Grottan", "Maria", "Ta-Ha", "Profeterna", "Vallfärden", "De troende", "Ljuset", "Urskiljningen", "Poeterna", "Myrorna", "Berättelsen", "Spindeln", "Romarna", "Luqman", "Prostrationen", "Förbundsstyrkorna", "Saba", "Skaparen", "Ya-Sin", "De som ställer sig i led", "Sad", "Skarorna", "Den som förlåter", "Utförligt förklarade", "Rådslaget", "Guldsmycket", "Röken", "Den knäböjande", "Sanddynerna", "Muhammad", "Segern", "Rummen", "Qaf", "Vindarna som sprider", "Berget", "Stjärnan", "Månen", "Den Nåderike", "Händelsen", "Järnet", "Tvisten", "Samlingen", "Hon som prövas", "Leden", "Fredagen", "Hycklarna", "Förlusten", "Skilsmässan", "Förbudet", "Herraväldet", "Pennan", "Det oundvikliga", "Uppstigningen", "Noa", "Djinnerna", "Den inhöljde", "Den insvepte", "Uppståndelsen", "Människan", "De utsända", "Budskapet", "De som drar ut", "Han rynkade pannan", "Hoprullandet", "Rämnandet", "Bedragarna", "Klyvningen", "Stjärnbilderna", "Nattbesökaren", "Den Högste", "Det överväldigande", "Gryningen", "Staden", "Solen", "Natten", "Förmiddagen", "Öppnandet", "Fikonträdet", "Blodklumpen", "Qadr-natten", "Det klara beviset", "Jordbävningen", "Stridshästarna", "Den dånande", "Kappandet", "Tiden", "Baktalaren", "Elefanten", "Quraysh", "Småtjänsterna", "Överflödet", "Förnekarna", "Hjälpen", "Palmfibern", "Uppriktigheten", "Daggryningen", "Människorna"],
    svName: function svName(n) {
      return Quran.SV_NAMES[n - 1] || '';
    },
    renderList: function renderList() {
      Quran.view = 'list';
      var L = Quran.list || [];
      var quick = [1, 36, 55, 56, 67, 18].filter(function (n) {
        return L[n - 1];
      });
      var h = '<div class="qr qr2 qsimple sy" id="qr-scroll">' + '<div class="q2-top"><h1>Koranen</h1>' + '<div class="q2-gear q2-gear1 focusable" tabindex="-1" data-act="q-menu" title="Inställningar"><b>⚙</b></div></div>' + Quran.heroHtml() + (C.koranApp ? '' : '<div class="q2-go2" data-group="qgo">' + '<div class="q2-go focusable" tabindex="-1" data-act="q-duas"><span>🤲</span><b>Du\'a och ziyarat</b></div>' + '<div class="q2-go focusable" tabindex="-1" data-act="q-salah"><span>' + Figure.svg('sujud') + '</span><b>Lär dig be</b></div></div>') + '<div class="q2-h">Snabbval</div><div class="q2-quick" data-group="qquick">' + quick.map(function (n) {
        var m = L[n - 1];
        return '<div class="q2-q focusable" tabindex="-1" data-act="q-sura" data-i="' + (n - 1) + '">' + Quran.art(n, 'sm') + '<b>' + esc(m.en) + '</b></div>';
      }).join('') + '</div>' + QPack.line() + '<div class="q2-h">Alla suror</div><div class="q2-list" data-group="qlist">' + L.map(function (m, k) {
        var on = Quran.curN === m.n && (Quran.playing || Quran.paused);
        return '<div class="q2-s focusable' + (on ? ' qplay' : '') + '" tabindex="-1" data-act="q-sura" data-i="' + k + '">' + '<div class="q2-num">' + m.n + '</div>' + '<div class="q2-st"><b>' + esc(m.en) + '</b><small>' + esc(Quran.svName(m.n)) + ' · ' + m.v + ' verser</small></div>' + '<div class="q2-ar">' + esc(m.ar.replace(/^سُورَةُ\s*/, '')) + '</div>' + '<div class="q2-enq focusable" tabindex="-1" data-act="q-enq" data-n="' + m.n + '" title="Lägg i kö">＋</div></div>';
      }).join('') + '</div><div class="q2-pad"></div></div>' + '<div id="qr-barwrap">' + Quran.barHtml() + '</div>';
      main.innerHTML = h;
    },
    grad: function grad(n) {
      var a = (n * 47 + 150) % 360,
        b = (a + 40) % 360;
      return 'background:linear-gradient(135deg,hsl(' + a + ',42%,34%),hsl(' + b + ',48%,14%))';
    },
    /* Omslag för en sura: färg efter nummer, arabiskt namn och nummer (som ett albumomslag). */
    art: function art(n, size) {
      var m = Quran.meta(n) || {};
      return '<div class="q2-art q2-' + (size || 'md') + '" style="' + Quran.grad(n) + '"><span dir="rtl">' + esc(String(m.ar || '').replace(/^سُورَةُ\s*/, '')) + '</span><i>' + n + '</i></div>';
    },
    heroHtml: function heroHtml() {
      var q = lsGet('iptv_qlast', null),
        L = Quran.list || [];
      if (!q || !q.n || !L[q.n - 1]) {
        var m1 = L[0];
        return m1 ? '<div class="q2-hero focusable" tabindex="-1" data-act="q-sura" data-i="0">' + Quran.art(1, 'lg') + '<div class="q2-ht"><small>Börja här</small><b>' + esc(m1.en) + '</b><span>' + esc(Quran.svName(1)) + ' · ' + m1.v + ' verser</span></div><div class="q2-play">▶</div></div>' : '';
      }
      var m = L[q.n - 1],
        pct = Math.round(Math.min(1, ((q.i || 0) + 1) / (m.v || 1)) * 100);
      return '<div class="q2-hero focusable" tabindex="-1" data-act="q-resume">' + Quran.art(q.n, 'lg') + '<div class="q2-ht"><small>Fortsätt lyssna</small><b>' + esc(m.en) + '</b><span>Vers ' + ((q.i || 0) + 1) + ' av ' + m.v + ' · ' + esc(Quran.recName()) + '</span>' + '<div class="q2-hbar"><i style="width:' + pct + '%"></i></div></div><div class="q2-play">▶</div></div>';
    },
    open: function open(n, startAyah) {
      var c = Quran.cfg();
      Quran.view = 'read';
      stateScreen('Hämtar sura ' + n + '…', '', true);
      return Quran.loadSura(n, c.rec).then(function (s) {
        Quran.sura = s;
        if (S.section !== 'quran') return s;
        Quran.renderRead();
        var first = startAyah != null ? $('#qv-' + startAyah) : $('#main [data-act="q-play"]');
        if (first) focusEl(first);
        return s;
      }).catch(function () {
        Quran.view = 'list';
        if (S.section === 'quran') stateScreen('Kunde inte hämta suran', 'Kontrollera internetanslutningen och försök igen.');
      });
    },
    renderRead: function renderRead() {
      var s = Quran.sura,
        m = Quran.meta(s.n),
        t = window.QURAN_TAFSIR && window.QURAN_TAFSIR[s.n];
      var h = '<div class="qr sy" id="qr-scroll">' + '<div class="qr-rhead"><div class="btn focusable" tabindex="-1" data-act="q-back">‹ Alla suror</div>' + '<div><h1>' + esc(s.n + '. ' + m.en) + ' <span class="qr-ar">' + esc(m.ar) + '</span></h1>' + '<p>' + esc(m.tr) + ' · ' + m.v + ' verser · ' + (m.mk ? 'Mekka' : 'Medina') + '</p></div></div>' + Quran.chipsHtml() + '<div class="qr-btns" data-group="qbtns"><div class="btn primary focusable" tabindex="-1" data-act="q-play">▶ Spela suran</div>' + '<div class="btn focusable" tabindex="-1" data-act="q-calm">☾ Lugnt läge</div>' + (t ? '<div class="btn focusable" tabindex="-1" data-act="q-taf">Tafsir</div>' : '') + '</div>' + (t ? '<div class="qr-taf hidden" id="qr-taf"><h3>Tafsir – baserad på al-Mizan (Tabatabai)</h3>' + '<p><b>Tema.</b> ' + esc(t.t) + '</p><p><b>Bakgrund.</b> ' + esc(t.b) + '</p><ul>' + t.p.map(function (x) {
        return '<li>' + esc(x) + '</li>';
      }).join('') + '</ul><p><b>Al-Mizan.</b> ' + esc(t.m) + '</p><p class="qr-note">Svensk sammanfattning skriven med AI-hjälp utifrån al-Mizan. Kontrollera gärna mot originalet.</p></div>' : '') + (s.n !== 1 && s.n !== 9 ? '<div class="qr-bism">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>' : '') + '<div class="qr-verses" data-group="qverses">' + s.ar.map(function (a, i) {
        var on = Quran.curN === s.n && Quran.steps[Quran.si] && Quran.steps[Quran.si].i === i;
        var pe = '';
        Quran.passages(s.n).forEach(function (p, k) {
          if (p[1] - 1 === i) pe = '<div class="qr-pt" id="qpt-' + k + '"><div class="qr-pt-h">Förklaring · ' + (p[0] === p[1] ? 'vers ' + p[0] : 'verserna ' + p[0] + '–' + p[1]) + '</div><div class="qr-pt-t">' + esc(p[2]) + '</div></div>';
        });
        return '<div class="qr-v focusable' + (on ? ' qplay' : '') + '" tabindex="-1" id="qv-' + i + '" data-act="q-verse" data-i="' + i + '">' + '<div class="qr-vn">' + (i + 1) + '</div><div class="qr-vt"><div class="qr-va" dir="rtl">' + esc(a) + '</div><div class="qr-vs">' + esc(s.sv[i] || '') + '</div></div></div>' + pe;
      }).join('') + '</div><div class="qr-src">Text och ljud: alquran.cloud · Översättning: Knut Bernström, Koranens budskap</div></div>' + '<div id="qr-barwrap">' + Quran.barHtml() + '</div>';
      main.innerHTML = h;
    },
    refreshBar: function refreshBar() {
      Quran.updateFull();
      Quran.nativeSync();
      if (S.section !== 'quran') return;
      var w = $('#qr-barwrap');
      if (!w) return;
      var had = document.activeElement && w.contains(document.activeElement) ? document.activeElement.getAttribute('data-act') : null;
      w.innerHTML = Quran.barHtml();
      Quran.progress();
      if (had) {
        var e = w.querySelector('[data-act="' + had + '"]') || w.querySelector('.focusable');
        if (e) focusEl(e);else focusEl($('#main .focusable'));
      }
    },
    mark: function mark() {
      QCalm.paint();
      if (S.section !== 'quran') return;
      $$('#main .qr-v.qplay,#main .qr-pt.qplay').forEach(function (e) {
        e.classList.remove('qplay');
      });
      var st = Quran.steps[Quran.si];
      if (!st || Quran.view !== 'read' || !Quran.sura || Quran.sura.n !== Quran.curN || st.i == null) return;
      var v = st.t === 'pt' ? $('#qpt-' + st.k) : $('#qv-' + st.i);
      if (!v) return;
      v.classList.add('qplay');
      var sc = $('#qr-scroll');
      if (!sc) return;
      if (!sc._qw) {
        sc._qw = 1;
        ['touchstart', 'wheel'].forEach(function (ev) {
          sc.addEventListener(ev, function () {
            Quran.userScrollT = Date.now();
          }, {
            passive: true
          });
        });
      }
      if (Date.now() - (Quran.userScrollT || 0) < 10000) return; // läser själv: rör inte skärmen
      var r = v.getBoundingClientRect(),
        pr = sc.getBoundingClientRect(),
        bar = $('#qr-barwrap .qr-bar'),
        bottom = bar ? bar.getBoundingClientRect().top : pr.bottom;
      if (r.top >= pr.top + 40 && r.bottom <= bottom - 30) return; // syns redan helt
      var to = sc.scrollTop + r.top - pr.top - 160;
      try {
        sc.scrollTo({
          top: to,
          behavior: 'smooth'
        });
      } catch (e) {
        sc.scrollTop = to;
      }
    },
    /* ---------- Uppspelning ---------- */
    build: function build(s, from, withTaf) {
      var c = Quran.cfg(),
        steps = [];
      if (withTaf && c.mode === 'qtt' && from === 0) Quran.tafsirParts(s.n).forEach(function (x, k) {
        steps.push({
          t: 'taf',
          k: k
        });
      });
      if (from === 0 && s.n !== 1 && s.n !== 9 && s.au[0]) steps.push({
        t: 'bism'
      });
      if (c.mode === 'sv') {
        // Ljudbok: bara svenska, flera verser per uppläsning så att rösten får naturligt flyt
        var gi = from,
          glen = 0;
        for (var g = from; g < s.ar.length; g++) {
          var t0 = String(s.sv[g] || '');
          glen += t0.length;
          var last = g === s.ar.length - 1,
            endS = /[.!?»”"]\s*$/.test(t0);
          if (last || glen >= 650 || glen >= 280 && endS) {
            steps.push({
              t: 'sv',
              i: gi,
              j: g
            });
            gi = g + 1;
            glen = 0;
          }
        }
        return steps;
      }
      var P = c.mode === 'qp' ? Quran.passages(s.n) : null;
      for (var i = from; i < s.ar.length; i++) {
        steps.push({
          t: 'ar',
          i: i
        });
        if (c.mode !== 'q' && s.sv[i]) steps.push({
          t: 'sv',
          i: i
        });
        if (P) P.forEach(function (p, k) {
          if (p[1] - 1 === i) steps.push({
            t: 'pt',
            i: i,
            k: k
          });
        });
      }
      return steps;
    },
    start: function start(s, from) {
      try {
        if (Player.open) Player.stop();
      } catch (e) {}
      Quran.curN = s.n;
      Quran.cur = s;
      Quran.steps = Quran.build(s, from || 0, true);
      Quran.si = 0;
      Quran.playing = true;
      Quran.paused = false;
      Quran.warned = false;
      Quran.quota = false;
      QTTS.loadVoices().then(function () {
        Quran.refreshChips();
      });
      Quran.playStep();
      Quran.refreshBar();
    },
    voice: function voice() {
      return QTTS.human(Quran.baseVoice(), 'sv');
    },
    baseVoice: function baseVoice() {
      var c = Quran.cfg();
      if (c.vname && !QVOICE_RE.test(c.vname)) c.vname = ''; // bara de fyra valda rösterna används
      if (c.vname) {
        var alt = null,
          g = '';
        (QTTS.allList() || []).forEach(function (v) {
          if (v.n === c.vname) g = v.g;
        });
        if (QTTS.tier(c.vname) === 'hd') (QTTS.allList() || []).forEach(function (v) {
          if (!alt && /Wavenet/.test(v.n) && (!g || v.g === g)) alt = {
            label: QTTS.nice(v.n),
            name: v.n,
            rate: 1
          };
        });
        return {
          label: QTTS.nice(c.vname),
          name: c.vname,
          rate: 1,
          alt: alt
        };
      }
      var vs = QTTS.voices || QTTS.fallbackVoices();
      return vs[(c.voice | 0) % vs.length] || vs[0];
    },
    srcFor: function srcFor(st, s) {
      if (st.t === 'ar') return Promise.resolve(s.au[st.i]);
      if (st.t === 'bism') return Promise.resolve(QPack.src(s.rec, 1));
      var text = Quran.stepText(st, s);
      if (!QTTS.key()) return Promise.resolve(null);
      return QTTS.loadVoices().then(function () {
        return QTTS.get(text, Quran.voice());
      }).catch(function (e) {
        if (e && e.message === 'KVOT') {
          Quran.quota = true;
          return null;
        }
        throw e;
      });
    },
    playStep: function playStep() {
      var s = Quran.cur,
        st = Quran.steps[Quran.si],
        g = ++Quran.gen;
      if (!st) return Quran.finished();
      if (DuaPlay.on) DuaPlay.stop();
      if (st.i != null) lsSet('iptv_qlast', {
        n: s.n,
        i: st.i,
        t: Date.now(),
        nm: (Quran.meta(s.n) || {}).en
      });
      Quran.mark();
      Quran.refreshBar();
      var a = Quran.el();
      a.setAttribute('data-gen', g);
      Quran.srcFor(st, s).then(function (u) {
        if (g !== Quran.gen || !Quran.playing) return;
        if (!u) {
          // Ingen Google-nyckel: använd enhetens röst om den finns, annars hoppa över svenskan.
          if (QTTS.canLocal()) {
            var text = Quran.stepText(st, s);
            QTTS.speakLocal(text, Quran.cfg().voice, function () {
              if (g === Quran.gen && Quran.playing) Quran.advance();
            });
            return;
          }
          if (!Quran.warned) {
            Quran.warned = true;
            toast(Quran.quota ? 'Månadens gratiskvot för rösterna är nådd – svenskan läses upp igen nästa månad' : 'Svensk uppläsning kräver en Google-nyckel – se ⚙ Svenska röster', 6000);
          }
          Quran.advance();
          return;
        }
        a.src = u;
        Quran.applySpeed();
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
        Quran.prefetch();
      }).catch(function (e) {
        if (g !== Quran.gen) return;
        toast('Rösten kunde inte hämtas: ' + String(e && e.message || '').slice(0, 60), 4000);
        Quran.advance();
      });
    },
    prefetch: function prefetch() {
      if (!QTTS.key() || !QTTS.voices) return; // vänta tills rätt röster är kända
      for (var j = Quran.si + 1; j <= Quran.si + 3 && j < Quran.steps.length; j++) {
        var st = Quran.steps[j];
        if (st.t === 'sv' || st.t === 'taf') {
          var text = Quran.stepText(st, Quran.cur);
          if (!Quran.quota) QTTS.get(text, Quran.voice()).catch(function () {});
        }
      }
    },
    advance: function advance() {
      var c = Quran.cfg();
      if (c.repeat === 'one') {
        var cur = Quran.steps[Quran.si],
          nx = Quran.steps[Quran.si + 1],
          v = cur && cur.i;
        if (v != null && (!nx || nx.i != null && nx.i !== v)) {
          var j = Quran.si;
          while (j > 0 && Quran.steps[j - 1].i === v) j--;
          Quran.si = j;
          Quran.playStep();
          return;
        }
      }
      Quran.si++;
      Quran.playStep();
    },
    finished: function finished() {
      var c = Quran.cfg(),
        n = Quran.curN;
      if (Quran.sleepEnd) {
        Quran.sleepEnd = false;
        Quran.stop();
        toast('Sovtimern stoppade uppspelningen');
        return;
      }
      if (c.repeat === 'sura' || c.repeat === 'one') {
        Quran.start(Quran.cur, 0);
        return;
      }
      var playNum = function playNum(nn) {
        Quran.loadSura(nn, c.rec).then(function (s) {
          if (!Quran.playing) return;
          if (Quran.view === 'read' && S.section === 'quran') {
            Quran.sura = s;
            Quran.renderRead();
          }
          Quran.start(s, 0);
        }).catch(function () {
          Quran.stop();
        });
      };
      if (Quran.queue && Quran.queue.length) {
        var nq = Quran.queue.shift();
        Quran.saveQueue();
        playNum(nq);
        return;
      }
      if (c.next && n < 114) {
        playNum(n + 1);
        return;
      }
      Quran.stop();
    },
    toggle: function toggle() {
      var a = Quran.el();
      if (!Quran.playing && !Quran.paused) return;
      if (Quran.paused) {
        Quran.paused = false;
        Quran.playing = true;
        if (a.getAttribute('src') && !a.ended && a.getAttribute('data-gen') !== 'sample') {
          var p = a.play();
          if (p && p.catch) p.catch(function () {});
        } else Quran.playStep();
      } else {
        Quran.paused = true;
        Quran.playing = false;
        a.pause();
        try {
          QTTS.stopLocal();
        } catch (e) {}
      }
      Quran.refreshBar();
    },
    skip: function skip(d) {
      // Hoppa till nästa/föregående vers (inte bara mellan arabiska och svenska).
      var cur = Quran.steps[Quran.si] || {},
        ci = cur.i == null ? -1 : cur.i,
        target = ci + d,
        j;
      if (d < 0 && (cur.t === 'sv' || cur.t === 'pt')) target = ci;
      for (j = 0; j < Quran.steps.length; j++) if (Quran.steps[j].t === 'ar' && Quran.steps[j].i === target) break;
      if (j >= Quran.steps.length) {
        if (d > 0) {
          Quran.si = Quran.steps.length;
          Quran.playing = true;
          Quran.paused = false;
          Quran.playStep();
        }
        return;
      }
      Quran.si = j;
      Quran.playing = true;
      Quran.paused = false;
      Quran.playStep();
    },
    stop: function stop() {
      QCalm.close();
      if (Quran.fullOpen) Quran.closeFull();
      Quran.playing = false;
      Quran.paused = false;
      Quran.gen++;
      if (Quran.audio) {
        Quran.audio.pause();
        Quran.audio.removeAttribute('src');
        try {
          Quran.audio.load();
        } catch (e) {}
      }
      try {
        QTTS.stopLocal();
      } catch (e) {}
      Quran.mark();
      var f = document.activeElement && $('#qr-barwrap') && $('#qr-barwrap').contains(document.activeElement);
      Quran.refreshBar();
      if (f) focusEl($('#main [data-act="q-play"]') || $('#main .qr-s') || $('#main .focusable'));
    },
    refreshChips: function refreshChips() {
      if (S.section !== 'quran') return;
      var old = $('#main .qr-chips');
      if (!old) return;
      var fa = document.activeElement && old.contains(document.activeElement) ? document.activeElement.getAttribute('data-act') : null;
      var d = document.createElement('div');
      d.innerHTML = Quran.chipsHtml();
      old.parentNode.replaceChild(d.firstChild, old);
      if (fa) {
        var e = $('#main .qr-chips [data-act="' + fa + '"]');
        if (e) focusEl(e);
      }
    },
    settings: function settings() {
      var k = QTTS.key();
      main.innerHTML = '<div class="qr sy"><div class="qr-rhead"><div class="btn focusable" tabindex="-1" data-act="q-back">‹ Tillbaka</div><div><h1>Svenska röster</h1>' + '<p>Översättningen och tafsiren läses upp med Googles naturliga svenska röster. Klistra in din API-nyckel för Google Cloud Text-to-Speech.</p></div></div>' + '<div class="qr-set" data-group="qset"><input class="focusable" id="qkey" type="text" placeholder="Google API-nyckel (börjar med AIza…)" value="' + esc(k) + '">' + '<div class="btn primary focusable" tabindex="-1" data-act="q-savekey">Spara</div><div class="btn focusable" tabindex="-1" data-act="q-test">Testa rösterna</div></div>' + '<div id="qp-box">' + QPROV.html() + '</div>' + '<div class="qr-help"><h3>Så skaffar du nyckeln (en gång)</h3><ol>' + '<li>Gå till console.cloud.google.com och logga in med ditt Google-konto.</li>' + '<li>Skapa ett projekt, sök upp <b>Cloud Text-to-Speech API</b> och tryck <b>Aktivera</b> (kräver att ett betalkort läggs in, men det finns en gratisnivå varje månad).</li>' + '<li>Gå till <b>API:er och tjänster → Inloggningsuppgifter → Skapa → API-nyckel</b>.</li>' + '<li>Begränsa gärna nyckeln till Cloud Text-to-Speech API och klistra in den här.</li></ol>' + '<p>Rösterna som används: ' + esc((QTTS.voices || QTTS.fallbackVoices()).map(function (v) {
        return v.label + ' (' + v.name + (v.alt ? ', reserv ' + v.alt.name : '') + ')';
      }).join(', ')) + '</p>' + function () {
        var u = QTTS.usage(),
          f = function f(n) {
            return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          };
        return '<h3>Gratisspärr</h3><p>Den här enheten denna månad: HD-röster ' + f(u.hd || 0) + ' av ' + f(QTTS.CAPS.hd) + ' tecken, reservröster ' + f(u.wn || 0) + ' av ' + f(QTTS.CAPS.wn) + ' tecken. När gränsen nås byter appen till reservrösten och därefter till telefonens egen röst eller bara text, så att Googles gratiskvot inte överskrids. Verser som redan lästs upp sparas i enheten och räknas inte igen.</p>';
      }() + '</div></div>';
      Quran.view = 'set';
      focusEl($('#qkey'));
    },
    act: function act(a, i, el) {
      if (Quran.fullAct(a, el)) return;
      var c = Quran.cfg();
      if (a === 'q-resume') {
        Quran.resume();
        return;
      }
      if (a === 'q-calm') {
        if (!Quran.playing && !Quran.paused && Quran.sura) Quran.start(Quran.sura, 0);
        QCalm.open();
        return;
      }
      if (a === 'q-duas') {
        Duas.list();
        return;
      }
      if (a === 'q-dua') {
        Duas.open(el && el.getAttribute('data-id'));
        return;
      }
      if (a === 'q-duaplay') {
        if (DuaPlay.on && DuaPlay.x === Duas.cur) DuaPlay.toggle();else DuaPlay.start(Duas.cur, 0);
        return;
      }
      if (a === 'q-duafrom') {
        Figure.paint(+el.getAttribute('data-k'));
        if (DuaPlay.on && DuaPlay.x === Duas.cur || IS_PHONE) DuaPlay.start(Duas.cur, +el.getAttribute('data-k'));
        return;
      }
      if (a === 'q-duatog') {
        DuaPlay.toggle();
        return;
      }
      if (a === 'q-duaview') {
        Quran.setCfg('dview', el.getAttribute('data-v'));
        var wasOn = DuaPlay.on && DuaPlay.x === Duas.cur,
          k0 = wasOn ? (DuaPlay.steps[DuaPlay.idx] || {}).k : 0;
        var sy = ($('#qr-scroll') || {}).scrollTop || 0;
        Duas.open(Duas.cur.id);
        try {
          $('#qr-scroll').scrollTop = sy;
        } catch (e) {}
        if (wasOn) DuaPlay.start(Duas.cur, k0);
        return;
      }
      if (a === 'q-duafull') {
        DuaFull.open();
        return;
      }
      if (a === 'q-duafclose') {
        DuaFull.close();
        return;
      }
      if (a === 'q-duanext') {
        DuaPlay.skip(1);
        return;
      }
      if (a === 'q-duaprev') {
        DuaPlay.skip(-1);
        return;
      }
      if (a === 'q-duastop') {
        DuaPlay.stop();
        return;
      }
      if (a === 'q-tas' || a === 'q-cnt') {
        Duas.tap();
        return;
      }
      if (a === 'q-tasreset') {
        Duas.cnt = 0;
        Duas.step = 0;
        Duas.paint();
        return;
      }
      if (a === 'q-sura') {
        var s0 = Quran.list[i];
        if (s0) Quran.open(s0.n);
      } else if (a === 'q-back') {
        if (Quran.view === 'set' && Quran.sura) {
          Quran.view = 'read';
          Quran.renderRead();
          focusEl($('#main [data-act="q-play"]'));
        } else {
          Quran.view = 'list';
          var n = Quran.sura ? Quran.sura.n : 1;
          Quran.render();
          setTimeout(function () {
            focusEl($('#main .qr-s[data-i="' + (n - 1) + '"]') || $('#main .qr-s'));
          }, 50);
        }
      } else if (a === 'q-play') Quran.start(Quran.sura, 0);else if (a === 'q-verse') Quran.start(Quran.sura, i);else if (a === 'q-taf') {
        var tb = $('#qr-taf');
        if (tb) tb.classList.toggle('hidden');
      } else if (a === 'q-mode') {
        var mi = 0;
        QMODES.forEach(function (m, j) {
          if (m.id === c.mode) mi = j;
        });
        Quran.setCfg('mode', QMODES[(mi + 1) % QMODES.length].id);
        Quran.refreshChips();
        Quran.rebuild();
      } else if (a === 'q-rec') {
        var ri = 0;
        QRECITERS.forEach(function (r, j) {
          if (r.id === c.rec) ri = j;
        });
        Quran.setCfg('rec', QRECITERS[(ri + 1) % QRECITERS.length].id);
        Quran.refreshChips();
        if (Quran.sura) Quran.loadSura(Quran.sura.n, Quran.cfg().rec).then(function (s) {
          Quran.sura = s;
        });
        if (Quran.playing && Quran.cur) {
          var st = Quran.steps[Quran.si] || {};
          Quran.loadSura(Quran.cur.n, Quran.cfg().rec).then(function (s) {
            Quran.start(s, st.i || 0);
          });
        }
      } else if (a === 'q-voice') {
        Quran.setCfg('voice', (c.voice + 1) % (QTTS.voices || QTTS.fallbackVoices()).length);
        Quran.refreshChips();
        var vv = Quran.voice();
        toast('Röst: ' + vv.label);
      } else if (a === 'q-next') {
        Quran.setCfg('next', !c.next);
        Quran.refreshChips();
      } else if (a === 'q-salah') {
        KoranNav.salah();
      } else if (a === 'q-prov') {
        QPROV.play(el.getAttribute('data-id'));
      } else if (a === 'q-gemkey') {
        lsSet('iptv_gem_key', String(($('#qgemkey') || {}).value || '').trim());
        toast(lsGet('iptv_gem_key', '') ? 'Gemini-nyckeln sparad – tryck ▶' : 'Nyckeln borttagen');
      } else if (a === 'q-provpick') {
        QPROV.pick(el.getAttribute('data-id'));
      } else if (a === 'q-set') {
        if (overlay.classList.contains('qsheet') || Quran.fullOpen) closeOverlay();
        if (S.section !== 'quran') showSection('quran', false);
        Quran.settings();
      } else if (a === 'q-savekey') {
        lsSet('iptv_gtts_key', String($('#qkey').value || '').trim());
        QTTS.voices = null;
        try {
          localStorage.removeItem('iptv_qvoices2');
        } catch (e) {}
        QTTS.loadVoices().then(function (vs) {
          toast(QTTS.key() ? 'Sparat – ' + vs.length + ' svenska röster klara' : 'Nyckeln borttagen');
          Quran.settings();
        });
      } else if (a === 'q-test') {
        lsSet('iptv_gtts_key', String($('#qkey').value || '').trim());
        if (!QTTS.key()) {
          toast('Klistra in nyckeln först');
          return;
        }
        QTTS.voices = null;
        try {
          localStorage.removeItem('iptv_qvoices2');
        } catch (e) {}
        QTTS.loadVoices().then(function (vs) {
          var k2 = 0,
            au = Quran.el();
          var next = function next() {
            var v = vs[k2++];
            if (!v) return;
            toast('Röst: ' + v.label, 3000);
            QTTS.get('I Guds, den Nåderikes, den Barmhärtiges namn. Detta är rösten ' + v.label.toLowerCase() + '.', v).then(function (u) {
              au.onended = function () {
                au.onended = null;
                next();
              };
              au.src = u;
              au.play();
            }).catch(function (e) {
              toast('Fel: ' + String(e && e.message || '').slice(0, 80), 6000);
            });
          };
          Quran.stop();
          next();
        });
      } else if (a === 'q-toggle') Quran.toggle();else if (a === 'q-prev') Quran.skip(-1);else if (a === 'q-nextv') Quran.skip(1);else if (a === 'q-stop') Quran.stop();else if (a === 'q-goto') {
        if (Quran.cur) {
          Quran.sura = Quran.cur;
          Quran.view = 'read';
          Quran.renderRead();
          var st2 = Quran.steps[Quran.si];
          focusEl(st2 && st2.i != null && $('#qv-' + st2.i) || $('#main [data-act="q-play"]'));
          Quran.mark();
        }
      }
    },
    // Läget ändrat under uppspelning: bygg om kön från aktuell vers.
    rebuild: function rebuild() {
      if (!(Quran.playing || Quran.paused) || !Quran.cur) return;
      var st = Quran.steps[Quran.si] || {},
        from = st.i || 0;
      Quran.steps = Quran.build(Quran.cur, from, false);
      Quran.si = 0;
    },
    back: function back() {
      if (Quran.view === 'dua') {
        Duas.list();
        return true;
      }
      if (Quran.view === 'duas') {
        Quran.act('q-back');
        return true;
      }
      if (Quran.view === 'read' || Quran.view === 'set') {
        Quran.act('q-back');
        return true;
      }
      return false;
    }
  };
  /* ---------- Spelaren i helskärm (som Spotify) ----------
     Öppnas när man trycker på minispelaren. Visar surabild, versen som spelas, förlopp och val för
     röst, recitatör, läge, hastighet och sovtimer. Ritas i #overlay så att fjärrkontrollen fungerar. */
  var QVOICE_DESC = ['Man – lugn och djup', 'Man – mjuk', 'Kvinna – klar', 'Kvinna – varm', 'Man – berättande'];
  var QSPEEDS = [0.75, 0.9, 1, 1.1, 1.25];
  var QSLEEP = [[0, 'Av'], [15, '15 minuter'], [30, '30 minuter'], [45, '45 minuter'], [60, '1 timme'], [90, '1,5 timme'], [120, '2 timmar'], [180, '3 timmar'], [-1, 'När suran är slut']];
  Quran.fullOpen = false;
  Quran.sleepAt = 0;
  Quran.sleepEnd = false;
  Quran.speedLabel = function (s) {
    return String(s).replace('.', ',') + '×';
  };
  Quran.recName = function () {
    var c = Quran.cfg();
    return (QRECITERS.filter(function (x) {
      return x.id === c.rec;
    })[0] || QRECITERS[0]).name;
  };
  Quran.modeName = function () {
    var c = Quran.cfg();
    return (QMODES.filter(function (x) {
      return x.id === c.mode;
    })[0] || QMODES[1]).name;
  };
  Quran.sleepLabel = function () {
    if (Quran.sleepEnd) return 'Surans slut';
    if (!Quran.sleepAt) return 'Av';
    var m = Math.max(1, Math.round((Quran.sleepAt - Date.now()) / 60000));
    return m + ' min';
  };
  Quran.fullOpts = function () {
    var c = Quran.cfg(),
      v = Quran.voice();
    var pill = function pill(act, label, val) {
      return '<div class="qf-pill focusable" tabindex="-1" data-act="' + act + '"><small>' + label + '</small><b>' + esc(val) + '</b></div>';
    };
    return (c.mode !== 'q' ? pill('q-fsheet-voice', 'Röst', v.label) : '') + pill('q-fsheet-rec', 'Recitatör', Quran.recName()) + pill('q-fsheet-queue', 'Kö', Quran.queue.length ? Quran.queue.length + ' i kö' : 'Tom') + pill('q-fsheet-sleep', 'Sovtimer', Quran.sleepLabel()) + pill('q-menu', 'Mer', '⚙ Alla val');
  };
  Quran.openFull = function () {
    if (!Quran.cur) return;
    Quran.fullOpen = true;
    overlay.classList.add('qfull');
    openOverlay('<div class="qf">' + '<div class="qf-top"><div class="qf-x focusable" tabindex="-1" data-act="q-fclose">⌄</div>' + '<div class="qf-from"><small>Spelas från Koranen</small><b id="qf-mode">' + esc(Quran.modeName()) + '</b></div><div class="qf-x qf-ghost"></div></div>' + '<div class="qf-body"><div class="qf-art" id="qf-art"></div>' + '<div class="qf-info"><div class="qf-title" id="qf-title"></div><div class="qf-sub" id="qf-sub"></div>' + '<div class="qf-verse" id="qf-verse"></div>' + '<div class="qf-prog"><div class="qf-bar"><i id="qf-fill"></i></div><div class="qf-times"><span id="qf-pos"></span><span id="qf-tot"></span></div></div>' + '<div class="qf-ctrl" data-group="qfctrl">' + '<div class="qf-b focusable" tabindex="-1" data-act="q-prev">⏮</div>' + '<div class="qf-b qf-play focusable" tabindex="-1" data-act="q-toggle" id="qf-toggle"></div>' + '<div class="qf-b focusable" tabindex="-1" data-act="q-nextv">⏭</div>' + '<div class="qf-b qf-small focusable" tabindex="-1" data-act="q-repeat" id="qf-rep" title="Upprepa"></div>' + '<div class="qf-b qf-small focusable" tabindex="-1" data-act="q-stop">■</div></div>' + '<div class="qf-opts sx" data-group="qfopts" id="qf-opts"></div>' + '</div></div>' + '<div class="qf-sheet hidden" id="qf-sheet"></div></div>');
    Quran.updateFull(true);
    focusEl($('#qf-toggle'));
  };
  Quran.closeFull = function () {
    if (!Quran.fullOpen) return;
    Quran.fullOpen = false;
    closeOverlay();
    if (S.section === 'quran') focusEl($('#qr-barwrap [data-act="q-full"]') || $('#main .focusable'));
  };
  Quran.updateFull = function (all) {
    if (!Quran.fullOpen || !$('#qf-title')) return;
    var s = Quran.cur,
      m = Quran.meta(Quran.curN),
      st = Quran.steps[Quran.si] || {};
    if (!s) return;
    var n = s.ar.length,
      i = st.i == null ? st.t === 'taf' || st.t === 'bism' ? -1 : 0 : st.i;
    if (all || Quran._fullN !== Quran.curN) {
      Quran._fullN = Quran.curN;
      try {
        var hu = (m.n * 47 + 150) % 360;
        $('.qf').style.background = 'linear-gradient(180deg,hsl(' + hu + ',38%,30%) 0%,hsl(' + hu + ',30%,14%) 45%,#0a0d18 100%)';
        $('#qf-art').setAttribute('style', Quran.grad(m.n));
      } catch (e) {}
      $('#qf-art').innerHTML = '<div class="qf-art-in"><div class="qf-art-ar">' + esc(m.ar.replace(/^سُورَةُ\s*/, '')) + '</div><div class="qf-art-n">' + m.n + '</div><div class="qf-art-m">' + (m.mk ? 'Mekka' : 'Medina') + ' · ' + m.v + ' verser</div></div>';
      $('#qf-title').textContent = m.en;
    }
    $('#qf-sub').textContent = Quran.recName() + (Quran.cfg().mode !== 'q' ? ' · Röst: ' + Quran.voice().label : '');
    $('#qf-mode').textContent = Quran.modeName();
    var vh;
    if (st.t === 'taf') {
      vh = '<div class="qf-tag">Tafsir – al-Mizan</div><div class="qf-vs qf-long">' + esc(Quran.stepText(st, s)) + '</div>';
    } else if (st.t === 'pt') {
      var pp = Quran.passages(s.n)[st.k] || [0, 0, ''];
      vh = '<div class="qf-tag">Förklaring · ' + (pp[0] === pp[1] ? 'vers ' + pp[0] : 'verserna ' + pp[0] + '–' + pp[1]) + '</div><div class="qf-vs qf-long">' + esc(pp[2]) + '</div>';
    } else if (st.t === 'bism') vh = '<div class="qf-va" dir="rtl">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div><div class="qf-vs">I Guds, den Nåderikes, den Barmhärtiges namn</div>';else if (st.j > st.i) vh = '<div class="qf-tag">Svenska · vers ' + (i + 1) + '–' + (st.j + 1) + '</div><div class="qf-vs">' + esc(s.sv.slice(i, st.j + 1).join(' ')) + '</div>';else vh = '<div class="qf-tag">' + (st.t === 'sv' ? 'Svenska · vers ' : 'Vers ') + (i + 1) + '</div><div class="qf-va" dir="rtl">' + esc(s.ar[i] || '') + '</div><div class="qf-vs">' + esc(s.sv[i] || '') + '</div>';
    var key = st.t + ':' + i + ':' + Quran.curN;
    if (all || Quran._fullKey !== key) {
      Quran._fullKey = key;
      $('#qf-verse').innerHTML = vh;
    }
    $('#qf-pos').textContent = i < 0 ? st.t === 'taf' ? 'Tafsir' : 'Bismillah' : 'Vers ' + (i + 1);
    $('#qf-tot').textContent = 'av ' + n;
    $('#qf-toggle').textContent = Quran.paused || !Quran.playing ? '▶' : '❚❚';
    var rp = $('#qf-rep');
    if (rp) {
      var rmode = Quran.cfg().repeat;
      rp.textContent = rmode === 'one' ? '🔂' : '🔁';
      rp.classList.toggle('on', rmode !== 'off');
      rp.title = rmode === 'one' ? 'Upprepar versen' : rmode === 'sura' ? 'Upprepar suran' : 'Upprepa av';
    }
    var fa = document.activeElement && $('#qf-opts').contains(document.activeElement) ? document.activeElement.getAttribute('data-act') : null;
    $('#qf-opts').innerHTML = Quran.fullOpts();
    if (fa) {
      var e = $('#qf-opts [data-act="' + fa + '"]');
      if (e) focusEl(e);
    }
    Quran.progress();
  };
  // Förloppet: versnummer plus hur långt ljudet i versen har kommit.
  Quran.progress = function () {
    var a = Quran.audio,
      s = Quran.cur,
      st = Quran.steps[Quran.si] || {};
    if (!s) return;
    var n = s.ar.length,
      i = st.i == null ? 0 : st.i,
      f = a && a.duration && isFinite(a.duration) ? Math.min(1, a.currentTime / a.duration) : 0;
    var c = Quran.cfg().mode !== 'q',
      frac = st.t === 'taf' || st.t === 'bism' ? 0 : c ? (st.t === 'sv' ? 0.5 : 0) + f / 2 : f;
    var pct = Math.min(100, (i + frac) / n * 100);
    var fill = $('#qf-fill');
    if (fill) fill.style.width = pct + '%';
    var mini = $('#qr-barfill');
    if (mini) mini.style.width = pct + '%';
  };
  Quran.sheet = function (kind) {
    var c = Quran.cfg(),
      rows = [],
      title = '';
    var row = function row(k, v, label, desc, on, extra) {
      return '<div class="qf-row focusable' + (on ? ' on' : '') + '" tabindex="-1" data-act="q-pick" data-k="' + k + '" data-v="' + v + '"><div><b>' + esc(label) + '</b>' + (desc ? '<small>' + esc(desc) + '</small>' : '') + '</div><span>' + (on ? '✓' : '') + '</span></div>' + (extra || '');
    };
    if (kind === 'menu') {
      title = 'Uppspelning';
      var mrow = function mrow(act, label, val) {
        return '<div class="qf-row focusable" tabindex="-1" data-act="' + act + '"><div><b>' + esc(label) + '</b><small>' + esc(val) + '</small></div><span class="qf-arrow">›</span></div>';
      };
      rows.push(mrow('q-fsheet-mode', 'Läge', Quran.modeName()));
      rows.push(mrow('q-fsheet-rec', 'Recitatör', Quran.recName()));
      if (c.mode !== 'q') rows.push(mrow('q-fsheet-voice', 'Svensk röst', Quran.voice().label));
      rows.push(mrow('q-fsheet-speed', 'Hastighet', Quran.speedLabel(c.speed || 1)));
      if (c.mode !== 'q') rows.push(mrow('q-fsheet-bal', 'Ljudbalans', 'Arabiskan ' + Math.round(c.bal * 100) + ' %'));
      rows.push(mrow('q-fsheet-sleep', 'Sovtimer', Quran.sleepLabel()));
      rows.push(mrow('q-fsheet-repeat', 'Upprepa', c.repeat === 'one' ? 'Versen' : c.repeat === 'sura' ? 'Suran' : 'Av'));
      rows.push(mrow('q-fsheet-queue', 'Kö', Quran.queue.length ? Quran.queue.length + ' i kö' : 'Tom'));
      rows.push(mrow('q-fnext', 'Fortsätt till nästa sura', c.next ? 'På' : 'Av'));
      rows.push(mrow('q-set', 'Röstprov – välj röster', QPROV.picks().length ? QPROV.picks().length + ' valda' : 'Nytt'));
      rows.push(mrow('q-set', 'Google-nyckel och gratisspärr', QTTS.key() ? 'Inlagd' : 'Saknas'));
    } else if (kind === 'voice') {
      title = 'Svensk röst';
      var u0 = QTTS.usage();
      rows.push('<div class="qf-row"><div><b>Alltid gratis</b><small>Googles mest naturliga gratisröster (Chirp 3 HD). Använt denna månad: ' + Math.round((u0.hd || 0) / 1000) + ' 000 av ' + Math.round(QTTS.CAPS.hd / 1000) + ' 000 tecken på den här telefonen – sedan tar telefonens egen röst över.</small></div></div>');
      (QTTS.voices || QTTS.fallbackVoices()).forEach(function (v, j) {
        rows.push(row('voice', j, v.label, (QVOICE_DESC[j] || '') + ' · ' + QTTS.typeOf(v.name), !c.vname && c.voice === j, '<div class="qf-sample focusable" tabindex="-1" data-act="q-sample" data-v="' + j + '">▶ Lyssna</div>'));
      });
    } else if (kind === 'repeat') {
      title = 'Upprepa';
      [['off', 'Av', 'Spelar vidare som vanligt'], ['sura', 'Upprepa suran', 'Spelar om hela suran'], ['one', 'Upprepa versen', 'Spelar om samma vers (bra för memorering)']].forEach(function (o) {
        rows.push(row('repeat', o[0], o[1], o[2], c.repeat === o[0]));
      });
    } else if (kind === 'queue') {
      title = 'Kö';
      if (!Quran.queue.length) rows.push('<div class="qf-row"><div><b>Kön är tom</b><small>Lägg till suror med ＋ i listan.</small></div></div>');else {
        Quran.queue.forEach(function (nn, qi) {
          var mm = Quran.meta(nn) || {};
          rows.push('<div class="qf-row focusable" tabindex="-1" data-act="q-queue-del" data-qi="' + qi + '"><div><b>' + (qi + 1) + '. ' + esc(mm.en || 'Sura ' + nn) + '</b><small>' + esc(mm.tr || '') + '</small></div><span>✕</span></div>');
        });
        rows.push('<div class="qf-row focusable" tabindex="-1" data-act="q-queue-clear"><div><b>Töm kön</b></div><span></span></div>');
      }
    } else if (kind === 'rec') {
      title = 'Recitatör';
      QRECITERS.forEach(function (r) {
        rows.push(row('rec', r.id, r.name, '', c.rec === r.id));
      });
    } else if (kind === 'mode') {
      title = 'Läge';
      var d = {
        q: 'Bara den arabiska recitationen',
        qt: 'Svenskan läses upp efter varje vers',
        qtt: 'Surans tafsir läses först, sedan vers + svenska',
        qp: 'Recitation och svenska vers för vers, sedan en förklaring av varje stycke',
        sv: 'Bara den svenska översättningen, uppläst i hela stycken med naturligt flyt'
      };
      QMODES.forEach(function (m) {
        rows.push(row('mode', m.id, m.name, d[m.id], c.mode === m.id));
      });
    } else if (kind === 'bal') {
      title = 'Ljudbalans';
      [[0.4, 'Arabiskan 40 %', 'Mycket lägre än svenskan'], [0.5, 'Arabiskan 50 %', ''], [0.6, 'Arabiskan 60 %', 'Standard'], [0.75, 'Arabiskan 75 %', ''], [1, 'Arabiskan 100 %', 'Ingen sänkning']].forEach(function (o) {
        rows.push(row('bal', o[0], o[1], o[2], Math.abs(c.bal - o[0]) < 0.01));
      });
    } else if (kind === 'speed') {
      title = 'Hastighet';
      QSPEEDS.forEach(function (s) {
        rows.push(row('speed', s, Quran.speedLabel(s), s === 1 ? 'Normal' : '', (c.speed || 1) === s));
      });
    } else if (kind === 'sleep') {
      title = 'Sovtimer';
      QSLEEP.forEach(function (o) {
        var on = o[0] === -1 ? Quran.sleepEnd : o[0] === 0 ? !Quran.sleepAt && !Quran.sleepEnd : false;
        rows.push(row('sleep', o[0], o[1], '', on));
      });
    }
    if (!Quran.fullOpen && !overlay.classList.contains('qsheet')) {
      overlay.classList.add('qsheet');
      openOverlay('<div class="qf-sheet" id="qf-sheet"></div>');
    }
    var sh = $('#qf-sheet');
    if (!sh) return;
    // Undermeny öppnad från Uppspelning-menyn: Klar/val tar tillbaka dit.
    var openNow = !!sh.querySelector('.qf-sheet-in') && !sh.classList.contains('hidden');
    if (kind === 'menu') Quran._fromMenu = false;else if (openNow && Quran._sheetKind === 'menu') Quran._fromMenu = true;else if (!openNow) Quran._fromMenu = false;
    Quran._sheetKind = kind;
    sh.innerHTML = '<div class="qf-sheet-in" data-group="qfsheet"><div class="qf-sheet-h"><b>' + esc(title) + '</b><div class="qf-done focusable" tabindex="-1" data-act="q-fsheetclose">Klar</div></div>' + rows.join('') + '</div>';
    sh.classList.remove('hidden');
    if (Quran.fullOpen && (!Quran.sheetFrom || kind === 'menu')) Quran.sheetFrom = document.activeElement && document.activeElement.getAttribute('data-act');
    focusEl(sh.querySelector('.qf-row.on') || sh.querySelector('.qf-row'));
  };
  Quran.closeSheet = function () {
    if (Quran._fromMenu && Quran._sheetKind && Quran._sheetKind !== 'menu' && $('#qf-sheet .qf-sheet-in')) {
      var back = Quran._sheetKind;
      Quran.refreshChips();
      Quran.updateFull();
      Quran.sheet('menu');
      var r = $('#qf-sheet [data-act="q-fsheet-' + back + '"]');
      if (r) focusEl(r);
      return true;
    }
    Quran._sheetKind = null;
    Quran._fromMenu = false;
    if (overlay.classList.contains('qsheet')) {
      closeOverlay();
      Quran.refreshChips();
      Quran.refreshBar();
      focusEl($('#main [data-act="q-menu"]') || $('#main .focusable'));
      return true;
    }
    var sh = $('#qf-sheet');
    if (!sh || sh.classList.contains('hidden')) return false;
    sh.classList.add('hidden');
    sh.innerHTML = '';
    Quran.updateFull();
    var b = Quran.sheetFrom && $('#qf-opts [data-act="' + Quran.sheetFrom + '"]');
    Quran.sheetFrom = null;
    focusEl(b || $('#qf-toggle'));
    return true;
  };
  Quran.setRec = function (id) {
    Quran.setCfg('rec', id);
    Quran.refreshChips();
    if (Quran.sura) Quran.loadSura(Quran.sura.n, id).then(function (s) {
      Quran.sura = s;
    });
    if ((Quran.playing || Quran.paused) && Quran.cur) {
      var st = Quran.steps[Quran.si] || {};
      return Quran.loadSura(Quran.cur.n, id).then(function (s) {
        Quran.start(s, st.i || 0);
      });
    }
    return Promise.resolve();
  };
  Quran.setSleep = function (min) {
    clearTimeout(Quran.sleepT);
    Quran.sleepAt = 0;
    Quran.sleepEnd = false;
    if (min === -1) Quran.sleepEnd = true;else if (min > 0) {
      Quran.sleepAt = Date.now() + min * 60000;
      Quran.sleepT = setTimeout(function () {
        Quran.sleepAt = 0;
        if (Quran.playing) {
          Quran.stop();
          toast('Sovtimern stoppade uppspelningen');
        }
      }, min * 60000);
    }
  };
  Quran.applySpeed = function () {
    var a = Quran.audio,
      c = Quran.cfg(),
      sp = c.speed || 1,
      st = Quran.steps[Quran.si] || {};
    if (!a) return;
    try {
      var isAr = st.t === 'ar' || st.t === 'bism';
      if (!isAr && sp < 1) sp = 1; // svenska rösten sträcks aldrig ut (det gav brus och hack)
      a.defaultPlaybackRate = sp;
      a.playbackRate = sp;
      a.volume = st.t === 'ar' || st.t === 'bism' ? Math.max(0.2, Math.min(1, c.bal)) : 1;
    } catch (e) {}
  };
  Quran.fullAct = function (a, el) {
    if (a === 'q-menu') Quran.sheet('menu');else if (a === 'q-full') Quran.openFull();else if (a === 'q-fclose') Quran.closeFull();else if (a.indexOf('q-fsheet-') === 0) Quran.sheet(a.slice(9));else if (a === 'q-fsheetclose') Quran.closeSheet();else if (a === 'q-fnext') {
      Quran.setCfg('next', !Quran.cfg().next);
      Quran.refreshChips();
      Quran.updateFull();
      if (Quran._sheetKind === 'menu') Quran.sheet('menu');
    } else if (a === 'q-repeat') {
      var rm = Quran.cfg().repeat;
      Quran.setCfg('repeat', rm === 'off' ? 'sura' : rm === 'sura' ? 'one' : 'off');
      Quran.updateFull();
      Quran.refreshBar();
      toast(Quran.cfg().repeat === 'sura' ? 'Upprepar suran' : Quran.cfg().repeat === 'one' ? 'Upprepar versen' : 'Upprepa av');
    } else if (a === 'q-enq') {
      Quran.enqueue(el.getAttribute('data-n') || (Quran.list[+el.getAttribute('data-i')] || {}).n);
    } else if (a === 'q-queue-del') {
      Quran.queue.splice(+el.getAttribute('data-qi'), 1);
      Quran.saveQueue();
      Quran.refreshBar();
      Quran.sheet('queue');
    } else if (a === 'q-queue-clear') {
      Quran.queue = [];
      Quran.saveQueue();
      Quran.refreshBar();
      Quran.closeSheet();
      toast('Kön tömd');
    } else if (a === 'q-sample') {
      var vi = +el.getAttribute('data-v'),
        vs = QTTS.voices || QTTS.fallbackVoices(),
        vn = el.getAttribute('data-vn'),
        v = vn ? {
          label: QTTS.nice(vn),
          name: vn,
          rate: 0.92
        } : vs[vi];
      if (!v) return;
      if (!QTTS.key()) {
        toast('Lägg in Google-nyckeln under ⚙ Svenska röster');
        return;
      }
      var wasPlaying = Quran.playing;
      if (wasPlaying) Quran.toggle();
      QTTS.get('I Guds, den Nåderikes, den Barmhärtiges namn. Lov och pris tillkommer Gud, världarnas Herre.', v).then(function (u) {
        var au = Quran.el(),
          g = ++Quran.gen;
        au.setAttribute('data-gen', 'sample');
        au.src = u;
        Quran.applySpeed();
        au.play();
        Quran._afterSample = function () {
          if (Quran.gen === g && Quran.cur) {
            Quran.paused = true;
            Quran.playing = false;
            Quran.updateFull();
            Quran.refreshBar();
          }
        };
      }).catch(function (e) {
        toast(e && e.message === 'KVOT' ? 'Månadens gratiskvot är nådd' : 'Kunde inte spela provet');
      });
    } else if (a === 'q-pick') {
      var k = el.getAttribute('data-k'),
        val = el.getAttribute('data-v');
      if (k === 'gem') {
        Quran.setCfg('gem', +val);
        QTTS.gemFail = false;
        Quran.refreshChips();
      } else if (k === 'voice') {
        Quran.setCfg('voice', +val);
        Quran.setCfg('vname', '');
        Quran.refreshChips();
      } else if (k === 'vname') {
        Quran.setCfg('vname', val);
        Quran.refreshChips();
      } else if (k === 'repeat') {
        Quran.setCfg('repeat', val);
        Quran.updateFull();
        Quran.refreshBar();
      } else if (k === 'rec') Quran.setRec(val);else if (k === 'mode') {
        Quran.setCfg('mode', val);
        Quran.refreshChips();
        Quran.rebuild();
      } else if (k === 'speed') {
        Quran.setCfg('speed', +val);
        Quran.applySpeed();
      } else if (k === 'bal') {
        Quran.setCfg('bal', +val);
        Quran.applySpeed();
      } else if (k === 'sleep') {
        Quran.setSleep(+val);
        toast(+val === 0 ? 'Sovtimer av' : 'Sovtimer: ' + el.querySelector('b').textContent.toLowerCase());
      }
      Quran.closeSheet();
    } else return false;
    return true;
  };
  /* Telefonens mediakontroller (låsskärm/snabbinställningar) för Koranen: samma brygga som filmspelaren. */
  Quran.nativeSync = function () {
    if (!IS_APK || !window.AndroidApp || Player.open || DuaPlay.on) return;
    var on = Quran.playing || Quran.paused;
    try {
      if (!on) {
        // Stoppad: låt låsskärmen visa "Fortsätt lyssna" med en spela-knapp (som Spotify), tills man stänger den.
        var q = lsGet('iptv_qlast', null);
        if (q && q.n && !Quran._dismiss && Quran.curN) {
          var mq = Quran.meta(q.n),
            tq = 'Fortsätt: ' + mq.n + '. ' + mq.en + ' – vers ' + (q.i + 1);
          if (window.AndroidApp.media && Quran._natT !== tq) {
            Quran._natT = tq;
            try {
              vidMeta.k = '';
              if (window.AndroidApp.mediaInfo) window.AndroidApp.mediaInfo(Quran.recName(), 'quran_art');
            } catch (e) {}
            window.AndroidApp.media(tq);
          }
          if (Quran._nat !== '1') {
            Quran._nat = '1';
            window.AndroidApp.state(1, 0, 0);
          }
          return;
        }
        if (Quran._nat) window.AndroidApp.state(0, 0, 0);
        Quran._nat = '';
        return;
      }
      Quran._dismiss = false;
      if (!Quran._asked && window.AndroidApp.askNotify) {
        Quran._asked = true;
        window.AndroidApp.askNotify();
      }
      var m = Quran.meta(Quran.curN),
        st = Quran.steps[Quran.si] || {};
      var what = st.t === 'taf' ? 'Tafsir' : st.t === 'pt' ? 'Förklaring' : st.t === 'bism' ? 'Bismillah' : 'Vers ' + ((st.i || 0) + 1) + (st.j > st.i ? '–' + (st.j + 1) : '') + (st.t === 'sv' ? ' – svenska' : '');
      var title = m.n + '. ' + m.en + ' – ' + what;
      if (window.AndroidApp.media && Quran._natT !== title) {
        Quran._natT = title;
        try {
          vidMeta.k = '';
          if (window.AndroidApp.mediaInfo) window.AndroidApp.mediaInfo(Quran.recName(), 'quran_art');
        } catch (e) {}
        window.AndroidApp.media(title);
      }
      var s = Quran.paused ? 1 : 2;
      if (Quran._nat !== String(s)) {
        Quran._nat = String(s);
        window.AndroidApp.state(s, 0, 0);
      }
    } catch (e) {}
  };
  // Knapptryck från låsskärmen: 0 spela, 1 pausa, 3 bakåt, 4 framåt.
  window.__qCmd = function (op) {
    if (DuaPlay.on) {
      if (op === 0 && DuaPlay.paused || op === 1 && !DuaPlay.paused) DuaPlay.toggle();else if (op === 3) DuaPlay.skip(-1);else if (op === 4) DuaPlay.skip(1);
      return;
    }
    if (!(Quran.playing || Quran.paused)) {
      if (op === 0) Quran.resume();
      return;
    }
    if (op === 0 && Quran.paused || op === 1 && Quran.playing) Quran.toggle();else if (op === 3) Quran.skip(-1);else if (op === 4) Quran.skip(1);
  };
  window.__qStop = function () {
    if (DuaPlay.on) {
      DuaPlay.stop();
      return;
    }
    Quran._dismiss = true;
    Quran.stop();
  };
  window.__ttsDone = function (id) {
    var f = QTTS.waits && QTTS.waits[id];
    if (f) {
      delete QTTS.waits[id];
      f();
    }
  };
  // Android-appen: visa senaste kraschen (om appen stängdes av ett fel) så att den kan skickas till utvecklaren.
  function showCrash() {
    var t = '';
    try {
      t = IS_APK && window.AndroidApp.lastCrash ? String(window.AndroidApp.lastCrash() || '') : '';
    } catch (e) {}
    if (!t) return;
    var d = document.createElement('div');
    d.id = 'crashbox';
    d.innerHTML = '<h2>Appen stängdes av ett fel förra gången</h2><p>Ta en skärmbild och skicka den, så rättar jag felet.</p><pre></pre><div class="btn primary" id="crashok">Fortsätt</div>';
    d.querySelector('pre').textContent = t.slice(0, 1800);
    document.body.appendChild(d);
    d.querySelector('#crashok').addEventListener('click', function () {
      d.parentNode.removeChild(d);
    });
  }
  function boot() {
    showCrash();
    if (!boot.mr) {
      boot.mr = true;
      mirrorRestore();
      keepSecrets();
      if (!C.quranOnly || C.koranApp) setTimeout(function () {
        Upd.check(false);
      }, 6000);
      setTimeout(QPack.start, C.quranOnly ? 8000 : 30000);
      if (!C.quranOnly) setTimeout(showNews, 3500);
    }
    // Koran-versionen (till vänner): ingen IPTV-inloggning alls, appen öppnar Koranen direkt.
    if (C.quranOnly) {
      document.body.classList.add('qonly');
      if (C.koranApp) KoranNav.init();
      showSection('quran', true);
      if (C.koranApp) KoranNav.mark('home');
      return;
    }
    var p = launchParams();
    if (p.perf != null) lsSet('iptv_perf', !!p.perf);
    if (p.phone) lsSet('iptv_phone', String(p.phone));
    setTimeout(function () {
      Phone.check(true);
    }, 2500);
    if (lsGet('iptv_perf', false)) Perf.start(true);
    if (p.tmdbApiKey) lsSet(TMDB_KEY, String(p.tmdbApiKey).trim());
    if (p.server && p.username && p.password) {
      var lc = {
        server: p.server,
        username: p.username,
        password: p.password
      };
      stateScreen('Loggar in…', '', true);
      var old = lsGet(CRED_KEY, null) || {};
      tryLogin(lc).then(function () {
        if (old.server !== lc.server || old.username !== lc.username) {
          try {
            localStorage.removeItem(LIVE_CACHE);
          } catch (e) {}
        }
        lsSet(CRED_KEY, lc);
        startApp();
      }).catch(function (e) {
        renderLogin(e.message);
        focusEl($('.nav-item[data-sec="account"]'));
      });
      return;
    }
    var c = loadCreds();
    if (!c && !boot.synced) {
      // Ny enhet: hämta inloggningen från den andra enheten via telefonservern om den är igång.
      boot.synced = true;
      stateScreen('Letar efter inloggning hos telefonservern…', '', true);
      var to = new Promise(function (r) {
        setTimeout(function () {
          r(false);
        }, 4000);
      });
      Promise.race([Phone.any(true).then(function (ok) {
        return ok && Sync.run();
      }), to]).then(boot, boot);
      return;
    }
    if (!c) {
      renderLogin('Fyll i uppgifterna från din leverantör.');
      focusEl($('#f-server'));
      return;
    }
    setCreds(c);
    // Visa sparade kanaler direkt och kontrollera inloggningen i bakgrunden.
    if (lsGet(LIVE_CACHE, null)) {
      startApp();
      tryLogin(c).catch(function (e) {
        if (DL.can() && DL.all().length && /Nätverk|i tid/.test(e.message)) {
          toast('Ingen anslutning – här är dina nedladdningar', 5000);
          if (profile) showSection('dl', true);else S.offline = true;
          return;
        }
        toast(e.message, 5000);
      });
      return;
    }
    stateScreen('Loggar in…', '', true);
    tryLogin(c).then(startApp).catch(function (e) {
      // Utan nät men med nedladdningar: gå direkt dit (som Netflix offline).
      if (DL.can() && DL.all().length && /Nätverk|i tid/.test(e.message)) {
        S.offline = true;
        toast('Ingen anslutning – här är dina nedladdningar', 5000);
        startApp();
        return;
      }
      renderLogin(e.message);
      focusEl($('.nav-item[data-sec="account"]'));
    });
  }
  boot();
})();
