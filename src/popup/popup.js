/* Universal Video Shortcut - toolbar popup. */
(async () => {
  "use strict";

  const { t, localize, renderKeyChips, describeShortcut } = UVSUI;
  const enabledInput = document.getElementById("enabled");
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");
  const statusEl = document.getElementById("status");

  localize();

  let settings = await UVS.loadSettings();
  /** Last status reported by the page: { rate, paused, holdActive } or null. */
  let videoState = null;

  // ---------------------------------------------------------------------------
  // Talking to the page
  // ---------------------------------------------------------------------------

  /**
   * Sends a message to every frame of the active tab. Only frames with a video
   * answer, so `null` means "no video", and a thrown error means the content
   * script is not there (restricted page, or tab opened before install).
   */
  async function sendToTab(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("no tab");
    try {
      return (await chrome.tabs.sendMessage(tab.id, message)) ?? null;
    } catch (err) {
      if (/message port closed|No response/i.test(String(err?.message))) return null;
      throw err;
    }
  }

  function showStatus(kind, text) {
    statusEl.textContent = text;
    statusEl.dataset.kind = kind;
  }

  function applyResponse(response) {
    videoState = response;
    if (!response) {
      showStatus("muted", t("popup_no_video"));
    } else {
      const rate = UVS.round2(response.rate);
      showStatus("ok", t(response.paused ? "popup_status_paused" : "popup_status_playing", [String(rate)]));
    }
    render();
  }

  function handleError() {
    videoState = null;
    showStatus("warn", t("popup_unavailable"));
    render();
  }

  async function refreshStatus() {
    try {
      applyResponse(await sendToTab({ type: "uvs:status" }));
    } catch {
      handleError();
    }
  }

  async function runShortcut(shortcut) {
    try {
      applyResponse(await sendToTab({ type: "uvs:run", shortcut }));
    } catch {
      handleError();
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  function render() {
    enabledInput.checked = settings.enabled;
    document.body.classList.toggle("disabled", !settings.enabled);

    listEl.replaceChildren(
      ...settings.shortcuts.map((s) => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "item";
        button.disabled = !settings.enabled;

        const keys = document.createElement("span");
        keys.className = "keys";
        renderKeyChips(keys, s.key);

        const desc = document.createElement("span");
        desc.className = "desc";
        desc.textContent = describeShortcut(s);

        if (s.action === "holdSpeed") {
          const active = !!videoState?.holdActive;
          button.classList.toggle("active", active);
          button.setAttribute("aria-pressed", String(active));
          button.title = t("popup_hold_hint");
        }

        button.append(keys, desc);
        button.addEventListener("click", () => runShortcut(s));
        li.append(button);
        return li;
      }),
    );
    emptyEl.hidden = settings.shortcuts.length > 0;
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------

  enabledInput.addEventListener("change", async () => {
    settings.enabled = enabledInput.checked;
    render();
    await UVS.saveSettings(settings);
  });

  document.getElementById("open-options").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });

  UVS.onSettingsChanged((next) => {
    settings = next;
    render();
  });

  render();
  refreshStatus();
})();
