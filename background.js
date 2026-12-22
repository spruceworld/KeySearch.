const INJECTABLE_URL_RE = /^(https?|file|ftp):\/\//i;
const DEFAULT_BINDING = {
  key: "g",
  code: "KeyG",
  label: "G",
  ctrl: false,
  alt: false,
  shift: false,
  meta: false
};

async function injectIntoOpenTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }

  await Promise.allSettled(
    tabs.map((tab) => {
      if (!tab.id || !tab.url || !INJECTABLE_URL_RE.test(tab.url)) {
        return Promise.resolve();
      }
      if (
        tab.url.startsWith("https://chromewebstore.google.com/") ||
        tab.url.startsWith("https://chrome.google.com/webstore")
      ) {
        return Promise.resolve();
      }
      return chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: ["content.js"],
        injectImmediately: true
      });
    })
  );
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const existing = await chrome.storage.sync.get("snapkeyBinding");
    if (!existing.snapkeyBinding) {
      await chrome.storage.sync.set({ snapkeyBinding: DEFAULT_BINDING });
    }
  } catch {
    // Ignore storage init errors
  }
  injectIntoOpenTabs();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "SNAPKEY_SEARCH") return;

  const query = typeof message.query === "string" ? message.query.trim() : "";
  if (!query) {
    sendResponse({ ok: false });
    return;
  }

  const url = `https://www.google.com/search?q=${encodeURIComponent(query.slice(0, 500))}`;
  const createProps = { url, active: true };

  if (typeof sender.tab?.index === "number") {
    createProps.index = sender.tab.index + 1;
  }
  if (typeof sender.tab?.windowId === "number") {
    createProps.windowId = sender.tab.windowId;
  }

  chrome.tabs.create(createProps, () => {
    sendResponse({ ok: !chrome.runtime.lastError });
  });
  return true;
});
