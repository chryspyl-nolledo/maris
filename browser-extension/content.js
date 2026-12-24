(function () {
  "use strict";
  if (window.__marisContentRegistered) return;
  window.__marisContentRegistered = true;

  var SKIP_INPUT_TYPES = {
    password: true,
    hidden: true,
    file: true,
    submit: true,
    button: true,
    reset: true,
    image: true
  };

  function isElementVisible(el) {
    if (!el || el.disabled || el.readOnly) return false;
    var style = window.getComputedStyle(el);
    if (!style || style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function resolveFieldLabel(el) {
    if (el.id) {
      try {
        var explicit = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (explicit && explicit.innerText) return explicit.innerText.trim().replace(/\s+/g, " ");
      } catch (e) {}
    }
    var parentLabel = el.closest("label");
    if (parentLabel && parentLabel.innerText) {
      return parentLabel.innerText.trim().replace(/\s+/g, " ");
    }
    var ariaLabelledBy = el.getAttribute("aria-labelledby");
    if (ariaLabelledBy) {
      var ref = document.getElementById(ariaLabelledBy);
      if (ref && ref.innerText) return ref.innerText.trim().replace(/\s+/g, " ");
    }
    if (el.getAttribute("aria-label")) return el.getAttribute("aria-label").trim();
    var prev = el.previousElementSibling;
    if (prev && prev.innerText && prev.innerText.length < 120) {
      return prev.innerText.trim().replace(/\s+/g, " ");
    }
    return "";
  }

  function setNativeValue(el, value) {
    var proto = el.tagName === "TEXTAREA"
      ? window.HTMLTextAreaElement.prototype
      : el.tagName === "SELECT"
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && typeof desc.set === "function") {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  function getCleanNodeText(node) {
    if (!node) return "";
    try {
      var clone = node.cloneNode(true);
      clone.querySelectorAll("script, style, noscript, svg").forEach(function (n) { n.remove(); });
      return (clone.textContent || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    } catch (e) {
      return (node.textContent || "").trim();
    }
  }

  function extractReadableText(limit) {
    var cap = limit || 8000;
    var UI_SKIP_RE = /\b(nav|navbar|menu|menubar|sidebar|header|footer|cookie|consent|banner|ad|ads|advert|advertisement|promo|popup|modal|toolbar|progress|counter|badge|xp|streak|login|signin|sign-in|signup|account|profile-menu|breadcrumb|pagination|social|share|related|skip-to|report-issue|outline|curriculum|syllabus|toc|table-of-contents|lesson-list|module-list|duration|timer)\b/;
    var BOILERPLATE_LINE_RE = /^(skip(\s+next)?|next|previous|prev|menu|home|log\s*in|sign\s*in|sign\s*up|register|certify\s+now|report\s+an\s+issue|read\s+aloud|voice\s+options|boost\s+now|unlock|share|cookie\s+settings|accept\s+all|\d+\s*xp|\d+%|\d+\s*(min|mins|hr|hrs|sec|secs))$/i;

    function isSkippableContainer(el) {
      if (!el || el.nodeType !== 1) return true;
      var tag = el.tagName.toLowerCase();
      if (/^(nav|header|footer|aside|menu|button|form|input|select|textarea|script|style|noscript|svg|template|iframe)$/.test(tag)) return true;
      if (el.getAttribute("aria-hidden") === "true") return true;
      var role = (el.getAttribute("role") || "").toLowerCase();
      if (/^(navigation|banner|contentinfo|complementary|progressbar|toolbar|menu|menubar)$/.test(role)) return true;
      var cls = (el.className && typeof el.className === "string") ? el.className.toLowerCase() : "";
      var id = (el.id || "").toLowerCase();
      if (UI_SKIP_RE.test(cls + " " + id)) return true;
      return false;
    }

    function isHiddenEl(el) {
      if (!el || el.nodeType !== 1) return true;
      var isTabOrAcc = el.matches && el.matches('[role="tabpanel"], .tab-pane, .accordion-body, .accordion-content, .accordion-panel, .collapse, .panel-collapse, details');
      if (isTabOrAcc) return false;
      var style = window.getComputedStyle(el);
      return !style || style.display === "none" || style.visibility === "hidden";
    }

    // Readability-style scoring: prefer <main>, <article>, [role=main], or highest prose-density container
    function scoreContainer(el) {
      if (!el || isSkippableContainer(el) || isHiddenEl(el)) return -1;
      var clone = el.cloneNode(true);
      clone.querySelectorAll("nav, header, footer, aside, menu, button, form, script, style, noscript, svg, [aria-hidden='true'], [role='navigation'], [role='banner'], [role='progressbar']").forEach(function (n) { n.remove(); });
      var txt = (clone.textContent || "").replace(/\s+/g, " ").trim();
      if (txt.length < 120) return -1;
      var linkLen = 0;
      clone.querySelectorAll("a").forEach(function (a) { linkLen += (a.textContent || "").trim().length; });
      var pCount = clone.querySelectorAll("p, li, h1, h2, h3, td").length;
      return (txt.length - linkLen * 0.6) + pCount * 40;
    }

    var root = null;
    var bestScore = -1;
    var primaryCandidates = Array.prototype.slice.call(document.querySelectorAll("main, article, [role='main']"));
    primaryCandidates.forEach(function (cand) {
      var sc = scoreContainer(cand);
      if (sc > bestScore) { bestScore = sc; root = cand; }
    });
    if (!root) {
      var fallbackCandidates = Array.prototype.slice.call(document.querySelectorAll("section, div"));
      for (var ci = 0; ci < fallbackCandidates.length && ci < 120; ci++) {
        var sc2 = scoreContainer(fallbackCandidates[ci]);
        if (sc2 > bestScore) { bestScore = sc2; root = fallbackCandidates[ci]; }
      }
    }
    if (!root) root = document.body;

    var chunks = [];
    var seen = {};
    function pushChunk(str) {
      var clean = (str || "").replace(/\s+/g, " ").trim();
      if (!clean || clean.length < 4 || BOILERPLATE_LINE_RE.test(clean)) return;
      var key = clean.slice(0, 90).toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      chunks.push(clean);
    }

    function walkMain(node) {
      if (!node || isSkippableContainer(node) || isHiddenEl(node)) return;
      var tag = node.tagName.toLowerCase();

      if (/^h[1-6]$/.test(tag)) {
        var lvl = parseInt(tag.charAt(1), 10) || 2;
        pushChunk(Array(Math.min(lvl, 3) + 1).join("#") + " " + (node.innerText || node.textContent || ""));
        return;
      }
      if (tag === "table") {
        var rows = Array.prototype.slice.call(node.querySelectorAll("tr")).map(function (tr) {
          return Array.prototype.slice.call(tr.querySelectorAll("th, td")).map(function (c) {
            return (c.innerText || c.textContent || "").replace(/\s+/g, " ").trim();
          }).filter(Boolean).join(" | ");
        }).filter(Boolean);
        if (rows.length) pushChunk(rows.join("\n"));
        return;
      }
      if (/^(p|li|blockquote|pre)$/.test(tag)) {
        pushChunk((tag === "li" ? "- " : "") + (node.innerText || node.textContent || ""));
        return;
      }
      for (var i = 0; i < node.children.length; i++) {
        walkMain(node.children[i]);
      }
      if (!node.children.length) {
        pushChunk(node.innerText || node.textContent || "");
      }
    }

    try {
      walkMain(root);
      document.querySelectorAll('[aria-expanded="false"]').forEach(function (btn) {
        var title = (btn.innerText || btn.textContent || "").trim().replace(/\s+/g, " ");
        var ctrlId = btn.getAttribute("aria-controls");
        if (ctrlId) {
          var target = document.getElementById(ctrlId);
          if (target && !isSkippableContainer(target)) pushChunk((title ? "## " + title + "\n" : "") + getCleanNodeText(target));
        }
        if (btn.nextElementSibling && !isSkippableContainer(btn.nextElementSibling)) {
          pushChunk((title ? "## " + title + "\n" : "") + getCleanNodeText(btn.nextElementSibling));
        }
      });
    } catch (e) {}

    var out = chunks.join("\n\n");
    if (!out && document.body && document.body.innerText) {
      out = document.body.innerText;
    }
    return out.replace(/\n{3,}/g, "\n\n").trim().slice(0, cap);
  }

  function detectPageType(title, text, fieldsCount) {
    var combined = ((title || "") + "\n" + (text || "").slice(0, 3000)).toLowerCase();
    var fc = fieldsCount || 0;

    // 1. Form: mostly input fields with relatively short prose
    if (fc >= 3 && (text || "").length < 1500) {
      return "form";
    }

    // 2. Job post: must have BOTH role/requirement signals AND hiring/application signals (content-based, no domain list)
    var hasRoleReq = /\b(responsibilities|qualifications|requirements|job\s+description|what\s+you.?ll\s+do|key\s+skills|experience\s+required)\b/.test(combined);
    var hasHiringSig = /\b(apply\s+now|submit\s+application|salary|compensation|per\s+hour|hourly|full[-\s]?time|part[-\s]?time|hiring|connects\s+required|proposals:|work\s+from\s+home|wfh|remote\s+role)\b/.test(combined);
    if (hasRoleReq && hasHiringSig) {
      return "job";
    }

    // 3. Product/shop: currency price + shopping/cart signals
    var hasPrice = /(?:₱|\$|€|£|\b(?:usd|php|aud|sgd)\b)\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s?(?:php|usd|aud)\b/i.test(combined);
    var hasShopSig = /\b(add\s+to\s+cart|buy\s+now|in\s+stock|out\s+of\s+stock|free\s+shipping|checkout|quantity|add\s+to\s+bag)\b/.test(combined);
    if (hasPrice && hasShopSig) {
      return "product";
    }

    // 4. Email / chat / document
    var hasEmailSig = /(^|\n)\s*(from|to|subject|date|sent):\s+/i.test(text || "") || /\b(reply|forward|inbox|unsubscribe|best\s+regards|warm\s+regards)\b/.test(combined);
    if (hasEmailSig) {
      return "email";
    }

    // 5. Lesson / course / article: informational/teaching text
    if (document.querySelector("article") || (text || "").length >= 220 || /\b(lesson|module|clause|learning\s+outcomes|objectives|chapter|course|summary)\b/.test(combined)) {
      return "lesson";
    }

    if (fc >= 3) return "form";
    return "other";
  }

  function extractPageAndForm() {
    var cleanText = extractReadableText(8000);

    var candidates = Array.prototype.slice.call(document.querySelectorAll("input, textarea, select"));
    var fields = [];
    var skippedCount = 0;

    candidates.forEach(function (el) {
      var tag = el.tagName.toLowerCase();
      var type = (el.getAttribute("type") || (tag === "textarea" ? "textarea" : tag === "select" ? "select-one" : "text")).toLowerCase();

      if (tag === "input" && SKIP_INPUT_TYPES[type]) {
        skippedCount += 1;
        return;
      }
      if (!isElementVisible(el)) {
        skippedCount += 1;
        return;
      }

      var fid = el.getAttribute("data-maris-fid");
      if (!fid) {
        fid = "maris_f_" + fields.length;
        el.setAttribute("data-maris-fid", fid);
      }

      var options = [];
      if (tag === "select") {
        options = Array.prototype.slice.call(el.options || []).slice(0, 25).map(function (o) {
          return { value: o.value, text: (o.text || "").trim() };
        });
      }

      fields.push({
        fid: fid,
        tag: tag,
        type: type,
        id: el.id || "",
        name: el.name || "",
        placeholder: el.getAttribute("placeholder") || "",
        label: resolveFieldLabel(el),
        currentValue: el.value || "",
        options: options
      });
    });

    return {
      ok: true,
      title: document.title || "",
      url: window.location.href || "",
      pageType: detectPageType(document.title || "", cleanText, fields.length),
      text: cleanText,
      fields: fields,
      skippedCount: skippedCount
    };
  }

  function fillFields(mappings) {
    var filledCount = 0;
    var skippedCount = 0;

    (mappings || []).forEach(function (m) {
      if (!m || !m.fid) return;
      var el = document.querySelector('[data-maris-fid="' + CSS.escape(m.fid) + '"]');
      if (!el || el.disabled || el.readOnly) {
        skippedCount += 1;
        return;
      }
      var tag = el.tagName.toLowerCase();
      var type = (el.getAttribute("type") || "").toLowerCase();
      if (tag === "input" && SKIP_INPUT_TYPES[type]) {
        skippedCount += 1;
        return;
      }

      if (tag === "select") {
        var target = String(m.value || "").toLowerCase();
        var matchedOpt = Array.prototype.find.call(el.options || [], function (o) {
          return o.value.toLowerCase() === target || (o.text || "").trim().toLowerCase() === target;
        });
        if (!matchedOpt) {
          matchedOpt = Array.prototype.find.call(el.options || [], function (o) {
            return (o.text || "").toLowerCase().indexOf(target) !== -1;
          });
        }
        if (matchedOpt) {
          setNativeValue(el, matchedOpt.value);
        } else {
          skippedCount += 1;
          return;
        }
      } else {
        setNativeValue(el, String(m.value || ""));
      }

      el.dataset.marisFilled = "1";
      el.style.outline = "2px solid rgba(83, 214, 156, 0.85)";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      filledCount += 1;
    });

    return { ok: true, filledCount: filledCount, skippedCount: skippedCount };
  }

  function clearFilledFields() {
    var els = document.querySelectorAll('[data-maris-filled="1"]');
    var clearedCount = 0;
    els.forEach(function (el) {
      setNativeValue(el, "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.removeAttribute("data-maris-filled");
      el.style.outline = "";
      clearedCount += 1;
    });
    return { ok: true, clearedCount: clearedCount };
  }

  function observeForAgent() {
    var cleanText = extractReadableText(5500);
    var hasCaptcha = /verify you are human|i am not a robot|recaptcha|hcaptcha|cloudflare turnstile/i.test(cleanText);

    var selector = 'a[href], button, input:not([type="hidden"]):not([type="password"]), select, textarea, [role="button"]';
    var rawEls = Array.prototype.slice.call(document.querySelectorAll(selector));
    var interactives = [];
    for (var i = 0; i < rawEls.length && interactives.length < 70; i++) {
      var el = rawEls[i];
      if (!isElementVisible(el)) continue;
      var tag = el.tagName.toLowerCase();
      var type = (el.getAttribute("type") || "").toLowerCase();
      if (tag === "input" && (type === "password" || type === "hidden" || type === "file")) continue;

      var eid = "maris_e_" + interactives.length;
      el.setAttribute("data-maris-eid", eid);

      var txt = (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("title") || "").trim().replace(/\s+/g, " ").slice(0, 90);
      var href = (tag === "a" && el.href) ? el.href.slice(0, 140) : "";
      if (!txt && !href && tag !== "input" && tag !== "select" && tag !== "textarea") continue;

      interactives.push({
        eid: eid,
        tag: tag,
        type: type || tag,
        text: txt,
        name: el.name || el.id || "",
        href: href
      });
    }

    return {
      ok: true,
      title: document.title || "",
      url: window.location.href || "",
      text: cleanText,
      hasCaptcha: hasCaptcha,
      elements: interactives
    };
  }

  function executeAgentAction(cmd) {
    if (!cmd || !cmd.action) return { ok: false, error: "Missing action" };
    if (cmd.action === "scroll") {
      var dir = cmd.direction === "up" ? -1 : 1;
      window.scrollBy({ top: dir * Math.round(window.innerHeight * 0.8), behavior: "smooth" });
      return { ok: true, detail: "Scrolled " + (dir > 0 ? "down" : "up") };
    }
    var eid = cmd.eid;
    var el = eid ? document.querySelector('[data-maris-eid="' + CSS.escape(String(eid)) + '"]') : null;
    if (!el) return { ok: false, error: "Element not found: " + eid };

    el.scrollIntoView({ block: "center", behavior: "instant" });

    if (cmd.action === "click") {
      var label = ((el.innerText || el.value || el.getAttribute("aria-label") || "") + "").toLowerCase();
      if (/\b(submit application|apply now|send application|place order|pay now|delete account)\b/.test(label)) {
        return { ok: false, error: "Blocked unsafe click on: " + label };
      }
      el.click();
      return { ok: true, detail: "Clicked " + (el.innerText || el.tagName).slice(0, 50) };
    }

    if (cmd.action === "type") {
      var typeVal = String(cmd.text || "");
      el.focus();
      setNativeValue(el, typeVal);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      if (cmd.submit) {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
        el.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
        var form = el.closest("form");
        if (form) {
          var subBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
          if (subBtn) subBtn.click();
          else if (typeof form.requestSubmit === "function") form.requestSubmit();
          else form.submit();
        }
      }
      return { ok: true, detail: "Typed \"" + typeVal + "\"" + (cmd.submit ? " and submitted search" : "") };
    }

    return { ok: false, error: "Unsupported action: " + cmd.action };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    try {
      if (!msg || !msg.action) return false;
      if (msg.action === "MARIS_EXTRACT_PAGE") {
        sendResponse(extractPageAndForm());
        return true;
      }
      if (msg.action === "MARIS_FILL_FIELDS") {
        sendResponse(fillFields(msg.mappings));
        return true;
      }
      if (msg.action === "MARIS_CLEAR_FIELDS") {
        sendResponse(clearFilledFields());
        return true;
      }
      if (msg.action === "MARIS_AGENT_OBSERVE") {
        sendResponse(observeForAgent());
        return true;
      }
      if (msg.action === "MARIS_AGENT_ACT") {
        sendResponse(executeAgentAction(msg.command));
        return true;
      }
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
      return true;
    }
    return false;
  });

  // Auto re-read when URL or main content changes (debounced 1s)
  var lastSnapshotSig = "";
  var debounceTimer = null;
  function scheduleAutoRefresh() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      try {
        var data = extractPageAndForm();
        var sig = (data.url || "") + "::" + (data.text || "").slice(0, 400);
        if (sig === lastSnapshotSig) return;
        lastSnapshotSig = sig;
        if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ action: "MARIS_PAGE_UPDATED", data: data }, function () {
            void chrome.runtime.lastError;
          });
        }
      } catch (e) {}
    }, 1000);
  }

  try {
    var targetNode = document.querySelector("main, article, [role='main']") || document.body;
    if (targetNode && typeof MutationObserver !== "undefined") {
      var obs = new MutationObserver(function () { scheduleAutoRefresh(); });
      obs.observe(targetNode, { childList: true, subtree: true, characterData: true });
    }
    window.addEventListener("popstate", scheduleAutoRefresh);
    window.addEventListener("hashchange", scheduleAutoRefresh);
    var _push = history.pushState;
    history.pushState = function () {
      var res = _push.apply(this, arguments);
      scheduleAutoRefresh();
      return res;
    };
    var _replace = history.replaceState;
    history.replaceState = function () {
      var res = _replace.apply(this, arguments);
      scheduleAutoRefresh();
      return res;
    };
  } catch (e) {}
})();
