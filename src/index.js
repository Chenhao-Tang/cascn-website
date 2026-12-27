/**
 * CASCN 官网 Worker 入口（Cloudflare Workers + Static Assets）
 *
 * 路由规则（见 wrangler.jsonc）：
 *   - `/api/*` 先交给本 Worker 处理（run_worker_first）
 *   - 其余路径命中 `public/` 中的静态文件，由 Cloudflare 边缘直接返回，不执行本代码
 *
 * 动态接口：
 *   GET  /api/status     —— 服务状态 / 边缘节点 / 服务器时间
 *   GET  /api/projects   —— 研究方向与项目列表
 *   GET  /api/site       —— 首页内容（由成员中心「首页设置」维护，D1 settings 表）
 *   GET    /api/guestbook      —— 读取留言（需要绑定 KV 命名空间 GUESTBOOK；附带当前登录者是否可管理）
 *   POST   /api/guestbook      —— 提交留言（需要绑定 KV 命名空间 GUESTBOOK）
 *   DELETE /api/guestbook/:id  —— 删除留言（仅成员中心管理员 / 最高级用户）
 */

const PROJECTS = [
  {
    id: "cascn-sn",
    name: "CASCN-SN 超新星监测",
    status: "已暂停",
    description:
      "曾接入 Fink 分发的 ZTF 与 Rubin/LSST 公共警报流，自动筛选超新星候选、完成宿主星系核查，并向 TNS 提交 AT 报告、补充后续测光。目前自动化监测已暂停。",
    tags: ["超新星", "候选核验", "TNS"],
  },
  {
    id: "tst-moving-objects",
    name: "TST 巡天 · 移动天体与瞬变源搜寻",
    status: "进行中",
    description:
      "在 TST（PERHELIO26）巡天图像里寻找未知的小行星、彗星和新星候选，做星表比对、轨道核验与候选上报。",
    tags: ["TST", "小行星", "彗星", "新星"],
  },
  {
    id: "cascn-website",
    name: "CASCN 官网",
    status: "建设中",
    description:
      "CASCN 官方网站：发布协作网络动态、项目进展与对外合作信息，欢迎通过留言板与我们联系。",
    tags: ["官网"],
  },
];

const GUESTBOOK_KEY = "entries";
const GUESTBOOK_MAX = 100;
const SESSION_COOKIE = "cascn_session";

// 首页默认文案（与 public/index.html 一致；可在成员中心「首页设置」中覆盖）
const SITE_DEFAULTS = {
  meta_description:
    "CASCN（China Amateur Sky Survey Collaboration Network，中国业余巡天协作网络）——依托公开巡天数据与成员自有设备，开展瞬变源与移动天体的搜寻、核验与联合观测。",
  hero_tagline: "你的望远镜，值得用来做点不一样的事。",
  about_text:
    "CASCN（China Amateur Sky Survey Collaboration Network，中国业余巡天协作网络）致力于整合分散的业余观测资源，依托公开巡天数据与成员自有设备，开展超新星、新星等瞬变源及小行星、彗星等移动天体的搜寻、核验与联合观测。\n\n变星在脉动，超新星在爆发，小行星在掠过。这些现象并不需要顶级望远镜，只需要有人在合适的时间对准合适的天区，拍下合适的图像。",
  work1_title: "运营自动化工具 · 搜寻瞬变源与移动源",
  work1_desc:
    "搭建并运营自动化搜寻工具，从公开巡天数据中筛选并核验候选，搜寻超新星、新星等瞬变源与小行星、彗星等移动天体。",
  work2_title: "组织自己的巡天 · 分配观测任务",
  work2_desc:
    "组织成员利用自有设备开展联合巡天，根据设备、地点与天气匹配目标并分配观测任务；原始数据统一完成校准、叠加、分析与比对。",
  project_start: "",
  project_end: "",
};

async function handleSite(env) {
  const settings = { ...SITE_DEFAULTS };
  if (env.DB) {
    try {
      const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
      for (const row of results || []) {
        if (Object.prototype.hasOwnProperty.call(settings, row.key)) {
          settings[row.key] = row.value;
        }
      }
    } catch (e) {
      // 读取失败时回退到默认文案
    }
  }
  return json({ ok: true, settings }, { headers: { "Cache-Control": "no-store" } });
}

function json(data, init = {}) {
  return Response.json(data, init);
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return null;
}

// 读取成员中心的登录会话（与成员中心共享 D1，同一 cookie：Domain=cascn.us.ci）
async function getSessionUser(request, env) {
  if (!env.DB) return null;
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  try {
    return await env.DB.prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.title
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ?`
    )
      .bind(token, new Date().toISOString())
      .first();
  } catch {
    return null;
  }
}

function canManageGuestbook(user) {
  return !!user && (user.role === "admin" || user.role === "system");
}

async function readGuestbook(env) {
  const raw = await env.GUESTBOOK.get(GUESTBOOK_KEY, "json").catch(() => null);
  const list = Array.isArray(raw) ? raw.filter((e) => e && typeof e === "object") : [];
  let changed = false;
  const entries = list.map((e) => {
    if (typeof e.id === "string" && e.id) return e;
    changed = true;
    return { ...e, id: crypto.randomUUID() };
  });
  if (changed) await env.GUESTBOOK.put(GUESTBOOK_KEY, JSON.stringify(entries));
  return entries;
}

async function handleGuestbook(request, env) {
  if (!env.GUESTBOOK) {
    return json(
      {
        ok: false,
        error: "guestbook_not_configured",
        message: "留言板暂未开放，敬请期待。",
      },
      { status: 503 }
    );
  }

  if (request.method === "GET") {
    const entries = await readGuestbook(env);
    const user = await getSessionUser(request, env);
    return json(
      { ok: true, count: entries.length, entries, can_manage: canManageGuestbook(user) },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "invalid_json" }, { status: 400 });
    }

    const name = String(body?.name ?? "").trim().slice(0, 40) || "匿名访客";
    const message = String(body?.message ?? "").trim().slice(0, 300);
    if (!message) {
      return json({ ok: false, error: "empty_message", message: "留言内容不能为空。" }, { status: 400 });
    }

    const entry = { id: crypto.randomUUID(), name, message, time: new Date().toISOString() };
    const entries = await readGuestbook(env);
    entries.unshift(entry);
    await env.GUESTBOOK.put(GUESTBOOK_KEY, JSON.stringify(entries.slice(0, GUESTBOOK_MAX)));
    return json({ ok: true, entry }, { status: 201 });
  }

  return json(
    { ok: false, error: "method_not_allowed" },
    { status: 405, headers: { Allow: "GET, POST" } }
  );
}

async function handleGuestbookDelete(request, env, id) {
  if (!env.GUESTBOOK) {
    return json(
      {
        ok: false,
        error: "guestbook_not_configured",
        message: "留言板暂未开放，敬请期待。",
      },
      { status: 503 }
    );
  }
  const user = await getSessionUser(request, env);
  if (!user) {
    return json(
      { ok: false, error: "unauthorized", message: "请先在成员中心登录管理员账号后再删除留言。" },
      { status: 401 }
    );
  }
  if (!canManageGuestbook(user)) {
    return json(
      { ok: false, error: "forbidden", message: "只有管理员可以删除留言。" },
      { status: 403 }
    );
  }
  const entries = await readGuestbook(env);
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) {
    return json(
      { ok: false, error: "not_found", message: "留言不存在或已被删除。" },
      { status: 404 }
    );
  }
  entries.splice(idx, 1);
  await env.GUESTBOOK.put(GUESTBOOK_KEY, JSON.stringify(entries));
  return json({ ok: true, deleted: id, count: entries.length });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/api/status" && request.method === "GET") {
      return json({
        ok: true,
        time: new Date().toISOString(),
      });
    }

    if (pathname === "/api/projects" && request.method === "GET") {
      return json({ ok: true, count: PROJECTS.length, projects: PROJECTS });
    }

    if (pathname === "/api/site" && request.method === "GET") {
      return handleSite(env);
    }

    if (pathname === "/api/guestbook") {
      return handleGuestbook(request, env);
    }

    const guestbookDelMatch = pathname.match(/^\/api\/guestbook\/([^/]+)$/);
    if (guestbookDelMatch) {
      if (request.method !== "DELETE") {
        return json(
          { ok: false, error: "method_not_allowed" },
          { status: 405, headers: { Allow: "DELETE" } }
        );
      }
      let entryId = guestbookDelMatch[1];
      try {
        entryId = decodeURIComponent(entryId);
      } catch {
        /* 使用原始片段 */
      }
      return handleGuestbookDelete(request, env, entryId);
    }

    return json({ ok: false, error: "not_found" }, { status: 404 });
  },
};