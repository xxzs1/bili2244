/* Cloudflare Worker：给页面提供 B站视频互动数据（点赞/投币/收藏）
   部署后把地址填到 content.txt 的「统计接口：」里 */
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  };
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, cors()),
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });

    if (url.pathname === "/stats") {
      const bvid = url.searchParams.get("bvid") || "";
      if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) return json({ ok: false, error: "bvid 格式不对" }, 400);
      try {
        const res = await fetch("https://api.bilibili.com/x/web-interface/view?bvid=" + encodeURIComponent(bvid), {
          headers: { "User-Agent": UA, "Referer": "https://www.bilibili.com/" },
        });
        const data = await res.json();
        if (data.code !== 0 || !data.data) return json({ ok: false, error: data.message || "B站接口异常" }, 502);
        const s = data.data.stat || {};
        return json({ ok: true, bvid: bvid, like: s.like || 0, coin: s.coin || 0, fav: s.favorite || 0, view: s.view || 0 });
      } catch (e) {
        return json({ ok: false, error: "请求B站失败" }, 502);
      }
    }
    return json({ ok: true, usage: "/stats?bvid=BV..." });
  },
};
