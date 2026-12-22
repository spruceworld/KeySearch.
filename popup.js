(() => {
  "use strict";

  const DEFAULT_BINDING = {
    key: "g",
    code: "KeyG",
    label: "G",
    ctrl: false,
    alt: false,
    shift: false,
    meta: false
  };

  const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

  const keyBtn = document.getElementById("keyBtn");
  const resetBtn = document.getElementById("resetBtn");
  const hintText = document.getElementById("hintText");
  const statusBadge = document.getElementById("statusBadge");

  let recording = false;
  let savedTimer = null;

  function formatKeyLabel(event) {
    const parts = [];
    if (event.ctrlKey) parts.push("Ctrl");
    if (event.altKey) parts.push("Alt");
    if (event.shiftKey) parts.push("Shift");
    if (event.metaKey) parts.push("Cmd");

    let main = event.key;
    if (main === " ") main = "Space";
    else if (main.length === 1) main = main.toUpperCase();

    parts.push(main);
    return parts.join("+");
  }

  function renderBinding(binding) {
    keyBtn.textContent = binding?.label || "G";
    keyBtn.classList.remove("recording");
  }

  function flashHint(message, isAccent = false) {
    clearTimeout(savedTimer);
    hintText.textContent = message;
    hintText.classList.toggle("saved", isAccent);
    if (isAccent) {
      savedTimer = setTimeout(() => {
        hintText.textContent = "Click the key above to set any button you want.";
        hintText.classList.remove("saved");
      }, 2200);
    }
  }

  function saveBinding(binding) {
    chrome.storage.sync.set({ snapkeyBinding: binding }, () => {
      renderBinding(binding);
      flashHint(`Saved! Highlight text and press ${binding.label}.`, true);
    });
  }

  chrome.storage.sync.get("snapkeyBinding", (res) => {
    const current = res?.snapkeyBinding || DEFAULT_BINDING;
    renderBinding(current);
  });

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs?.[0]?.url || "";
    if (
      url.startsWith("chrome://") ||
      url.startsWith("chrome-extension://") ||
      url.startsWith("https://chromewebstore.google.com/")
    ) {
      statusBadge.textContent = "PAUSED";
      statusBadge.title = "Chrome blocks extensions on this internal page.";
    }
  });

  keyBtn.addEventListener("click", () => {
    recording = !recording;
    if (recording) {
      keyBtn.classList.add("recording");
      keyBtn.textContent = "...";
      flashHint("Press any key or combo (Esc cancels).", false);
    } else {
      chrome.storage.sync.get("snapkeyBinding", (res) => {
        renderBinding(res?.snapkeyBinding || DEFAULT_BINDING);
        flashHint("Click the key above to set any button you want.", false);
      });
    }
  });

  window.addEventListener(
    "keydown",
    (event) => {
      if (!recording) return;

      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        recording = false;
        chrome.storage.sync.get("snapkeyBinding", (res) => {
          renderBinding(res?.snapkeyBinding || DEFAULT_BINDING);
          flashHint("Cancelled — keeping current key.", false);
        });
        return;
      }

      if (MODIFIER_KEYS.has(event.key)) {
        return;
      }

      recording = false;
      const newBinding = {
        key: event.key.toLowerCase(),
        code: event.code || "",
        label: formatKeyLabel(event),
        ctrl: event.ctrlKey,
        alt: event.altKey,
        shift: event.shiftKey,
        meta: event.metaKey
      };
      saveBinding(newBinding);
    },
    true
  );

  resetBtn.addEventListener("click", () => {
    recording = false;
    saveBinding({ ...DEFAULT_BINDING });
  });
})();
