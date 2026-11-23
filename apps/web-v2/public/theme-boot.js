/*
 * Pose le thème, le mode, la densité et la langue sur <html> avant le premier rendu, pour qu'aucun flash de l'aspect par défaut
 * n'apparaisse. Script classique et bloquant, servi comme fichier (CSP de production : script-src 'self', aucun script en ligne).
 *
 * Il relit le dernier réglage gardé par l'application (src/preferences/storage.ts) et applique les mêmes règles que
 * src/preferences/model.ts ; src/preferences/boot.test.ts exécute ce fichier et compare les deux. Rien de ce fichier ne doit
 * dépendre d'autre chose que du navigateur.
 */
(function () {
  var KEY = 'athena.v2.preferences';
  var THEMES = ['encre', 'encre-contraste'];
  var root = document.documentElement;

  var stored = null;
  try {
    var raw = window.localStorage.getItem(KEY);
    var value = raw ? JSON.parse(raw) : null;
    if (
      value &&
      typeof value === 'object' &&
      THEMES.indexOf(value.family) >= 0 &&
      (value.mode === 'system' || value.mode === 'light' || value.mode === 'dark') &&
      (value.density === 'normal' || value.density === 'compact') &&
      (value.locale === 'fr' || value.locale === 'en')
    ) {
      stored = value;
    }
  } catch (error) {
    stored = null;
  }

  function systemDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (error) {
      return false;
    }
  }

  function language() {
    var list = window.navigator.languages || [window.navigator.language];
    for (var i = 0; i < list.length; i++) {
      var base = String(list[i] || '')
        .toLowerCase()
        .split('-')[0];
      if (base === 'fr' || base === 'en') return base;
    }
    return 'fr';
  }

  var mode = stored ? stored.mode : 'system';
  root.setAttribute('data-theme', stored ? stored.family : 'encre');
  root.setAttribute('data-mode', mode === 'system' ? (systemDark() ? 'dark' : 'light') : mode);
  root.setAttribute('data-density', stored ? stored.density : 'normal');
  root.setAttribute('lang', stored ? stored.locale : language());
})();
