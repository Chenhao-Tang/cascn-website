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

// 首页内容设置（由成员中心「首页设置」维护；读取失败时保留静态默认文案）
async function loadSiteSettings() {
  try {
    const res = await fetch("/api/site", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.settings) return;
    const s = data.settings;

    const meta = document.querySelector('meta[data-site="meta_description"]');
    if (meta && typeof s.meta_description === "string") {
      meta.setAttribute("content", s.meta_description);
    }

    document.querySelectorAll("[data-site]").forEach((node) => {
      if (node.tagName === "META") return;
      const key = node.getAttribute("data-site");
      if (key === "about_text") return;
      if (typeof s[key] === "string") node.textContent = s[key];
    });

    const about = document.getElementById("about-text");
    if (about && typeof s.about_text === "string") {
      const paras = s.about_text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
      about.innerHTML = "";
      for (const text of paras) about.appendChild(el("p", "", text));
    }

    const periodEl = document.getElementById("project-period");
    if (periodEl) {
      const start = String(s.project_start || "").trim();
      const end = String(s.project_end || "").trim();
      if (start || end) {
        periodEl.textContent = `项目周期：${start || "未定"} 至 ${end || "长期"}`;
        periodEl.hidden = false;
      } else {
        periodEl.hidden = true;
      }
    }
  } catch (e) {
    // 保留静态默认文案
  }
}

// 通知公告（来自成员中心发布的通知；没有通知时隐藏整个区块）
async function loadNotices() {
  const section = document.getElementById("notices");
  const list = document.getElementById("notice-list");
  if (!section || !list) return;
  try {
    const res = await fetch("/api/notices", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || !data.ok || !Array.isArray(data.notices) || !data.notices.length) {
      section.hidden = true;
      return;
    }
    list.innerHTML = "";
    for (const n of data.notices) {
      const isHigh = n.level === "high";
      const item = el("article", "notice-item" + (isHigh ? " high" : ""));
      const head = el("div", "notice-head");
      head.appendChild(el("span", "notice-badge" + (isHigh ? " high" : ""), isHigh ? "高级通知" : "低级通知"));
      head.appendChild(el("h3", "", n.title || "通知"));
      item.appendChild(head);
      item.appendChild(el("p", "notice-body", n.body || ""));
      const when = new Date(n.created_at);
      const whenText = isNaN(when) ? "" : when.toLocaleString("zh-CN");
      item.appendChild(el("p", "notice-meta", `${n.creator_name || "CASCN"} · ${whenText}`));
      list.appendChild(item);
    }
    section.hidden = false;
  } catch (e) {
    section.hidden = true;
  }
}

loadStatus();
loadProjects();
loadGuestbook();
loadSiteSettings();
loadNotices();