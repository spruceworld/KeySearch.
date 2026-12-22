(() => {
  "use strict";

  if (typeof globalThis.__snapkeyCleanup === "function") {
    try {
      globalThis.__snapkeyCleanup();
    } catch {
      // Ignore cleanup errors
    }
  }

  const MAX_QUERY_LENGTH = 500;
  const DEFAULT_BINDING = {
    key: "g",
    code: "KeyG",
    label: "G",
    ctrl: false,
    alt: false,
    shift: false,
    meta: false
  };

  let binding = { ...DEFAULT_BINDING };

  const EDITABLE_SELECTOR =
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="searchbox"], [role="combobox"], .monaco-editor, .CodeMirror, .cm-editor, .ace_editor, .ql-editor, .ProseMirror';

  function loadBinding() {
    try {
      if (chrome?.storage?.sync) {
        chrome.storage.sync.get("snapkeyBinding", (res) => {
          if (chrome.runtime.lastError) return;
          if (res?.snapkeyBinding && typeof res.snapkeyBinding === "object") {
            binding = { ...DEFAULT_BINDING, ...res.snapkeyBinding };
          }
        });
      }
    } catch {
      // Keep default G
    }
  }
  loadBinding();

  const onStorageChanged = (changes, area) => {
    if (area === "sync" && changes.snapkeyBinding?.newValue) {
      binding = { ...DEFAULT_BINDING, ...changes.snapkeyBinding.newValue };
    }
  };
  try {
    chrome?.storage?.onChanged?.addListener(onStorageChanged);
  } catch {
    // Ignore
  }

  let lastShadowRoots = [];

  function collectShadowRootsFromPath(path) {
    const roots = [];
    for (const node of path) {
      if (node instanceof ShadowRoot && !roots.includes(node)) {
        roots.push(node);
      } else if (node instanceof Element && node.shadowRoot && !roots.includes(node.shadowRoot)) {
        roots.push(node.shadowRoot);
      }
    }
    return roots;
  }

  const onPointerUp = (event) => {
    if (typeof event.composedPath !== "function") return;
    const found = collectShadowRootsFromPath(event.composedPath());
    lastShadowRoots = found.length > 0 ? found : [];
  };

  const onKeyUp = (event) => {
    if (event.shiftKey && event.key.startsWith("Arrow")) {
      onPointerUp(event);
    }
  };

  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("keyup", onKeyUp, true);

  function isNodeOrAncestorEditable(startNode) {
    let cur = startNode;
    while (cur) {
      if (cur instanceof Element) {
        if (cur.isContentEditable) return true;
        if (cur.matches(EDITABLE_SELECTOR)) return true;
      }
      if (cur.parentNode) {
        cur = cur.parentNode;
      } else if (cur instanceof ShadowRoot) {
        cur = cur.host;
      } else {
        break;
      }
    }
    return false;
  }

  function extractRangeText(range) {
    if (!range) return "";
    try {
      const r = document.createRange();
      r.setStart(range.startContainer, range.startOffset);
      r.setEnd(range.endContainer, range.endOffset);
      return r.toString().trim();
    } catch {
      return "";
    }
  }

  function getSelectedTextAndSelection(event) {
    const winSel = window.getSelection();
    if (winSel) {
      const text = winSel.toString().trim();
      if (text) return { text, sel: winSel };
    }

    const candidateRoots = [
      ...collectShadowRootsFromPath(typeof event.composedPath === "function" ? event.composedPath() : []),
      ...lastShadowRoots
    ];

    const seen = new Set();
    for (const root of candidateRoots) {
      if (!root || seen.has(root)) continue;
      seen.add(root);
      if (typeof root.getSelection === "function") {
        try {
          const s = root.getSelection();
          const t = s ? s.toString().trim() : "";
          if (t) return { text: t, sel: s };
        } catch {
          // Ignore
        }
      }
    }

    if (winSel && typeof winSel.getComposedRanges === "function") {
      try {
        const rootsArr = Array.from(seen);
        const ranges =
          rootsArr.length > 0
            ? winSel.getComposedRanges({ shadowRoots: rootsArr })
            : winSel.getComposedRanges();
        if (ranges && ranges.length > 0 && !ranges[0].collapsed) {
          const t = extractRangeText(ranges[0]);
          if (t) return { text: t, sel: winSel };
        }
      } catch {
        // Ignore
      }
    }

    return { text: "", sel: null };
  }

  function matchesBinding(event) {
    if (!!event.ctrlKey !== !!binding.ctrl) return false;
    if (!!event.altKey !== !!binding.alt) return false;
    if (!!event.shiftKey !== !!binding.shift) return false;
    if (!!event.metaKey !== !!binding.meta) return false;

    const evKey = (event.key || "").toLowerCase();
    const evCode = event.code || "";

    if (binding.code && evCode === binding.code) return true;
    if (binding.key && evKey === String(binding.key).toLowerCase()) return true;
    return false;
  }

  function isSelectionInsideEditable(sel) {
    if (!sel) return false;
    if (sel.anchorNode && isNodeOrAncestorEditable(sel.anchorNode)) return true;
    if (sel.focusNode && isNodeOrAncestorEditable(sel.focusNode)) return true;
    return false;
  }

  const onKeyDown = (event) => {
    if (event.isComposing || event.repeat) return;
    if (!matchesBinding(event)) return;

    const { text, sel } = getSelectedTextAndSelection(event);
    if (!text) return;

    if (isSelectionInsideEditable(sel)) return;

    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    const target = path.length > 0 ? path[0] : event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    const query = text.slice(0, MAX_QUERY_LENGTH);

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    try {
      if (chrome?.runtime?.id) {
        chrome.runtime.sendMessage({ type: "SNAPKEY_SEARCH", query }, () => {
          void chrome.runtime.lastError;
        });
      }
    } catch {
      // Extension reloaded — silently ignore
    }
  };

  window.addEventListener("keydown", onKeyDown, true);

  globalThis.__snapkeyCleanup = () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("keyup", onKeyUp, true);
    try {
      chrome?.storage?.onChanged?.removeListener(onStorageChanged);
    } catch {
      // Ignore
    }
  };
})();
