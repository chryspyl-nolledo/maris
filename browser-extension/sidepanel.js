(function () {
  "use strict";

  var CHIEF_PROFILE_CONTEXT = [
    "Candidate: Chief Pyl (Chrys Pyl)",
    "Experience: 13 years as Chief Officer in maritime operations (SOLAS, STCW, MARPOL, ISM, ISPS, cargo calculations, AMOS PMS).",
    "Compliance & Quality: Authored BFAR-approved HACCP, GMP, and SSOP food safety manuals.",
    "Tech & Automation: AWS cloud & AI workflows, n8n automation, Odoo 18 ERP, Google Sheets, and technical documentation.",
    "Portfolio / CV: https://d123alnn5vo5uv.cloudfront.net/cv.html"
  ].join("\n");

  var DEFAULT_SETTINGS = {
    endpointMode: "maris",
    marisUrl: "http://localhost:8090",
    n8nUrl: "",
    fallbackToMock: true,
    voiceEnabled: true,
    webSearch: "auto",
    explainDepth: "maikli",
    modelChoice: "auto|auto",
    temperature: 0.4,
    userProfile: {
      name: "Sir Pyl (Chryspyl Nolledo)",
      background: "Former Chief Officer (13+ yrs maritime ops, AMOS PMS), BFAR HACCP/GMP/SSOP author, n8n/Odoo/AWS automation.",
      preferredLanguage: "Taglish",
      honestyRules: "Be honest; never overstate capabilities; no raw contact info on Upwork; human approval before submit."
    }
  };

  var settings = Object.assign({}, DEFAULT_SETTINGS);
  var pageContext = null;
  var chatHistory = [];
  var pendingMappings = [];
  var lastCoverLetter = "";
  var currentAudio = null;
  var autoBrowseMode = false;
  var agentRunning = false;
  var agentStopRequested = false;
  var extConvId = "";
  var lastLoadedSiteKey = "";

  // DOM refs
  var statusDot = document.getElementById("statusDot");
  var statusText = document.getElementById("statusText");
  var modeBadge = document.getElementById("modeBadge");
  var pageTitleEl = document.getElementById("pageTitle");
  var pageMetaEl = document.getElementById("pageMeta");
  var pageTypeBtn = document.getElementById("pageTypeBtn");
  var PAGE_TYPE_ORDER = ["lesson", "job", "form", "product", "email", "other"];
  var PAGE_TYPE_LABELS = { lesson: "Lesson", job: "Job", form: "Form", product: "Product", email: "Email/Doc", other: "Other" };

  var readPageBtn = document.getElementById("readPageBtn");
  var explainPageBtn = document.getElementById("explainPageBtn");
  var explainDepthBtn = document.getElementById("explainDepthBtn");
  var draftCoverBtn = document.getElementById("draftCoverBtn");
  var fillFormBtn = document.getElementById("fillFormBtn");
  var clearFilledBtn = document.getElementById("clearFilledBtn");
  var autoBrowseBtn = document.getElementById("autoBrowseBtn");
  var webSearchBtn = document.getElementById("webSearchBtn");
  var moreMenuBtn = document.getElementById("moreMenuBtn");
  var moreMenu = document.getElementById("moreMenu");
  var stopAgentBtn = document.getElementById("stopAgentBtn");

  var previewPanel = document.getElementById("previewPanel");
  var previewTitle = document.getElementById("previewTitle");
  var previewList = document.getElementById("previewList");
  var closePreviewBtn = document.getElementById("closePreviewBtn");
  var applyFillBtn = document.getElementById("applyFillBtn");

  var chatThread = document.getElementById("chatThread");
  var newExtChatBtn = document.getElementById("newExtChatBtn");
  var clearChatBtn = document.getElementById("clearChatBtn");
  var chatForm = document.getElementById("chatForm");
  var chatInput = document.getElementById("chatInput");
  var sendBtn = document.getElementById("sendBtn");

  var voiceToggleBtn = document.getElementById("voiceToggleBtn");
  var settingsBtn = document.getElementById("settingsBtn");
  var settingsModal = document.getElementById("settingsModal");
  var closeSettingsBtn = document.getElementById("closeSettingsBtn");
  var cancelSettingsBtn = document.getElementById("cancelSettingsBtn");
  var saveSettingsBtn = document.getElementById("saveSettingsBtn");
  var endpointModeSel = document.getElementById("endpointModeSel");
  var marisUrlInput = document.getElementById("marisUrlInput");
  var n8nUrlInput = document.getElementById("n8nUrlInput");
  var modelSel = document.getElementById("modelSel");
  var modelNote = document.getElementById("modelNote");
  var tempRange = document.getElementById("tempRange");
  var tempVal = document.getElementById("tempVal");
  var profNameInput = document.getElementById("profNameInput");
  var profBgInput = document.getElementById("profBgInput");
  var profLangInput = document.getElementById("profLangInput");
  var profRulesInput = document.getElementById("profRulesInput");
  var fallbackChk = document.getElementById("fallbackChk");

  function setStatus(text, state) {
    statusText.textContent = text;
    statusDot.classList.remove("busy", "err");
    if (state === "busy") statusDot.classList.add("busy");
    if (state === "err") statusDot.classList.add("err");
  }

  function updateModeBadge() {
    var map = {
      maris: "MARIS Backend",
      n8n: "n8n Webhook",
      mock: "Local / Mock"
    };
    modeBadge.textContent = map[settings.endpointMode] || "MARIS Backend";
  }

  function updateVoiceBtn() {
    if (!voiceToggleBtn) return;
    voiceToggleBtn.textContent = settings.voiceEnabled ? "🔊 ON" : "🔇 OFF";
    voiceToggleBtn.classList.toggle("active", Boolean(settings.voiceEnabled));
  }

  function updateWebSearchBtn() {
    if (!webSearchBtn) return;
    var isAuto = (settings.webSearch || "auto") !== "off";
    webSearchBtn.textContent = isAuto ? "🌐 Web: Auto" : "🌐 Web: Off";
    webSearchBtn.classList.toggle("agent-on", isAuto);
  }

  function updateExplainDepthBtn() {
    if (!explainDepthBtn) return;
    var isDet = (settings.explainDepth || "maikli") === "detalyado";
    explainDepthBtn.textContent = isDet ? "📏 Detalyado" : "📏 Maikli";
  }

  function stopVoice() {
    if (currentAudio) {
      try { currentAudio.pause(); } catch (e) {}
      currentAudio = null;
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function speakBrowserFallback(text) {
    if (!window.speechSynthesis || !text) return;
    try {
      var utt = new SpeechSynthesisUtterance(text.slice(0, 500));
      utt.rate = 1.02;
      window.speechSynthesis.speak(utt);
    } catch (e) {}
  }

  async function speakText(text, audioB64) {
    if (!settings.voiceEnabled || !text) return;
    stopVoice();
    if (audioB64) {
      try {
        currentAudio = new Audio("data:audio/mp3;base64," + audioB64);
        await currentAudio.play();
        return;
      } catch (e) {}
    }
    if (settings.endpointMode === "maris") {
      try {
        var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
        var r = await fetch(baseUrl + "/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.slice(0, 600), voice_name: "auto" })
        });
        if (r.ok) {
          var d = await r.json();
          if (d && d.audio_b64) {
            currentAudio = new Audio("data:audio/mp3;base64," + d.audio_b64);
            await currentAudio.play();
            return;
          }
        }
      } catch (e) {}
    }
    if (settings.endpointMode === "mock" || settings.fallbackToMock) {
      speakBrowserFallback(text);
    }
  }

  function updateModelNote() {
    if (!modelSel || !modelNote) return;
    var val = modelSel.value || "auto|auto";
    var isSmall = val.indexOf("8b-instant") !== -1 || val.indexOf("openrouter/free") !== -1;
    modelNote.classList.toggle("hidden", !isSmall);
  }

  function loadSettings() {
    if (!chrome.storage || !chrome.storage.local) return Promise.resolve();
    return chrome.storage.local.get(["marisExtSettings"]).then(function (res) {
      if (res && res.marisExtSettings) {
        var saved = res.marisExtSettings;
        settings = Object.assign({}, DEFAULT_SETTINGS, saved);
        settings.userProfile = Object.assign({}, DEFAULT_SETTINGS.userProfile, saved.userProfile || {});
      }
      updateModeBadge();
      updateVoiceBtn();
      updateWebSearchBtn();
      updateExplainDepthBtn();
    }).catch(function () {});
  }

  function saveSettings() {
    settings.endpointMode = endpointModeSel.value || "maris";
    settings.marisUrl = (marisUrlInput.value || DEFAULT_SETTINGS.marisUrl).trim().replace(/\/+$/, "");
    settings.n8nUrl = (n8nUrlInput.value || "").trim();
    settings.fallbackToMock = Boolean(fallbackChk.checked);
    settings.modelChoice = (modelSel && modelSel.value) ? modelSel.value : "auto|auto";
    settings.temperature = (tempRange && !isNaN(parseFloat(tempRange.value))) ? parseFloat(tempRange.value) : 0.4;
    settings.userProfile = {
      name: (profNameInput && profNameInput.value || "").trim() || DEFAULT_SETTINGS.userProfile.name,
      background: (profBgInput && profBgInput.value || "").trim() || DEFAULT_SETTINGS.userProfile.background,
      preferredLanguage: (profLangInput && profLangInput.value || "").trim() || DEFAULT_SETTINGS.userProfile.preferredLanguage,
      honestyRules: (profRulesInput && profRulesInput.value || "").trim() || DEFAULT_SETTINGS.userProfile.honestyRules
    };
    updateModeBadge();
    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ marisExtSettings: settings });
    }
    settingsModal.classList.add("hidden");
    setStatus("Settings saved", "ok");
  }

  function appendInlineMd(parent, text) {
    var re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      var tok = m[0];
      var el;
      if (tok.slice(0, 2) === "**") {
        el = document.createElement("strong");
        el.textContent = tok.slice(2, -2);
      } else if (tok.charAt(0) === "`") {
        el = document.createElement("code");
        el.textContent = tok.slice(1, -1);
      } else {
        el = document.createElement("em");
        el.textContent = tok.slice(1, -1);
      }
      parent.appendChild(el);
      last = re.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderMarkdownToNode(mdText) {
    var wrap = document.createElement("div");
    wrap.className = "msg-md-body";
    var lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
    var i = 0;
    while (i < lines.length) {
      var ln = lines[i];
      if (!ln.trim()) { i++; continue; }

      // Markdown table
      if (ln.trim().charAt(0) === "|" && i + 1 < lines.length && /^\s*\|?[\s:\-|]+\|/.test(lines[i + 1])) {
        var tbl = document.createElement("table");
        var thead = document.createElement("thead");
        var htr = document.createElement("tr");
        ln.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").forEach(function (c) {
          var th = document.createElement("th");
          appendInlineMd(th, c.trim());
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);
        var tbody = document.createElement("tbody");
        i += 2;
        while (i < lines.length && lines[i].trim().charAt(0) === "|") {
          var rtr = document.createElement("tr");
          lines[i].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").forEach(function (c) {
            var td = document.createElement("td");
            appendInlineMd(td, c.trim());
            rtr.appendChild(td);
          });
          tbody.appendChild(rtr);
          i++;
        }
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
        continue;
      }

      // Headings
      var hm = ln.match(/^(#{1,3})\s+(.+)$/);
      if (hm) {
        var hEl = document.createElement(hm[1].length <= 2 ? "h3" : "h4");
        appendInlineMd(hEl, hm[2].trim());
        wrap.appendChild(hEl);
        i++;
        continue;
      }

      // Unordered list
      if (/^\s*[-*•]\s+/.test(ln)) {
        var ul = document.createElement("ul");
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          var li = document.createElement("li");
          appendInlineMd(li, lines[i].replace(/^\s*[-*•]\s+/, ""));
          ul.appendChild(li);
          i++;
        }
        wrap.appendChild(ul);
        continue;
      }

      // Ordered list
      if (/^\s*\d+[.)]\s+/.test(ln)) {
        var ol = document.createElement("ol");
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          var oli = document.createElement("li");
          appendInlineMd(oli, lines[i].replace(/^\s*\d+[.)]\s+/, ""));
          ol.appendChild(oli);
          i++;
        }
        wrap.appendChild(ol);
        continue;
      }

      var p = document.createElement("p");
      appendInlineMd(p, ln);
      wrap.appendChild(p);
      i++;
    }
    return wrap;
  }

  function addMessage(role, text, allowCopy, audioB64, modelUsed, sources, sourcesDate) {
    var cleanMsg = String(text || "").replace(/[\u200b-\u200f\u2060\ufeff]/g, "");
    var div = document.createElement("div");
    div.className = "msg " + (role === "user" ? "user" : "bot");
    if (role === "user") {
      div.textContent = cleanMsg;
    } else {
      div.appendChild(renderMarkdownToNode(cleanMsg));
    }
    if (role !== "user") {
      if (Array.isArray(sources) && sources.length) {
        var sBox = document.createElement("div");
        sBox.className = "msg-sources";
        var sHdr = document.createElement("div");
        sHdr.textContent = "Sources checked: " + (sourcesDate || new Date().toISOString().slice(0, 10));
        sBox.appendChild(sHdr);
        sources.slice(0, 3).forEach(function (s) {
          if (!s || !s.url) return;
          var a = document.createElement("a");
          a.href = s.url;
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = "• " + (s.title || s.url);
          sBox.appendChild(a);
        });
        div.appendChild(sBox);
      }
      if (modelUsed) {
        var mlbl = document.createElement("div");
        mlbl.className = "msg-model";
        mlbl.textContent = "via " + modelUsed;
        div.appendChild(mlbl);
      }
      var tools = document.createElement("div");
      tools.className = "msg-tools";
      var spkBtn = document.createElement("button");
      spkBtn.type = "button";
      spkBtn.className = "mini-btn";
      spkBtn.textContent = "🔊";
      spkBtn.title = "Play voice";
      spkBtn.addEventListener("click", function () {
        speakText(text, audioB64);
      });
      tools.appendChild(spkBtn);
      if (allowCopy) {
        var cpBtn = document.createElement("button");
        cpBtn.type = "button";
        cpBtn.className = "mini-btn";
        cpBtn.textContent = "📋 Copy";
        cpBtn.addEventListener("click", function () {
          navigator.clipboard.writeText(text).then(function () {
            cpBtn.textContent = "✅ Copied";
            setTimeout(function () { cpBtn.textContent = "📋 Copy"; }, 1400);
          });
        });
        tools.appendChild(cpBtn);
        var remBtn = document.createElement("button");
        remBtn.type = "button";
        remBtn.className = "mini-btn";
        remBtn.textContent = "📌 Remember";
        remBtn.addEventListener("click", async function () {
          var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
          try {
            var r = await fetch(baseUrl + "/api/memory", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profile: "chief", content: cleanMsg.slice(0, 400), category: "general" })
            });
            if (r.ok) {
              remBtn.textContent = "✅ Saved";
              setTimeout(function () { remBtn.textContent = "📌 Remember"; }, 1400);
            } else {
              remBtn.textContent = "⚠️ Blocked";
              setTimeout(function () { remBtn.textContent = "📌 Remember"; }, 1400);
            }
          } catch (e) {}
        });
        tools.appendChild(remBtn);
      }
      div.appendChild(tools);
    }
    chatThread.appendChild(div);
    chatThread.scrollTop = chatThread.scrollHeight;
  }

  function setBusy(isBusy) {
    readPageBtn.disabled = isBusy;
    if (explainPageBtn) explainPageBtn.disabled = isBusy;
    draftCoverBtn.disabled = isBusy;
    fillFormBtn.disabled = isBusy;
    clearFilledBtn.disabled = isBusy;
    sendBtn.disabled = isBusy;
  }

  async function getActiveTab() {
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs || !tabs.length) throw new Error("No active tab found.");
    var tab = tabs[0];
    if (!tab.url || /^(chrome|edge|about|chrome-extension|extension):/i.test(tab.url)) {
      throw new Error("Cannot inspect browser internal pages.");
    }
    return tab;
  }

  async function ensureContentAndSend(payload) {
    var tab = await getActiveTab();
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
    return await chrome.tabs.sendMessage(tab.id, payload);
  }

  function updatePageTypeBtn() {
    if (!pageTypeBtn) return;
    var pt = (pageContext && pageContext.pageType) || "other";
    pageTypeBtn.textContent = "Type: " + (PAGE_TYPE_LABELS[pt] || "Other") + " ↻";
  }

  function applyPageContext(res) {
    if (!res || !res.ok) return;
    pageContext = res;
    pageTitleEl.textContent = res.title || res.url || "Active Page";
    pageMetaEl.textContent = "Fields: " + (res.fields ? res.fields.length : 0) + " · Text: " + (res.text ? res.text.length : 0) + " chars";
    updatePageTypeBtn();
  }

  async function readPageAndForm(silent) {
    setBusy(true);
    setStatus("Inspecting page...", "busy");
    try {
      var res = await ensureContentAndSend({ action: "MARIS_EXTRACT_PAGE" });
      if (!res || !res.ok) throw new Error((res && res.error) || "Failed to extract page.");
      applyPageContext(res);
      setStatus("Page ready (" + res.fields.length + " fields)", "ok");
      if (!silent) {
        var spokenRead = "Nabasa ko na ang page, Sir Pyl: " + (res.title || "Untitled") + ". Nakakita ako ng " + res.fields.length + " visible form field" + (res.fields.length === 1 ? "." : "s.");
        addMessage("bot", spokenRead);
        speakText(spokenRead);
      }
      return res;
    } catch (err) {
      setStatus("Inspect failed", "err");
      if (!silent) addMessage("bot", "Hindi ko mabasa ang tab na ito: " + err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  function buildPagePromptSummary() {
    if (!pageContext) return "No page scanned yet.";
    var fieldLines = (pageContext.fields || []).slice(0, 35).map(function (f) {
      return "- fid=" + f.fid + " | tag=" + f.tag + " | type=" + f.type +
        " | label=\"" + (f.label || "") + "\" | name=\"" + (f.name || "") +
        "\" | placeholder=\"" + (f.placeholder || "") + "\"" +
        (f.options && f.options.length ? " | options=" + f.options.map(function (o) { return o.text; }).slice(0, 10).join(", ") : "");
    }).join("\n");
    return [
      "PAGE TITLE: " + (pageContext.title || ""),
      "URL: " + (pageContext.url || ""),
      "PAGE TEXT:\n" + (pageContext.text || "").slice(0, 8000),
      "VISIBLE FORM FIELDS:\n" + (fieldLines || "(none)")
    ].join("\n\n");
  }

  function buildMockCoverLetter() {
    var title = (pageContext && pageContext.title) ? pageContext.title : "this role";
    return [
      "Dear Hiring Team,",
      "",
      "I am writing to express my strong interest in the opportunity (" + title + "). With 13 years of experience as a Chief Officer in maritime operations—overseeing SOLAS, STCW, MARPOL, ISM/ISPS compliance, cargo calculations, and AMOS PMS—I bring disciplined operational leadership and high-reliability execution.",
      "",
      "Beyond maritime operations, I have authored BFAR-approved HACCP, GMP, and SSOP food safety manuals, and I build practical automation and cloud workflows using AWS, n8n, Odoo 18, Google Sheets, and AI tools. You can review my full background and portfolio at https://d123alnn5vo5uv.cloudfront.net/cv.html.",
      "",
      "I communicate clearly in writing, work reliably across remote teams, and would welcome the chance to contribute immediately.",
      "",
      "Best regards,",
      "Chrys Pyl"
    ].join("\n");
  }

  function buildMockFieldMappings(fields, coverLetterText) {
    var mappings = [];
    var cl = coverLetterText || lastCoverLetter || buildMockCoverLetter();
    (fields || []).forEach(function (f) {
      var sig = ((f.label || "") + " " + (f.name || "") + " " + (f.id || "") + " " + (f.placeholder || "")).toLowerCase();
      var val = "";
      if (/full.?name|\bname\b|applicant/.test(sig) && !/company|user/.test(sig)) {
        val = "Chrys Pyl";
      } else if (/first.?name/.test(sig)) {
        val = "Chrys";
      } else if (/last.?name|surname/.test(sig)) {
        val = "Pyl";
      } else if (/portfolio|website|cv|resume.?link|url|github|linkedin/.test(sig)) {
        val = "https://d123alnn5vo5uv.cloudfront.net/cv.html";
      } else if (/cover.?letter|proposal|message|why|fit|summary|about|experience|introduce/.test(sig) || f.tag === "textarea") {
        val = cl;
      } else if (/years|experience/.test(sig) && f.type === "number") {
        val = "13";
      } else if (/location|city|country|address/.test(sig)) {
        val = "San Pedro, Laguna, Philippines";
      }
      if (val) {
        mappings.push({
          fid: f.fid,
          label: f.label || f.name || f.placeholder || f.fid,
          tag: f.tag,
          value: val
        });
      }
    });
    return mappings;
  }

  async function callBackend(actionType, promptText, forceWebSearch) {
    if (settings.endpointMode === "mock") {
      return { ok: true, mode: "mock", text: "" };
    }
    try {
      if (settings.endpointMode === "n8n") {
        if (!settings.n8nUrl) throw new Error("n8n Webhook URL is empty.");
        var rN8n = await fetch(settings.n8nUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: actionType,
            prompt: promptText,
            pageContext: pageContext,
            profileContext: CHIEF_PROFILE_CONTEXT
          })
        });
        if (!rN8n.ok) throw new Error("n8n HTTP " + rN8n.status);
        var dN8n = await rN8n.json();
        var n8nTxt = dN8n.reply || dN8n.text || dN8n.output || (typeof dN8n === "string" ? dN8n : JSON.stringify(dN8n));
        return { ok: true, mode: "n8n", text: n8nTxt };
      }

      var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
      var parts = String(settings.modelChoice || "auto|auto").split("|");
      var selProvider = parts[0] || "auto";
      var selModel = parts[1] || "auto";
      var tempNum = (typeof settings.temperature === "number" && !isNaN(settings.temperature)) ? settings.temperature : 0.4;
      var sk = getSiteKey(pageContext ? pageContext.url : "");
      var hasPageCtx = String(promptText || "").indexOf("[ACTIVE BROWSER PAGE CONTEXT]") !== -1;
      var histSlice = hasPageCtx ? chatHistory.slice(-6) : chatHistory.slice(-10);
      var rMaris = await fetch(baseUrl + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: promptText,
          mode: "work",
          voice: Boolean(settings.voiceEnabled),
          user_id: "chief",
          device: "edge-extension",
          source: "extension",
          conversation_id: extConvId,
          site_key: sk,
          page_title: pageContext ? (pageContext.title || "") : "",
          page_type: pageContext ? (pageContext.pageType || "") : "",
          provider: selProvider,
          model: selModel,
          temperature: tempNum,
          web_search: forceWebSearch ? "auto" : (settings.webSearch || "auto"),
          user_profile: settings.userProfile || DEFAULT_SETTINGS.userProfile,
          history: histSlice
        })
      });
      if (!rMaris.ok) throw new Error("MARIS HTTP " + rMaris.status);
      var dMaris = await rMaris.json();
      if (dMaris.conversation_id) extConvId = dMaris.conversation_id;
      flushOfflineQueue();
      return {
        ok: true,
        mode: "maris",
        text: dMaris.reply || "",
        audio_b64: dMaris.audio_b64 || "",
        model_used: dMaris.model_used || dMaris.provider || "",
        sources: dMaris.sources || [],
        sources_date: dMaris.sources_date || ""
      };
    } catch (err) {
      queueOfflineMessage(promptText);
      if (settings.fallbackToMock) {
        return { ok: true, mode: "mock-fallback", error: err.message, text: "" };
      }
      throw err;
    }
  }

  function renderPreview(mappings) {
    pendingMappings = mappings || [];
    previewList.innerHTML = "";
    if (!pendingMappings.length) {
      previewPanel.classList.add("hidden");
      return;
    }
    previewTitle.textContent = "Preview (" + pendingMappings.length + " field(s) · No Auto-Submit)";
    pendingMappings.forEach(function (item, idx) {
      var box = document.createElement("div");
      box.className = "preview-item";

      var top = document.createElement("label");
      top.className = "preview-item-top";
      var chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = true;
      chk.dataset.idx = String(idx);
      var lbl = document.createElement("span");
      lbl.textContent = (item.label || item.fid) + " (" + (item.tag || "input") + ")";
      top.appendChild(chk);
      top.appendChild(lbl);

      var editor = document.createElement(item.tag === "textarea" || item.value.length > 70 ? "textarea" : "input");
      if (editor.tagName === "INPUT") editor.type = "text";
      else editor.rows = 3;
      editor.value = item.value;
      editor.addEventListener("input", function () {
        item.value = editor.value;
      });
      chk.addEventListener("change", function () {
        item._skip = !chk.checked;
      });

      box.appendChild(top);
      box.appendChild(editor);
      previewList.appendChild(box);
    });
    previewPanel.classList.remove("hidden");
  }

  async function draftCoverLetter() {
    if (!pageContext) {
      var okPage = await readPageAndForm();
      if (!okPage) return;
    }
    setBusy(true);
    setStatus("Drafting cover letter...", "busy");
    try {
      var prompt = [
        "Draft a concise, tailored cover letter for Sir Pyl based on the active webpage below.",
        "Return ONLY the cover letter text ready to paste/fill.",
        "",
        "BASELINE PROFILE:\n" + CHIEF_PROFILE_CONTEXT,
        "",
        buildPagePromptSummary()
      ].join("\n");

      var res = await callBackend("draft_cover_letter", prompt);
      var letter = (res.mode === "mock" || res.mode === "mock-fallback" || !res.text)
        ? buildMockCoverLetter()
        : res.text.trim();
      lastCoverLetter = letter;

      var note = res.mode === "mock-fallback" ? " [Mock fallback: " + res.error + "]" : "";
      setStatus("Cover letter ready" + note, "ok");
      addMessage("bot", letter, true, res.audio_b64 || "");
      speakText("Handa na ang cover letter draft mo, Sir Pyl. Pwede mo nang i-copy o i-preview bago i-fill.");

      // If a cover-letter textarea exists on the page, offer a 1-click preview fill
      var clFields = (pageContext.fields || []).filter(function (f) {
        var sig = ((f.label || "") + " " + (f.name || "") + " " + (f.placeholder || "")).toLowerCase();
        return f.tag === "textarea" || /cover|proposal|message|summary/.test(sig);
      });
      if (clFields.length) {
        renderPreview([{
          fid: clFields[0].fid,
          label: clFields[0].label || clFields[0].name || "Cover Letter / Message",
          tag: clFields[0].tag,
          value: letter
        }]);
      }
    } catch (err) {
      setStatus("Draft failed", "err");
      addMessage("bot", "Error sa pag-draft ng cover letter: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  function parseJsonMappings(rawText, fields) {
    var match = (rawText || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      var parsed = JSON.parse(match[0]);
      if (!parsed || !Array.isArray(parsed.mappings)) return null;
      var byFid = {};
      (fields || []).forEach(function (f) { byFid[f.fid] = f; });
      return parsed.mappings
        .filter(function (m) { return m && m.fid && byFid[m.fid] && typeof m.value === "string" && m.value.trim(); })
        .map(function (m) {
          var f = byFid[m.fid];
          return {
            fid: m.fid,
            label: f.label || f.name || f.placeholder || m.fid,
            tag: f.tag,
            value: m.value
          };
        });
    } catch (e) {
      return null;
    }
  }

  async function prepareFormFill() {
    if (!pageContext) {
      var okPage = await readPageAndForm();
      if (!okPage) return;
    }
    if (!pageContext.fields || !pageContext.fields.length) {
      addMessage("bot", "Walang nakitang fillable form fields sa page na ito, Sir Pyl.");
      return;
    }
    setBusy(true);
    setStatus("Mapping form fields...", "busy");
    try {
      var prompt = [
        "Map the detected form fields to appropriate values for Sir Pyl.",
        "Respond ONLY with valid JSON: {\"mappings\":[{\"fid\":\"...\",\"value\":\"...\"}]}",
        "Skip fields you are unsure about. Never invent fake credentials.",
        "",
        "BASELINE PROFILE:\n" + CHIEF_PROFILE_CONTEXT,
        "",
        buildPagePromptSummary()
      ].join("\n");

      var res = await callBackend("fill_form_fields", prompt);
      var mappings = null;
      if (res.text && res.mode !== "mock" && res.mode !== "mock-fallback") {
        mappings = parseJsonMappings(res.text, pageContext.fields);
      }
      if (!mappings || !mappings.length) {
        mappings = buildMockFieldMappings(pageContext.fields, lastCoverLetter);
      }

      if (!mappings.length) {
        setStatus("No matching fields", "ok");
        addMessage("bot", "Walang obvious profile fields na na-match. Subukan munang mag-Draft Cover Letter o mag-chat ng custom answers.");
        return;
      }

      renderPreview(mappings);
      setStatus("Preview ready (" + mappings.length + " fields)", "ok");
      addMessage("bot", "Handa na ang preview para sa " + mappings.length + " field(s). I-check muna sa taas bago i-click ang Apply to Page (hindi ako mag-a-auto-submit).");
    } catch (err) {
      setStatus("Mapping failed", "err");
      addMessage("bot", "Error sa form mapping: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function applyPreviewToPage() {
    var selected = pendingMappings.filter(function (m) { return !m._skip && m.value !== undefined; });
    if (!selected.length) {
      addMessage("bot", "Walang naka-check na field para i-fill.");
      return;
    }
    setBusy(true);
    setStatus("Filling fields...", "busy");
    try {
      var res = await ensureContentAndSend({
        action: "MARIS_FILL_FIELDS",
        mappings: selected.map(function (m) { return { fid: m.fid, value: m.value }; })
      });
      if (!res || !res.ok) throw new Error((res && res.error) || "Fill failed");
      setStatus("Auto-filled " + res.filledCount + " field(s)", "ok");
      var fillMsg = "Na-fill ko na ang " + res.filledCount + " field(s) sa page, Sir Pyl. Review mo na lang bago ka mag-Submit!";
      addMessage("bot", fillMsg);
      speakText(fillMsg);
    } catch (err) {
      setStatus("Fill failed", "err");
      addMessage("bot", "Hindi na-fill ang form: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function clearFilledFields() {
    setBusy(true);
    setStatus("Clearing filled fields...", "busy");
    try {
      var res = await ensureContentAndSend({ action: "MARIS_CLEAR_FIELDS" });
      if (!res || !res.ok) throw new Error((res && res.error) || "Clear failed");
      setStatus("Cleared " + res.clearedCount + " field(s)", "ok");
      var clrDoneMsg = "Na-clear ko na ang " + res.clearedCount + " MARIS-filled field(s).";
      addMessage("bot", clrDoneMsg);
      speakText(clrDoneMsg);
    } catch (err) {
      setStatus("Clear failed", "err");
      addMessage("bot", "Hindi ma-clear ang fields: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function waitForTabComplete(tabId, timeoutMs) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        chrome.tabs.onUpdated.removeListener(onUpd);
        resolve();
      }, timeoutMs || 6000);
      function onUpd(id, info) {
        if (id === tabId && info.status === "complete") {
          if (done) return;
          done = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(onUpd);
          resolve();
        }
      }
      chrome.tabs.onUpdated.addListener(onUpd);
    });
  }

  function parseAgentCommand(rawText) {
    var match = (rawText || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch (e) {
      return null;
    }
  }

  async function runBrowserAgent(goalText) {
    if (agentRunning) return;
    agentRunning = true;
    agentStopRequested = false;
    setBusy(true);
    stopAgentBtn.classList.remove("hidden");
    var maxSteps = 8;
    var stepLogs = [];

    try {
      for (var step = 1; step <= maxSteps; step++) {
        if (agentStopRequested) {
          addMessage("bot", "⏹ Auto-Browse stopped by Sir Pyl.");
          setStatus("Agent stopped", "ok");
          break;
        }
        setStatus("Agent step " + step + "/" + maxSteps + ": reading...", "busy");
        var obs = await ensureContentAndSend({ action: "MARIS_AGENT_OBSERVE" });
        if (!obs || !obs.ok) throw new Error((obs && obs.error) || "Cannot observe active tab.");

        pageTitleEl.textContent = obs.title || obs.url || "Active Page";
        pageMetaEl.textContent = "Agent Step " + step + " · " + obs.elements.length + " interactive elements";

        if (obs.hasCaptcha) {
          var capMsg = "May CAPTCHA / verification sa page. Pakisagutan muna ito manually bago ko ituloy, Sir Pyl.";
          addMessage("bot", capMsg);
          speakText(capMsg);
          setStatus("CAPTCHA detected", "err");
          break;
        }

        var elemList = (obs.elements || []).map(function (e) {
          return e.eid + " | <" + e.tag + "> " + (e.type || "") +
            (e.text ? " | \"" + e.text + "\"" : "") +
            (e.name ? " | name=" + e.name : "") +
            (e.href ? " | href=" + e.href : "");
        }).join("\n");

        var agentPrompt = [
          "You are MARIS Browser Agent controlling the user's active browser tab to achieve their goal.",
          "USER GOAL: " + goalText,
          "CANDIDATE PROFILE:\n" + CHIEF_PROFILE_CONTEXT,
          "PREVIOUS STEPS:\n" + (stepLogs.length ? stepLogs.join("\n") : "(none)"),
          "CURRENT URL: " + obs.url,
          "PAGE TITLE: " + obs.title,
          "VISIBLE PAGE TEXT:\n" + (obs.text || "").slice(0, 4200),
          "INTERACTIVE ELEMENTS:\n" + (elemList || "(none)"),
          "",
          "Choose ONE next action and respond ONLY with valid JSON:",
          "- {\"action\":\"type\",\"eid\":\"maris_e_0\",\"text\":\"...\",\"submit\":true,\"reason\":\"...\"}",
          "- {\"action\":\"click\",\"eid\":\"maris_e_1\",\"reason\":\"...\"}",
          "- {\"action\":\"scroll\",\"direction\":\"down\",\"reason\":\"...\"}",
          "- {\"action\":\"navigate\",\"url\":\"https://...\",\"reason\":\"...\"}",
          "- {\"action\":\"done\",\"summary\":\"...\"}",
          "RULES: Only report real jobs/links visible on the observed pages (never invent URLs). Never click Apply/Submit Application. When you have enough results or answered the goal, return action=\"done\"."
        ].join("\n");

        setStatus("Agent step " + step + "/" + maxSteps + ": thinking...", "busy");
        var res = await callBackend("agent_step", agentPrompt);
        if (res.mode === "mock" || res.mode === "mock-fallback" || !res.text) {
          throw new Error(res.error || "Browser Agent requires live MARIS Backend or n8n.");
        }

        var cmd = parseAgentCommand(res.text);
        if (!cmd || !cmd.action) {
          addMessage("bot", res.text.trim(), true, res.audio_b64 || "");
          speakText(res.text.trim(), res.audio_b64 || "");
          setStatus("Agent finished", "ok");
          break;
        }

        if (cmd.action === "done") {
          var finalTxt = (cmd.summary || "Tapos na ang pag-browse, Sir Pyl.").trim();
          addMessage("bot", finalTxt, true);
          speakText(finalTxt);
          setStatus("Agent done", "ok");
          break;
        }

        var stepDesc = "Step " + step + ": " + cmd.action + (cmd.reason ? " (" + cmd.reason + ")" : "");
        addMessage("bot", "🤖 " + stepDesc);
        stepLogs.push(stepDesc);

        if (cmd.action === "navigate" && cmd.url) {
          var tab = await getActiveTab();
          await chrome.tabs.update(tab.id, { url: cmd.url });
          await waitForTabComplete(tab.id, 6500);
          await sleep(800);
        } else {
          var actRes = await ensureContentAndSend({ action: "MARIS_AGENT_ACT", command: cmd });
          if (!actRes || !actRes.ok) {
            stepLogs.push("Action failed: " + ((actRes && actRes.error) || "unknown"));
          }
          await sleep(2200);
        }

        if (step === maxSteps) {
          var limitMsg = "Naabot na ang " + maxSteps + "-step limit, Sir Pyl. Pwede mo akong i-chat ulit para ipagpatuloy.";
          addMessage("bot", limitMsg);
          speakText(limitMsg);
          setStatus("Agent max steps", "ok");
        }
      }
    } catch (err) {
      setStatus("Agent error", "err");
      addMessage("bot", "Nagka-error sa Auto-Browse: " + err.message);
    } finally {
      agentRunning = false;
      agentStopRequested = false;
      stopAgentBtn.classList.add("hidden");
      setBusy(false);
    }
  }

  function detectNaturalCommand(msg) {
    var t = (msg || "").trim().toLowerCase();
    if (/^(paki-?explain|explain this page|i-?explain)\b/.test(t)) return "explain";
    if (/^(paki-?fill\s*up|fill\s+the\s+form|fill\s+form|paki-?fill)\b/.test(t)) return "fill";
    if (/^(paki-?bura|clear\s+the\s+form|clear\s+form|burahin\s+ang\s+form)\b/.test(t)) return "clear";
    if (/\b(gawan\s+mo\s+ng\s+cover\s+letter|draft\s+(a\s+)?cover\s+letter|gumawa\s+ng\s+cover\s+letter)\b/.test(t)) return "cover";
    if (/\b(hanapin\s+mo|search\s+the\s+web|i-?search)\b/.test(t)) return "search";
    return "";
  }

  async function sendChatMessage(userText, opts) {
    var msg = (userText || "").trim();
    if (!msg) return;
    opts = opts || {};

    if (!opts.skipCommandCheck && !autoBrowseMode) {
      var cmd = detectNaturalCommand(msg);
      if (cmd === "explain") {
        addMessage("user", msg);
        chatHistory.push({ role: "user", content: msg });
        await explainThisPage(true);
        return;
      }
      if (cmd === "fill") {
        addMessage("user", msg);
        if (confirm("I-prepare ang form fill preview para sa page na ito? (Hindi ito magsu-submit)")) {
          await prepareFormFill();
        } else {
          addMessage("bot", "Okay Sir Pyl, cancelled ang form fill.");
        }
        return;
      }
      if (cmd === "clear") {
        addMessage("user", msg);
        if (confirm("Burahin ang lahat ng na-fill na fields sa page?")) {
          await clearFilledFields();
        } else {
          addMessage("bot", "Okay Sir Pyl, hindi ko binura ang fields.");
        }
        return;
      }
      if (cmd === "cover") {
        addMessage("user", msg);
        await draftCoverLetter();
        return;
      }
      if (cmd === "search") {
        opts.forceWebSearch = true;
      }
    }

    if (!opts.skipUserBubble) {
      addMessage("user", msg);
      chatHistory.push({ role: "user", content: msg });
    }
    if (autoBrowseMode) {
      await runBrowserAgent(msg);
      return;
    }
    setBusy(true);
    setStatus("Thinking...", "busy");
    try {
      var fullPrompt = pageContext
        ? msg + "\n\n[ACTIVE BROWSER PAGE CONTEXT]\n" + buildPagePromptSummary()
        : msg;
      var res = await callBackend("chat", fullPrompt, Boolean(opts.forceWebSearch));
      var reply = (res.mode === "mock" || res.mode === "mock-fallback" || !res.text)
        ? "Naka-Local/Mock mode ako ngayon, Sir Pyl. Gamitin mo ang \"Read Page & Form\", \"Draft Cover Letter\", o \"Fill Form Fields\" para sa quick actions, o i-set ang MARIS Backend URL sa ⚙️ Settings."
        : res.text.trim();
      chatHistory.push({ role: "assistant", content: reply });
      addMessage("bot", reply, true, res.audio_b64 || "", res.model_used || "", res.sources || [], res.sources_date || "");
      speakText(reply, res.audio_b64 || "");
      setStatus(res.mode === "mock-fallback" ? "Ready (Mock fallback)" : "Ready", "ok");
    } catch (err) {
      setStatus("Chat error", "err");
      addMessage("bot", "Hindi makakonekta kay MARIS: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  function buildExplainPrompt(pageCtx, isDet) {
    var base = "Explain ONLY the MAIN CONTENT of this page in simple Taglish. Do not review or critique the page design or layout unless asked. Never add claims about my experience that are not in my profile or Memory. ";
    var pt = (pageCtx && pageCtx.pageType) || "other";
    if (pt === "job") {
      return base + "Template (Job post ONLY): 1) Short role summary, 2) Key requirements vs my profile (short table or bullets), 3) Honest Fit %, 4) Red flags (especially voice/video calls).";
    }
    if (pt === "form") {
      return base + "Template (Form ONLY): List what each visible form field needs in simple Taglish. Do NOT auto-fill or submit unless I ask.";
    }
    if (pt === "product") {
      return base + "Template (Product ONLY): 1) What it is, 2) Price, 3) Pros and cons.";
    }
    if (pt === "email") {
      return base + "Template (Email/Document ONLY): 1) Short summary, 2) Action items.";
    }
    if (pt === "lesson") {
      return isDet
        ? base + "Template (Lesson/Article ONLY): Key terms table, 1 shipboard/practical example, and 1 exam/takeaway tip."
        : base + "Template (Lesson/Article ONLY, MAX 150 words): 1 short intro line, 1 table of key terms (max 5 rows, short cells), 1 example (1 line), 1 tip (1 line). No extra sections or long lists.";
    }
    return base + "Template (Summary ONLY): Short summary and key points in simple Taglish.";
  }

  async function explainThisPage(skipUserBubble) {
    if (moreMenu) moreMenu.classList.add("hidden");
    await readPageAndForm(true);
    if (!pageContext) return;
    var isDet = (settings.explainDepth || "maikli") === "detalyado";
    var prompt = buildExplainPrompt(pageContext, isDet);
    await sendChatMessage(prompt, { skipCommandCheck: true, skipUserBubble: Boolean(skipUserBubble) });
  }

  function closeMoreMenu() {
    if (moreMenu) moreMenu.classList.add("hidden");
    if (moreMenuBtn) moreMenuBtn.setAttribute("aria-expanded", "false");
  }

  // Wire events
  if (moreMenuBtn && moreMenu) {
    moreMenuBtn.addEventListener("click", function () {
      var isHidden = moreMenu.classList.toggle("hidden");
      moreMenuBtn.setAttribute("aria-expanded", String(!isHidden));
    });
  }
  if (pageTypeBtn) {
    pageTypeBtn.addEventListener("click", function () {
      if (!pageContext) pageContext = { title: "", url: "", text: "", fields: [], pageType: "other" };
      var cur = pageContext.pageType || "other";
      var idx = PAGE_TYPE_ORDER.indexOf(cur);
      pageContext.pageType = PAGE_TYPE_ORDER[(idx + 1) % PAGE_TYPE_ORDER.length];
      updatePageTypeBtn();
      setStatus("Type set to " + (PAGE_TYPE_LABELS[pageContext.pageType] || "Other"), "ok");
    });
  }
  readPageBtn.addEventListener("click", function () { closeMoreMenu(); readPageAndForm(false); });
  if (explainPageBtn) explainPageBtn.addEventListener("click", function () { explainThisPage(false); });
  if (explainDepthBtn) {
    explainDepthBtn.addEventListener("click", function () {
      settings.explainDepth = (settings.explainDepth || "maikli") === "detalyado" ? "maikli" : "detalyado";
      updateExplainDepthBtn();
      if (chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ marisExtSettings: settings });
      }
    });
  }
  draftCoverBtn.addEventListener("click", function () { closeMoreMenu(); draftCoverLetter(); });
  fillFormBtn.addEventListener("click", function () { closeMoreMenu(); prepareFormFill(); });
  clearFilledBtn.addEventListener("click", function () { closeMoreMenu(); clearFilledFields(); });
  if (webSearchBtn) {
    webSearchBtn.addEventListener("click", function () {
      settings.webSearch = (settings.webSearch || "auto") === "off" ? "auto" : "off";
      updateWebSearchBtn();
      if (chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ marisExtSettings: settings });
      }
    });
  }
  if (autoBrowseBtn) {
    autoBrowseBtn.addEventListener("click", function () {
      autoBrowseMode = !autoBrowseMode;
      autoBrowseBtn.textContent = autoBrowseMode ? "🤖 Auto-Browse: ON" : "🤖 Auto-Browse: OFF";
      autoBrowseBtn.classList.toggle("agent-on", autoBrowseMode);
      setStatus(autoBrowseMode ? "Auto-Browse ON (Claude-style)" : "Ready", "ok");
    });
  }
  if (stopAgentBtn) {
    stopAgentBtn.addEventListener("click", function () {
      agentStopRequested = true;
      setStatus("Stopping agent...", "busy");
    });
  }
  applyFillBtn.addEventListener("click", applyPreviewToPage);
  closePreviewBtn.addEventListener("click", function () { previewPanel.classList.add("hidden"); });

  clearChatBtn.addEventListener("click", function () {
    chatHistory = [];
    chatThread.innerHTML = "";
    addMessage("bot", "Hello Sir Pyl! Ready na ako sa active tab. I-click ang \"Read Page & Form\" kung gusto mong ipabasa ang job post o form.");
  });

  chatForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var txt = chatInput.value;
    chatInput.value = "";
    sendChatMessage(txt);
  });

  chatInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      chatForm.dispatchEvent(new Event("submit"));
    }
  });

  if (voiceToggleBtn) {
    voiceToggleBtn.addEventListener("click", function () {
      settings.voiceEnabled = !settings.voiceEnabled;
      updateVoiceBtn();
      if (!settings.voiceEnabled) stopVoice();
      if (chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ marisExtSettings: settings });
      }
    });
  }

  settingsBtn.addEventListener("click", function () {
    endpointModeSel.value = settings.endpointMode;
    marisUrlInput.value = settings.marisUrl;
    n8nUrlInput.value = settings.n8nUrl;
    fallbackChk.checked = settings.fallbackToMock;
    if (modelSel) modelSel.value = settings.modelChoice || "auto|auto";
    if (tempRange) {
      var tv = (typeof settings.temperature === "number" && !isNaN(settings.temperature)) ? settings.temperature : 0.4;
      tempRange.value = String(tv);
      if (tempVal) tempVal.textContent = String(tv);
    }
    var prof = settings.userProfile || DEFAULT_SETTINGS.userProfile;
    if (profNameInput) profNameInput.value = prof.name || "";
    if (profBgInput) profBgInput.value = prof.background || "";
    if (profLangInput) profLangInput.value = prof.preferredLanguage || "";
    if (profRulesInput) profRulesInput.value = prof.honestyRules || "";
    updateModelNote();
    settingsModal.classList.remove("hidden");
  });
  if (modelSel) modelSel.addEventListener("change", updateModelNote);
  if (tempRange) tempRange.addEventListener("input", function () {
    if (tempVal) tempVal.textContent = tempRange.value;
  });
  closeSettingsBtn.addEventListener("click", function () { settingsModal.classList.add("hidden"); });
  cancelSettingsBtn.addEventListener("click", function () { settingsModal.classList.add("hidden"); });
  saveSettingsBtn.addEventListener("click", saveSettings);

  function getSiteKey(url) {
    if (!url) return "";
    try {
      var u = new URL(url);
      var host = u.hostname.replace(/^www\./, "").toLowerCase();
      var m = u.pathname.match(/\/(?:topic\/learn|course)\/(\d+)/i);
      if (host.indexOf("alison.com") !== -1 && m) return host + ":" + m[1];
      return host;
    } catch (e) {
      return "";
    }
  }

  function queueOfflineMessage(promptText) {
    if (!chrome.storage || !chrome.storage.local) return;
    var cleanUser = String(promptText || "").split("[ACTIVE BROWSER PAGE CONTEXT]")[0].trim();
    if (!cleanUser) return;
    var sk = getSiteKey(pageContext ? pageContext.url : "");
    var title = pageContext && pageContext.title ? ("Ext · " + pageContext.title.slice(0, 45)) : ("Ext · " + (sk || "Offline"));
    chrome.storage.local.get(["marisOfflineQueue"]).then(function (res) {
      var q = (res && Array.isArray(res.marisOfflineQueue)) ? res.marisOfflineQueue : [];
      q.push({ profile: "chief", site_key: sk, title: title, role: "user", text: cleanUser, created_at: new Date().toISOString() });
      chrome.storage.local.set({ marisOfflineQueue: q.slice(-50) });
    }).catch(function () {});
  }

  async function flushOfflineQueue() {
    if (!chrome.storage || !chrome.storage.local || settings.endpointMode !== "maris") return;
    try {
      var res = await chrome.storage.local.get(["marisOfflineQueue"]);
      var q = (res && Array.isArray(res.marisOfflineQueue)) ? res.marisOfflineQueue : [];
      if (!q.length) return;
      var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
      var groups = {};
      q.forEach(function (item) {
        var k = item.site_key || "offline";
        if (!groups[k]) groups[k] = { profile: item.profile || "chief", site_key: k, title: item.title || ("Ext · " + k), messages: [] };
        groups[k].messages.push({ role: item.role, text: item.text, created_at: item.created_at });
      });
      var keys = Object.keys(groups);
      for (var i = 0; i < keys.length; i++) {
        var r = await fetch(baseUrl + "/api/conversations/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(groups[keys[i]])
        });
        if (!r.ok) return;
      }
      await chrome.storage.local.remove(["marisOfflineQueue"]);
    } catch (e) {}
  }

  async function loadSiteChat(siteKey) {
    if (settings.endpointMode !== "maris" || !siteKey) return;
    if (siteKey === lastLoadedSiteKey && extConvId) return;
    lastLoadedSiteKey = siteKey;
    var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
    try {
      var rList = await fetch(baseUrl + "/api/conversations?profile=chief&source=extension");
      if (!rList.ok) return;
      var dList = await rList.json();
      var match = (dList.conversations || []).find(function (c) { return c.site_key === siteKey; });
      if (!match) return;
      extConvId = match.id;
      var rMsgs = await fetch(baseUrl + "/api/conversations/" + encodeURIComponent(match.id) + "/messages?profile=chief&limit=10");
      if (!rMsgs.ok) return;
      var dMsgs = await rMsgs.json();
      var msgs = dMsgs.messages || [];
      if (!msgs.length) return;
      chatThread.innerHTML = "";
      chatHistory = [];
      msgs.forEach(function (m) {
        addMessage(m.role === "user" ? "user" : "bot", m.text, m.role !== "user", "", m.model_used || "");
        chatHistory.push({ role: m.role, content: m.text });
      });
    } catch (e) {}
  }

  if (newExtChatBtn) {
    newExtChatBtn.addEventListener("click", async function () {
      var sk = getSiteKey(pageContext ? pageContext.url : "");
      var title = pageContext && pageContext.title ? ("Ext · " + pageContext.title.slice(0, 45)) : "Ext · New Chat";
      chatHistory = [];
      chatThread.innerHTML = "";
      extConvId = "";
      if (settings.endpointMode === "maris") {
        try {
          var baseUrl = settings.marisUrl || DEFAULT_SETTINGS.marisUrl;
          var r = await fetch(baseUrl + "/api/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profile: "chief", title: title, source: "extension", site_key: sk, force_new: true })
          });
          if (r.ok) {
            var d = await r.json();
            if (d.conversation && d.conversation.id) extConvId = d.conversation.id;
          }
        } catch (e) {}
      }
      addMessage("bot", "Bagong chat na ito, Sir Pyl. Magtanong lang tungkol sa page!");
    });
  }

  if (chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg && msg.action === "MARIS_PAGE_UPDATED" && msg.data && msg.data.ok) {
        applyPageContext(msg.data);
        setStatus("Page auto-updated", "ok");
        var sk = getSiteKey(msg.data.url || "");
        if (sk) loadSiteChat(sk);
      }
    });
  }

  loadSettings().then(async function () {
    await flushOfflineQueue();
    try {
      var tab = await getActiveTab();
      var sk = getSiteKey(tab.url || "");
      if (sk) await loadSiteChat(sk);
    } catch (e) {}
    if (!chatThread.children.length) {
      addMessage("bot", "Hello Sir Pyl! Ready na si MARIS Extension. I-click ang \"Read Page & Form\" para basahin ang open tab, o mag-chat lang dito.");
    }
  });
})();
