// 前端脚本：调用 Worker 的动态接口（/api/*）

const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const projectList = document.getElementById("project-list");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function loadStatus() {
  try {
    const res = await fetch("/api/status");
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error("status error");
    statusDot.classList.add("ok");
    statusText.textContent = "服务运行中";
  } catch (e) {
    statusDot.classList.add("err");
    statusText.textContent = "状态暂不可用";
  }
}

async function loadProjects() {
  try {
    const res = await fetch("/api/projects");
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error("projects error");
    projectList.innerHTML = "";
    for (const p of data.projects) {
      const card = el("article", "card");
      const head = el("div", "project-head");
      head.appendChild(el("h3", "", p.name));
      const badge = el("span", "badge", p.status);
      if (p.status && p.status.includes("暂停")) badge.classList.add("paused");
      head.appendChild(badge);
      card.appendChild(head);
      card.appendChild(el("p", "", p.description));
      if (Array.isArray(p.tags) && p.tags.length) {
        const tags = el("div", "tags");
        for (const t of p.tags) tags.appendChild(el("span", "tag", t));
        card.appendChild(tags);
      }
      projectList.appendChild(card);
    }
  } catch (e) {
    projectList.innerHTML = "";
    projectList.appendChild(el("p", "guestbook-empty", "项目列表暂时无法加载，请稍后再试。"));
  }
}

// ---------- 留言板 ----------
const form = document.getElementById("guestbook-form");
const hint = document.getElementById("guestbook-hint");
const list = document.getElementById("guestbook-list");

function setHint(text, kind) {
  hint.textContent = text;
  hint.className = "form-hint" + (kind ? " " + kind : "");
}

function renderEntries(entries) {
  list.innerHTML = "";
  if (!entries.length) {
    list.appendChild(el("li", "guestbook-empty", "还没有留言，来写第一条吧。"));
    return;
  }
  for (const item of entries) {
    const li = el("li");
    const meta = el("div", "meta");
    const when = new Date(item.time);
    const whenText = isNaN(when) ? "" : when.toLocaleString("zh-CN");
    meta.textContent = `${item.name || "匿名访客"} · ${whenText}`;
    li.appendChild(meta);
    li.appendChild(el("div", "msg", item.message || ""));
    list.appendChild(li);
  }
}

async function loadGuestbook() {
  try {
    const res = await fetch("/api/guestbook");
    const data = await res.json();
    if (res.status === 503) {
      setHint(data.message || "留言板暂未开放，敬请期待。", "");
      list.innerHTML = "";
      form.querySelectorAll("input, textarea, button").forEach((n) => (n.disabled = true));
      return;
    }
    if (!res.ok || !data.ok) throw new Error("guestbook error");
    renderEntries(data.entries || []);
  } catch (e) {
    setHint("留言板暂未开放，敬请期待。", "");
    list.innerHTML = "";
    form.querySelectorAll("input, textarea, button").forEach((n) => (n.disabled = true));
  }
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = document.getElementById("gb-name").value.trim();
  const message = document.getElementById("gb-message").value.trim();
  if (!message) {
    setHint("留言内容不能为空。", "err");
    return;
  }
  setHint("提交中…", "");
  try {
    const res = await fetch("/api/guestbook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, message }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setHint(data.message || `提交失败（${res.status}）`, "err");
      return;
    }
    document.getElementById("gb-message").value = "";
    setHint("留言已提交。", "ok");
    await loadGuestbook();
  } catch (e) {
    setHint("提交失败，请稍后再试。", "err");
  }
});

loadStatus();
loadProjects();
loadGuestbook();