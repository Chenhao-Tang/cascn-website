// 新闻独立页面：/news 为列表，/news-202601 等为详情
(function () {
  "use strict";

  const view = document.getElementById("news-view");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function dateText(s) {
    return String(s || "").slice(0, 10);
  }

  function formatSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function safeHref(url, prefix) {
    const u = String(url || "");
    if (u.startsWith(prefix)) return u;
    if (/^https?:\/\//i.test(u)) return u;
    return "";
  }

  function buildCard(n) {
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
    body.appendChild(el("p", "news-meta", `${dateText(n.published_at)} · ${n.author || "CASCN"}`));
    const h3 = el("h3", "news-title");
    const titleLink = el("a", "", n.title || "新闻");
    titleLink.href = href;
    h3.appendChild(titleLink);
    body.appendChild(h3);
    if (n.summary) body.appendChild(el("p", "news-summary", n.summary));
    const foot = el("div", "news-card-foot");
    if (n.attachments_count) foot.appendChild(el("span", "news-att-count", `附件 ${n.attachments_count}`));
    const more = el("a", "news-more", "阅读全文 →");
    more.href = href;
    foot.appendChild(more);
    body.appendChild(foot);
    card.appendChild(body);
    return card;
  }

  function renderError(message) {
    if (!view) return;
    view.innerHTML = "";
    view.appendChild(el("a", "news-back", "← 全部新闻")).href = "/news";
    view.appendChild(el("p", "news-error", message || "新闻暂时无法加载，请稍后再试。"));
  }

  async function renderList() {
    document.title = "新闻 · CASCN";
    try {
      const res = await fetch("/api/news", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error("news error");
      const items = Array.isArray(data.news) ? data.news : [];
      view.innerHTML = "";
      const head = el("div", "news-page-head");
      head.appendChild(el("h1", "", "新闻"));
      view.appendChild(head);
      if (!items.length) {
        view.appendChild(el("p", "news-empty", "暂无新闻。"));
        return;
      }
      const grid = el("div", "news-grid");
      for (const n of items) grid.appendChild(buildCard(n));
      view.appendChild(grid);
    } catch (e) {
      renderError("新闻列表暂时无法加载，请稍后再试。");
    }
  }

  function renderDetail(news) {
    document.title = `${news.title} · CASCN`;
    const desc = document.querySelector('meta[name="description"]');
    if (desc && news.summary) desc.setAttribute("content", news.summary);

    view.innerHTML = "";
    const back = el("a", "news-back", "← 全部新闻");
    back.href = "/news";
    view.appendChild(back);

    const article = el("article", "news-article");
    const header = el("header", "news-page-head");
    header.appendChild(
      el("p", "news-detail-meta", `${dateText(news.published_at)} · ${news.author || "CASCN"}`)
    );
    header.appendChild(el("h1", "", news.title || "新闻"));
    if (news.summary && news.summary !== news.title) {
      header.appendChild(el("p", "news-detail-summary", news.summary));
    }
    article.appendChild(header);

    const coverUrl = safeHref(news.cover_url, "/api/news/media/");
    if (coverUrl) {
      const cover = el("div", "news-detail-cover");
      const img = document.createElement("img");
      img.src = coverUrl;
      img.alt = news.title || "";
      cover.appendChild(img);
      article.appendChild(cover);
    }

    const body = el("div", "markdown-body");
    body.id = "news-body";
    if (typeof window.renderMarkdown === "function") {
      body.innerHTML = window.renderMarkdown(news.content_md || "");
    } else {
      body.textContent = news.content_md || "";
    }
    article.appendChild(body);

    const attachments = Array.isArray(news.attachments) ? news.attachments : [];
    if (attachments.length) {
      const section = el("section", "news-attachments");
      section.appendChild(el("h2", "", "附件"));
      const ul = document.createElement("ul");
      for (const att of attachments) {
        const href = safeHref(att.url, "/api/news/files/");
        if (!href) continue;
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = href;
        a.setAttribute("download", att.name || "附件");
        a.target = "_blank";
        a.rel = "noopener";
        a.appendChild(el("span", "news-att-name", att.name || "附件"));
        a.appendChild(el("span", "news-att-size", formatSize(att.size)));
        li.appendChild(a);
        ul.appendChild(li);
      }
      if (ul.children.length) {
        section.appendChild(ul);
        article.appendChild(section);
      }
    }

    view.appendChild(article);
  }

  async function renderDetailBySlug(slug) {
    try {
      const res = await fetch(`/api/news/${encodeURIComponent(slug)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.news) {
        document.title = "新闻不存在 · CASCN";
        renderError(
          res.status === 404 ? "这篇新闻不存在或已下线。" : data.message || "新闻暂时无法加载，请稍后再试。"
        );
        return;
      }
      renderDetail(data.news);
    } catch (e) {
      document.title = "新闻暂时无法加载 · CASCN";
      renderError("新闻暂时无法加载，请稍后再试。");
    }
  }

  const rawPath = location.pathname.replace(/\/+$/, "") || "/";
  if (rawPath === "/news") {
    renderList();
  } else if (/^\/news-[a-z0-9-]+$/i.test(rawPath)) {
    let slug = rawPath.slice(1);
    try {
      slug = decodeURIComponent(slug);
    } catch (e) {
      /* 使用原始值 */
    }
    renderDetailBySlug(slug.toLowerCase());
  } else {
    document.title = "新闻不存在 · CASCN";
    renderError("页面不存在。");
  }
})();
