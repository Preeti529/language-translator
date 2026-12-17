(() => {
  const MAX_CHARS = 5000;
  const HISTORY_KEY = "speakpro_history_v1";
  const MAX_HISTORY = 20;

  // DOM references
  const inputSelect = document.getElementById("input-language-select");
  const outputSelect = document.getElementById("output-language-select");
  const inputTextElem = document.getElementById("input-text");
  const outputTextElem = document.getElementById("output-text");
  const inputCharsElem = document.getElementById("input-chars");
  const inputWordsElem = document.getElementById("input-words");
  const outputCharsElem = document.getElementById("output-chars");
  const detectedBadge = document.getElementById("detected-badge");
  const statusPill = document.getElementById("translate-status");
  const translitLine = document.getElementById("translit-line");

  const swapBtn = document.getElementById("swap-btn");
  const pasteBtn = document.getElementById("paste-btn");
  const clearBtn = document.getElementById("clear-btn");
  const copyBtn = document.getElementById("copy-btn");
  const copyLabel = document.getElementById("copy-label");
  const favoriteBtn = document.getElementById("favorite-btn");
  const micBtn = document.getElementById("mic-btn");
  const micLabel = document.getElementById("mic-label");
  const speakInputBtn = document.getElementById("speak-input-btn");
  const speakOutputBtn = document.getElementById("speak-output-btn");
  const speechRateSelect = document.getElementById("speech-rate");
  const uploadInput = document.getElementById("upload-document");
  const uploadTitle = document.getElementById("upload-title");
  const downloadBtn = document.getElementById("download-btn");

  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const historyToggleBtn = document.getElementById("history-toggle-btn");
  const historyPanel = document.getElementById("history-panel");
  const historyList = document.getElementById("history-list");
  const historyEmpty = document.getElementById("history-empty");
  const historyCount = document.getElementById("history-count");
  const historySearch = document.getElementById("history-search");
  const clearHistoryBtn = document.getElementById("clear-history-btn");

  const toastRegion = document.getElementById("toast-region");
  const srAnnouncer = document.getElementById("sr-announcer");
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');

  let debounceTimer = null;
  let activeController = null;
  let lastDetectedCode = null;
  let recognition = null;
  let isListening = false;

  // --- Utilities ---
  function getLanguageMeta(code) {
    return languages.find((lang) => lang.code === code) || null;
  }

  function announce(message) {
    if (typeof navigator.ariaNotify === "function") {
      navigator.ariaNotify(message);
    } else if (srAnnouncer) {
      srAnnouncer.textContent = "";
      requestAnimationFrame(() => {
        srAnnouncer.textContent = message;
      });
    }
  }

  let toastCounter = 0;

  function showToast(message, variant = "info") {
    const toast = document.createElement("div");
    const toastId = `toast-${++toastCounter}`;
    toast.id = toastId;
    toast.className = `toast toast-${variant}`;
    toast.setAttribute("popover", "manual");

    const body = document.createElement("div");
    body.className = "toast-body";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = variant === "success" ? "✓" : variant === "error" ? "!" : "i";
    const text = document.createElement("span");
    text.textContent = message;
    body.append(icon, text);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("popovertarget", toastId);
    closeBtn.setAttribute("popovertargetaction", "hide");
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.textContent = "×";

    toast.append(body, closeBtn);
    toastRegion.appendChild(toast);

    const showPopover = () => {
      if (typeof toast.showPopover === "function") {
        toast.showPopover();
      } else {
        toast.classList.add(":popover-open");
      }
    };

    const hidePopover = () => {
      if (typeof toast.hidePopover === "function") {
        try {
          toast.hidePopover();
        } catch {}
      } else {
        toast.classList.remove(":popover-open");
      }
      setTimeout(() => toast.remove(), 220);
    };

    let autoClose = setTimeout(() => {
      if (!toast.contains(document.activeElement)) {
        hidePopover();
      }
    }, 3200);

    toast.addEventListener("focusin", () => clearTimeout(autoClose));
    toast.addEventListener("focusout", () => {
      autoClose = setTimeout(hidePopover, 1800);
    });
    closeBtn.addEventListener("click", () => {
      clearTimeout(autoClose);
      hidePopover();
    });

    showPopover();
    announce(message);
  }

  // --- Theme toggle (dark-mode-toggle guide) ---
  function getSystemDark() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function getRenderedScheme() {
    const content = colorSchemeMeta?.content;
    if (content === "light" || content === "dark") return content;
    return getSystemDark() ? "dark" : "light";
  }

  themeToggleBtn.addEventListener("click", () => {
    const current = getRenderedScheme();
    const target = current === "dark" ? "light" : "dark";
    const systemScheme = getSystemDark() ? "dark" : "light";

    try {
      if (target === systemScheme) {
        localStorage.removeItem("color-scheme");
        colorSchemeMeta.content = "light dark";
      } else {
        localStorage.setItem("color-scheme", target);
        colorSchemeMeta.content = target;
      }
    } catch {
      colorSchemeMeta.content = target === systemScheme ? "light dark" : target;
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key === "color-scheme") {
      colorSchemeMeta.content =
        e.newValue === "light" || e.newValue === "dark" ? e.newValue : "light dark";
    }
  });

  // --- Language Select Population ---
  function populateSelects() {
    languages.forEach((lang) => {
      const optIn = document.createElement("option");
      optIn.value = lang.code;
      optIn.textContent = `${lang.name} (${lang.native})`;
      inputSelect.appendChild(optIn);

      if (lang.code !== "auto") {
        const optOut = document.createElement("option");
        optOut.value = lang.code;
        optOut.textContent = `${lang.name} (${lang.native})`;
        outputSelect.appendChild(optOut);
      }
    });

    inputSelect.value = "auto";
    outputSelect.value = "hi";
  }

  // --- Stats & Status ---
  function updateInputStats() {
    const text = inputTextElem.value;
    inputCharsElem.textContent = String(text.length);
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    inputWordsElem.textContent = String(words);
  }

  function updateOutputStats() {
    outputCharsElem.textContent = String(outputTextElem.value.length);
  }

  function setStatus(label, state = "idle") {
    statusPill.textContent = label;
    statusPill.className = "status-pill";
    if (state === "loading") statusPill.classList.add("is-loading");
    if (state === "error") statusPill.classList.add("is-error");
  }

  // --- Translation Engine ---
  async function translate(immediate = false) {
    const rawText = inputTextElem.value.trim();

    if (!rawText) {
      if (activeController) activeController.abort();
      outputTextElem.value = "";
      translitLine.hidden = true;
      translitLine.textContent = "";
      detectedBadge.hidden = true;
      lastDetectedCode = null;
      updateOutputStats();
      setStatus("Ready");
      return;
    }

    const sl = inputSelect.value;
    const tl = outputSelect.value;

    if (sl !== "auto" && sl === tl) {
      outputTextElem.value = inputTextElem.value;
      updateOutputStats();
      setStatus("Same language");
      return;
    }

    if (activeController) activeController.abort();
    activeController = new AbortController();

    setStatus("Translating...", "loading");

    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx` +
      `&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(rawText)}`;

    try {
      const response = await fetch(url, { signal: activeController.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();

      const segments = Array.isArray(data?.[0]) ? data[0] : [];
      const translated = segments
        .filter((seg) => Array.isArray(seg) && typeof seg[0] === "string")
        .map((seg) => seg[0])
        .join("");

      const translit = segments
        .filter((seg) => Array.isArray(seg) && typeof seg[2] === "string" && seg[2].trim())
        .map((seg) => seg[2].trim())
        .join(" ");

      outputTextElem.value = translated;
      updateOutputStats();

      if (translit) {
        translitLine.textContent = `Pronunciation: ${translit}`;
        translitLine.hidden = false;
      } else {
        translitLine.hidden = true;
        translitLine.textContent = "";
      }

      if (sl === "auto" && typeof data?.[2] === "string") {
        lastDetectedCode = data[2];
        const meta = getLanguageMeta(lastDetectedCode);
        detectedBadge.textContent = `Detected: ${meta ? meta.name : lastDetectedCode}`;
        detectedBadge.hidden = false;
      } else {
        lastDetectedCode = null;
        detectedBadge.hidden = true;
      }

      setStatus("Translated");

      if (immediate && translated) {
        saveToHistory({
          sourceCode: sl === "auto" ? lastDetectedCode || "auto" : sl,
          targetCode: tl,
          sourceText: rawText,
          translatedText: translated,
        });
      }
    } catch (err) {
      if (err.name === "AbortError") return;
      setStatus("Offline / Error", "error");
      showToast("Translation failed. Check your connection and try again.", "error");
    }
  }

  function scheduleTranslate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => translate(false), 350);
  }

  // --- Swap Languages ---
  function swapLanguages() {
    const currentIn = inputSelect.value;
    const currentOut = outputSelect.value;
    const nextIn = currentOut;
    const nextOut = currentIn === "auto" ? lastDetectedCode || "en" : currentIn;

    if (!getLanguageMeta(nextOut) || nextOut === "auto") {
      showToast("Select a specific source language to swap.", "info");
      return;
    }

    inputSelect.value = nextIn;
    outputSelect.value = nextOut;

    const prevOutput = outputTextElem.value;
    if (prevOutput.trim()) {
      inputTextElem.value = prevOutput.slice(0, MAX_CHARS);
      updateInputStats();
    }

    translate(false);
    showToast("Languages swapped", "success");
  }

  swapBtn.addEventListener("click", swapLanguages);

  // --- Input & Select Listeners ---
  inputTextElem.addEventListener("input", () => {
    if (inputTextElem.value.length > MAX_CHARS) {
      inputTextElem.value = inputTextElem.value.slice(0, MAX_CHARS);
    }
    updateInputStats();
    scheduleTranslate();
  });

  inputSelect.addEventListener("change", () => translate(false));
  outputSelect.addEventListener("change", () => translate(false));

  // --- Quick Phrases ---
  document.querySelectorAll(".phrase-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      inputTextElem.value = chip.dataset.phrase || "";
      updateInputStats();
      translate(true);
      inputTextElem.focus();
    });
  });

  // --- Copy / Paste / Clear ---
  async function copyTranslation() {
    const text = outputTextElem.value.trim();
    if (!text) {
      showToast("Nothing to copy yet.", "info");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      copyLabel.textContent = "Copied";
      showToast("Translation copied to clipboard.", "success");
      setTimeout(() => {
        copyLabel.textContent = "Copy";
      }, 1800);
    } catch {
      showToast("Clipboard access blocked by browser.", "error");
    }
  }

  copyBtn.addEventListener("click", copyTranslation);

  pasteBtn.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        showToast("Clipboard is empty.", "info");
        return;
      }
      inputTextElem.value = text.slice(0, MAX_CHARS);
      updateInputStats();
      translate(false);
      showToast("Pasted from clipboard.", "success");
    } catch {
      showToast("Clipboard paste permission denied.", "error");
    }
  });

  clearBtn.addEventListener("click", () => {
    inputTextElem.value = "";
    uploadTitle.textContent = "Upload .txt / .md";
    uploadInput.value = "";
    updateInputStats();
    translate(false);
    inputTextElem.focus();
  });

  // --- Document Upload & Download ---
  uploadInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const supportedExts = new Set(["txt", "md", "csv", "json"]);
    if (!supportedExts.has(ext) && !file.type.startsWith("text/")) {
      showToast("Please upload a plain text file (.txt, .md, .csv, or .json).", "error");
      uploadInput.value = "";
      return;
    }

    uploadTitle.textContent = file.name;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = typeof ev.target?.result === "string" ? ev.target.result : "";
      inputTextElem.value = content.slice(0, MAX_CHARS);
      updateInputStats();
      translate(true);
      showToast(`Loaded "${file.name}".`, "success");
    };
    reader.readAsText(file);
  });

  downloadBtn.addEventListener("click", () => {
    const outputText = outputTextElem.value;
    if (!outputText.trim()) {
      showToast("Translate some text before downloading.", "info");
      return;
    }
    const targetCode = outputSelect.value;
    const blob = new Blob([outputText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `translated-to-${targetCode}.txt`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Translation downloaded.", "success");
  });

  // --- Speech-to-Text (Mic) ---
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function stopListeningUI() {
    isListening = false;
    micBtn.classList.remove("is-listening");
    micBtn.setAttribute("aria-pressed", "false");
    micLabel.textContent = "Speak";
  }

  micBtn.addEventListener("click", () => {
    if (!SpeechRecognition) {
      showToast("Speech recognition is not supported in this browser.", "error");
      return;
    }

    if (isListening && recognition) {
      recognition.stop();
      stopListeningUI();
      return;
    }

    recognition = new SpeechRecognition();
    const sourceCode = inputSelect.value === "auto" ? lastDetectedCode || "en" : inputSelect.value;
    const meta = getLanguageMeta(sourceCode);
    recognition.lang = meta?.bcp47 || "en-US";
    recognition.interimResults = true;

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add("is-listening");
      micBtn.setAttribute("aria-pressed", "true");
      micLabel.textContent = "Listening...";
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join("");
      inputTextElem.value = transcript.slice(0, MAX_CHARS);
      updateInputStats();
      scheduleTranslate();
    };

    recognition.onerror = () => {
      stopListeningUI();
      showToast("Could not capture speech. Check microphone permission.", "error");
    };

    recognition.onend = () => {
      stopListeningUI();
    };

    recognition.start();
  });

  // --- Text-to-Speech (Listen / Reply) ---
  function speak(text, langCode) {
    if (!("speechSynthesis" in window)) {
      showToast("Text-to-speech is not supported in this browser.", "error");
      return;
    }
    if (!text.trim()) {
      showToast("No text available to speak.", "info");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const meta = getLanguageMeta(langCode);
    utterance.lang = meta?.bcp47 || langCode || "en-US";
    utterance.rate = Number(speechRateSelect.value) || 1;
    window.speechSynthesis.speak(utterance);
  }

  speakInputBtn.addEventListener("click", () => {
    const code = inputSelect.value === "auto" ? lastDetectedCode || "en" : inputSelect.value;
    speak(inputTextElem.value, code);
  });

  speakOutputBtn.addEventListener("click", () => {
    speak(outputTextElem.value, outputSelect.value);
  });

  // --- History Management ---
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function persistHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    } catch {}
  }

  function saveToHistory(entry) {
    const items = loadHistory();
    const duplicateIndex = items.findIndex(
      (x) =>
        x.sourceText === entry.sourceText &&
        x.targetCode === entry.targetCode &&
        x.sourceCode === entry.sourceCode
    );
    if (duplicateIndex !== -1) {
      items.splice(duplicateIndex, 1);
    }
    items.unshift({
      id: Date.now().toString(36),
      ...entry,
      createdAt: new Date().toISOString(),
    });
    const trimmed = items.slice(0, MAX_HISTORY);
    persistHistory(trimmed);
    renderHistory();
  }

  function renderHistory() {
    const items = loadHistory();
    historyCount.textContent = String(items.length);

    const query = historySearch.value.trim().toLowerCase();
    const filtered = query
      ? items.filter(
          (item) =>
            item.sourceText.toLowerCase().includes(query) ||
            item.translatedText.toLowerCase().includes(query)
        )
      : items;

    historyList.innerHTML = "";
    historyEmpty.hidden = filtered.length > 0;

    filtered.forEach((item) => {
      const li = document.createElement("li");
      li.className = "history-item";

      const top = document.createElement("div");
      top.className = "history-item-top";
      const srcName = getLanguageMeta(item.sourceCode)?.name || item.sourceCode;
      const dstName = getLanguageMeta(item.targetCode)?.name || item.targetCode;
      const pair = document.createElement("span");
      pair.textContent = `${srcName} -> ${dstName}`;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "ghost-btn danger-text";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        const next = loadHistory().filter((x) => x.id !== item.id);
        persistHistory(next);
        renderHistory();
      });

      top.append(pair, delBtn);

      const srcPreview = document.createElement("p");
      srcPreview.className = "history-item-text";
      srcPreview.textContent = item.sourceText;

      const outPreview = document.createElement("p");
      outPreview.className = "history-item-out";
      outPreview.textContent = item.translatedText;

      const actions = document.createElement("div");
      actions.className = "history-item-actions";
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "ghost-btn";
      loadBtn.textContent = "Load";
      loadBtn.addEventListener("click", () => {
        inputSelect.value = getLanguageMeta(item.sourceCode) ? item.sourceCode : "auto";
        outputSelect.value = getLanguageMeta(item.targetCode) ? item.targetCode : "en";
        inputTextElem.value = item.sourceText;
        outputTextElem.value = item.translatedText;
        updateInputStats();
        updateOutputStats();
        setStatus("Loaded from history");
        showToast("Translation loaded.", "success");
      });
      actions.appendChild(loadBtn);

      li.append(top, srcPreview, outPreview, actions);
      historyList.appendChild(li);
    });
  }

  favoriteBtn.addEventListener("click", () => {
    const src = inputTextElem.value.trim();
    const out = outputTextElem.value.trim();
    if (!src || !out) {
      showToast("Translate some text first before saving.", "info");
      return;
    }
    saveToHistory({
      sourceCode: inputSelect.value === "auto" ? lastDetectedCode || "auto" : inputSelect.value,
      targetCode: outputSelect.value,
      sourceText: src,
      translatedText: out,
    });
    showToast("Saved to translation history.", "success");
  });

  historyToggleBtn.addEventListener("click", () => {
    const nextHidden = !historyPanel.hidden;
    historyPanel.hidden = nextHidden;
    historyToggleBtn.setAttribute("aria-expanded", String(!nextHidden));
  });

  historySearch.addEventListener("input", renderHistory);

  clearHistoryBtn.addEventListener("click", () => {
    persistHistory([]);
    renderHistory();
    showToast("Translation history cleared.", "success");
  });

  // --- Keyboard Shortcuts ---
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      translate(true);
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      swapLanguages();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
      e.preventDefault();
      copyTranslation();
    }
  });

  // --- Init ---
  populateSelects();
  updateInputStats();
  updateOutputStats();
  renderHistory();
})();
