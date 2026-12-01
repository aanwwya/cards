(function () {
  "use strict";

  const KEY = "digitalLetters.v1";
  const WELCOME_KEY = "digitalLetters.welcomed";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const fmtDate = (d) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  const COLORS = ["#ffd34d", "#ffc23c", "#63c4f0", "#2e8ec9", "#a6e05b", "#fff3b0", "#f4e0b5"];
  const THEME_COLORS = {
    meadow: { light: "#3fa9e2", dark: "#14243f" },
    dusk: { light: "#c9587a", dark: "#2a1d3f" },
    night: { light: "#0b1730", dark: "#0b1730" },
    frost: { light: "#bfe6f7", dark: "#2a3a46" }
  };
  const SCENES = ["meadow", "dusk", "night", "frost"];

  let state = loadState();
  let audioCtx = null;
  let master = null;
  let incoming = null;
  let lastPayload = null;
  let reading = false;

  const els = {};
  const EDITABLES = ["lTitle", "lSalutation", "lBody", "lPs", "lWish", "lSign"];

  function blankDraft(recipient, sender) {
    return {
      title: "",
      salutation: "Dear " + (recipient || "you") + ",",
      body: "",
      ps: "",
      wish: "With love,",
      sign: sender || "me"
    };
  }

  function loadState() {
    let s = {};
    try {
      s = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (err) {
      s = {};
    }
    if (typeof s.recipient !== "string" || !s.recipient.trim()) s.recipient = "you";
    if (typeof s.sender !== "string" || !s.sender.trim()) s.sender = "me";
    if (typeof s.muted !== "boolean") s.muted = false;
    if (s.theme !== "light" && s.theme !== "dark") s.theme = "light";
    if (!SCENES.includes(s.scene)) s.scene = "meadow";
    if (!Array.isArray(s.saved)) s.saved = [];
    if (!s.draft || typeof s.draft !== "object") s.draft = blankDraft(s.recipient, s.sender);
    ["title", "salutation", "body", "ps", "wish", "sign"].forEach((k) => {
      if (typeof s.draft[k] !== "string") s.draft[k] = "";
    });
    persist(s);
    return s;
  }

  function persist(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s || state));
    } catch (err) {
      /* storage can be unavailable; the site still works for the session */
    }
  }

  function cacheEls() {
    els.openTitle = $("#openTitle");
    els.openBtn = $("#openBtn");
    els.hint = $("#hint");
    els.plaqueKicker = $("#plaqueKicker");
    els.letterCount = $("#letterCount");
    els.themeBtn = $("#themeBtn");
    els.sceneBtn = $("#sceneBtn");
    els.looksOverlay = $("#looksOverlay");
    els.embers = $("#embers");
    els.letterOverlay = $("#letterOverlay");
    els.parchment = $("#parchment");
    els.lDate = $("#lDate");
    els.lTitle = $("#lTitle");
    els.lSalutation = $("#lSalutation");
    els.lBody = $("#lBody");
    els.lPs = $("#lPs");
    els.lWish = $("#lWish");
    els.lSign = $("#lSign");
    els.lSeal = $("#lSeal");
    els.archiveOverlay = $("#archiveOverlay");
    els.archiveGrid = $("#archiveGrid");
    els.personalizeOverlay = $("#personalizeOverlay");
    els.inputRecipient = $("#inputRecipient");
    els.inputSender = $("#inputSender");
    els.soundBtn = $("#soundBtn");
    els.fxLayer = $("#fxLayer");
    els.toast = $("#toast");
    els.shareOverlay = $("#shareOverlay");
    els.shareLink = $("#shareLink");
    els.shareNote = $("#shareNote");
    els.editHint = $("#editHint");
    els.shareBtn = $("#shareBtn");
    els.saveBtn = $("#saveBtn");
    els.newBtn = $("#newBtn");
    els.closeShare = $("#closeShare");
    els.copyLink = $("#copyLink");
    els.previewLink = $("#previewLink");
  }

  function init() {
    cacheEls();
    applyAppearance();
    buildEmbers();
    bindEvents();
    applySoundState();
    loadIncoming();
    renderScene();
    renderArchive();
    setupParallax();
    maybeWelcome();
    if (incoming) {
      setTimeout(() => showLetter(incoming, true), 750);
    }
  }

  function bindEvents() {
    els.openBtn.addEventListener("click", handleOpen);
    $("#themeBtn").addEventListener("click", toggleTheme);
    $("#sceneBtn").addEventListener("click", openLooks);
    $("#closeLooks").addEventListener("click", () => closeOverlay(els.looksOverlay));
    $$(".scene-swatch").forEach((btn) => {
      btn.addEventListener("click", () => selectScene(btn.dataset.scene));
    });
    $$(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => selectTheme(btn.dataset.theme));
    });
    $("#closeLetter").addEventListener("click", () => closeOverlay(els.letterOverlay));
    $("#closeArchive").addEventListener("click", () => closeOverlay(els.archiveOverlay));
    $("#closePersonalize").addEventListener("click", () => closeOverlay(els.personalizeOverlay));
    els.shareBtn.addEventListener("click", shareLetter);
    els.saveBtn.addEventListener("click", saveLetter);
    els.newBtn.addEventListener("click", newLetter);
    els.closeShare.addEventListener("click", () => closeOverlay(els.shareOverlay));
    els.copyLink.addEventListener("click", copyLink);
    els.previewLink.addEventListener("click", previewLink);
    $("#archiveBtn").addEventListener("click", openArchive);
    $("#personalizeBtn").addEventListener("click", openPersonalize);
    $("#savePersonalize").addEventListener("click", savePersonalize);
    $("#resetProgress").addEventListener("click", resetProgress);
    els.soundBtn.addEventListener("click", toggleSound);

    [els.letterOverlay, els.archiveOverlay, els.shareOverlay, els.looksOverlay, els.personalizeOverlay].forEach((ov) => {
      ov.addEventListener("click", (e) => {
        if (e.target === ov) closeOverlay(ov);
      });
    });

    EDITABLES.forEach((id) => {
      const el = els[id];
      if (!el) return;
      el.addEventListener("input", () => {
        syncPlaceholder(el);
        updateDraftFromDom();
        updateSeal();
      });
      el.addEventListener("paste", (e) => {
        const clipboard = e.clipboardData || window.clipboardData;
        if (!clipboard) return;
        e.preventDefault();
        const text = clipboard.getData("text/plain");
        document.execCommand("insertText", false, text);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (isOpen(els.personalizeOverlay)) closeOverlay(els.personalizeOverlay);
        else if (isOpen(els.looksOverlay)) closeOverlay(els.looksOverlay);
        else if (isOpen(els.shareOverlay)) closeOverlay(els.shareOverlay);
        else if (isOpen(els.archiveOverlay)) closeOverlay(els.archiveOverlay);
        else if (isOpen(els.letterOverlay)) closeOverlay(els.letterOverlay);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && isOpen(els.letterOverlay)) {
        e.preventDefault();
        shareLetter();
      }
      if (e.key === "Enter" && document.activeElement === els.openBtn) handleOpen();
    });

    $$(".icon-btn").forEach((btn) => {
      btn.addEventListener("click", () => playSfx("click"));
    });

    els.inputRecipient.addEventListener("keydown", (e) => {
      if (e.key === "Enter") savePersonalize();
    });
    els.inputSender.addEventListener("keydown", (e) => {
      if (e.key === "Enter") savePersonalize();
    });

    window.addEventListener("pointerdown", initAudio, { once: true });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume();
      }
    });
    window.addEventListener("hashchange", () => {
      loadIncoming();
      renderScene();
      if (incoming) showLetter(incoming, true);
    });
  }

  function renderScene() {
    els.letterCount.textContent = state.saved.length;
    if (incoming) {
      els.openBtn.querySelector("span").textContent = "Read the letter";
      els.hint.textContent = "A little letter has arrived for you.";
      els.plaqueKicker.textContent = "A LETTER ARRIVED";
      els.openBtn.setAttribute("aria-label", "Read the letter");
    } else {
      els.openBtn.querySelector("span").textContent = "Write a little letter";
      els.hint.textContent = "Type it, then send the link to your favorite person.";
      els.plaqueKicker.textContent = "CLAN MAIL";
      els.openBtn.setAttribute("aria-label", "Write a little letter");
    }
  }

  function applyAppearance() {
    const root = document.documentElement;
    root.dataset.theme = state.theme;
    root.dataset.scene = state.scene;
    const meta = $('meta[name="theme-color"]');
    if (meta) {
      const colors = THEME_COLORS[state.scene] || THEME_COLORS.meadow;
      meta.setAttribute("content", colors[state.theme] || colors.light);
    }
    if (els.themeBtn) {
      els.themeBtn.title = state.theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    }
    $$(".seg-btn").forEach((btn) => {
      const active = btn.dataset.theme === state.theme;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    $$(".scene-swatch").forEach((btn) => {
      const active = btn.dataset.scene === state.scene;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    persist();
    applyAppearance();
  }

  function selectTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    state.theme = theme;
    persist();
    applyAppearance();
    playSfx("click");
  }

  function openLooks() {
    openOverlay(els.looksOverlay);
    playSfx("click");
  }

  function selectScene(scene) {
    if (!SCENES.includes(scene)) return;
    state.scene = scene;
    persist();
    applyAppearance();
    playSfx("sparkle");
  }

  function fieldText(el) {
    let t = el.innerText || el.textContent || "";
    t = t.replace(/\u200B/g, "").replace(/\u00A0/g, " ").replace(/\r\n/g, "\n");
    return t.replace(/\n{3,}/g, "\n\n").trim();
  }

  function syncPlaceholder(el) {
    el.classList.toggle("is-empty", fieldText(el).length === 0);
  }

  function syncAllPlaceholders() {
    EDITABLES.forEach((id) => {
      if (els[id]) syncPlaceholder(els[id]);
    });
  }

  function updateSeal() {
    const name = fieldText(els.lSign).replace(/[^A-Za-z0-9]/g, "");
    els.lSeal.textContent = name ? name.charAt(0).toUpperCase() : "\u2665";
  }

  function updateDraftFromDom() {
    state.draft = {
      title: fieldText(els.lTitle),
      salutation: fieldText(els.lSalutation),
      body: fieldText(els.lBody),
      ps: fieldText(els.lPs),
      wish: fieldText(els.lWish),
      sign: fieldText(els.lSign)
    };
    persist();
  }

  function fillComposer(draft, dateValue) {
    els.lTitle.textContent = draft.title || "";
    els.lSalutation.textContent = draft.salutation || "";
    els.lBody.textContent = draft.body || "";
    els.lPs.textContent = draft.ps || "";
    els.lWish.textContent = draft.wish || "";
    els.lSign.textContent = draft.sign || "";
    els.lDate.textContent = fmtDate(dateValue ? new Date(dateValue) : new Date());
    syncAllPlaceholders();
    updateSeal();
  }

  function setReading(on) {
    reading = !!on;
    els.parchment.classList.toggle("reading", reading);
    EDITABLES.forEach((id) => {
      const el = els[id];
      if (!el) return;
      el.setAttribute("contenteditable", reading ? "false" : "true");
    });
    if (els.editHint) {
      els.editHint.textContent = reading ? "A little letter for you" : "Click any line to write";
    }
    els.shareBtn.textContent = reading ? "Copy letter" : "Share letter";
    els.saveBtn.hidden = reading;
    els.newBtn.textContent = reading ? "Write one back" : "New";
  }

  function openComposer(draft) {
    const source = draft && typeof draft === "object" ? draft : state.draft;
    setReading(false);
    fillComposer(source, source.date);
    openOverlay(els.letterOverlay);
    playSfx("fanfare");
    requestAnimationFrame(() => {
      const inner = els.parchment.querySelector(".parchment-inner");
      if (inner) inner.scrollTop = 0;
      setTimeout(() => focusEnd(els.lTitle), 320);
    });
  }

  function showLetter(payload, fresh) {
    lastPayload = payload;
    setReading(true);
    fillComposer(payload, payload.ts);
    openOverlay(els.letterOverlay);
    playSfx(fresh ? "fanfare" : "sparkle");
    requestAnimationFrame(() => {
      const inner = els.parchment.querySelector(".parchment-inner");
      if (inner) inner.scrollTop = 0;
    });
  }

  function focusEnd(el) {
    if (!el) return;
    el.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (err) {
      /* ignore */
    }
  }

  function handleOpen() {
    initAudio();
    if (isOpen(els.letterOverlay) || isOpen(els.shareOverlay)) return;
    if (incoming) {
      showLetter(incoming, true);
      return;
    }
    confetti(18);
    openComposer();
  }

  function composeText(d) {
    const parts = [];
    if (d.title) parts.push(d.title);
    if (d.salutation) parts.push(d.salutation);
    if (d.body) parts.push(d.body);
    if (d.ps) parts.push(d.ps);
    const sign = [d.wish, d.sign].filter(Boolean).join("\n");
    if (sign) parts.push(sign);
    return parts.join("\n\n");
  }

  function composePayload(d) {
    return {
      title: d.title,
      salutation: d.salutation,
      body: d.body,
      ps: d.ps,
      wish: d.wish,
      sign: d.sign,
      ts: Date.now()
    };
  }

  function shareLetter() {
    if (reading) {
      copyText(composeText(lastPayload || state.draft), "Letter copied to your clipboard.");
      return;
    }

    updateDraftFromDom();
    const d = state.draft;
    const text = composeText(d);
    if (!text.trim()) {
      toast("Write a little something first.");
      playSfx("pop");
      return;
    }

    lastPayload = composePayload(d);
    const url = location.href.split("#")[0] + "#l=" + encodePayload(lastPayload);
    updateShareNote();

    if (!els.shareLink) {
      copyText(url, "Link copied to your clipboard.");
      return;
    }

    els.shareLink.value = url;
    openOverlay(els.shareOverlay);
    playSfx("fanfare");
    setTimeout(() => {
      els.shareLink.focus();
      els.shareLink.select();
    }, 320);
  }

  function updateShareNote() {
    if (!els.shareNote) return;
    const local =
      location.protocol === "file:" ||
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/i.test(location.hostname);
    els.shareNote.textContent = local
      ? "Heads up: this is running locally, so the link only opens on this device until the site is online."
      : "Everything lives inside the link. Nothing is uploaded anywhere.";
  }

  function copyLink() {
    if (!els.shareLink || !els.shareLink.value) return;
    copyText(els.shareLink.value, "Link copied. Send it to your person.");
    playSfx("click");
  }

  function previewLink() {
    if (!lastPayload) return;
    closeOverlay(els.shareOverlay);
    setTimeout(() => showLetter(lastPayload, false), 240);
  }

  function copyText(text, okMessage) {
    const ok = okMessage || "Copied to your clipboard.";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast(ok),
        () => fallbackCopy(text, ok)
      );
    } else {
      fallbackCopy(text, ok);
    }
  }

  function fallbackCopy(text, okMessage) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      toast(okMessage || "Copied to your clipboard.");
    } catch (err) {
      toast("Could not copy. You can select the text by hand.");
    }
    document.body.removeChild(area);
  }

  function encodePayload(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodePayload(str) {
    let s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function cleanField(v, max) {
    return typeof v === "string" ? v.slice(0, max) : "";
  }

  function sanitizePayload(p) {
    if (!p || typeof p !== "object") return null;
    const clean = {
      title: cleanField(p.title, 160),
      salutation: cleanField(p.salutation, 160),
      body: cleanField(p.body, 4000),
      ps: cleanField(p.ps, 1000),
      wish: cleanField(p.wish, 160),
      sign: cleanField(p.sign, 80),
      ts: Number(p.ts) || Date.now()
    };
    if (!clean.body.trim() && !clean.title.trim()) return null;
    return clean;
  }

  function loadIncoming() {
    const match = (location.hash || "").match(/[#&]l=([^&]+)/);
    if (!match) {
      incoming = null;
      return;
    }
    try {
      incoming = sanitizePayload(decodePayload(match[1]));
    } catch (err) {
      incoming = null;
    }
  }

  function saveLetter() {
    if (reading) return;
    updateDraftFromDom();
    const d = state.draft;
    if (!d.title && !d.body && !d.ps) {
      toast("Write a little something first.");
      playSfx("pop");
      return;
    }
    state.saved.unshift(
      Object.assign({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), date: new Date().toISOString() }, d)
    );
    persist();
    renderScene();
    renderArchive();
    bumpLetterCount();
    toast("Letter saved to your collection.");
    playSfx("sparkle");
  }

  function newLetter() {
    if (reading) {
      const to = (lastPayload && lastPayload.sign) || "you";
      const from = ((lastPayload && lastPayload.salutation) || "")
        .replace(/^Dear\s+/i, "")
        .replace(/,\s*$/, "") || "me";
      incoming = null;
      state.draft = blankDraft(to, from);
      persist();
      renderScene();
      openComposer(state.draft);
      toast("Write one back.");
      return;
    }
    updateDraftFromDom();
    const d = state.draft;
    const hasContent = d.title || d.body || d.ps;
    if (hasContent && !window.confirm("Start a new letter? Your current one will be cleared.")) return;
    state.draft = blankDraft(state.recipient, state.sender);
    persist();
    fillComposer(state.draft);
    focusEnd(els.lTitle);
    toast("A fresh page. Write something lovely.");
    playSfx("click");
  }

  function openArchive() {
    renderArchive();
    openOverlay(els.archiveOverlay);
    playSfx("click");
  }

  function renderArchive() {
    els.archiveGrid.innerHTML = "";

    if (!state.saved.length) {
      const empty = document.createElement("p");
      empty.className = "archive-empty";
      empty.textContent = "No saved letters yet. Write one and press Save.";
      els.archiveGrid.appendChild(empty);
      return;
    }

    state.saved.forEach((letter) => {
      const card = document.createElement("div");
      card.className = "letter-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");

      const title = document.createElement("span");
      title.className = "lc-title";
      title.textContent = letter.title || "Untitled letter";

      const date = document.createElement("span");
      date.className = "lc-date";
      date.textContent = fmtDate(new Date(letter.date));

      const preview = document.createElement("span");
      preview.className = "lc-preview";
      const body = (letter.body || "").replace(/\s+/g, " ").trim();
      preview.textContent = body ? body.slice(0, 110) + (body.length > 110 ? "\u2026" : "") : "No words yet.";

      const del = document.createElement("button");
      del.className = "lc-del";
      del.type = "button";
      del.title = "Delete letter";
      del.setAttribute("aria-label", "Delete letter");
      del.innerHTML = "&times;";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSaved(letter.id);
      });

      const open = () => {
        closeOverlay(els.archiveOverlay);
        setTimeout(() => openComposer(letter), 220);
      };
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });

      card.appendChild(title);
      card.appendChild(date);
      card.appendChild(preview);
      card.appendChild(del);
      els.archiveGrid.appendChild(card);
    });
  }

  function deleteSaved(id) {
    state.saved = state.saved.filter((l) => l.id !== id);
    persist();
    renderScene();
    renderArchive();
    toast("Letter deleted.");
    playSfx("click");
  }

  function openPersonalize() {
    els.inputRecipient.value = state.recipient;
    els.inputSender.value = state.sender;
    openOverlay(els.personalizeOverlay);
    playSfx("click");
    setTimeout(() => els.inputRecipient.focus(), 260);
  }

  function savePersonalize() {
    const oldRecipient = state.recipient;
    const oldSender = state.sender;
    const recipient = els.inputRecipient.value.trim().slice(0, 24) || "you";
    const sender = els.inputSender.value.trim().slice(0, 24) || "me";

    if (isOpen(els.letterOverlay)) updateDraftFromDom();

    state.recipient = recipient;
    state.sender = sender;

    if (!state.draft.salutation || state.draft.salutation === "Dear " + oldRecipient + ",") {
      state.draft.salutation = "Dear " + recipient + ",";
    }
    if (!state.draft.sign || state.draft.sign === oldSender) {
      state.draft.sign = sender;
    }

    persist();
    closeOverlay(els.personalizeOverlay);
    toast("Saved. Your letters will feel a little more personal.");
    playSfx("sparkle");

    if (isOpen(els.letterOverlay)) fillComposer(state.draft);
  }

  function resetProgress() {
    const sure = window.confirm("Clear all your saved letters? This cannot be undone.");
    if (!sure) return;
    state.saved = [];
    state.draft = blankDraft(state.recipient, state.sender);
    persist();
    renderScene();
    renderArchive();
    closeOverlay(els.personalizeOverlay);
    toast("Cleared. A fresh page is waiting.");
  }

  function openOverlay(el) {
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("visible"));
    syncScrollLock();
  }

  function closeOverlay(el) {
    if (el === els.letterOverlay && isOpen(el) && !reading) updateDraftFromDom();
    el.classList.remove("visible");
    syncScrollLock();
    setTimeout(() => {
      if (!el.classList.contains("visible")) el.hidden = true;
    }, 340);
  }

  function isOpen(el) {
    return !el.hidden && el.classList.contains("visible");
  }

  function syncScrollLock() {
    const anyOpen = [els.letterOverlay, els.archiveOverlay, els.shareOverlay, els.looksOverlay, els.personalizeOverlay].some(
      (el) => !el.hidden
    );
    document.body.classList.toggle("no-scroll", anyOpen);
  }

  function bumpLetterCount() {
    els.letterCount.textContent = state.saved.length;
    const pill = $(".resource");
    if (!pill) return;
    pill.classList.remove("bump");
    void pill.offsetWidth;
    pill.classList.add("bump");
  }

  function buildEmbers() {
    if (!els.embers) return;
    els.embers.innerHTML = "";
    for (let i = 0; i < 14; i++) {
      const dot = document.createElement("span");
      dot.className = "ember";
      const size = 3 + Math.random() * 4;
      dot.style.left = Math.random() * 100 + "%";
      dot.style.width = size + "px";
      dot.style.height = size + "px";
      dot.style.animationDuration = 6 + Math.random() * 6 + "s";
      dot.style.animationDelay = -Math.random() * 12 + "s";
      els.embers.appendChild(dot);
    }
  }

  function confetti(count) {
    if (!els.fxLayer) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti";
      const size = 6 + Math.random() * 8;
      piece.style.left = Math.random() * 100 + "vw";
      piece.style.width = size + "px";
      piece.style.height = size * (1.1 + Math.random()) + "px";
      piece.style.background = COLORS[Math.floor(Math.random() * COLORS.length)];
      piece.style.animationDuration = 2.6 + Math.random() * 1.8 + "s";
      piece.style.animationDelay = Math.random() * 0.35 + "s";
      piece.style.borderRadius = Math.random() > 0.6 ? "50%" : "2px";
      els.fxLayer.appendChild(piece);
      setTimeout(() => piece.remove(), 5200);
    }
  }

  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(els.toast._timer);
    els.toast._timer = setTimeout(() => els.toast.classList.remove("show"), 2800);
  }

  function maybeWelcome() {
    if (incoming) return;
    let seen = false;
    try {
      seen = localStorage.getItem(WELCOME_KEY) === "1";
    } catch (err) {
      seen = true;
    }
    if (seen) return;
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch (err) {
      /* ignore */
    }
    setTimeout(() => toast("Welcome. Write your first little letter."), 1100);
  }

  function setupParallax() {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let px = 0;
    let py = 0;
    let raf = null;

    window.addEventListener("pointermove", (e) => {
      px = (e.clientX / window.innerWidth - 0.5) * 2;
      py = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = null;
          const root = document.documentElement.style;
          root.setProperty("--px", px.toFixed(3));
          root.setProperty("--py", py.toFixed(3));
        });
      }
    });
  }

  function initAudio() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audioCtx = new AC();
      master = audioCtx.createGain();
      master.gain.value = state.muted ? 0 : 0.32;
      master.connect(audioCtx.destination);
    } catch (err) {
      audioCtx = null;
    }
  }

  function applySoundState() {
    if (!els.soundBtn) return;
    els.soundBtn.classList.toggle("muted", state.muted);
    els.soundBtn.setAttribute("aria-pressed", String(!state.muted));
    els.soundBtn.title = state.muted ? "Sound is off" : "Sound is on";
  }

  function toggleSound() {
    initAudio();
    state.muted = !state.muted;
    persist();
    if (master) master.gain.value = state.muted ? 0 : 0.32;
    applySoundState();
    if (!state.muted) playSfx("sparkle");
  }

  function tone(freq, dur, opts) {
    if (!audioCtx || state.muted) return;
    const o = opts || {};
    const t0 = audioCtx.currentTime + (o.delay || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
    const vol = o.vol || 0.15;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, cutoff, delay) {
    if (!audioCtx || state.muted) return;
    const len = Math.floor(audioCtx.sampleRate * dur);
    const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff || 400;
    const gain = audioCtx.createGain();
    gain.gain.value = vol || 0.2;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(audioCtx.currentTime + (delay || 0));
  }

  function playSfx(name) {
    initAudio();
    if (!audioCtx || state.muted) return;
    switch (name) {
      case "click":
        tone(640, 0.07, { type: "square", vol: 0.06, slideTo: 920 });
        break;
      case "pop":
        tone(520, 0.1, { type: "sine", vol: 0.1, slideTo: 900 });
        break;
      case "rumble":
        noiseBurst(0.9, 0.18, 220);
        tone(70, 0.8, { type: "sine", vol: 0.1, slideTo: 48 });
        break;
      case "sparkle":
        [1568, 1975, 2349].forEach((f, i) =>
          tone(f, 0.2, { type: "sine", vol: 0.08, delay: i * 0.055 })
        );
        break;
      case "open":
        [523, 659, 784, 1046].forEach((f, i) =>
          tone(f, 0.32, { type: "triangle", vol: 0.13, delay: i * 0.08 })
        );
        noiseBurst(0.6, 0.08, 6000);
        break;
      case "fanfare":
        [392, 523, 659, 784, 1046].forEach((f, i) =>
          tone(f, 0.36, { type: "triangle", vol: 0.12, delay: i * 0.11 })
        );
        break;
      default:
        break;
    }
  }

  init();
})();
