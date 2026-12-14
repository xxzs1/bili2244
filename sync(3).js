/* 同步 B站视频列表 → videos.json
   用法：node sync.js            （读取 config.json 里的 uid）
        BILI_UID=12345 node sync.js
*/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const UA = 'Mozilla/5.0 BiliDroid/7.40.0 (bbcallen@gmail.com) os/android';

function readUid() {
  if (process.env.BILI_UID) return String(process.env.BILI_UID).trim();
  try {
    const t = fs.readFileSync(path.join(__dirname, 'content.txt'), 'utf8');
    const m = t.match(/^B站UID[:：]\s*(\d+)/m);
    if (m) return m[1];
  } catch (e) {}
  const cfg = readConfig();
  return String(cfg.uid || '').trim();
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  } catch (e) {
    return {};
  }
}

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function signQuery(params) {
  const q = Object.keys(params).sort()
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])))
    .join('&');
  return q + '&sign=' + md5(q + '560c52ccd288fed045859ed18bffd973');
}

async function fetchPage(uid, next) {
  const params = {
    vmid: String(uid),
    ps: '30',
    orderby: 'pubdate',
    mobi_app: 'android',
    platform: 'android',
    appkey: '1d8b6e7d45233436',
    ts: String(Math.floor(Date.now() / 1000)),
  };
  if (next) params.next = String(next);
  const url = 'https://app.bilibili.com/x/v2/space/archive/cursor?' + signQuery(params);
  return getJSON(url);
}

function toDate(ctime) {
  const d = new Date((ctime || 0) * 1000);
  if (!d.getTime()) return '';
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

(async () => {
  const cfg = readConfig();
  const uid = readUid();
  if (!uid || !/^\d+$/.test(uid)) {
    console.log('未配置 UID：请在 config.json 里填 "uid"，或设置环境变量 BILI_UID。跳过。');
    process.exit(0);
  }
  const maxPages = Math.max(1, parseInt(cfg.pages || '3', 10) || 3);
  const seen = new Set();
  const out = [];
  let next = null;

  for (let i = 0; i < maxPages; i++) {
    const data = await fetchPage(uid, next);
    if (!data || data.code !== 0 || !data.data) {
      console.error('接口返回异常：', data && data.code, data && data.message);
      break;
    }
    const items = data.data.item || [];
    for (const it of items) {
      const bvid = it.bvid;
      if (!bvid || seen.has(bvid)) continue;
      if (it.goto && it.goto !== 'av') continue;
      seen.add(bvid);
      out.push({
        bvid,
        title: String(it.title || '').trim(),
        cat: String(it.tname || '').trim() || '其他',
        play: Number(it.play) || 0,
        date: toDate(it.ctime),
        cover: String(it.cover || '').replace(/^http:/, 'https:'),
      });
    }
    next = data.data.next;
    if (!next) break;
  }

  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const file = path.join(__dirname, 'videos.json');
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const now = JSON.stringify(out, null, 2) + '\n';
  if (prev === now) {
    console.log('无变化，共 ' + out.length + ' 个视频');
  } else {
    fs.writeFileSync(file, now);
    fs.writeFileSync(path.join(__dirname, 'videos.js'), 'window.VIDEOS = ' + JSON.stringify(out, null, 2) + ';\n');
    console.log('已更新 videos.json，共 ' + out.length + ' 个视频');
  }
})().catch((e) => {
  console.error('同步失败：', e && e.message);
  process.exit(1);
});
