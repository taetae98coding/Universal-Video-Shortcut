/* Universal Video Shortcut - toolbar popup. */
(async () => {
  "use strict";

  const { localize, renderKeyChips, describeShortcut } = UVSUI;
  const enabledInput = document.getElementById("enabled");
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");

  localize();

  let settings = await UVS.loadSettings();

  function render() {
    enabledInput.checked = settings.enabled;
    document.body.classList.toggle("disabled", !settings.enabled);

    const shortcuts = settings.shortcuts.filter((s) => s.key);
    listEl.replaceChildren(
      ...shortcuts.map((s) => {
        const li = document.createElement("li");
        const keys = document.createElement("span");
        keys.className = "keys";
        renderKeyChips(keys, s.key);
        const desc = document.createElement("span");
        desc.className = "desc";
        desc.textContent = describeShortcut(s);
        li.append(keys, desc);
        return li;
      }),
    );
    emptyEl.hidden = shortcuts.length > 0;
  }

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
})();
