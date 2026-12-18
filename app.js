(() => {
  "use strict";

  const STORAGE_KEYS = {
    MEMORIES: "dk_ai_memories_v1",
    SESSIONS: "dk_ai_sessions_v1",
    SETTINGS: "dk_ai_settings_v1"
  };

  const DEFAULT_SETTINGS = {
    languageMode: "AUTO", // AUTO | ENGLISH | HINDI
    isMicMuted: false,
    isVoiceMuted: false,
    voiceSpeed: 1.0,
    alwaysSpeakHindi: true,
    webSearchEnabled: true,
    askMemoryPermission: true
  };

  const SPEED_STEPS = [0.75, 1.0, 1.25, 1.5];

  const SENSITIVE_PATTERNS = [
    { re: /\b(password|passwd|passcode|mpin|upi\s*pin|atm\s*pin|pin\s*number|pin\s*code)\b/i, en: "Passwords and PINs cannot be stored in memory.", hi: "सुरक्षा के लिए पासवर्ड या पिन सेव नहीं किए जा सकते।" },
    { re: /\b(otp|one[\s-]*time\s*password|verification\s*code|2fa\s*code)\b/i, en: "OTPs and verification codes cannot be stored in memory.", hi: "सुरक्षा के लिए OTP या वेरिफिकेशन कोड सेव नहीं किए जा सकते।" },
    { re: /\b(api[\s_-]*key|secret[\s_-]*key|private[\s_-]*key|access[\s_-]*token|refresh[\s_-]*token|client[\s_-]*secret|bearer\s+[A-Za-z0-9._-]+)\b/i, en: "API keys and secrets cannot be stored in memory.", hi: "सुरक्षा के लिए API की या सीक्रेट सेव नहीं किए जा सकते।" },
    { re: /\b(cvv|cvc|credit\s*card|debit\s*card|card\s*number|bank\s*account|account\s*number|ifsc|aadhaar|aadhar|pan\s*card|ssn)\b/i, en: "Banking and ID details cannot be stored in memory.", hi: "बैंकिंग या पहचान पत्र नंबर सेव नहीं किए जा सकते।" },
    { re: /(पासवर्ड|ओटीपी|एटीएम\s*पिन|यूपीआई\s*पिन|बैंक\s*खाता|आधार\s*नंबर|पैन\s*कार्ड|सीक्रेट\s*की)/, en: "Sensitive information cannot be stored.", hi: "संवेदनशील जानकारी मेमोरी में सेव नहीं की जा सकती।" },
    { re: /AIza[0-9A-Za-z\-_]{20,}/, en: "Detected an API key pattern; it will not be saved.", hi: "API की पैटर्न मिला है; इसे सेव नहीं किया जाएगा।" },
    { re: /\bsk-[0-9A-Za-z\-_]{16,}\b/, en: "Detected a secret key pattern; it will not be saved.", hi: "सीक्रेट की पैटर्न मिला है; इसे सेव नहीं किया जाएगा।" },
    { re: /\bghp_[0-9A-Za-z]{20,}\b/, en: "Detected an access token pattern; it will not be saved.", hi: "एक्सेस टोकन पैटर्न मिला है; इसे सेव नहीं किया जाएगा।" },
    { re: /\b(?:\d[\s-]*){12,19}\b/, en: "Long numeric sequences like card/Aadhaar numbers cannot be saved.", hi: "कार्ड या आधार जैसे लंबे नंबर सेव नहीं किए जा सकते।" },
    { re: /\b[A-Z]{5}\d{4}[A-Z]\b/, en: "Government ID (PAN) patterns cannot be saved.", hi: "पैन नंबर पैटर्न सेव नहीं किया जा सकता।" }
  ];

  const state = {
    settings: loadJson(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS }),
    memories: loadJson(STORAGE_KEYS.MEMORIES, []),
    sessions: loadJson(STORAGE_KEYS.SESSIONS, []),
    activeSessionId: null,
    orbState: "IDLE", // IDLE | LISTENING | THINKING | SPEAKING
    deferredPrompt: null,
    recognition: null,
    pendingConfirmation: null,
    multiStepQueue: null,
    lastFailedPrompt: null,
    hasAndroidBridge: typeof window.DkAndroidBridge !== "undefined" && window.DkAndroidBridge !== null
  };

  // DOM refs
  const els = {
    liveStatusBadge: document.getElementById("liveStatusBadge"),
    liveStatusText: document.getElementById("liveStatusText"),
    subtitleText: document.getElementById("subtitleText"),
    installPwaBtn: document.getElementById("installPwaBtn"),
    newChatBtn: document.getElementById("newChatBtn"),
    langCycleBtn: document.getElementById("langCycleBtn"),
    micMuteBtn: document.getElementById("micMuteBtn"),
    voiceMuteBtn: document.getElementById("voiceMuteBtn"),
    speedBtn: document.getElementById("speedBtn"),
    alwaysHindiBtn: document.getElementById("alwaysHindiBtn"),
    webSearchBtn: document.getElementById("webSearchBtn"),
    offlineBanner: document.getElementById("offlineBanner"),
    reconnectBtn: document.getElementById("reconnectBtn"),
    feedbackBanner: document.getElementById("feedbackBanner"),
    feedbackBannerText: document.getElementById("feedbackBannerText"),
    dismissFeedbackBtn: document.getElementById("dismissFeedbackBtn"),
    voiceOrbBtn: document.getElementById("voiceOrbBtn"),
    orbPromptHint: document.getElementById("orbPromptHint"),
    stopVoiceBtn: document.getElementById("stopVoiceBtn"),
    webSearchShortcutBtn: document.getElementById("webSearchShortcutBtn"),
    bridgeBadge: document.getElementById("bridgeBadge"),
    multiStepCard: document.getElementById("multiStepCard"),
    multiStepList: document.getElementById("multiStepList"),
    dismissMultiStepBtn: document.getElementById("dismissMultiStepBtn"),
    confirmCard: document.getElementById("confirmCard"),
    confirmTitle: document.getElementById("confirmTitle"),
    confirmBody: document.getElementById("confirmBody"),
    confirmCandidates: document.getElementById("confirmCandidates"),
    confirmButtons: document.getElementById("confirmButtons"),
    confirmApproveBtn: document.getElementById("confirmApproveBtn"),
    confirmCancelBtn: document.getElementById("confirmCancelBtn"),
    chatMessages: document.getElementById("chatMessages"),
    chatForm: document.getElementById("chatForm"),
    micButton: document.getElementById("micButton"),
    chatInput: document.getElementById("chatInput"),
    historyFilterInput: document.getElementById("historyFilterInput"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    toggleMemoryPromptBtn: document.getElementById("toggleMemoryPromptBtn"),
    addMemoryForm: document.getElementById("addMemoryForm"),
    memoryKeyInput: document.getElementById("memoryKeyInput"),
    memoryValInput: document.getElementById("memoryValInput"),
    memoryList: document.getElementById("memoryList"),
    exportDataBtn: document.getElementById("exportDataBtn"),
    deleteAllBtn: document.getElementById("deleteAllBtn"),
    deleteModal: document.getElementById("deleteModal"),
    confirmDeleteAllBtn: document.getElementById("confirmDeleteAllBtn"),
    cancelDeleteAllBtn: document.getElementById("cancelDeleteAllBtn")
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
      localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(state.memories));
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(state.sessions));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  function isHindiText(text) {
    return /[\u0900-\u097F]/.test(text || "");
  }

  function preferHindi(text = "") {
    if (state.settings.languageMode === "HINDI") return true;
    if (state.settings.languageMode === "ENGLISH") return false;
    return isHindiText(text);
  }

  function inspectSensitive(text) {
    for (const item of SENSITIVE_PATTERNS) {
      if (item.re.test(text || "")) {
        return { isSensitive: true, en: item.en, hi: item.hi };
      }
    }
    return { isSensitive: false };
  }

  function setOrbState(nextState) {
    state.orbState = nextState;
    els.voiceOrbBtn.classList.remove("orb-idle", "orb-listening", "orb-thinking", "orb-speaking");
    els.liveStatusBadge.classList.remove("status-online", "status-listening", "status-thinking", "status-speaking");

    const hi = state.settings.languageMode === "HINDI";
    if (nextState === "LISTENING") {
      els.voiceOrbBtn.classList.add("orb-listening");
      els.liveStatusBadge.classList.add("status-listening");
      els.liveStatusText.textContent = hi ? "सुन रहा हूँ" : "LISTENING";
      els.subtitleText.textContent = hi ? "बोलिए... आपकी आवाज़ सुनी जा रही है" : "LISTENING • SPEAK NOW";
    } else if (nextState === "THINKING") {
      els.voiceOrbBtn.classList.add("orb-thinking");
      els.liveStatusBadge.classList.add("status-thinking");
      els.liveStatusText.textContent = hi ? "सोच रहा हूँ" : "THINKING";
      els.subtitleText.textContent = hi ? "जानकारी तैयार की जा रही है..." : "PROCESSING & SEARCHING...";
    } else if (nextState === "SPEAKING") {
      els.voiceOrbBtn.classList.add("orb-speaking");
      els.liveStatusBadge.classList.add("status-speaking");
      els.liveStatusText.textContent = hi ? "बोल रहा हूँ" : "SPEAKING";
      els.subtitleText.textContent = hi ? "वॉइस उत्तर सक्रिय" : "VOICE OUTPUT ACTIVE";
      els.stopVoiceBtn.classList.remove("hidden");
    } else {
      els.liveStatusBadge.classList.add("status-online");
      els.liveStatusText.textContent = hi ? "ऑनलाइन" : "ONLINE";
      els.subtitleText.textContent = hi ? "सिस्टम ऑनलाइन • हिंदी और अंग्रेज़ी" : "CORE ONLINE • EN / HI READY";
      els.stopVoiceBtn.classList.add("hidden");
    }
  }

  function showFeedback(text, isSuccess = true) {
    els.feedbackBannerText.textContent = text;
    els.feedbackBanner.classList.remove("hidden", "banner-mint", "banner-warn");
    els.feedbackBanner.classList.add(isSuccess ? "banner-mint" : "banner-warn");
  }

  function updateNetworkBanner() {
    if (navigator.onLine) {
      els.offlineBanner.classList.add("hidden");
    } else {
      els.offlineBanner.classList.remove("hidden");
    }
  }

  function renderControls() {
    const s = state.settings;
    const langLabels = {
      AUTO: "Lang: Auto (HI/EN)",
      ENGLISH: "Lang: English",
      HINDI: "भाषा: हिंदी"
    };
    els.langCycleBtn.textContent = langLabels[s.languageMode] || langLabels.AUTO;
    els.micMuteBtn.textContent = s.isMicMuted ? "Mic Muted" : "Mic Live";
    els.micMuteBtn.classList.toggle("warn", s.isMicMuted);
    els.micMuteBtn.classList.toggle("active", !s.isMicMuted);

    els.voiceMuteBtn.textContent = s.isVoiceMuted ? "Voice Muted" : "Voice On";
    els.voiceMuteBtn.classList.toggle("warn", s.isVoiceMuted);
    els.voiceMuteBtn.classList.toggle("active", !s.isVoiceMuted);

    els.speedBtn.textContent = `Speed ${s.voiceSpeed.toFixed(s.voiceSpeed % 1 === 0 ? 1 : 2)}x`;
    els.alwaysHindiBtn.classList.toggle("active", s.alwaysSpeakHindi);
    els.webSearchBtn.classList.toggle("active", s.webSearchEnabled);
    els.toggleMemoryPromptBtn.textContent = `Ask Before Saving: ${s.askMemoryPermission ? "ON" : "OFF"}`;
    els.toggleMemoryPromptBtn.classList.toggle("active", s.askMemoryPermission);
    els.bridgeBadge.textContent = state.hasAndroidBridge ? "Android Native Bridge" : "Web Browser Mode";
    setOrbState(state.orbState);
  }

  // Speech Output
  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (state.orbState === "SPEAKING") setOrbState("IDLE");
  }

  function speakText(text, force = false) {
    if (!("speechSynthesis" in window)) return;
    if (!force && state.settings.isVoiceMuted) return;
    const clean = (text || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
    if (!clean) return;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const wantHindi = state.settings.alwaysSpeakHindi || state.settings.languageMode === "HINDI" || isHindiText(clean);

    if (wantHindi) {
      utter.lang = "hi-IN";
      const hiVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("hi"));
      if (hiVoice) utter.voice = hiVoice;
    } else {
      utter.lang = "en-IN";
      const enVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("en"));
      if (enVoice) utter.voice = enVoice;
    }
    utter.rate = state.settings.voiceSpeed || 1.0;

    utter.onstart = () => setOrbState("SPEAKING");
    utter.onend = () => setOrbState("IDLE");
    utter.onerror = () => setOrbState("IDLE");
    window.speechSynthesis.speak(utter);
  }

  // Speech Input (Web Speech API)
  function toggleVoiceInput() {
    if (state.settings.isMicMuted) {
      showFeedback(
        state.settings.languageMode === "HINDI"
          ? "माइक्रोफ़ोन म्यूट है। बोलने से पहले Mic Live चालू करें।"
          : "Microphone is muted. Unmute the mic before speaking.",
        false
      );
      return;
    }

    stopSpeaking();

    if (state.recognition) {
      state.recognition.stop();
      state.recognition = null;
      setOrbState("IDLE");
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showFeedback(
        "Voice recognition is unavailable in this browser view. Use Chrome on Android/Desktop or type your command.",
        false
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = state.settings.languageMode === "ENGLISH" ? "en-IN" : "hi-IN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      state.recognition = rec;

      rec.onstart = () => setOrbState("LISTENING");
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        state.recognition = null;
        setOrbState("IDLE");
        if (transcript) {
          handleUserMessage(transcript);
        }
      };
      rec.onerror = (event) => {
        state.recognition = null;
        setOrbState("IDLE");
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          showFeedback("Microphone permission denied. Please allow microphone access in browser/app settings.", false);
        } else if (event.error !== "aborted") {
          showFeedback(`Voice input error: ${event.error}`, false);
        }
      };
      rec.onend = () => {
        state.recognition = null;
        if (state.orbState === "LISTENING") setOrbState("IDLE");
      };
      rec.start();
    } catch (err) {
      state.recognition = null;
      setOrbState("IDLE");
      showFeedback(err.message || "Unable to start microphone.", false);
    }
  }

  // Session Management
  function getOrCreateSession(firstPrompt) {
    let session = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!session) {
      session = {
        id: Date.now(),
        title: (firstPrompt || "New Chat").slice(0, 44),
        updatedAt: Date.now(),
        messages: []
      };
      state.sessions.unshift(session);
      state.activeSessionId = session.id;
    }
    return session;
  }

  function appendMessage(session, role, content, extra = {}) {
    session.messages.push({
      id: Date.now() + Math.floor(Math.random() * 1000),
      role,
      content,
      createdAt: Date.now(),
      sources: extra.sources || [],
      trustLabel: extra.trustLabel || null,
      trustVerified: Boolean(extra.trustVerified)
    });
    session.updatedAt = Date.now();
    saveState();
    renderChat();
    renderHistory();
  }

  function sanitizeHttpUrl(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch {
      return null;
    }
  }

  function renderChat() {
    els.chatMessages.textContent = "";
    const session = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!session || session.messages.length === 0) {
      const emptyCard = document.createElement("div");
      emptyCard.className = "msg msg-assistant";
      emptyCard.textContent = state.settings.languageMode === "HINDI"
        ? "नमस्ते! मैं DK AI हूँ। बोलकर या टाइप करके सामान्य बातचीत करें, इंटरनेट पर खोजें, या 'कैमरा खोलो' जैसे फ़ोन एक्शन चलाएँ।"
        : "Hello! I am DK AI. Tap the orb to speak or type below to chat freely, search the web, or launch actions like 'Open Camera'.";
      els.chatMessages.appendChild(emptyCard);
      return;
    }

    for (const m of session.messages) {
      const card = document.createElement("article");
      card.className = `msg ${m.role === "user" ? "msg-user" : "msg-assistant"}`;

      const body = document.createElement("div");
      body.textContent = m.content;
      card.appendChild(body);

      if (m.trustLabel) {
        const badge = document.createElement("span");
        badge.className = `trust-badge ${m.trustVerified ? "trust-verified" : "trust-uncertain"}`;
        badge.textContent = m.trustLabel;
        card.appendChild(badge);
      }

      if (Array.isArray(m.sources) && m.sources.length > 0) {
        const sBox = document.createElement("div");
        sBox.className = "sources-box";
        for (const src of m.sources) {
          const safeUrl = sanitizeHttpUrl(src.url);
          if (!safeUrl) continue;
          const a = document.createElement("a");
          a.className = "source-link";
          a.href = safeUrl;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = `${src.title} — ${src.url}`;
          sBox.appendChild(a);
        }
        card.appendChild(sBox);
      }

      if (m.role === "assistant") {
        const meta = document.createElement("div");
        meta.className = "msg-meta";
        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "btn-small";
        speakBtn.textContent = "Listen / सुनें";
        speakBtn.addEventListener("click", () => speakText(m.content, true));
        meta.appendChild(speakBtn);
        card.appendChild(meta);
      }

      els.chatMessages.appendChild(card);
    }
  }

  function renderHistory() {
    const query = (els.historyFilterInput.value || "").trim().toLowerCase();
    els.historyList.textContent = "";
    const filtered = state.sessions.filter((s) => {
      if (!query) return true;
      return s.title.toLowerCase().includes(query) ||
        s.messages.some((m) => m.content.toLowerCase().includes(query));
    });

    if (filtered.length === 0) {
      const p = document.createElement("p");
      p.className = "card-desc";
      p.textContent = "No conversations recorded yet.";
      els.historyList.appendChild(p);
      return;
    }

    for (const s of filtered) {
      const row = document.createElement("div");
      row.className = "list-item";

      const main = document.createElement("div");
      main.className = "list-item-main";
      const title = document.createElement("div");
      title.className = "list-item-title";
      title.textContent = s.title;
      const sub = document.createElement("div");
      sub.className = "list-item-sub";
      sub.textContent = `${s.messages.length} messages • ${new Date(s.updatedAt).toLocaleString()}`;
      main.appendChild(title);
      main.appendChild(sub);

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn-outline";
      openBtn.textContent = "Open";
      openBtn.addEventListener("click", () => {
        state.activeSessionId = s.id;
        switchTab("assistant");
        renderChat();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-danger-outline";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        state.sessions = state.sessions.filter((item) => item.id !== s.id);
        if (state.activeSessionId === s.id) state.activeSessionId = null;
        saveState();
        renderHistory();
        renderChat();
      });

      row.appendChild(main);
      row.appendChild(openBtn);
      row.appendChild(delBtn);
      els.historyList.appendChild(row);
    }
  }

  function renderMemories() {
    els.memoryList.textContent = "";
    if (state.memories.length === 0) {
      const p = document.createElement("p");
      p.className = "card-desc";
      p.textContent = "Memory Vault is optional. Chat, voice, search, and phone actions all work without saving anything here. Say \"Remember that ...\" only if you want something saved.";
      els.memoryList.appendChild(p);
      return;
    }

    for (const mem of state.memories) {
      const row = document.createElement("div");
      row.className = "list-item";

      const main = document.createElement("div");
      main.className = "list-item-main";
      const title = document.createElement("div");
      title.className = "list-item-title";
      title.textContent = mem.key;
      const sub = document.createElement("div");
      sub.className = "list-item-sub";
      sub.textContent = mem.value;
      main.appendChild(title);
      main.appendChild(sub);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-danger-outline";
      delBtn.textContent = "Forget";
      delBtn.addEventListener("click", () => {
        state.memories = state.memories.filter((item) => item.id !== mem.id);
        saveState();
        renderMemories();
      });

      row.appendChild(main);
      row.appendChild(delBtn);
      els.memoryList.appendChild(row);
    }
  }

  // Phone Actions
  function detectPhoneAction(text) {
    const lower = (text || "").trim().toLowerCase().replace(/[।.!?]+$/, "");
    if (!lower) return null;

    if (/(send sms|send message|send whatsapp|मैसेज भेजो|संदेश भेजो|message bhejo)/.test(lower)) {
      return { blocked: true, en: "DK AI never sends messages automatically without your direct action.", hi: "सुरक्षा के लिए DK AI आपकी अनुमति के बिना कभी मैसेज नहीं भेजता।" };
    }
    if (/(turn off wifi|turn on wifi|bluetooth|वाईफाई|ब्लूटूथ|सेटिंग बदलो)/.test(lower)) {
      return { blocked: true, suggestSettings: true, en: "DK AI never modifies system settings automatically. Confirm to open Settings safely.", hi: "DK AI सिस्टम सेटिंग अपने आप नहीं बदलता। सेटिंग्स खोलने की पुष्टि करें।" };
    }
    if (/(open settings|phone settings|सेटिंग्स खोलो|सेटिंग खोलो|settings kholo)/.test(lower)) {
      return { type: "OPEN_SETTINGS", requiresConfirm: true, titleEn: "Open Phone Settings", titleHi: "फ़ोन सेटिंग्स खोलें" };
    }
    if (/(open camera|कैमरा खोलो|कैमरा चालू करो|camera kholo)/.test(lower)) {
      return { type: "OPEN_CAMERA", requiresConfirm: true, titleEn: "Open Camera App", titleHi: "कैमरा ऐप खोलें" };
    }
    if (/(open calculator|कैलकुलेटर खोलो|calculator kholo)/.test(lower)) {
      return { type: "OPEN_CALCULATOR", requiresConfirm: false, titleEn: "Open Calculator", titleHi: "कैलकुलेटर खोलें" };
    }
    if (/(open dialer|phone dialer|डायलर खोलो|call |कॉल करो|dialer kholo)/.test(lower)) {
      const digits = (text.match(/\+?\d[\d\s-]{4,13}\d/) || [])[0] || "";
      return { type: "OPEN_DIALER", query: digits.replace(/[^\d+]/g, ""), requiresConfirm: true, titleEn: "Open Phone Dialer (no auto-call)", titleHi: "फ़ोन डायलर खोलें" };
    }
    if (/(open app|select app|ऐप खोलो|कोई ऐप खोलो|app kholo)/.test(lower)) {
      return { type: "OPEN_SELECTED_APP", query: "", requiresConfirm: true, titleEn: "Open Selected App", titleHi: "चयनित ऐप खोलें" };
    }
    const namedEn = text.match(/^(?:open|launch)\s+(?:the\s+)?([A-Za-z0-9\s.&+-]{2,32})$/i);
    if (namedEn && !/^(web|website|memory|history|chat|search)$/i.test(namedEn[1].trim())) {
      return { type: "OPEN_SELECTED_APP", query: namedEn[1].trim(), requiresConfirm: true, titleEn: `Open App: ${namedEn[1].trim()}`, titleHi: `ऐप खोलें: ${namedEn[1].trim()}` };
    }
    return null;
  }

  function executePhoneAction(action, session) {
    const hi = preferHindi();
    if (state.hasAndroidBridge && typeof window.DkAndroidBridge.triggerPhoneAction === "function") {
      try {
        window.DkAndroidBridge.triggerPhoneAction(action.type, action.query || "");
        const msg = hi
          ? `Android सुरक्षा संवाद खोला गया है (${action.titleHi})।`
          : `Sent "${action.titleEn}" to the Android confirmation bridge.`;
        if (session) appendMessage(session, "assistant", msg);
        return true;
      } catch (err) {
        if (session) appendMessage(session, "assistant", `Android bridge error: ${err.message}`);
        return false;
      }
    }

    if (action.type === "OPEN_DIALER" && action.query) {
      window.location.href = `tel:${action.query}`;
      if (session) appendMessage(session, "assistant", hi ? "फ़ोन डायलर खोला गया (कॉल अपने आप नहीं होगी)।" : "Opened dialer link without placing a call automatically.");
      return true;
    }

    const msg = hi
      ? `ब्राउज़र सुरक्षा सीमा: "${action.titleHi}" जैसे सिस्टम फ़ोन एक्शन Android APK (या Web HUD ऐप) में उपलब्ध हैं।`
      : `Browser Sandbox Notice: Opening native device apps like "${action.titleEn}" requires installing/running the DK AI Android APK.`;
    if (session) appendMessage(session, "assistant", msg);
    else showFeedback(msg, false);
    return false;
  }

  function showConfirmPrompt({ title, body, candidates = [], showActionButtons = true, onApprove, onCancel }) {
    state.pendingConfirmation = { onApprove, onCancel };
    els.confirmTitle.textContent = title;
    els.confirmBody.textContent = body;
    els.confirmCandidates.textContent = "";

    for (const c of candidates) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-outline";
      btn.textContent = c.label;
      btn.addEventListener("click", () => {
        hideConfirmPrompt();
        c.onSelect();
      });
      els.confirmCandidates.appendChild(btn);
    }

    els.confirmButtons.classList.toggle("hidden", !showActionButtons);
    els.confirmCard.classList.remove("hidden");
  }

  function hideConfirmPrompt() {
    els.confirmCard.classList.add("hidden");
    state.pendingConfirmation = null;
  }

  // Memory Intent Detection (Strictly EXPLICIT requests only; casual chat never prompts Memory Vault)
  function detectMemoryCommand(text) {
    const trimmed = text.trim();
    const lower = trimmed.toLowerCase();

    if (/(kya yaad hai|what do you remember|mere baare mein|my memories|show my memories|list my memories|मेमोरी दिखाओ|क्या याद है)/.test(lower)) {
      return { kind: "LIST" };
    }
    if (/(bhool jao|bhul jao|forget(?:\s+(?:this|that|about))?|delete memory|भूल जाओ|भुला दो)/.test(lower)) {
      return { kind: "FORGET", query: lower.replace(/(is baat ko|ko|please|dk ai|bhool jao|bhul jao|forget|delete memory|about|भूल जाओ|भुला दो)/g, "").trim() };
    }
    const prefixMatch = trimmed.match(/^(?:(?:can you|could you|please|dk\s*ai|कृपया)\s+)*(?:remember(?:\s+(?:that|this))?|save(?:\s+this)?\s+(?:to|in)\s+(?:my\s+)?memory(?:\s+that)?|keep\s+in\s+memory(?:\s+that)?|yaad\s*rakhna(?:\s+ki)?|yaad\s*rakho(?:\s+ki)?|memory\s+me(?:in)?\s+save\s+karo(?:\s+ki)?|याद\s*रखना(?:\s+कि)?|याद\s*रखो(?:\s+कि)?|मेमोरी\s+में\s+सेव\s+करो(?:\s+कि)?)\s*[:,-]?\s*(.+)$/i);
    if (prefixMatch && prefixMatch[1].trim().length >= 2) {
      return { kind: "SAVE", key: "Personal Note", value: prefixMatch[1].trim() };
    }
    const suffixMatch = trimmed.match(/^(.{2,160}?)\s+(?:ko|को)?\s*(?:yaad\s*rakhna|yaad\s*rakho|याद\s*रखना|याद\s*रखो|memory\s+me(?:in)?\s+save\s+karo|मेमोरी\s+में\s+सेव\s+करो)[.!।]?$/i);
    if (suffixMatch && suffixMatch[1].trim().length >= 2) {
      return { kind: "SAVE", key: "Personal Note", value: suffixMatch[1].trim() };
    }
    return null;
  }

  // Live Internet Search (Wikipedia + DuckDuckGo Instant Answer)
  async function runWebSearch(query) {
    if (!navigator.onLine) {
      throw new Error("OFFLINE");
    }

    const sources = [];
    let summary = "";
    let verified = false;

    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json&origin=*`;
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;

    const [wikiRes, ddgRes] = await Promise.allSettled([
      fetch(wikiUrl, { method: "GET" }).then((r) => (r.ok ? r.json() : null)),
      fetch(ddgUrl, { method: "GET" }).then((r) => (r.ok ? r.json() : null))
    ]);

    if (ddgRes.status === "fulfilled" && ddgRes.value) {
      const ddg = ddgRes.value;
      if (ddg.AbstractText) {
        summary = ddg.AbstractText;
        verified = true;
      }
      if (ddg.AbstractURL) {
        sources.push({ title: ddg.AbstractSource || "Reference", url: ddg.AbstractURL });
      }
    }

    if (wikiRes.status === "fulfilled" && wikiRes.value?.query?.search?.length) {
      const hits = wikiRes.value.query.search;
      if (!summary) {
        summary = hits[0].snippet.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      }
      verified = true;
      for (const hit of hits.slice(0, 3)) {
        sources.push({
          title: `Wikipedia: ${hit.title}`,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`
        });
      }
    }

    return { summary, sources, verified };
  }

  function parseMultiStep(text) {
    const parts = text
      .split(/\s+(?:and then|then|and|और\s*फिर|फिर|और)\s+/i)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length < 2) return null;
    return parts.map((raw) => ({ raw, status: "pending", detail: "" }));
  }

  function renderMultiStepTracker() {
    const q = state.multiStepQueue;
    if (!q) {
      els.multiStepCard.classList.add("hidden");
      return;
    }
    els.multiStepCard.classList.remove("hidden");
    els.multiStepList.textContent = "";
    q.steps.forEach((step, idx) => {
      const li = document.createElement("li");
      li.className = "list-item";
      const icon = step.status === "succeeded" ? "[OK]" : step.status === "failed" ? "[FAIL]" : step.status === "cancelled" ? "[CANCELLED]" : "[...]";
      const main = document.createElement("div");
      main.className = "list-item-main";
      const title = document.createElement("div");
      title.className = "list-item-title";
      title.textContent = `${icon} ${idx + 1}. ${step.raw}`;
      main.appendChild(title);
      if (step.detail) {
        const sub = document.createElement("div");
        sub.className = "list-item-sub";
        sub.textContent = step.detail;
        main.appendChild(sub);
      }
      li.appendChild(main);
      els.multiStepList.appendChild(li);
    });
  }

  async function processSingleStep(prompt, session, onStepDone) {
    const hi = preferHindi(prompt);
    const phone = detectPhoneAction(prompt);
    if (phone) {
      if (phone.blocked) {
        const msg = hi ? phone.hi : phone.en;
        appendMessage(session, "assistant", msg);
        onStepDone?.("failed", msg);
        return;
      }
      if (phone.requiresConfirm) {
        showConfirmPrompt({
          title: hi ? phone.titleHi : phone.titleEn,
          body: hi ? "क्या आप इस फ़ोन एक्शन को चलाने की अनुमति देते हैं?" : "Confirm before launching this device action?",
          onApprove: () => {
            const ok = executePhoneAction(phone, session);
            onStepDone?.(ok ? "succeeded" : "failed", ok ? "Launched" : "Browser restricted");
          },
          onCancel: () => {
            onStepDone?.("cancelled", "User cancelled");
          }
        });
        return;
      }
      const ok = executePhoneAction(phone, session);
      onStepDone?.(ok ? "succeeded" : "failed", ok ? "Launched" : "Browser restricted");
      return;
    }

    const memCmd = detectMemoryCommand(prompt);
    if (memCmd) {
      if (memCmd.kind === "LIST") {
        const reply = state.memories.length === 0
          ? (hi ? "अभी मेरी मेमोरी में आपकी कोई जानकारी सेव नहीं है।" : "Nothing is saved in your Memory Vault yet.")
          : (hi ? "मुझे आपके बारे में यह बातें याद हैं:\n" : "Here is what I remember:\n") +
            state.memories.map((m, i) => `${i + 1}. ${m.key}: ${m.value}`).join("\n");
        appendMessage(session, "assistant", reply);
        speakText(reply);
        onStepDone?.("succeeded", "Listed memories");
        return;
      }
      if (memCmd.kind === "FORGET") {
        if (state.memories.length === 0) {
          const reply = hi ? "मेमोरी में हटाने के लिए कोई आइटम नहीं है।" : "Memory Vault is already empty.";
          appendMessage(session, "assistant", reply);
          onStepDone?.("succeeded", reply);
          return;
        }
        const candidates = state.memories.filter((m) =>
          !memCmd.query || `${m.key} ${m.value}`.toLowerCase().includes(memCmd.query)
        );
        const list = candidates.length > 0 ? candidates : state.memories;
        showConfirmPrompt({
          title: hi ? "कौन सी मेमोरी हटानी है?" : "Select Memory to Forget",
          body: hi ? "नीचे से चुनें:" : "Choose an entry to delete permanently:",
          showActionButtons: false,
          candidates: list.map((m) => ({
            label: `${m.key}: ${m.value}`,
            onSelect: () => {
              state.memories = state.memories.filter((item) => item.id !== m.id);
              saveState();
              renderMemories();
              const msg = hi ? `ठीक है, मैंने "${m.value}" मेमोरी से हटा दिया।` : `Forgotten: "${m.value}".`;
              appendMessage(session, "assistant", msg);
              speakText(msg);
              onStepDone?.("succeeded", msg);
            }
          })),
          onCancel: () => onStepDone?.("cancelled", "Cancelled")
        });
        return;
      }
      if (memCmd.kind === "SAVE") {
        const sensitive = inspectSensitive(`${memCmd.key} ${memCmd.value}`);
        if (sensitive.isSensitive) {
          const msg = hi ? sensitive.hi : sensitive.en;
          appendMessage(session, "assistant", msg);
          onStepDone?.("failed", msg);
          return;
        }
        const saveNow = () => {
          state.memories.unshift({ id: Date.now(), key: memCmd.key, value: memCmd.value, createdAt: Date.now() });
          saveState();
          renderMemories();
          const msg = hi ? `याद कर लिया गया: "${memCmd.value}"` : `Saved to Memory Vault: "${memCmd.value}"`;
          appendMessage(session, "assistant", msg);
          speakText(msg);
          onStepDone?.("succeeded", msg);
        };
        if (state.settings.askMemoryPermission) {
          showConfirmPrompt({
            title: hi ? "मेमोरी सहेजने की अनुमति" : "Permission to Remember",
            body: hi ? `क्या मैं "${memCmd.value}" याद रखूँ?` : `Allow DK AI to save "${memCmd.value}" in your local Memory Vault?`,
            onApprove: saveNow,
            onCancel: () => onStepDone?.("cancelled", "Declined")
          });
        } else {
          saveNow();
        }
        return;
      }
    }

    // Live Web Search + Conversational Response (no Memory Vault prompt needed)
    const lowerPrompt = prompt.trim().toLowerCase();
    const isCasualGreeting = /^(hello|hi|hey|namaste|नमस्ते|good morning|good evening|how are you|kaise ho|कैसे हो|thanks|thank you|shukriya|dhanyawad|धन्यवाद)[!?.।\s]*$/i.test(prompt.trim());
    const nameIntroMatch = prompt.trim().match(/^(?:my name is|call me|mera naam|मेरा नाम)\s+([^.?!।]+?)(?:\s+(?:hai|है))?$/i);
    const shouldSkipSearch = isCasualGreeting || Boolean(nameIntroMatch);

    if (state.settings.webSearchEnabled && !shouldSkipSearch) {
      try {
        setOrbState("THINKING");
        const cleanQuery = prompt.replace(/^(search|find|lookup|वेब सर्च|खोजो)\s+/i, "").trim() || prompt;
        const webResult = await runWebSearch(cleanQuery);
        setOrbState("IDLE");
        if (webResult.summary) {
          appendMessage(session, "assistant", webResult.summary, {
            sources: webResult.sources,
            trustLabel: webResult.verified
              ? (hi ? "सत्यापित स्रोत (Wikipedia / DDG)" : "Verified Web Sources")
              : (hi ? "अनिश्चित / आंशिक परिणाम" : "Uncertain / Partial Match"),
            trustVerified: webResult.verified
          });
          speakText(webResult.summary);
          onStepDone?.("succeeded", "Web search completed");
          return;
        }
      } catch (err) {
        setOrbState("IDLE");
        if (err.message === "OFFLINE") {
          state.lastFailedPrompt = prompt;
          updateNetworkBanner();
          const offlineMsg = hi
            ? "इंटरनेट बंद है — लाइव वेब खोज नहीं हो सकी। कनेक्शन चालू करके Reconnect दबाएँ।"
            : "You are offline — live web search failed. Reconnect and retry when online.";
          appendMessage(session, "assistant", offlineMsg);
          onStepDone?.("failed", "Offline");
          return;
        }
      }
    }

    setOrbState("IDLE");
    let localReply;
    if (nameIntroMatch) {
      const spokenName = nameIntroMatch[1].trim();
      localReply = hi
        ? `आपसे मिलकर अच्छा लगा, ${spokenName}! बताइए आज मैं आपकी क्या मदद कर सकता हूँ?`
        : `Nice to meet you, ${spokenName}! How can I help you today?`;
    } else if (/how are you|kaise ho|कैसे हो/i.test(lowerPrompt)) {
      localReply = hi
        ? "मैं बिल्कुल ठीक हूँ! आप मुझसे हिंदी या अंग्रेज़ी में बातचीत कर सकते हैं, सवाल पूछ सकते हैं, या फ़ोन एक्शन चला सकते हैं।"
        : "I'm doing great! Feel free to chat in English or Hindi, ask questions, or launch phone actions.";
    } else if (/hello|hi|hey|namaste|नमस्ते|good morning|good evening/i.test(lowerPrompt)) {
      localReply = hi
        ? "नमस्ते! मैं DK AI हूँ। बोलकर या टाइप करके पूछें — आप बिना कुछ सेव किए भी मुझसे बात कर सकते हैं।"
        : "Hello! I'm DK AI. Chat or use voice freely in English or Hindi, search the web, or run safe phone actions anytime.";
    } else {
      localReply = hi
        ? `जी, मैंने आपकी बात समझी: "${prompt}"। (स्थानीय चैट मोड सक्रिय है — लाइव जानकारी के लिए आप वेब पर खोज सकते हैं।)`
        : `Got it: "${prompt}". (Local chat mode is active — ask a question or enable Web Search anytime for live results.)`;
    }
    appendMessage(session, "assistant", localReply, {
      trustLabel: hi ? "स्थानीय उत्तर मोड" : "Local Chat Mode",
      trustVerified: false
    });
    speakText(localReply);
    onStepDone?.("succeeded", "Responded locally");
  }

  async function handleUserMessage(rawText) {
    const text = (rawText || "").trim();
    if (!text) return;
    hideConfirmPrompt();
    stopSpeaking();
    const session = getOrCreateSession(text);
    appendMessage(session, "user", text);

    const multi = parseMultiStep(text);
    if (multi) {
      state.multiStepQueue = { steps: multi, activeIndex: 0 };
      renderMultiStepTracker();
      const runStep = async (index) => {
        if (!state.multiStepQueue || index >= state.multiStepQueue.steps.length) {
          const report = state.multiStepQueue.steps
            .map((s, i) => `${s.status === "succeeded" ? "✓" : "✕"} ${i + 1}. ${s.raw}${s.detail ? ` — ${s.detail}` : ""}`)
            .join("\n");
          appendMessage(session, "assistant", `Multi-Step Report:\n\n${report}`);
          speakText("Multi-step tasks completed.");
          return;
        }
        const current = state.multiStepQueue.steps[index];
        await processSingleStep(current.raw, session, (status, detail) => {
          current.status = status;
          current.detail = detail;
          state.multiStepQueue.activeIndex = index + 1;
          renderMultiStepTracker();
          runStep(index + 1);
        });
      };
      await runStep(0);
      return;
    }

    await processSingleStep(text, session);
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((el) => el.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tabName));
    if (tabName === "assistant") document.getElementById("viewAssistant").classList.add("active");
    if (tabName === "history") document.getElementById("viewHistory").classList.add("active");
    if (tabName === "memory") document.getElementById("viewMemory").classList.add("active");
  }

  function exportUserDataJson() {
    const redact = (txt) => (inspectSensitive(txt).isSensitive ? "[REDACTED_SENSITIVE]" : txt);
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      storageMode: "web-browser-localStorage",
      firebaseConfigured: false,
      settings: state.settings,
      memories: state.memories.map((m) => ({ ...m, value: redact(m.value) })),
      sessions: state.sessions.map((s) => ({
        ...s,
        messages: s.messages.map((m) => ({ ...m, content: redact(m.content) }))
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dk-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showFeedback("Exported DK AI backup JSON safely.");
  }

  // Event Listeners
  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    els.newChatBtn.addEventListener("click", () => {
      stopSpeaking();
      state.activeSessionId = null;
      state.multiStepQueue = null;
      renderMultiStepTracker();
      renderChat();
    });

    els.langCycleBtn.addEventListener("click", () => {
      const order = ["AUTO", "ENGLISH", "HINDI"];
      const next = order[(order.indexOf(state.settings.languageMode) + 1) % order.length];
      state.settings.languageMode = next;
      saveState();
      renderControls();
      renderChat();
    });

    els.micMuteBtn.addEventListener("click", () => {
      state.settings.isMicMuted = !state.settings.isMicMuted;
      if (state.settings.isMicMuted && state.recognition) state.recognition.stop();
      saveState();
      renderControls();
    });

    els.voiceMuteBtn.addEventListener("click", () => {
      state.settings.isVoiceMuted = !state.settings.isVoiceMuted;
      if (state.settings.isVoiceMuted) stopSpeaking();
      saveState();
      renderControls();
    });

    els.speedBtn.addEventListener("click", () => {
      const idx = SPEED_STEPS.findIndex((s) => Math.abs(s - state.settings.voiceSpeed) < 0.05);
      state.settings.voiceSpeed = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
      saveState();
      renderControls();
    });

    els.alwaysHindiBtn.addEventListener("click", () => {
      state.settings.alwaysSpeakHindi = !state.settings.alwaysSpeakHindi;
      saveState();
      renderControls();
    });

    els.webSearchBtn.addEventListener("click", () => {
      state.settings.webSearchEnabled = !state.settings.webSearchEnabled;
      saveState();
      renderControls();
    });

    els.toggleMemoryPromptBtn.addEventListener("click", () => {
      state.settings.askMemoryPermission = !state.settings.askMemoryPermission;
      saveState();
      renderControls();
    });

    els.voiceOrbBtn.addEventListener("click", toggleVoiceInput);
    els.micButton.addEventListener("click", toggleVoiceInput);
    els.stopVoiceBtn.addEventListener("click", stopSpeaking);

    els.webSearchShortcutBtn.addEventListener("click", () => {
      els.chatInput.value = "Search ";
      els.chatInput.focus();
    });

    els.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = els.chatInput.value;
      els.chatInput.value = "";
      handleUserMessage(val);
    });

    document.querySelectorAll("[data-phone-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const type = btn.getAttribute("data-phone-action");
        const titles = {
          OPEN_CAMERA: "Open Camera App",
          OPEN_SETTINGS: "Open Phone Settings",
          OPEN_CALCULATOR: "Open Calculator",
          OPEN_DIALER: "Open Phone Dialer",
          OPEN_SELECTED_APP: "Open Selected App"
        };
        const action = { type, titleEn: titles[type] || type, titleHi: titles[type] || type, requiresConfirm: type !== "OPEN_CALCULATOR" };
        if (action.requiresConfirm) {
          showConfirmPrompt({
            title: action.titleEn,
            body: "Confirm launching this Android phone action?",
            onApprove: () => executePhoneAction(action, getOrCreateSession(action.titleEn)),
            onCancel: () => {}
          });
        } else {
          executePhoneAction(action, getOrCreateSession(action.titleEn));
        }
      });
    });

    document.querySelectorAll("[data-prompt]").forEach((btn) => {
      btn.addEventListener("click", () => handleUserMessage(btn.getAttribute("data-prompt")));
    });

    els.confirmApproveBtn.addEventListener("click", () => {
      const fn = state.pendingConfirmation?.onApprove;
      hideConfirmPrompt();
      fn?.();
    });
    els.confirmCancelBtn.addEventListener("click", () => {
      const fn = state.pendingConfirmation?.onCancel;
      hideConfirmPrompt();
      fn?.();
    });

    els.dismissMultiStepBtn.addEventListener("click", () => {
      state.multiStepQueue = null;
      renderMultiStepTracker();
    });

    els.historyFilterInput.addEventListener("input", renderHistory);
    els.clearHistoryBtn.addEventListener("click", () => {
      state.sessions = [];
      state.activeSessionId = null;
      saveState();
      renderHistory();
      renderChat();
    });

    els.addMemoryForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const key = els.memoryKeyInput.value.trim();
      const val = els.memoryValInput.value.trim();
      if (!key || !val) return;
      const sensitive = inspectSensitive(`${key} ${val}`);
      if (sensitive.isSensitive) {
        showFeedback(state.settings.languageMode === "HINDI" ? sensitive.hi : sensitive.en, false);
        return;
      }
      state.memories.unshift({ id: Date.now(), key, value: val, createdAt: Date.now() });
      els.memoryKeyInput.value = "";
      els.memoryValInput.value = "";
      saveState();
      renderMemories();
      showFeedback(`Saved "${key}" to Memory Vault.`);
    });

    els.exportDataBtn.addEventListener("click", exportUserDataJson);
    els.deleteAllBtn.addEventListener("click", () => els.deleteModal.classList.remove("hidden"));
    els.cancelDeleteAllBtn.addEventListener("click", () => els.deleteModal.classList.add("hidden"));
    els.confirmDeleteAllBtn.addEventListener("click", () => {
      stopSpeaking();
      state.memories = [];
      state.sessions = [];
      state.activeSessionId = null;
      state.settings = { ...DEFAULT_SETTINGS };
      saveState();
      els.deleteModal.classList.add("hidden");
      renderControls();
      renderMemories();
      renderHistory();
      renderChat();
      showFeedback("All local chats, memories, and preferences erased.");
    });

    els.reconnectBtn.addEventListener("click", () => {
      updateNetworkBanner();
      if (navigator.onLine && state.lastFailedPrompt) {
        const retryPrompt = state.lastFailedPrompt;
        state.lastFailedPrompt = null;
        handleUserMessage(retryPrompt);
      } else if (!navigator.onLine) {
        showFeedback("Still offline. Enable Wi-Fi or mobile data.", false);
      }
    });

    els.dismissFeedbackBtn.addEventListener("click", () => els.feedbackBanner.classList.add("hidden"));

    window.addEventListener("online", updateNetworkBanner);
    window.addEventListener("offline", updateNetworkBanner);

    // PWA Install Banner Handling
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      els.installPwaBtn.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      state.deferredPrompt = null;
      els.installPwaBtn.classList.add("hidden");
      showFeedback("DK AI installed cleanly on your device.");
    });

    els.installPwaBtn.addEventListener("click", async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      els.installPwaBtn.classList.add("hidden");
    });
  }

  function registerServiceWorker() {
    if (
      "serviceWorker" in navigator &&
      window.location.hostname !== "appassets.androidplatform.net" &&
      (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ) {
      navigator.serviceWorker
        .getRegistration("/DK-AI/")
        .then((existing) => {
          if (existing) return existing.update().catch(() => {});
          return navigator.serviceWorker.register("/DK-AI/sw.js", { scope: "/DK-AI/", updateViaCache: "none" });
        })
        .catch(() => {});
    }
  }

  bindEvents();
  renderControls();
  renderMemories();
  renderHistory();
  renderChat();
  updateNetworkBanner();
  registerServiceWorker();
})();
