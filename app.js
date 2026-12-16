const $ = id => document.getElementById(id);
let selectedPid = null;
let currentView = "processes";
let networkEvents = [];
let autoScriptNames = [];
let autoStatusBusy = false;

async function api(path, body) {
  const opts = body === undefined
    ? {}
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const r = await fetch(path, opts);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}

function appendLog(line) {
  const el = $("console");
  const div = document.createElement("div");
  div.className = "log-line";
  if (line.startsWith("[UI]")) div.classList.add("ui");
  else if (line.startsWith("[PROCESS]")) div.classList.add("proc");
  else if (/fail|error/i.test(line)) div.classList.add("err");
  else if (line.startsWith("[+]")) div.classList.add("ok");
  div.textContent = line;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;

  if (currentView !== "console") {
    $("consoleBadge").hidden = false;
  }
}

function notify(message) {
  appendLog("[UI] " + message);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

const emptyRow = text => `<li class="empty">${escapeHtml(text)}</li>`;


function renderNetwork() {
  const q = $("networkSearch").value.toLowerCase(), type = $("networkType").value;
  const rows = networkEvents.filter(e => {
    const hay = `${e.url||""} ${e.host||""} ${e.method||""} ${e.status||""}`.toLowerCase();
    return (!q || hay.includes(q)) && (type === "all" || e.kind === type);
  });
  $("networkCount").textContent = networkEvents.length;
  $("requestCount").textContent = networkEvents.filter(e => e.kind === "request").length;
  $("responseCount").textContent = networkEvents.filter(e => e.kind === "response").length;
  $("networkRows").innerHTML = rows.map(e => `<li class="network-event"><div class="network-event-top"><span class="network-method">${escapeHtml(e.method||"HTTPS")}</span><span class="network-status ${e.kind==="error"?"bad":e.kind==="response"?"good":""}">${escapeHtml(e.status||e.kind||"EVENT")}</span><time>${escapeHtml(e.time||"")}</time></div><div class="network-url">${escapeHtml(e.url||e.host||"Unknown URL")}</div><div class="network-meta">${escapeHtml([e.contentType,e.duration?`${e.duration} ms`:"",e.message].filter(Boolean).join(" · "))}</div></li>`).join("") || emptyRow("No matching network events");
}
async function loadNetworkStatus() {
  try {
    const d = await api("/api/network/status"), active = Boolean(d.active);
    $("networkDot").className = active ? "pulse-dot on" : "pulse-dot off";
    $("networkState").textContent = active ? "Monitoring active" : "Monitor stopped";
    $("startNetwork").disabled = active; $("stopNetwork").disabled = !active;
  } catch(e) { $("networkState").textContent = "Network API not connected"; $("networkDot").className = "pulse-dot off"; }
}
async function pollNetwork() {
  try {
    const d = await api("/api/network/events");
    if (Array.isArray(d.events)) {
      const ids = new Set(networkEvents.map(e=>e.id).filter(Boolean));
      d.events.forEach(e => { if (!e.id || !ids.has(e.id)) networkEvents.push({
        id:e.id, kind:e.kind||"request", method:String(e.method||"").slice(0,30),
        url:String(e.url||"").slice(0,1200), host:String(e.host||"").slice(0,200),
        status:String(e.status||""), time:String(e.time||""),
        duration:e.duration, contentType:String(e.contentType||"").slice(0,120),
        message:String(e.message||"").slice(0,300)
      }); });
      networkEvents=networkEvents.slice(-300); renderNetwork();
    }
    await loadNetworkStatus();
  } catch(e) {}
}
$("startNetwork").onclick = async () => { try { const d=await api("/api/network/start",{pid:selectedPid}); notify(d.message||"Network monitoring started"); await loadNetworkStatus(); } catch(e){notify("Network start failed: "+e.message);} };
$("stopNetwork").onclick = async () => { try { const d=await api("/api/network/stop",{}); notify(d.message||"Network monitoring stopped"); await loadNetworkStatus(); } catch(e){notify("Network stop failed: "+e.message);} };
$("clearNetwork").onclick = async () => { networkEvents=[]; renderNetwork(); try{await api("/api/network/clear",{});}catch(e){} };
$("networkSearch").oninput=renderNetwork; $("networkType").onchange=renderNetwork;

async function loadAutoScripts() {
  const list = $("autoScriptList");
  const previous = new Set([...list.querySelectorAll('input[type="checkbox"]:checked')].map(input => input.value));
  list.innerHTML = emptyRow("Loading scripts…");
  try {
    const d = await api("/api/scripts");
    autoScriptNames = Array.isArray(d.scripts) ? d.scripts : [];
    if (!autoScriptNames.length) {
      list.innerHTML = emptyRow("No saved JavaScript files. Add scripts in the Scripts or Editor tab.");
      return;
    }
    list.innerHTML = autoScriptNames.map(name => `
      <li class="auto-script-option">
        <input type="checkbox" class="auto-script-check" id="auto-script-${escapeHtml(name)}" value="${escapeHtml(name)}" ${previous.has(name) ? "checked" : ""}>
        <span>${escapeHtml(name)}</span>
      </li>`).join("");
  } catch (e) {
    autoScriptNames = [];
    list.innerHTML = emptyRow("Could not load scripts: " + e.message);
  }
}

function selectedAutoScripts() {
  return [...document.querySelectorAll(".auto-script-check:checked")].map(input => input.value);
}

function renderAutoStatus(data) {
  const active = Boolean(data.active);
  const pill = $("autoStatePill");
  pill.textContent = active ? "ARMED" : "DISARMED";
  pill.classList.toggle("armed", active);
  $("autoPackage").value = active ? (data.package || "") : $("autoPackage").value;
  $("autoPackage").disabled = active;
  $("armAutoHook").disabled = active;
  $("stopAutoHook").disabled = !active;
  document.querySelectorAll(".auto-script-check").forEach(input => { input.disabled = active; });
  $("autoSelectAll").disabled = active;
  $("autoClearSelection").disabled = active;
  $("refreshAutoScripts").disabled = active;
  $("autoTargetSummary").textContent = active
    ? `${data.package || "Unknown package"} · ${(data.scripts || []).length} selected script(s)`
    : "No active target.";

  const attached = Array.isArray(data.attached) ? data.attached : [];
  $("autoProcessCount").textContent = `${attached.length} process${attached.length === 1 ? "" : "es"}`;
  $("autoProcessList").innerHTML = attached.map(item => {
    const results = item.scripts && typeof item.scripts === "object" ? item.scripts : {};
    const resultRows = Object.entries(results).map(([name, result]) => {
      const value = String(result);
      const failed = value.toLowerCase().startsWith("failed");
      const label = failed ? value : (value.toLowerCase() === "loaded" ? "Loaded" : value);
      return `<div class="auto-result"><span class="auto-result-name">${escapeHtml(name)}</span><span class="auto-result-state ${failed ? "failed" : "loaded"}">${escapeHtml(label)}</span></div>`;
    }).join("");
    return `<li class="auto-process-item"><div class="auto-process-head"><strong>PID ${escapeHtml(item.pid)}</strong><small>${escapeHtml(item.identifier || "Unknown identifier")}</small></div><div class="auto-result-list">${resultRows || '<span class="auto-help">No script result reported.</span>'}</div></li>`;
  }).join("") || emptyRow(active ? "Armed and waiting for a new target process…" : "No attached processes yet.");
}

async function pollAutoStatus() {
  if (autoStatusBusy) return;
  autoStatusBusy = true;
  try {
    const d = await api("/api/auto/status");
    renderAutoStatus(d);
  } catch (e) {
    $("autoStatePill").textContent = "STATUS ERROR";
    $("autoTargetSummary").textContent = e.message;
  } finally {
    autoStatusBusy = false;
  }
}

$("refreshAutoScripts").onclick = loadAutoScripts;
$("autoSelectAll").onclick = () => document.querySelectorAll(".auto-script-check").forEach(input => { input.checked = true; });
$("autoClearSelection").onclick = () => document.querySelectorAll(".auto-script-check").forEach(input => { input.checked = false; });
$("armAutoHook").onclick = async () => {
  const packageName = $("autoPackage").value.trim();
  const scripts = selectedAutoScripts();
  if (!packageName) { notify("Enter the target package name first."); return; }
  if (!scripts.length) { notify("Select at least one JavaScript hook."); return; }
  const button = $("armAutoHook");
  button.disabled = true;
  try {
    const d = await api("/api/auto/start", { package: packageName, scripts });
    notify(d.message || "Auto Hook armed. Launch the target app normally now.");
    await pollAutoStatus();
  } catch (e) {
    notify("Auto Hook start failed: " + e.message);
    button.disabled = false;
  }
};
$("stopAutoHook").onclick = async () => {
  const button = $("stopAutoHook");
  button.disabled = true;
  try {
    const d = await api("/api/auto/stop", {});
    notify(d.warnings && d.warnings.length ? "Auto Hook stopped with warnings: " + d.warnings.join("; ") : "Auto Hook stopped; sessions detached and scripts unloaded.");
    await pollAutoStatus();
  } catch (e) {
    notify("Auto Hook stop failed: " + e.message);
    button.disabled = false;
  }
};

function updateGutter() {
  const lines = $("code").value.split("\n").length;
  $("gutter").innerHTML = Array.from({ length: lines }, (_, i) => i + 1).join("<br>");
}

function navigate(page) {
  currentView = page;
  document.body.dataset.view = page;
  document.querySelectorAll(".bottom-nav .nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.page === page);
  });
  if (page === "console") {
    $("consoleBadge").hidden = true;
    $("console").scrollTop = $("console").scrollHeight;
  }
  if (page === "processes") loadProcesses();
  if (page === "auto") { loadAutoScripts(); pollAutoStatus(); }
  if (page === "scripts") loadLibrary();
  if (page === "network") { loadNetworkStatus(); pollNetwork(); }
}

async function refreshStatus() {
  try {
    const d = await api("/api/status");
    $("connDot").className = d.connected ? "pulse-dot on" : "pulse-dot off";
    $("connText").textContent = d.connected ? "Online" : "Offline";
    $("version").textContent = d.version || "—";
    $("sessionState").textContent = d.active ? "Active" : "Idle";
    $("sessionState").classList.toggle("active", Boolean(d.active));
  } catch (e) {
    $("connDot").className = "pulse-dot off";
    $("connText").textContent = "Error";
  }
}

async function loadProcesses() {
  $("processRows").innerHTML = emptyRow("Loading processes…");
  try {
    const d = await api("/api/processes");
    window.processCache = d.processes;
    renderProcesses();
    appendLog(`[PROCESS] Loaded ${d.processes.length} processes.`);
  } catch (e) {
    $("processRows").innerHTML = emptyRow(e.message);
  }
}

function renderProcesses() {
  const q = $("processSearch").value.toLowerCase();
  const rows = (window.processCache || []).filter(p => (p.name + " " + p.pid).toLowerCase().includes(q));
  $("processRows").innerHTML = rows.map(p => `
    <li>
      <button class="row" aria-pressed="${p.pid === selectedPid}" data-pid="${p.pid}" data-name="${escapeHtml(p.name)}">
        <span>${escapeHtml(p.name)}</span>
        <small>${p.pid}</small>
      </button>
    </li>
  `).join("") || emptyRow("No matching processes");

  $("processRows").querySelectorAll(".row").forEach(b => {
    b.onclick = () => {
      selectedPid = Number(b.dataset.pid);
      $("selectedProcess").textContent = `${b.dataset.name} (${selectedPid})`;
      renderProcesses();
      notify(`Selected PID ${selectedPid}`);
    };
  });
}

async function loadLibrary() {
  try {
    const d = await api("/api/scripts");
    $("scriptList").innerHTML = d.scripts.map(n => `
      <li>
        <button class="row" data-name="${escapeHtml(n)}">
          <span>${escapeHtml(n)}</span>
          <small>Open</small>
        </button>
      </li>
    `).join("") || emptyRow("No saved scripts");

    $("scriptList").querySelectorAll(".row").forEach(b => {
      b.onclick = () => openScript(b.dataset.name);
    });
  } catch (e) {
    $("scriptList").innerHTML = emptyRow(e.message);
  }
}

async function openScript(name) {
  try {
    const d = await api("/api/scripts/" + encodeURIComponent(name));
    $("scriptName").value = d.name;
    $("code").value = d.content;
    updateGutter();
    navigate("editor");
  } catch (e) {
    notify(e.message);
  }
}

document.querySelectorAll(".bottom-nav .nav-item").forEach(b => {
  b.onclick = () => navigate(b.dataset.page);
});

$("code").addEventListener("input", updateGutter);
$("code").addEventListener("scroll", () => {
  $("gutter").scrollTop = $("code").scrollTop;
});

$("refreshProcesses").onclick = loadProcesses;
$("processSearch").oninput = renderProcesses;
$("refreshLibrary").onclick = loadLibrary;
$("clearConsole").onclick = () => { $("console").innerHTML = ""; };

$("saveScript").onclick = async () => {
  try {
    const d = await api("/api/scripts", { name: $("scriptName").value, content: $("code").value });
    notify("Saved " + d.name);
    loadLibrary();
    $("saveScript").textContent = "Saved";
    setTimeout(() => { $("saveScript").textContent = "Save"; }, 1400);
  } catch (e) {
    notify("Save failed: " + e.message);
    navigate("console");
  }
};

$("attachScript").onclick = async () => {
  try {
    if (!selectedPid) throw new Error("Select a target process first.");
    const name = $("scriptName").value;
    await api("/api/scripts", { name, content: $("code").value });
    const d = await api("/api/attach", { name, pid: selectedPid });
    notify(d.message);
    refreshStatus();
  } catch (e) {
    notify("Attach failed: " + e.message);
  }
  navigate("console");
};

$("stopSession").onclick = async () => {
  try {
    const d = await api("/api/stop", {});
    notify(d.message);
    refreshStatus();
  } catch (e) {
    notify(e.message);
  }
};

async function poll() {
  try {
    const d = await api("/api/logs");
    d.lines.forEach(appendLog);
    await refreshStatus();
    await pollAutoStatus();
    if (currentView === "network") await pollNetwork();
  } catch (e) {}
}

updateGutter();
refreshStatus();
loadProcesses();
loadLibrary();
loadAutoScripts();
pollAutoStatus();
setInterval(poll, 1200);
