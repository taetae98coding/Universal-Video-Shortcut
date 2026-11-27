/* Universal Video Shortcut - service worker. */
importScripts("../shared/settings.js");

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // Seed default shortcuts (or migrate/normalize existing ones).
  const settings = await UVS.loadSettings();
  await UVS.saveSettings(settings);

  // Show the shortcut editor on first install so users see what is available.
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    await chrome.runtime.openOptionsPage();
  }
});
