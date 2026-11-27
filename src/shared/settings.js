/**
 * Shared settings model for Universal Video Shortcut.
 *
 * Loaded as a classic script by the content script, the options page, the popup
 * and the service worker, so it only exposes a single global: `UVS`.
 */
(() => {
  "use strict";

  const STORAGE_KEY = "settings";
  const SCHEMA_VERSION = 2;

  /** Playback rate range supported by Chromium media elements. */
  const RATE_MIN = 0.0625;
  const RATE_MAX = 16;

  /**
   * Every shortcut type. `value` is the user-editable parameter of the action.
   * unit: "seconds" | "rate" (shown as "x").
   */
  const ACTIONS = {
    seekForward: { unit: "seconds", defaultValue: 10, min: 0.1, max: 3600, step: 1 },
    seekBackward: { unit: "seconds", defaultValue: 10, min: 0.1, max: 3600, step: 1 },
    speedUp: { unit: "rate", defaultValue: 0.25, min: 0.05, max: 4, step: 0.05 },
    speedDown: { unit: "rate", defaultValue: 0.25, min: 0.05, max: 4, step: 0.05 },
    setSpeed: { unit: "rate", defaultValue: 1, min: 0.1, max: RATE_MAX, step: 0.25 },
    holdSpeed: { unit: "rate", defaultValue: 2, min: 0.1, max: RATE_MAX, step: 0.25 },
  };

  const ACTION_ORDER = Object.keys(ACTIONS);

  const key = (code, mods = {}) => ({
    code,
    ctrlKey: !!mods.ctrl,
    altKey: !!mods.alt,
    shiftKey: !!mods.shift,
    metaKey: !!mods.meta,
  });

  /** Default shortcuts so the extension is usable right after install. */
  const DEFAULT_SHORTCUTS = [
    { action: "seekBackward", value: 20, key: key("Comma") },
    { action: "seekForward", value: 20, key: key("Period") },
    { action: "seekBackward", value: 40, key: key("Semicolon") },
    { action: "seekForward", value: 40, key: key("Quote") },
    { action: "seekBackward", value: 80, key: key("BracketLeft") },
    { action: "seekForward", value: 80, key: key("BracketRight") },
    { action: "speedDown", value: 0.25, key: key("Minus") },
    { action: "speedUp", value: 0.25, key: key("Equal") },
    { action: "setSpeed", value: 1, key: key("Backslash") },
    { action: "holdSpeed", value: 2, key: key("Space"), tapToPlayPause: true },
  ];

  const DEFAULT_SETTINGS = {
    version: SCHEMA_VERSION,
    enabled: true,
    showOverlay: true,
    shortcuts: DEFAULT_SHORTCUTS,
  };

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  /** Round to 2 decimals to avoid floating point drift (1.1 + 0.1 ...). */
  const round2 = (n) => Math.round(n * 100) / 100;

  const createId = () =>
    (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 36);

  const MODIFIER_CODES = new Set([
    "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
    "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight",
    "CapsLock", "Fn", "FnLock",
  ]);

  const isModifierCode = (code) => MODIFIER_CODES.has(code);

  function clampValue(action, value) {
    const def = ACTIONS[action];
    const n = Number(value);
    if (!Number.isFinite(n)) return def.defaultValue;
    return round2(clamp(n, def.min, def.max));
  }

  function normalizeKey(raw) {
    if (!raw || typeof raw.code !== "string" || !raw.code || isModifierCode(raw.code)) {
      return null;
    }
    return {
      code: raw.code,
      ctrlKey: !!raw.ctrlKey,
      altKey: !!raw.altKey,
      shiftKey: !!raw.shiftKey,
      metaKey: !!raw.metaKey,
    };
  }

  function normalizeShortcut(raw) {
    if (!raw || !ACTIONS[raw.action]) return null;
    const shortcut = {
      id: typeof raw.id === "string" && raw.id ? raw.id : createId(),
      action: raw.action,
      value: clampValue(raw.action, raw.value),
      key: normalizeKey(raw.key),
    };
    if (raw.action === "holdSpeed") {
      shortcut.tapToPlayPause = raw.tapToPlayPause !== false;
    }
    return shortcut;
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const shortcuts = Array.isArray(src.shortcuts) ? src.shortcuts : DEFAULT_SHORTCUTS;
    return {
      version: SCHEMA_VERSION,
      enabled: src.enabled !== false,
      showOverlay: src.showOverlay !== false,
      shortcuts: shortcuts.map(normalizeShortcut).filter(Boolean),
    };
  }

  function createDefaultSettings() {
    return normalizeSettings(structuredClone(DEFAULT_SETTINGS));
  }

  function createShortcut(action = "seekForward") {
    return normalizeShortcut({ action, value: ACTIONS[action].defaultValue, key: null });
  }

  /** A string uniquely identifying a key combination. */
  function keySignature(k) {
    if (!k) return "";
    return [
      k.ctrlKey ? "C" : "", k.altKey ? "A" : "", k.shiftKey ? "S" : "", k.metaKey ? "M" : "",
      k.code,
    ].join("|");
  }

  function eventMatchesKey(event, k) {
    return (
      !!k &&
      event.code === k.code &&
      event.ctrlKey === k.ctrlKey &&
      event.altKey === k.altKey &&
      event.shiftKey === k.shiftKey &&
      event.metaKey === k.metaKey
    );
  }

  // ---------------------------------------------------------------------------
  // Key labels (based on physical key `code`, so they work with any IME/layout)
  // ---------------------------------------------------------------------------

  const CODE_LABELS = {
    Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Escape: "Esc",
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    Comma: ",", Period: ".", Semicolon: ";", Quote: "'", Slash: "/", Backslash: "\\",
    BracketLeft: "[", BracketRight: "]", Minus: "-", Equal: "=", Backquote: "`",
    IntlBackslash: "\\", IntlRo: "ro", IntlYen: "¥",
    Home: "Home", End: "End", PageUp: "PgUp", PageDown: "PgDn",
    Insert: "Ins", Delete: "Del",
    NumpadAdd: "Num +", NumpadSubtract: "Num -", NumpadMultiply: "Num *",
    NumpadDivide: "Num /", NumpadDecimal: "Num .", NumpadEnter: "Num Enter",
  };

  const IS_MAC = /Mac|iPhone|iPad/i.test(globalThis.navigator?.platform ?? "");

  function codeLabel(code) {
    if (CODE_LABELS[code]) return CODE_LABELS[code];
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
    if ((m = /^Digit(\d)$/.exec(code))) return m[1];
    if ((m = /^Numpad(\d)$/.exec(code))) return `Num ${m[1]}`;
    return code;
  }

  /** Returns the parts of a key combo, e.g. ["Ctrl", "Shift", "."] */
  function keyParts(k) {
    if (!k) return [];
    const parts = [];
    if (k.ctrlKey) parts.push(IS_MAC ? "⌃" : "Ctrl");
    if (k.altKey) parts.push(IS_MAC ? "⌥" : "Alt");
    if (k.shiftKey) parts.push(IS_MAC ? "⇧" : "Shift");
    if (k.metaKey) parts.push(IS_MAC ? "⌘" : "Win");
    parts.push(codeLabel(k.code));
    return parts;
  }

  function formatValue(action, value) {
    return ACTIONS[action].unit === "seconds" ? `${value}s` : `${value}x`;
  }

  // ---------------------------------------------------------------------------
  // Storage
  // ---------------------------------------------------------------------------

  async function loadSettings() {
    const stored = await chrome.storage.sync.get(STORAGE_KEY);
    return normalizeSettings(stored[STORAGE_KEY] ?? DEFAULT_SETTINGS);
  }

  async function saveSettings(settings) {
    const normalized = normalizeSettings(settings);
    await chrome.storage.sync.set({ [STORAGE_KEY]: normalized });
    return normalized;
  }

  function onSettingsChanged(callback) {
    const listener = (changes, area) => {
      if (area === "sync" && changes[STORAGE_KEY]) {
        callback(normalizeSettings(changes[STORAGE_KEY].newValue ?? DEFAULT_SETTINGS));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  globalThis.UVS = Object.freeze({
    STORAGE_KEY,
    RATE_MIN,
    RATE_MAX,
    ACTIONS,
    ACTION_ORDER,
    clamp,
    round2,
    isModifierCode,
    clampValue,
    normalizeKey,
    normalizeSettings,
    createDefaultSettings,
    createShortcut,
    keySignature,
    eventMatchesKey,
    keyParts,
    formatValue,
    loadSettings,
    saveSettings,
    onSettingsChanged,
  });
})();
