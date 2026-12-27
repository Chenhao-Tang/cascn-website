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

async function deleteEntry(id, btn) {
  if (!confirm("确定删除这条留言？删除后无法恢复。")) return;
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/guestbook/${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setHint(data.message || `删除失败（${res.status}）`, "err");
      if (btn) btn.disabled = false;
      if (res.status === 401 || res.status === 403) await loadGuestbook();
      return;
    }
    setHint("留言已删除。", "ok");
    await loadGuestbook();
  } catch (e) {
    setHint("删除失败，请稍后再试。", "err");
    if (btn) btn.disabled = false;
  }
}

function renderEntries(entries, canManage) {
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
    if (canManage && item.id) {
      const del = el("button", "gb-del", "删除");
      del.type = "button";
      del.title = "管理员删除这条留言";
      del.addEventListener("click", () => deleteEntry(item.id, del));
      li.appendChild(del);
    }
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
    renderEntries(data.entries || [], !!data.can_manage);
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

// ---------- 新闻 ----------
function newsDateText(s) {
  return String(s || "").slice(0, 10);
}

async function loadNews() {
  const box = document.getElementById("news-list");
  if (!box) return;
  try {
    const res = await fetch("/api/news", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error("news error");
    const items = Array.isArray(data.news) ? data.news : [];
    box.innerHTML = "";
    if (!items.length) {
      box.appendChild(el("p", "news-empty", "暂无新闻。"));
      return;
    }
    for (const n of items.slice(0, 6)) {
      const href = "/" + encodeURIComponent(n.slug);
      const card = el("article", "card news-card");
      if (n.cover_url) {
        const coverLink = el("a", "news-cover");
        coverLink.href = href;
        coverLink.tabIndex = -1;
        const img = document.createElement("img");
        img.src = n.cover_url;
        img.alt = n.title || "";
        img.loading = "lazy";
        coverLink.appendChild(img);
        card.appendChild(coverLink);
      }
      const body = el("div", "news-card-body");
      const meta = el("p", "news-meta", `${newsDateText(n.published_at)} · ${n.author || "CASCN"}`);
      body.appendChild(meta);
      const h3 = el("h3", "news-title");
      const titleLink = el("a", "", n.title || "新闻");
      titleLink.href = href;
      h3.appendChild(titleLink);
      body.appendChild(h3);
      if (n.summary) body.appendChild(el("p", "news-summary", n.summary));
      const foot = el("div", "news-card-foot");
      if (n.attachments_count) {
        foot.appendChild(el("span", "news-att-count", `附件 ${n.attachments_count}`));
      }
      const more = el("a", "news-more", "阅读全文 →");
      more.href = href;
      foot.appendChild(more);
      body.appendChild(foot);
      card.appendChild(body);
      box.appendChild(card);
    }
  } catch (e) {
    box.innerHTML = "";
    box.appendChild(el("p", "news-empty", "新闻暂时无法加载，请稍后再试。"));
  }
}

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

loadStatus();
loadProjects();
loadNews();
loadGuestbook();
loadSiteSettings();