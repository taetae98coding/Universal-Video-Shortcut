/* Universal Video Shortcut - options page. */
(async () => {
  "use strict";

  const { t, localize, renderKeyChips } = UVSUI;

  const $ = (sel) => document.querySelector(sel);
  const listEl = $("#list");
  const emptyEl = $("#empty");
  const template = $("#row-template");
  const toastEl = $("#toast");

  localize();

  let settings = await UVS.loadSettings();
  /** id of the shortcut whose key is being recorded */
  let recordingId = null;

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  let saveTimer = null;
  let toastTimer = null;
  /** Ignore the storage echo of our own writes so we don't re-render mid-edit. */
  let pendingWrites = 0;

  function save({ immediate = false } = {}) {
    clearTimeout(saveTimer);
    const run = async () => {
      saveTimer = null;
      pendingWrites++;
      try {
        await UVS.saveSettings(settings);
      } finally {
        setTimeout(() => pendingWrites--, 50);
      }
      toastEl.classList.add("visible");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove("visible"), 1200);
    };
    saveTimer = null;
    if (immediate) run();
    else saveTimer = setTimeout(run, 300);
  }

  // Keep multiple open settings pages / the popup in sync.
  UVS.onSettingsChanged((next) => {
    if (pendingWrites > 0 || saveTimer || recordingId) return;
    settings = next;
    render();
  });

  // ---------------------------------------------------------------------------
  // General settings
  // ---------------------------------------------------------------------------

  for (const name of ["enabled", "showOverlay"]) {
    const input = document.getElementById(name);
    input.addEventListener("change", () => {
      settings[name] = input.checked;
      save({ immediate: true });
    });
  }

  // ---------------------------------------------------------------------------
  // Shortcut list
  // ---------------------------------------------------------------------------

  const findShortcut = (id) => settings.shortcuts.find((s) => s.id === id);

  function valueLabelKey(action) {
    if (UVS.ACTIONS[action].unit === "seconds") return "valueLabel_seconds";
    return action === "speedUp" || action === "speedDown" ? "valueLabel_step" : "valueLabel_rate";
  }

  function buildRow(shortcut) {
    const frag = template.content.cloneNode(true);
    localize(frag);
    const li = frag.querySelector("li");
    li.dataset.id = shortcut.id;

    const select = li.querySelector(".action");
    for (const action of UVS.ACTION_ORDER) {
      select.append(new Option(t(`action_${action}`), action));
    }
    return li;
  }

  /** Update a row's DOM to reflect its shortcut. */
  function fillRow(li, shortcut) {
    const def = UVS.ACTIONS[shortcut.action];

    li.querySelector(".action").value = shortcut.action;

    const valueInput = li.querySelector(".value");
    valueInput.min = def.min;
    valueInput.max = def.max;
    valueInput.step = def.step;
    if (document.activeElement !== valueInput) valueInput.value = shortcut.value;
    li.querySelector(".value-label").textContent = t(valueLabelKey(shortcut.action));
    li.querySelector(".unit").textContent = t(`unit_${def.unit}`);

    const keyButton = li.querySelector(".key-button");
    const recording = recordingId === shortcut.id;
    keyButton.classList.toggle("recording", recording);
    keyButton.setAttribute("aria-pressed", String(recording));
    if (recording) {
      keyButton.textContent = t("key_recording");
    } else {
      renderKeyChips(keyButton, shortcut.key);
    }
    li.querySelector(".clear-key").hidden = !shortcut.key || recording;

    const tapOption = li.querySelector(".tap-option");
    tapOption.hidden = shortcut.action !== "holdSpeed";
    li.querySelector(".tap").checked = !!shortcut.tapToPlayPause;
  }

  function updateWarnings() {
    const seen = new Map();
    for (const s of settings.shortcuts) {
      const li = listEl.querySelector(`li[data-id="${CSS.escape(s.id)}"]`);
      if (!li) continue;
      const warning = li.querySelector(".warning");
      let message = "";
      if (!s.key) {
        message = t("warn_no_key");
      } else {
        const sig = UVS.keySignature(s.key);
        if (seen.has(sig)) message = t("warn_conflict");
        else seen.set(sig, s.id);
      }
      warning.textContent = message;
      warning.hidden = !message;
      li.classList.toggle("has-conflict", message === t("warn_conflict"));
    }
  }

  function render() {
    $("#enabled").checked = settings.enabled;
    $("#showOverlay").checked = settings.showOverlay;
    document.body.classList.toggle("disabled", !settings.enabled);

    // Reuse existing rows (keeps focus) and drop removed ones.
    const existing = new Map([...listEl.children].map((li) => [li.dataset.id, li]));
    const rows = settings.shortcuts.map((s) => {
      const li = existing.get(s.id) ?? buildRow(s);
      existing.delete(s.id);
      fillRow(li, s);
      return li;
    });
    for (const li of existing.values()) li.remove();
    rows.forEach((li, i) => {
      if (listEl.children[i] !== li) listEl.insertBefore(li, listEl.children[i] ?? null);
    });

    emptyEl.hidden = settings.shortcuts.length > 0;
    updateWarnings();
  }

  function refreshRow(id) {
    const li = listEl.querySelector(`li[data-id="${CSS.escape(id)}"]`);
    const s = findShortcut(id);
    if (li && s) fillRow(li, s);
    updateWarnings();
  }

  // Event delegation for all rows.
  listEl.addEventListener("change", (e) => {
    const li = e.target.closest("li.shortcut");
    const s = li && findShortcut(li.dataset.id);
    if (!s) return;

    if (e.target.matches(".action")) {
      s.action = e.target.value;
      s.value = UVS.ACTIONS[s.action].defaultValue;
      if (s.action === "holdSpeed") s.tapToPlayPause ??= true;
      else delete s.tapToPlayPause;
    } else if (e.target.matches(".value")) {
      s.value = UVS.clampValue(s.action, e.target.value);
      e.target.value = s.value;
    } else if (e.target.matches(".tap")) {
      s.tapToPlayPause = e.target.checked;
    } else {
      return;
    }
    refreshRow(s.id);
    save();
  });

  listEl.addEventListener("input", (e) => {
    if (!e.target.matches(".value")) return;
    const s = findShortcut(e.target.closest("li.shortcut").dataset.id);
    const n = Number(e.target.value);
    if (s && e.target.value !== "" && Number.isFinite(n)) {
      s.value = UVS.clampValue(s.action, n);
      save();
    }
  });

  listEl.addEventListener("click", (e) => {
    const li = e.target.closest("li.shortcut");
    const s = li && findShortcut(li.dataset.id);
    if (!s) return;

    if (e.target.closest(".key-button")) {
      if (recordingId === s.id) stopRecording();
      else startRecording(s.id);
    } else if (e.target.closest(".clear-key")) {
      s.key = null;
      refreshRow(s.id);
      save({ immediate: true });
    } else if (e.target.closest(".delete")) {
      if (recordingId === s.id) recordingId = null;
      settings.shortcuts = settings.shortcuts.filter((x) => x.id !== s.id);
      render();
      save({ immediate: true });
    }
  });

  // ---------------------------------------------------------------------------
  // Key recording
  // ---------------------------------------------------------------------------

  function startRecording(id) {
    const prev = recordingId;
    recordingId = id;
    if (prev) refreshRow(prev);
    refreshRow(id);
    listEl.querySelector(`li[data-id="${CSS.escape(id)}"] .key-button`)?.focus();
  }

  function stopRecording() {
    const id = recordingId;
    recordingId = null;
    if (id) refreshRow(id);
  }

  document.addEventListener(
    "keydown",
    (e) => {
      if (!recordingId) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || UVS.isModifierCode(e.code)) return;

      if (e.code === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        stopRecording();
        return;
      }
      const s = findShortcut(recordingId);
      if (s) {
        s.key = UVS.normalizeKey(e);
        save({ immediate: true });
      }
      stopRecording();
    },
    true,
  );

  // Clicking anywhere else cancels recording.
  document.addEventListener("pointerdown", (e) => {
    if (recordingId && !e.target.closest(".key-button")) stopRecording();
  });
  window.addEventListener("blur", () => recordingId && stopRecording());

  // ---------------------------------------------------------------------------
  // Toolbar
  // ---------------------------------------------------------------------------

  $("#add").addEventListener("click", () => {
    const s = UVS.createShortcut("seekForward");
    settings.shortcuts.push(s);
    render();
    save({ immediate: true });
    startRecording(s.id);
    listEl.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  $("#reset").addEventListener("click", () => {
    if (!confirm(t("confirm_reset"))) return;
    recordingId = null;
    settings = { ...UVS.createDefaultSettings(), enabled: settings.enabled, showOverlay: settings.showOverlay };
    listEl.replaceChildren();
    render();
    save({ immediate: true });
  });

  render();
})();
