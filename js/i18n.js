/**
 * Language switcher — loads local i18n messages and applies to [data-i18n] nodes.
 *
 * Languages are data-driven (GUIDE_LANGS). Labels use each language’s own script.
 * Fallback chain for missing keys: selected → en → ko
 *   (zh-Hant also tries zh before en).
 *
 * To add another locale later:
 *   1. Add { code, label } to GUIDE_LANGS below
 *   2. Create i18n/{code}.json and add code to i18n/build-bundle.py LANGS
 *   3. Re-run build-bundle — .lang-switch is rendered from GUIDE_LANGS site-wide
 *
 * SEO: ?lang= is read on load and kept in sync when the user switches
 * language (for hreflang / shareable locale links). Primary storage remains localStorage.
 *
 * First-visit language (no saved preference / no ?lang=):
 *   Match navigator.languages against GUIDE_LANGS (incl. zh-Hant / vi / th / ru).
 *   If no match → en (international default), except Korean language/region (ko* / *-KR) → ko.
 *   Saved korea-guide-lang always wins; never override an existing user choice on later loads.
 */

/** Query-string helpers for list page / tab restore (keeps ?lang= and hash). */
window.GuideUrlState = {
  get: function (name) {
    try {
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch (e) {
      return "";
    }
  },
  patch: function (values, defaults) {
    try {
      var url = new URL(window.location.href);
      Object.keys(values || {}).forEach(function (key) {
        var value = values[key];
        var fallback = defaults && Object.prototype.hasOwnProperty.call(defaults, key)
          ? defaults[key]
          : "";
        if (value == null || String(value) === "" || String(value) === String(fallback)) {
          url.searchParams.delete(key);
        } else {
          url.searchParams.set(key, String(value));
        }
      });
      var next = url.pathname + url.search + url.hash;
      if (window.location.pathname + window.location.search + window.location.hash === next) {
        return;
      }
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, "", next);
      }
    } catch (e) {
      /* file:// */
    }
  },
  restoreBackLink: function () {
    var link = document.querySelector("main .back-link a[href], .page .back-link a[href]");
    if (!link || !document.referrer) return;
    var dest;
    var ref;
    try {
      dest = new URL(link.getAttribute("href"), window.location.href);
      ref = new URL(document.referrer);
    } catch (e) {
      return;
    }
    if (ref.origin !== window.location.origin) return;
    function norm(path) {
      return String(path || "/")
        .replace(/\/index\.html$/i, "/")
        .replace(/\/+$/, "/") || "/";
    }
    if (norm(dest.pathname) !== norm(ref.pathname)) return;
    if (!ref.search && !ref.hash) return;
    link.setAttribute("href", ref.pathname + ref.search + ref.hash);
  },
};

(function () {
  /** @type {{ code: string, label: string }[]} */
  var GUIDE_LANGS = [
    { code: "ko", label: "한국어" },
    { code: "en", label: "English" },
    { code: "ja", label: "日本語" },
    { code: "zh", label: "简体中文" },
    { code: "zh-Hant", label: "繁體中文" },
    { code: "vi", label: "Tiếng Việt" },
    { code: "th", label: "ภาษาไทย" },
    { code: "ru", label: "Русский" },
  ];

  var SUPPORTED = GUIDE_LANGS.map(function (l) {
    return l.code;
  });
  /** Distinct from welcome popup key (korea-guide-welcome-hide-date). */
  var STORAGE_KEY = "korea-guide-lang";
  var cache = {};
  var welcomeScriptQueued = false;
  var travelUtilsScriptQueued = false;
  var analyticsScriptQueued = false;
  var adsScriptQueued = false;

  var LANG_ALIASES = {
    "zh-hans": "zh",
    "zh-cn": "zh",
    "zh-sg": "zh",
    "zh-hant": "zh-Hant",
    "zh-tw": "zh-Hant",
    "zh-hk": "zh-Hant",
    "zh-mo": "zh-Hant",
  };

  function scriptDir() {
    var scripts = document.getElementsByTagName("script");
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src || "";
      if (src.indexOf("i18n.js") !== -1) {
        return src.replace(/\/[^/]*$/, "/");
      }
    }
    return "./js/";
  }

  /** Prefer baked SITE_ASSET_VERSION; else reuse i18n.js ?v= so injected scripts cache-bust. */
  function assetVersion() {
    if (window.SITE_ASSET_VERSION) return String(window.SITE_ASSET_VERSION);
    try {
      var scripts = document.getElementsByTagName("script");
      for (var i = 0; i < scripts.length; i++) {
        var src = scripts[i].src || "";
        if (/i18n\.js(\?|$)/i.test(src)) {
          var m = src.match(/[?&]v=([^&]+)/);
          if (m) {
            window.SITE_ASSET_VERSION = decodeURIComponent(m[1]);
            return window.SITE_ASSET_VERSION;
          }
        }
      }
    } catch (e) {}
    return "";
  }

  function i18nDir() {
    return scriptDir().replace(/\/js\/?$/, "/i18n/");
  }

  function normalizeLangCode(raw) {
    if (!raw) return null;
    var q = String(raw).trim();
    if (!q) return null;
    if (SUPPORTED.indexOf(q) !== -1) return q;
    var lower = q.toLowerCase();
    if (LANG_ALIASES[lower]) return LANG_ALIASES[lower];
    if (SUPPORTED.indexOf(lower) !== -1) return lower;
    // Prefer full tag match for zh-Hant before stripping
    for (var i = 0; i < SUPPORTED.length; i++) {
      var code = SUPPORTED[i];
      if (lower === code.toLowerCase()) return code;
    }
    var base = lower.split("-")[0];
    if (base === "zh") {
      if (/zh-(tw|hk|mo|hant)/.test(lower)) return "zh-Hant";
      return "zh";
    }
    if (SUPPORTED.indexOf(base) !== -1) return base;
    return null;
  }

  function langFromQuery() {
    try {
      var q = new URLSearchParams(window.location.search).get("lang");
      return normalizeLangCode(q);
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  function syncLangQuery(lang) {
    try {
      var url = new URL(window.location.href);
      if (url.searchParams.get("lang") === lang) return;
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (e) {
      /* ignore (file:// etc.) */
    }
  }

  function browserLocaleCandidates() {
    var list = [];
    try {
      if (navigator.languages && navigator.languages.length) {
        for (var i = 0; i < navigator.languages.length; i++) {
          var item = String(navigator.languages[i] || "").toLowerCase();
          if (item) list.push(item);
        }
      }
    } catch (e) {
      /* ignore */
    }
    var primary = String(
      navigator.language || navigator.userLanguage || ""
    ).toLowerCase();
    if (primary) list.push(primary);
    return list;
  }

  function matchSupportedLocale(tag) {
    return normalizeLangCode(tag);
  }

  /**
   * Pick GUIDE_LANGS from browser locale.
   * Unsupported → en; Korean language or Korea region → ko (documented default policy).
   */
  function detectBrowserLang() {
    var candidates = browserLocaleCandidates();
    var i;
    for (i = 0; i < candidates.length; i++) {
      var hit = matchSupportedLocale(candidates[i]);
      if (hit) return hit;
    }
    for (i = 0; i < candidates.length; i++) {
      var tag = candidates[i];
      if (tag === "ko" || tag.indexOf("ko-") === 0 || /-kr$/.test(tag)) {
        return "ko";
      }
    }
    return "en";
  }

  function persistLang(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* ignore */
    }
  }

  function getLang() {
    var fromQuery = langFromQuery();
    if (fromQuery) {
      persistLang(fromQuery);
      return fromQuery;
    }
    var saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (e2) {
      saved = null;
    }
    var normalizedSaved = normalizeLangCode(saved);
    if (normalizedSaved) return normalizedSaved;
    var detected = detectBrowserLang();
    persistLang(detected);
    return detected;
  }

  /** Sitewide welcome modal — loaded once after i18n so every page gets it. */
  function ensureWelcomePopupScript() {
    if (welcomeScriptQueued) return;
    if (document.querySelector('script[data-guide-welcome="1"]')) {
      welcomeScriptQueued = true;
      return;
    }
    welcomeScriptQueued = true;
    var s = document.createElement("script");
    s.src =
      scriptDir() +
      "welcome-popup.js?v=" +
      encodeURIComponent(assetVersion());
    s.async = true;
    s.setAttribute("data-guide-welcome", "1");
    (document.body || document.documentElement).appendChild(s);
  }

  /** Sitewide GA4 events — inject when the page did not already include analytics.js. */
  function ensureAnalyticsScript() {
    if (analyticsScriptQueued || window.__GUIDE_ANALYTICS_BOUND__) return;
    if (
      document.querySelector('script[data-guide-analytics="1"]') ||
      document.querySelector('script[src*="analytics.js"]')
    ) {
      analyticsScriptQueued = true;
      return;
    }
    analyticsScriptQueued = true;
    var s = document.createElement("script");
    s.src =
      scriptDir() +
      "analytics.js?v=" +
      encodeURIComponent(assetVersion());
    s.async = true;
    s.setAttribute("data-guide-analytics", "1");
    (document.body || document.documentElement).appendChild(s);
  }

  /** Sitewide AdSense verification + content-page units. */
  function ensureAdsScript() {
    if (adsScriptQueued || window.__GUIDE_ADS_BOUND__) return;
    if (
      document.querySelector('script[data-guide-ads="1"]') ||
      document.querySelector('script[src*="/js/ads.js"]')
    ) {
      adsScriptQueued = true;
      return;
    }
    adsScriptQueued = true;
    if (!window.ADSENSE_CLIENT) {
      window.ADSENSE_CLIENT = "ca-pub-7139367317436403";
    }
    var s = document.createElement("script");
    s.src =
      scriptDir() +
      "ads.js?v=" +
      encodeURIComponent(assetVersion());
    s.async = true;
    s.setAttribute("data-guide-ads", "1");
    (document.body || document.documentElement).appendChild(s);
  }

  /** Sitewide floating travel utils (FX / weather / TZ / units) — same inject path. */
  function ensureTravelUtilsScript() {
    if (travelUtilsScriptQueued) return;
    if (document.querySelector('script[data-guide-travel-utils="1"]')) {
      travelUtilsScriptQueued = true;
      return;
    }
    travelUtilsScriptQueued = true;
    var s = document.createElement("script");
    s.src =
      scriptDir() +
      "travel-utils.js?v=" +
      encodeURIComponent(assetVersion());
    s.async = true;
    s.setAttribute("data-guide-travel-utils", "1");
    (document.body || document.documentElement).appendChild(s);
  }

  function lookup(obj, path) {
    return path.split(".").reduce(function (acc, key) {
      if (acc && Object.prototype.hasOwnProperty.call(acc, key)) return acc[key];
      return undefined;
    }, obj);
  }

  /** Fallback chain: selected → (zh for zh-Hant) → en → ko */
  function fallbackLangs(lang) {
    var chain = [lang];
    if (lang === "zh-Hant") chain.push("zh");
    if (lang !== "en") chain.push("en");
    if (lang !== "ko") chain.push("ko");
    var out = [];
    var seen = {};
    for (var i = 0; i < chain.length; i++) {
      var c = chain[i];
      if (!c || seen[c]) continue;
      seen[c] = true;
      out.push(c);
    }
    return out;
  }

  function dictFor(lang) {
    if (cache[lang]) return cache[lang];
    if (window.__I18N_MESSAGES__ && window.__I18N_MESSAGES__[lang]) {
      cache[lang] = window.__I18N_MESSAGES__[lang];
      return cache[lang];
    }
    return null;
  }

  function lookupWithFallback(path, lang) {
    var chain = fallbackLangs(lang);
    for (var i = 0; i < chain.length; i++) {
      var dict = dictFor(chain[i]);
      if (!dict) continue;
      var val = lookup(dict, path);
      if (val != null && val !== "") return val;
    }
    requestMissingPart(path, lang);
    return undefined;
  }

  /* ---- Split bundles (i18n/messages.js loader → i18n/dist/{lang}/{part}.js) ----
   * Each language ships as core + heavy parts. The loader preloads what the page
   * path needs; anything else is fetched here on first use, then the page is
   * re-applied and guide:langchange (detail.reason = "parts") lets modules re-render.
   * Without the loader (old full messages.js) every function below is a no-op.
   */
  function bundleLoader() {
    var L = window.__I18N_LOADER__;
    return L && typeof L.url === "function" ? L : null;
  }

  var partRequests = {};
  var partsUsed = {};

  function loadPart(lang, part) {
    var L = bundleLoader();
    if (!L || L.isLoaded(lang, part)) return Promise.resolve(true);
    var id = lang + "/" + part;
    if (partRequests[id]) return partRequests[id];
    partRequests[id] = new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = L.url(lang, part);
      s.async = false;
      s.onload = function () {
        L.mark(lang, part);
        resolve(true);
      };
      s.onerror = function () {
        console.warn("[i18n] Failed to load", s.src);
        delete partRequests[id];
        resolve(false);
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return partRequests[id];
  }

  /** Core + every part this page has used so far (page parts and lazy ones). */
  function loadBundle(lang) {
    var L = bundleLoader();
    if (!L) return Promise.resolve(true);
    var wanted = ["core"];
    (L.pageParts || []).forEach(function (p) {
      if (wanted.indexOf(p) === -1) wanted.push(p);
    });
    Object.keys(partsUsed).forEach(function (p) {
      if (wanted.indexOf(p) === -1) wanted.push(p);
    });
    return Promise.all(
      wanted.map(function (p) {
        return loadPart(lang, p);
      })
    ).then(function (results) {
      return results[0];
    });
  }

  var partRefreshQueued = false;

  function requestMissingPart(path, lang) {
    var L = bundleLoader();
    if (!L || !path || !lang) return;
    var top = String(path).split(".")[0];
    if (L.parts.indexOf(top) === -1) return;
    partsUsed[top] = true;
    if (L.isLoaded(lang, top) || partRequests[lang + "/" + top]) return;
    loadPart(lang, top).then(function (ok) {
      if (!ok || partRefreshQueued || lang !== getLang()) return;
      partRefreshQueued = true;
      setTimeout(function () {
        partRefreshQueued = false;
        reapply();
        document.dispatchEvent(
          new CustomEvent("guide:langchange", { detail: { lang: lang, reason: "parts" } })
        );
      }, 0);
    });
  }

  function labelFor(code) {
    for (var i = 0; i < GUIDE_LANGS.length; i++) {
      if (GUIDE_LANGS[i].code === code) return GUIDE_LANGS[i].label;
    }
    return code;
  }

  function closeLangMenus(exceptNav) {
    document.querySelectorAll("nav.lang-switch, .lang-switch").forEach(function (nav) {
      if (exceptNav && nav === exceptNav) return;
      nav.classList.remove("is-open");
      var toggle = nav.querySelector(".lang-switch__toggle");
      var menu = nav.querySelector(".lang-switch__menu");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
      if (menu) menu.hidden = true;
    });
  }

  /** Rebuild every .lang-switch from GUIDE_LANGS so pages need not hardcode buttons. */
  function renderLangSwitchers(lang) {
    document.querySelectorAll("nav.lang-switch, .lang-switch").forEach(function (nav) {
      if (nav.getAttribute("data-lang-static") === "1") return;
      var prefix =
        lookupWithFallback("common.langMenu", lang) || "Language";
      var currentLabel = labelFor(lang);
      /** Closed toggle: "Language : English", "언어 : 한국어", "言語 : 日本語", … */
      var toggleText = prefix + " : " + currentLabel;
      var options = GUIDE_LANGS.map(function (l) {
        var on = l.code === lang;
        return (
          '<button type="button" role="option" data-set-lang="' +
          l.code +
          '"' +
          (on ? ' class="is-active" aria-selected="true"' : ' aria-selected="false"') +
          ">" +
          l.label +
          "</button>"
        );
      }).join("");
      nav.innerHTML =
        '<button type="button" class="lang-switch__toggle" aria-expanded="false" aria-haspopup="listbox" aria-label="' +
        toggleText +
        '">' +
        '<span class="lang-switch__current">' +
        toggleText +
        "</span>" +
        '<span class="lang-switch__caret" aria-hidden="true">▾</span>' +
        "</button>" +
        '<div class="lang-switch__menu" role="listbox" hidden>' +
        '<p class="lang-switch__heading">' +
        prefix +
        "</p>" +
        options +
        "</div>";
      if (!nav.getAttribute("aria-label")) {
        nav.setAttribute("aria-label", prefix);
      }
    });
  }

  /**
   * data-i18n-html strings come from CMS input, auto-translation and scraped
   * place data. Keep their formatting tags but drop anything executable.
   */
  function safeHtml(markup) {
    if (markup.indexOf("<") === -1) return markup;
    try {
      var tpl = document.createElement("template");
      tpl.innerHTML = markup;
      var bad = tpl.content.querySelectorAll("script,style,iframe,object,embed,link,meta,base,form");
      for (var i = 0; i < bad.length; i++) bad[i].parentNode.removeChild(bad[i]);
      var all = tpl.content.querySelectorAll("*");
      for (var j = 0; j < all.length; j++) {
        var attrs = Array.prototype.slice.call(all[j].attributes);
        for (var k = 0; k < attrs.length; k++) {
          var name = attrs[k].name.toLowerCase();
          var value = String(attrs[k].value || "").replace(/[\s\u0000-\u001f]/g, "").toLowerCase();
          if (
            name.indexOf("on") === 0 ||
            ((name === "href" || name === "src" || name === "xlink:href" || name === "action") &&
              (value.indexOf("javascript:") === 0 || value.indexOf("vbscript:") === 0 ||
                (value.indexOf("data:") === 0 && value.indexOf("data:image/") !== 0)))
          ) {
            all[j].removeAttribute(attrs[k].name);
          }
        }
      }
      var box = document.createElement("div");
      box.appendChild(tpl.content);
      return box.innerHTML;
    } catch (e) {
      return markup;
    }
  }

  function applyInRoot(root, lang) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      var val = lookupWithFallback(key, lang);
      if (val == null || val === "") {
        if (el.closest(".tip") && key.indexOf(".tip") !== -1) {
          el.closest(".tip").hidden = true;
        }
        return;
      }
      if (el.closest(".tip")) {
        if (!el.closest(".tip").hasAttribute("data-shop-body-hides-tip")) {
          el.closest(".tip").hidden = false;
        }
      }
      if (el.hasAttribute("data-i18n-html")) {
        el.innerHTML = safeHtml(String(val));
      } else {
        el.textContent = String(val);
      }
    });

    root.querySelectorAll("[data-i18n-attr]").forEach(function (el) {
      var specs = el.getAttribute("data-i18n-attr").split(",");
      specs.forEach(function (spec) {
        var parts = spec.split(":");
        if (parts.length < 2) return;
        var attr = parts[0].trim();
        var key = parts.slice(1).join(":").trim();
        var val = lookupWithFallback(key, lang);
        if (val != null) el.setAttribute(attr, String(val));
      });
    });
  }

  function apply(dict, lang) {
    // Keep active dict in cache for fallback lookups across langs
    cache[lang] = dict;
    renderLangSwitchers(lang);
    applyInRoot(document, lang);

    var titleKey = document.documentElement.getAttribute("data-i18n-title") || "";
    var pageTitle = titleKey ? lookupWithFallback(titleKey, lang) : null;
    if (pageTitle) {
      document.title =
        String(pageTitle).indexOf("Korea Travel Guide") !== -1
          ? String(pageTitle)
          : String(pageTitle) + " | Korea Travel Guide";
    }

    document.documentElement.lang = lang === "zh" ? "zh-Hans" : lang;

    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      var on = btn.getAttribute("data-set-lang") === lang;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  /** Re-apply current language to document or a late-injected subtree. */
  function reapply(root) {
    var lang = getLang();
    var dict = dictFor(lang) || dictFor("en") || dictFor("ko") || {};
    cache[lang] = dict;
    if (!root || root === document || root === document.documentElement) {
      apply(dict, lang);
      return;
    }
    applyInRoot(root, lang);
  }

  function t(path, fallback) {
    var val = lookupWithFallback(path, getLang());
    if (val != null && val !== "") return String(val);
    return fallback != null ? fallback : path;
  }

  function notifyLang(lang) {
    document.dispatchEvent(
      new CustomEvent("guide:langchange", { detail: { lang: lang } })
    );
  }

  function load(lang, opts) {
    var silent = opts && opts.silent;
    function done(dict) {
      apply(dict, lang);
      if (!silent) notifyLang(lang);
      return dict;
    }

    var L = bundleLoader();
    if (L && !L.isLoaded(lang, "core")) {
      return loadBundle(lang).then(function (ok) {
        if (ok && window.__I18N_MESSAGES__ && window.__I18N_MESSAGES__[lang]) {
          cache[lang] = window.__I18N_MESSAGES__[lang];
          return done(cache[lang]);
        }
        return loadJson();
      });
    }

    if (cache[lang]) return Promise.resolve(done(cache[lang]));

    if (window.__I18N_MESSAGES__ && window.__I18N_MESSAGES__[lang]) {
      cache[lang] = window.__I18N_MESSAGES__[lang];
      return Promise.resolve(done(cache[lang]));
    }

    return loadJson();

    function loadJson() {
    var url = i18nDir() + encodeURIComponent(lang) + ".json";
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (dict) {
        cache[lang] = dict;
        return done(dict);
      })
      .catch(function (err) {
        console.warn("[i18n] Failed to load", url, err);
        // Soft-fail: still apply via fallback chain if en/ko already cached/bundled
        var fallback = dictFor("en") || dictFor("ko");
        if (fallback) {
          cache[lang] = fallback;
          return done(fallback);
        }
        var banner = document.querySelector("[data-i18n-fallback]");
        if (banner) banner.hidden = false;
      });
    }
  }

  function setLang(lang) {
    var normalized = normalizeLangCode(lang);
    if (!normalized || SUPPORTED.indexOf(normalized) === -1) return;
    closeLangMenus();
    // Fetch the new language first so the page never shows half-loaded strings,
    // then switch (getLang() keeps returning the old language until then).
    loadBundle(normalized).then(function () {
      persistLang(normalized);
      syncLangQuery(normalized);
      load(normalized, { silent: true }).then(function () {
        notifyLang(normalized);
      });
    });
  }

  window.GuideI18n = {
    setLang: setLang,
    getLang: getLang,
    load: load,
    apply: reapply,
    reapply: reapply,
    t: t,
    detectBrowserLang: detectBrowserLang,
    languages: GUIDE_LANGS.slice(),
    supported: SUPPORTED.slice(),
    fallbackLangs: fallbackLangs,
    lookupWithFallback: lookupWithFallback,
  };

  document.addEventListener("click", function (e) {
    var toggle = e.target.closest(".lang-switch__toggle");
    if (toggle) {
      e.preventDefault();
      var nav = toggle.closest(".lang-switch");
      if (!nav) return;
      var open = !nav.classList.contains("is-open");
      closeLangMenus();
      if (open) {
        nav.classList.add("is-open");
        toggle.setAttribute("aria-expanded", "true");
        var menu = nav.querySelector(".lang-switch__menu");
        if (menu) menu.hidden = false;
      }
      return;
    }

    var btn = e.target.closest("[data-set-lang]");
    if (btn) {
      e.preventDefault();
      setLang(btn.getAttribute("data-set-lang"));
      return;
    }

    if (!e.target.closest(".lang-switch")) {
      closeLangMenus();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeLangMenus();
  });

  function init() {
    var lang = getLang();
    // Persist discoverable ?lang= for SEO / share links (no-op on file://)
    syncLangQuery(lang);
    // Prime all bundled dicts for fallback lookups
    if (window.__I18N_MESSAGES__) {
      Object.keys(window.__I18N_MESSAGES__).forEach(function (code) {
        cache[code] = window.__I18N_MESSAGES__[code];
      });
    }
    renderLangSwitchers(lang);
    if (window.GuideUrlState && typeof window.GuideUrlState.restoreBackLink === "function") {
      window.GuideUrlState.restoreBackLink();
    }
    ensureAnalyticsScript();
    ensureAdsScript();
    load(lang).then(function () {
      ensureWelcomePopupScript();
      ensureTravelUtilsScript();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
