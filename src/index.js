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
 *   GET  /api/guestbook  —— 读取留言（需要绑定 KV 命名空间 GUESTBOOK）
 *   POST /api/guestbook  —— 提交留言（需要绑定 KV 命名空间 GUESTBOOK）
 */

const PROJECTS = [
  {
    id: "cascn-sn",
    name: "CASCN-SN 超新星实时监测",
    status: "运行中",
    description:
      "接入 Fink broker 分发的 ZTF 与 Rubin/LSST 公共警报流，对超新星候选自动打分、出图与人工复核，对通过核查的候选向 TNS 提交 AT 报告并补充后续测光。",
    tags: ["Fink", "ZTF", "LSST", "TNS"],
  },
  {
    id: "tst-moving-objects",
    name: "TST 巡天 · 移动天体与瞬变源搜寻",
    status: "进行中",
    description:
      "在 TST（PERHELIO26）巡天图像中搜寻未知小行星、彗星与新星候选，完成星表比对、轨道核验与候选上报。",
    tags: ["TST", "小行星", "彗星", "新星"],
  },
  {
    id: "cascn-website",
    name: "CASCN 官网",
    status: "运行中",
    description:
      "本站：静态页面由 Cloudflare 边缘缓存直接返回，动态接口由 Cloudflare Worker 执行——开源在 GitHub，可一键连接到 Cloudflare Workers 部署。",
    tags: ["Cloudflare Workers", "开源"],
  },
];

const GUESTBOOK_KEY = "entries";
const GUESTBOOK_MAX = 100;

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
        message: "留言板尚未启用：请先在 Cloudflare 创建 KV 命名空间 GUESTBOOK 并在 wrangler.jsonc 中绑定。",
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
        service: "CASCN Website Worker",
        network: "CASCN · 中国业余巡天协作网络",
        runtime: "Cloudflare Workers",
        time: new Date().toISOString(),
        colo: request.cf?.colo ?? null,
        country: request.cf?.country ?? null,
      });
    }

    if (pathname === "/api/projects" && request.method === "GET") {
      return json({ ok: true, count: PROJECTS.length, projects: PROJECTS });
    }

    if (pathname === "/api/guestbook") {
      return handleGuestbook(request, env);
    }

    return json({ ok: false, error: "not_found" }, { status: 404 });
  },
};