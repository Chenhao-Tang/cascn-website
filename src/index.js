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
 *   GET  /api/notices    —— 公开通知列表（来自成员中心发布的通知）
 *   GET  /api/guestbook  —— 读取留言（需要绑定 KV 命名空间 GUESTBOOK）
 *   POST /api/guestbook  —— 提交留言（需要绑定 KV 命名空间 GUESTBOOK）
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

// 公开通知列表（来自成员中心发布的通知；只返回公开展示所需字段）
async function handlePublicNotices(env) {
  if (!env.DB) return json({ ok: true, count: 0, notices: [] });
  try {
    const { results } = await env.DB.prepare(
      `SELECT n.id, n.level, n.title, n.body, n.created_at,
              COALESCE(NULLIF(u.display_name, ''), u.username) AS creator_name
         FROM notices n LEFT JOIN users u ON u.id = n.created_by
        ORDER BY n.id DESC LIMIT 20`
    ).all();
    const notices = (results || []).map((r) => ({
      id: r.id,
      level: r.level === "high" ? "high" : "low",
      title: r.title,
      body: r.body,
      created_at: r.created_at,
      creator_name: r.creator_name || "CASCN",
    }));
    return json({ ok: true, count: notices.length, notices }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return json({ ok: true, count: 0, notices: [] });
  }
}

function json(data, init = {}) {
  return Response.json(data, init);
}

function readGuestbook(env) {
  return env.GUESTBOOK.get(GUESTBOOK_KEY, "json").then((list) => (Array.isArray(list) ? list : []));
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
    return json({ ok: true, count: entries.length, entries });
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

    const entry = { name, message, time: new Date().toISOString() };
    const entries = await readGuestbook(env);
    entries.unshift(entry);
    await env.GUESTBOOK.put(GUESTBOOK_KEY, JSON.stringify(entries.slice(0, GUESTBOOK_MAX)));
    return json({ ok: true, entry }, { status: 201 });
  }

  return json({ ok: false, error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET, POST" } });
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

    if (pathname === "/api/notices" && request.method === "GET") {
      return handlePublicNotices(env);
    }

    if (pathname === "/api/guestbook") {
      return handleGuestbook(request, env);
    }

    return json({ ok: false, error: "not_found" }, { status: 404 });
  },
};