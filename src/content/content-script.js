/**
 * Universal Video Shortcut - content script.
 *
 * Listens for user-defined keyboard shortcuts and controls <video> elements
 * on the page (seek, speed up/down, set speed, hold-to-speed-up).
 */
(() => {
  "use strict";

  if (globalThis.__uvsContentScriptLoaded) return;
  globalThis.__uvsContentScriptLoaded = true;

  const { ACTIONS, RATE_MIN, RATE_MAX, clamp, round2, eventMatchesKey } = globalThis.UVS;

  /** How long a key must be held before a "hold" shortcut kicks in (ms). */
  const HOLD_DELAY = 250;

  let settings = globalThis.UVS.createDefaultSettings();

  globalThis.UVS.loadSettings()
    .then((loaded) => (settings = loaded))
    .catch(() => {});

  globalThis.UVS.onSettingsChanged((next) => {
    settings = next;
    if (!settings.enabled) endHold({ fromKeyUp: false });
  });

  // ---------------------------------------------------------------------------
  // Video discovery
  // ---------------------------------------------------------------------------

  /** All <video> elements, including those inside open shadow roots. */
  function collectVideos(root = document, out = []) {
    for (const v of root.querySelectorAll("video")) out.push(v);
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) collectVideos(el.shadowRoot, out);
    }
    return out;
  }

  function visibleArea(video) {
    const r = video.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h;
  }

  /**
   * Which videos a shortcut should control:
   *  - every video that is currently playing, or
   *  - if nothing is playing, the largest visible video.
   * The returned list is sorted so that the "main" video comes first.
   */
  function findTargetVideos() {
    const videos = collectVideos().filter((v) => v.isConnected && v.readyState > 0);
    if (videos.length === 0) return [];

    const byArea = (a, b) => visibleArea(b) - visibleArea(a);
    const playing = videos.filter((v) => !v.paused && !v.ended).sort(byArea);
    if (playing.length > 0) return playing;

    const sorted = videos.sort(byArea);
    return [sorted[0]];
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  const clampRate = (rate) => round2(clamp(rate, RATE_MIN, RATE_MAX));

  function setRate(video, rate) {
    try {
      video.playbackRate = clampRate(rate);
    } catch {
      /* some players reject rate changes */
    }
  }

  function seek(videos, delta) {
    for (const v of videos) {
      try {
        const max = Number.isFinite(v.duration) ? v.duration : Infinity;
        v.currentTime = clamp(v.currentTime + delta, 0, max);
      } catch {
        /* some players (DRM, live streams) reject seeking */
      }
    }
    const sign = delta >= 0 ? "+" : "−";
    showOverlay(videos[0], `${delta >= 0 ? "»" : "«"} ${sign}${Math.abs(delta)}s`);
  }

  function changeRate(videos, delta) {
    for (const v of videos) setRate(v, v.playbackRate + delta);
    showOverlay(videos[0], `${videos[0].playbackRate}x`);
  }

  function setFixedRate(videos, rate) {
    for (const v of videos) setRate(v, rate);
    showOverlay(videos[0], `${videos[0].playbackRate}x`);
  }

  function togglePlay(videos) {
    const anyPlaying = videos.some((v) => !v.paused && !v.ended);
    for (const v of videos) {
      if (anyPlaying) v.pause();
      else v.play()?.catch?.(() => {});
    }
    showOverlay(videos[0], anyPlaying ? "❚❚" : "▶");
  }

  function runShortcut(shortcut, videos) {
    const value = shortcut.value;
    switch (shortcut.action) {
      case "seekForward":
        return seek(videos, value);
      case "seekBackward":
        return seek(videos, -value);
      case "speedUp":
        return changeRate(videos, value);
      case "speedDown":
        return changeRate(videos, -value);
      case "setSpeed":
        return setFixedRate(videos, value);
    }
  }

  // ---------------------------------------------------------------------------
  // Hold-to-speed-up (YouTube-like: hold Space for 2x, release to go back)
  // ---------------------------------------------------------------------------

  /** @type {null | {code: string, shortcut: object, videos: HTMLVideoElement[], timer: number|null, saved: Map<HTMLVideoElement, number>|null}} */
  let hold = null;

  function startHold(shortcut, videos, code) {
    hold = { code, shortcut, videos, timer: null, saved: null };
    if (shortcut.tapToPlayPause) {
      hold.timer = setTimeout(activateHold, HOLD_DELAY);
    } else {
      activateHold();
    }
  }

  function activateHold() {
    if (!hold || hold.saved) return;
    hold.timer = null;
    hold.saved = new Map(hold.videos.map((v) => [v, v.playbackRate]));
    for (const v of hold.videos) setRate(v, hold.shortcut.value);
    showOverlay(hold.videos[0], `${clampRate(hold.shortcut.value)}x ▶▶`, { sticky: true });
  }

  function endHold({ fromKeyUp }) {
    if (!hold) return;
    const { shortcut, videos, timer, saved } = hold;
    hold = null;
    if (timer !== null) clearTimeout(timer);

    if (saved) {
      for (const [v, rate] of saved) setRate(v, rate);
      showOverlay(videos[0], `${videos[0].playbackRate}x`);
    } else if (fromKeyUp && shortcut.tapToPlayPause) {
      togglePlay(videos.filter((v) => v.isConnected));
    }
  }

  // ---------------------------------------------------------------------------
  // Toolbar popup: run a shortcut by clicking it
  // ---------------------------------------------------------------------------

  /** Rates saved by a popup-toggled "hold" shortcut (a popup click can't be held). */
  let popupHold = null;

  function togglePopupHold(shortcut, videos) {
    if (popupHold) {
      for (const [v, rate] of popupHold) setRate(v, rate);
      popupHold = null;
    } else {
      popupHold = new Map(videos.map((v) => [v, v.playbackRate]));
      for (const v of videos) setRate(v, shortcut.value);
    }
    showOverlay(videos[0], `${videos[0].playbackRate}x${popupHold ? " ▶▶" : ""}`);
  }

  function videoStatus(videos) {
    const v = videos[0];
    return { rate: v.playbackRate, paused: v.paused, holdActive: !!popupHold };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "uvs:status" && message?.type !== "uvs:run") return;

    // Frames without a video stay silent so a frame that has one can answer.
    const videos = findTargetVideos();
    if (videos.length === 0) return;

    if (message.type === "uvs:run") {
      const shortcut = message.shortcut;
      if (!shortcut || !ACTIONS[shortcut.action]) return;
      if (shortcut.action === "holdSpeed") togglePopupHold(shortcut, videos);
      else runShortcut(shortcut, videos);
    }
    sendResponse(videoStatus(videos));
  });

  // ---------------------------------------------------------------------------
  // Keyboard handling
  // ---------------------------------------------------------------------------

  function isEditable(target) {
    if (!(target instanceof Element)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      const type = (target.getAttribute("type") || "text").toLowerCase();
      return !["button", "checkbox", "radio", "range", "reset", "submit", "image", "color", "file"].includes(type);
    }
    return false;
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onKeyDown(event) {
    if (!settings.enabled) return;

    // Swallow auto-repeat of the key that is currently held.
    if (hold && event.code === hold.code) {
      consume(event);
      return;
    }

    if (event.isComposing || isEditable(event.composedPath()[0])) return;

    const shortcut = settings.shortcuts.find((s) => eventMatchesKey(event, s.key));
    if (!shortcut) return;

    // No video in this frame: let the page handle the key normally.
    const videos = findTargetVideos();
    if (videos.length === 0) return;

    consume(event);

    if (shortcut.action === "holdSpeed") {
      if (!event.repeat) startHold(shortcut, videos, event.code);
      return;
    }
    runShortcut(shortcut, videos);
  }

  function onKeyUp(event) {
    if (hold && event.code === hold.code) {
      consume(event);
      endHold({ fromKeyUp: true });
    }
  }

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", () => endHold({ fromKeyUp: false }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) endHold({ fromKeyUp: false });
  });

  // ---------------------------------------------------------------------------
  // On-screen overlay
  // ---------------------------------------------------------------------------

  let overlayHost = null;
  let overlayBox = null;
  let overlayTimer = null;

  function ensureOverlay() {
    if (overlayHost) return;
    overlayHost = document.createElement("uvs-overlay");
    const shadow = overlayHost.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .box {
          position: fixed;
          z-index: 2147483647;
          transform: translate(-50%, 0);
          padding: 8px 16px;
          border-radius: 999px;
          background: rgba(17, 17, 20, 0.72);
          backdrop-filter: blur(8px);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #fff;
          font: 600 18px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
          letter-spacing: 0.02em;
          pointer-events: none;
          white-space: nowrap;
          opacity: 0;
          transition: opacity 160ms ease;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
        }
        .box.visible { opacity: 1; }
      </style>
      <div class="box" role="status" aria-live="polite"></div>
    `;
    overlayBox = shadow.querySelector(".box");
  }

  function showOverlay(video, text, { sticky = false } = {}) {
    if (!settings.showOverlay || !video) return;
    ensureOverlay();

    // In fullscreen only the fullscreen element (and its children) is visible.
    const fs = document.fullscreenElement;
    const parent = fs && !(fs instanceof HTMLMediaElement) ? fs : document.documentElement;
    if (overlayHost.parentNode !== parent) parent.appendChild(overlayHost);

    const r = video.getBoundingClientRect();
    const top = clamp(r.top, 0, innerHeight) + 24;
    const left = (clamp(r.left, 0, innerWidth) + clamp(r.right, 0, innerWidth)) / 2 || innerWidth / 2;
    overlayBox.style.top = `${top}px`;
    overlayBox.style.left = `${left}px`;
    overlayBox.textContent = text;
    overlayBox.classList.add("visible");

    clearTimeout(overlayTimer);
    if (!sticky) {
      overlayTimer = setTimeout(() => overlayBox.classList.remove("visible"), 800);
    }
  }
})();
