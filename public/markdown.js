/* 轻量安全 Markdown 渲染器（无外部依赖）：先转义所有 HTML，只允许安全链接协议 */
(function (global) {
  "use strict";

  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function escAttr(s) {
    return escHtml(s).replace(/`/g, "&#96;");
  }
  function safeUrl(raw) {
    const u = String(raw || "").trim();
    if (!u) return "";
    if (/^(https?:\/\/|\/|#)/i.test(u)) return u;
    if (/^mailto:/i.test(u)) return u;
    return "";
  }

  function renderInline(text) {
    const tokens = [];
    function stash(html) {
      const id = "\uE000" + tokens.length + "\uE001";
      tokens.push(html);
      return id;
    }
    let s = String(text == null ? "" : text).replace(/[\uE000\uE001]/g, "");

    s = s.replace(/`([^`\n]+)`/g, function (m, code) {
      return stash("<code>" + escHtml(code) + "</code>");
    });

    s = s.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g, function (m, alt, url) {
      const u = safeUrl(url);
      if (!u) return alt;
      return stash('<img src="' + escAttr(u) + '" alt="' + escAttr(alt) + '" loading="lazy" />');
    });

    s = s.replace(/\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g, function (m, label, url) {
      const u = safeUrl(url);
      if (!u) return label;
      return stash(
        '<a href="' + escAttr(u) + '" target="_blank" rel="noopener">' + escHtml(label) + "</a>"
      );
    });

    s = escHtml(s);
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__(.+?)__/g, "<strong>$1</strong>");
    s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
    s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    s = s.replace(/(^|[\s（(])_([^_\n]+)_(?=[\s，。,.!?！？）)]|$)/g, "$1<em>$2</em>");

    s = s.replace(/\uE000(\d+)\uE001/g, function (m, i) {
      return tokens[Number(i)] || "";
    });
    return s;
  }

  function renderMarkdown(md) {
    const src = String(md == null ? "" : md).replace(/\r\n?/g, "\n");
    const lines = src.split("\n");
    let html = "";
    let para = [];
    function flushPara() {
      if (para.length) {
        html += "<p>" + para.map(renderInline).join("<br>") + "</p>";
        para = [];
      }
    }
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        flushPara();
        const info = line.replace(/^\s*```/, "").trim();
        const lang = (info.split(/\s+/)[0] || "").replace(/[^a-zA-Z0-9_+-]/g, "");
        const code = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          code.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        html +=
          "<pre><code" +
          (lang ? ' class="language-' + lang + '"' : "") +
          ">" +
          escHtml(code.join("\n")) +
          "</code></pre>";
        continue;
      }
      if (/^\s*$/.test(line)) {
        flushPara();
        i++;
        continue;
      }
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flushPara();
        const level = h[1].length;
        html += "<h" + level + ">" + renderInline(h[2].trim()) + "</h" + level + ">";
        i++;
        continue;
      }
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        flushPara();
        html += "<hr />";
        i++;
        continue;
      }
      if (/^\s*>\s?/.test(line)) {
        flushPara();
        const quote = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        html += "<blockquote><p>" + quote.map(renderInline).join("<br>") + "</p></blockquote>";
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        flushPara();
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
          i++;
        }
        html += "<ul>" + items.map(function (it) { return "<li>" + renderInline(it) + "</li>"; }).join("") + "</ul>";
        continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        flushPara();
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
          i++;
        }
        html += "<ol>" + items.map(function (it) { return "<li>" + renderInline(it) + "</li>"; }).join("") + "</ol>";
        continue;
      }
      para.push(line);
      i++;
    }
    flushPara();
    return html;
  }

  global.renderMarkdown = renderMarkdown;
  if (typeof module !== "undefined" && module.exports) module.exports = { renderMarkdown: renderMarkdown };
})(typeof window !== "undefined" ? window : globalThis);
