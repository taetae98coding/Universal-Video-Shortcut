/* UI helpers shared by the options page and the popup. Requires settings.js. */
(() => {
  "use strict";

  const t = (name, subs) => chrome.i18n.getMessage(name, subs) || name;

  /** Fill elements marked with data-i18n / data-i18n-title / data-i18n-aria-label. */
  function localize(root = document) {
    document.documentElement.lang = chrome.i18n.getUILanguage();
    for (const el of root.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    for (const el of root.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
    for (const el of root.querySelectorAll("[data-i18n-aria-label]")) {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    }
  }

  /** Render a key combo as <kbd> chips into `container`. */
  function renderKeyChips(container, key) {
    container.replaceChildren();
    if (!key) {
      const none = document.createElement("span");
      none.className = "key-none";
      none.textContent = t("key_none");
      container.append(none);
      return;
    }
    for (const part of UVS.keyParts(key)) {
      const kbd = document.createElement("kbd");
      kbd.textContent = part;
      container.append(kbd);
    }
  }

  const describeShortcut = (s) => t(`desc_${s.action}`, [String(s.value)]);

  globalThis.UVSUI = Object.freeze({ t, localize, renderKeyChips, describeShortcut });
})();
