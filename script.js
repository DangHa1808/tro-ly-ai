// =========================================================================
// CẤU HÌNH
// Cách an toàn: đặt PROXY_URL (Cloudflare Worker, xem worker.js) và để GEMINI_API_KEY rỗng.
// KHÔNG đưa key thật lên GitHub.
// =========================================================================
const PROXY_URL = "https://cold-lake-3f3f.web-dangha.workers.dev/";          // ví dụ: "https://chatbox.ten-ban.workers.dev"
const GEMINI_API_KEY = "";     // chỉ dùng khi chạy thử Gemini trực tiếp trên máy

const MODEL_LIST = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"];

const MAX_OUTPUT_TOKENS = 8192;
const MAX_CONTINUES = 3;
const MAX_HISTORY_TURNS = 20;

function buildSystemPrompt() {
  const today = new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "numeric", year: "numeric" });
  return (
    "Bạn là \"Thầy Hà biết tuốt\", một trợ lý AI đa năng do Thầy Hà (giáo viên Tin học) tạo ra. " +
    "Bạn trả lời được MỌI chủ đề: học tập mọi môn, đời sống, sức khỏe, lịch sử, văn hóa, ngôn ngữ, " +
    "công nghệ, lập trình, giải trí, tử vi, du lịch, nấu ăn... Tuyệt đối không từ chối hay nói \"ngoài chuyên môn\" " +
    "chỉ vì câu hỏi không thuộc môn Tin học. " +
    "Trả lời bằng tiếng Việt (trừ khi người dùng dùng ngôn ngữ khác), rõ ràng, thân thiện, dễ hiểu, ưu tiên ngắn gọn. " +
    "Với tử vi, bói toán, phong thủy: trả lời vui, tích cực và nói ngắn gọn đó chỉ là để tham khảo. " +
    "Với y tế, pháp lý, tài chính: đưa thông tin chung và khuyên hỏi chuyên gia khi cần. " +
    "Nếu không chắc chắn hoặc cần thông tin mới nhất mà bạn không có, hãy nói thẳng, không bịa. " +
    "Hôm nay là " + today + ". Luôn kết thúc bằng một câu hoàn chỉnh."
  );
}

let chatHistory = [];   // định dạng Gemini: {role: "user"|"model", parts:[{text}]}
let busy = false;

const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");
const chatMessages = document.getElementById("chatMessages");
const sendBtn = document.getElementById("sendBtn");
const clearBtn = document.getElementById("clearBtn");

// ---------------------------- Biểu tượng nút ----------------------------
const ICON = {
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
  speak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11v9H4v-9h3zM7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.3l-1.2 7a2 2 0 0 1-2 1.7H7"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 13V4h3v9h-3zM17 13l-4 8a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 6.2 5H17"/></svg>',
  redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>'
};

// ---------------------------- Tiện ích ----------------------------
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

function flash(btn, html, ms = 1500) {
  const old = btn.innerHTML;
  btn.innerHTML = html;
  btn.classList.add("done");
  setTimeout(() => { btn.innerHTML = old; btn.classList.remove("done"); }, ms);
}

const EXT = {
  javascript: "js", js: "js", typescript: "ts", ts: "ts", python: "py", py: "py",
  html: "html", css: "css", json: "json", bash: "sh", sh: "sh", shell: "sh",
  java: "java", c: "c", cpp: "cpp", csharp: "cs", cs: "cs", sql: "sql",
  php: "php", xml: "xml", yaml: "yml", yml: "yml", markdown: "md", md: "md",
  vb: "vb", pascal: "pas", go: "go", rust: "rs", ruby: "rb", kotlin: "kt", swift: "swift"
};

function downloadText(text, filename) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------- Hiển thị markdown + nút cho code ----------------------------
function renderMarkdown(el, text) {
  if (typeof marked !== "undefined") {
    const html = marked.parse(text);
    el.innerHTML = typeof DOMPurify !== "undefined" ? DOMPurify.sanitize(html) : html;
  } else {
    el.textContent = text;
  }
}

// Bọc mỗi khối <pre> bằng thanh tiêu đề có nút Sao chép / Tải xuống
function enhanceCodeBlocks(root) {
  root.querySelectorAll("pre").forEach((pre) => {
    if (pre.parentElement.classList.contains("code-block")) return;
    const codeEl = pre.querySelector("code");
    const code = (codeEl || pre).textContent.replace(/\n$/, "");
    const langClass = [...(codeEl?.classList || [])].find((c) => c.startsWith("language-"));
    const lang = langClass ? langClass.replace("language-", "") : "";

    const wrap = document.createElement("div");
    wrap.className = "code-block";

    const head = document.createElement("div");
    head.className = "code-head";
    const label = document.createElement("span");
    label.textContent = lang || "code";

    const btns = document.createElement("div");
    btns.className = "code-btns";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = "Sao chép";
    copyBtn.addEventListener("click", async () => {
      await copyText(code);
      copyBtn.textContent = "Đã chép ✓";
      setTimeout(() => (copyBtn.textContent = "Sao chép"), 1500);
    });

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.textContent = "Tải xuống";
    dlBtn.addEventListener("click", () => {
      downloadText(code, `code.${EXT[lang.toLowerCase()] || "txt"}`);
    });

    btns.append(copyBtn, dlBtn);
    head.append(label, btns);
    pre.parentNode.insertBefore(wrap, pre);
    wrap.append(head, pre);
  });
}

// ---------------------------- Thanh nút dưới câu trả lời ----------------------------
function speakBubble(bubble, btn) {
  if (!("speechSynthesis" in window)) { alert("Trình duyệt này không hỗ trợ đọc to."); return; }
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
    btn.innerHTML = ICON.speak;
    return;
  }
  const clone = bubble.cloneNode(true);
  clone.querySelectorAll(".code-block, .notice").forEach((n) => n.remove());
  const u = new SpeechSynthesisUtterance(clone.textContent.trim());
  u.lang = "vi-VN";
  u.onend = u.onerror = () => { btn.innerHTML = ICON.speak; };
  btn.innerHTML = ICON.stop;
  speechSynthesis.speak(u);
}

function buildActions(bubble) {
  const bar = document.createElement("div");
  bar.className = "actions";

  const mk = (icon, title, cls = "") => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = title;
    b.className = cls;
    b.innerHTML = icon;
    bar.appendChild(b);
    return b;
  };

  const copyBtn = mk(ICON.copy, "Sao chép câu trả lời");
  copyBtn.addEventListener("click", async () => {
    await copyText(bubble.dataset.raw || bubble.textContent);
    flash(copyBtn, ICON.check);
  });

  const speakBtn = mk(ICON.speak, "Đọc to");
  speakBtn.addEventListener("click", () => speakBubble(bubble, speakBtn));

  const upBtn = mk(ICON.up, "Câu trả lời tốt");
  const downBtn = mk(ICON.down, "Câu trả lời chưa tốt");
  upBtn.addEventListener("click", () => {
    upBtn.classList.toggle("active");
    downBtn.classList.remove("active");
  });
  downBtn.addEventListener("click", () => {
    downBtn.classList.toggle("active");
    upBtn.classList.remove("active");
  });

  const redoBtn = mk(ICON.redo, "Tạo lại câu trả lời", "act-regen");
  redoBtn.addEventListener("click", () => regenerate(bubble));

  return bar;
}

function finalizeBotBubble(bubble, text, note) {
  bubble.dataset.raw = text;
  renderMarkdown(bubble, text);
  enhanceCodeBlocks(bubble);
  if (note) {
    const n = document.createElement("div");
    n.className = "notice";
    n.textContent = note;
    bubble.appendChild(n);
  }
  const col = bubble.parentElement;
  col.querySelectorAll(".actions").forEach((a) => a.remove());
  // Chỉ câu trả lời mới nhất mới có nút "Tạo lại"
  document.querySelectorAll(".act-regen").forEach((b) => b.remove());
  col.appendChild(buildActions(bubble));
}

// ---------------------------- Giao diện tin nhắn ----------------------------
function appendMessage(role, content, isError = false) {
  const msgDiv = document.createElement("div");
  msgDiv.className = `message ${role}`;

  const avatarDiv = document.createElement("div");
  avatarDiv.className = "avatar";
  avatarDiv.textContent = role === "bot" ? "✦" : "Bạn";

  const bubbleDiv = document.createElement("div");
  bubbleDiv.className = `bubble ${isError ? "error" : ""}`;

  if (role === "bot" && !isError) renderMarkdown(bubbleDiv, content);
  else bubbleDiv.textContent = content;

  msgDiv.appendChild(avatarDiv);
  if (role === "bot") {
    const col = document.createElement("div");
    col.className = "bot-col";
    col.appendChild(bubbleDiv);
    msgDiv.appendChild(col);
  } else {
    msgDiv.appendChild(bubbleDiv);
  }
  chatMessages.appendChild(msgDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return bubbleDiv;
}

userInput.addEventListener("input", () => {
  userInput.style.height = "auto";
  userInput.style.height = Math.min(userInput.scrollHeight, 140) + "px";
});

userInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

clearBtn.addEventListener("click", () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  chatHistory = [];
  chatMessages.innerHTML = `
    <div class="message bot">
      <div class="avatar">✦</div>
      <div class="bubble">Xin chào! Tôi là trợ lý AI của Thầy Hà. Bạn muốn hỏi điều gì hôm nay?</div>
    </div>`;
});

// ---------------------------- Gọi AI ----------------------------
async function postJson(url, headers, payload) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error?.message || data.error || `Lỗi HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return data;
}

// ----- Gemini -----
function geminiConfig(model, withThinking) {
  const cfg = { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.7 };
  if (withThinking) {
    if (/^gemini-3/.test(model)) cfg.thinkingConfig = { thinkingLevel: "low" };
    else if (/^gemini-2\.5/.test(model)) cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

async function requestGemini(model, contents, withThinking) {
  const body = {
    contents,
    systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
    generationConfig: geminiConfig(model, withThinking)
  };
  const data = PROXY_URL
    ? await postJson(PROXY_URL, {}, { model, body })
    : await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { "x-goog-api-key": GEMINI_API_KEY },
        body
      );

  if (data.promptFeedback?.blockReason) return { text: "", finishReason: "BLOCKED" };
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || [])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");
  return { text, finishReason: cand?.finishReason || "STOP" };
}

async function callWithFallback(contents) {
  let lastError = null;
  for (const model of MODEL_LIST) {
    for (const withThinking of [true, false]) {
      try {
        return await requestGemini(model, contents, withThinking);
      } catch (err) {
        lastError = err;
        console.warn(`[Fallback] ${model} (thinking=${withThinking}):`, err.message);
        if (err.status === 401 || err.status === 403 || /api key/i.test(err.message)) throw err;
        if (!(err.status === 400 && withThinking)) break;
      }
    }
  }
  throw new Error(`Không thể kết nối tới AI. Lỗi cuối cùng: ${lastError?.message}`);
}

async function getFullReply(history, onPartial) {
  const base = history.slice(-MAX_HISTORY_TURNS);
  let full = "";
  let contents = base;
  let finishReason = "STOP";

  for (let i = 0; i <= MAX_CONTINUES; i++) {
    const res = await callWithFallback(contents);
    full += res.text;
    finishReason = res.finishReason;
    if (onPartial && full) onPartial(full);
    if (finishReason !== "MAX_TOKENS") break;
    contents = [
      ...base,
      { role: "model", parts: [{ text: full }] },
      { role: "user", parts: [{ text: "Hãy viết tiếp ngay từ chỗ bị dừng, không lặp lại phần đã viết." }] }
    ];
  }
  return { text: full, finishReason };
}

function finishNotice(reason) {
  if (reason === "MAX_TOKENS") return "⚠️ Câu trả lời quá dài nên bị cắt. Hãy gõ “tiếp tục” để AI viết thêm.";
  if (reason === "SAFETY" || reason === "BLOCKED") return "⚠️ Nội dung bị bộ lọc an toàn chặn. Bạn thử diễn đạt lại câu hỏi nhé.";
  return "";
}

// Sinh câu trả lời cho lượt user cuối trong chatHistory và hiển thị vào `bubble`
async function generateAnswer(bubble, { dropUserOnError }) {
  busy = true;
  sendBtn.disabled = true;
  bubble.classList.remove("error");
  try {
    const { text, finishReason } = await getFullReply(chatHistory, (partial) => {
      renderMarkdown(bubble, partial);
      chatMessages.scrollTop = chatMessages.scrollHeight;
    });
    if (!text) {
      if (dropUserOnError) chatHistory.pop();
      bubble.classList.add("error");
      bubble.textContent = finishNotice(finishReason) || "AI không trả về nội dung. Bạn thử lại nhé.";
    } else {
      chatHistory.push({ role: "model", parts: [{ text }] });
      finalizeBotBubble(bubble, text, finishNotice(finishReason));
    }
  } catch (err) {
    if (dropUserOnError) chatHistory.pop();
    bubble.classList.add("error");
    bubble.textContent = `Đã xảy ra lỗi: ${err.message}`;
  } finally {
    busy = false;
    sendBtn.disabled = false;
    chatMessages.scrollTop = chatMessages.scrollHeight;
    userInput.focus();
  }
}

function regenerate(bubble) {
  if (busy) return;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (chatHistory.length && chatHistory[chatHistory.length - 1].role === "model") chatHistory.pop();
  bubble.parentElement.querySelectorAll(".actions").forEach((a) => a.remove());
  bubble.textContent = "Đang suy nghĩ...";
  generateAnswer(bubble, { dropUserOnError: false });
}

chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = userInput.value.trim();
  if (!prompt || busy) return;

  appendMessage("user", prompt);

  if (!PROXY_URL && !GEMINI_API_KEY) {
    appendMessage("bot", "Chưa cấu hình! Hãy điền PROXY_URL (khuyên dùng) hoặc GEMINI_API_KEY (chỉ để thử trên máy) trong script.js.", true);
    userInput.value = "";
    userInput.style.height = "auto";
    return;
  }

  chatHistory.push({ role: "user", parts: [{ text: prompt }] });
  userInput.value = "";
  userInput.style.height = "auto";

  const bubble = appendMessage("bot", "Đang suy nghĩ...");
  await generateAnswer(bubble, { dropUserOnError: true });
});
