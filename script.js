const STORAGE_KEY = "codebox_v1";

const PRESETS = {
  counter: {
    html: `<div class="app">
  <h1>Interactive Counter</h1>
  <p id="count" class="count">0</p>
  <div class="row">
    <button id="dec">-</button>
    <button id="reset">Reset</button>
    <button id="inc">+</button>
  </div>
</div>`,
    css: `.app {
  min-height: 100vh;
  display: grid;
  place-content: center;
  gap: 16px;
  text-align: center;
  font-family: system-ui, sans-serif;
  background: #0f172a;
  color: #f8fafc;
}
.count { font-size: 4rem; font-weight: 700; margin: 0; }
.row { display: flex; gap: 10px; justify-content: center; }
button {
  padding: 10px 18px;
  font-size: 1.1rem;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  background: #6366f1;
  color: white;
}`,
    js: `let count = 0;
const el = document.getElementById("count");
const render = () => {
  el.textContent = count;
  console.log("Count updated:", count);
};
document.getElementById("inc").onclick = () => { count++; render(); };
document.getElementById("dec").onclick = () => { count--; render(); };
document.getElementById("reset").onclick = () => { count = 0; render(); };
console.log("Counter preset ready");`
  },
  card: {
    html: `<div class="stage">
  <div class="card" id="card">
    <h2>Neon Card</h2>
    <p>Move your pointer across me.</p>
  </div>
</div>`,
    css: `.stage {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #090b10;
  perspective: 800px;
}
.card {
  width: 280px;
  padding: 36px;
  border-radius: 18px;
  background: linear-gradient(135deg, #1e1b4b, #312e81);
  color: #fff;
  font-family: system-ui, sans-serif;
  box-shadow: 0 20px 60px rgba(99, 102, 241, 0.35);
  transition: transform 0.12s ease-out;
}`,
    js: `const card = document.getElementById("card");
document.addEventListener("mousemove", (e) => {
  const rx = ((e.clientY / window.innerHeight) - 0.5) * -22;
  const ry = ((e.clientX / window.innerWidth) - 0.5) * 22;
  card.style.transform = \`rotateX(\${rx.toFixed(1)}deg) rotateY(\${ry.toFixed(1)}deg)\`;
});`
  },
  blank: { html: "", css: "", js: "" }
};

const state = loadState();
let activeLang = "html";
let logCount = 0;
let runTimer = null;

const els = {
  editor: document.getElementById("codeEditor"),
  lines: document.getElementById("lineNumbers"),
  tabs: [...document.querySelectorAll(".tab")],
  frame: document.getElementById("previewFrame"),
  consolePane: document.querySelector(".console-pane"),
  consoleOut: document.getElementById("consoleOutput"),
  consoleCount: document.getElementById("consoleCount"),
  status: document.getElementById("statusText"),
  workspace: document.getElementById("workspace"),
  resizer: document.getElementById("resizer"),
  autoRun: document.getElementById("autoRunToggle"),
  preset: document.getElementById("presetSelect")
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved.html === "string") return saved;
  } catch (_) {}
  return { ...PRESETS.counter };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function syncLineNumbers() {
  const count = els.editor.value.split("\n").length;
  els.lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  els.lines.scrollTop = els.editor.scrollTop;
}

function switchTab(lang) {
  activeLang = lang;
  els.tabs.forEach((t) => {
    const active = t.dataset.lang === lang;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", String(active));
  });
  els.editor.value = state[lang];
  syncLineNumbers();
}

function appendLog(level, args) {
  logCount += 1;
  els.consoleCount.textContent = String(logCount);
  const row = document.createElement("div");
  row.className = `log-entry log-${level}`;
  row.textContent = `[${level.toUpperCase()}] ${args.join(" ")}`;
  els.consoleOut.appendChild(row);
  els.consoleOut.scrollTop = els.consoleOut.scrollHeight;
}

function clearConsole() {
  logCount = 0;
  els.consoleCount.textContent = "0";
  els.consoleOut.innerHTML = "";
}

function runPreview() {
  clearConsole();
  const bridge = `<script>
    (function() {
      const send = (level, args) => parent.postMessage({ source: "codebox", level, args: args.map(a => {
        try { return typeof a === "object" ? JSON.stringify(a) : String(a); }
        catch (_) { return String(a); }
      })}, "*");
      ["log", "warn", "error"].forEach(k => {
        const orig = console[k].bind(console);
        console[k] = (...args) => { orig(...args); send(k, args); };
      });
      window.addEventListener("error", e => send("error", [e.message + " (" + e.lineno + ":" + e.colno + ")"]), true);
      window.addEventListener("unhandledrejection", e => send("error", ["Unhandled Promise: " + e.reason]));
    })();
  <\/script>`;

  const userScript = `<script>try {\n${state.js}\n} catch (err) { console.error(err.message); }<\/script>`;
  els.frame.srcdoc = `<!DOCTYPE html><html><head><style>${state.css}</style></head><body>${bridge}${state.html}${userScript}</body></html>`;
  els.status.textContent = "Updated";
}

window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.source !== "codebox") return;
  appendLog(data.level, data.args || []);
});

els.editor.addEventListener("input", () => {
  state[activeLang] = els.editor.value;
  saveState();
  syncLineNumbers();
  if (els.autoRun.checked) {
    clearTimeout(runTimer);
    runTimer = setTimeout(runPreview, 250);
  }
});

els.editor.addEventListener("scroll", () => {
  els.lines.scrollTop = els.editor.scrollTop;
});

els.editor.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    runPreview();
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    const start = els.editor.selectionStart;
    const end = els.editor.selectionEnd;
    const val = els.editor.value;
    els.editor.value = val.slice(0, start) + "  " + val.slice(end);
    els.editor.selectionStart = els.editor.selectionEnd = start + 2;
    els.editor.dispatchEvent(new Event("input"));
  }
});

els.tabs.forEach((tab) => tab.addEventListener("click", () => switchTab(tab.dataset.lang)));
document.getElementById("runBtn").addEventListener("click", runPreview);
document.getElementById("clearConsoleBtn").addEventListener("click", clearConsole);

document.getElementById("toggleConsoleBtn").addEventListener("click", (e) => {
  const collapsed = els.consolePane.classList.toggle("collapsed");
  e.target.textContent = collapsed ? "Expand" : "Collapse";
});

document.getElementById("formatBtn").addEventListener("click", () => {
  els.editor.value = els.editor.value.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  state[activeLang] = els.editor.value;
  saveState();
  syncLineNumbers();
});

document.getElementById("layoutBtn").addEventListener("click", (e) => {
  const stacked = els.workspace.classList.toggle("layout-stacked");
  els.workspace.classList.toggle("layout-side", !stacked);
  e.target.textContent = stacked ? "Layout: Stack" : "Layout: Side";
});

document.getElementById("themeBtn").addEventListener("click", (e) => {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  e.target.textContent = next === "dark" ? "Light" : "Dark";
});

document.getElementById("clearBtn").addEventListener("click", () => {
  Object.assign(state, { ...PRESETS.blank });
  localStorage.removeItem(STORAGE_KEY);
  els.editor.value = "";
  syncLineNumbers();
  runPreview();
});

els.preset.addEventListener("change", (e) => {
  const chosen = PRESETS[e.target.value];
  if (!chosen) return;
  Object.assign(state, { ...chosen });
  saveState();
  switchTab(activeLang);
  runPreview();
});

let dragging = false;
els.resizer.addEventListener("mousedown", () => { dragging = true; });
window.addEventListener("mouseup", () => { dragging = false; });
window.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  const rect = els.workspace.getBoundingClientRect();
  const isStacked = els.workspace.classList.contains("layout-stacked");
  const editorPane = document.querySelector(".editor-pane");
  const ratio = isStacked
    ? (e.clientY - rect.top) / rect.height
    : (e.clientX - rect.left) / rect.width;
  const clamped = Math.max(0.2, Math.min(0.8, ratio));
  editorPane.style.flex = `0 0 ${(clamped * 100).toFixed(1)}%`;
});

switchTab("html");
runPreview();
