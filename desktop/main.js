const { app, BaseWindow, WebContentsView, ipcMain, nativeImage } = require("electron");
const { join } = require("node:path");

const CHROME_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SIDEBAR = 360;
const DEV_API = "http://127.0.0.1:3100";
// 正式包装好后连线上站点。本地 npm start 仍走 DEV_API。
const PRODUCTION_API = "https://wangdao.sichenai.com";
const API = (app.isPackaged ? PRODUCTION_API : DEV_API).replace(/\/$/, "");

const SHOT_WIDTH = 1440;
const TOAST_W = 168;
const TOAST_H = 44;
const TOAST_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html><body style="margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff;color:#2563eb;border:1px solid #2563eb;box-sizing:border-box;font:600 14px/1 -apple-system,BlinkMacSystemFont,sans-serif;">截图结束</body></html>`)}`;
const SHIELD_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html><head><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; }
  body { background: rgba(255,255,255,.18); }
</style></head><body></body></html>`)}`;

let win;
let ui;
let baidu;
let shield;
let toast;
let toastTimer;
let session = { api: API, token: "" };
let resumeVerify;
let capturing = false;

function layout() {
  const [width, height] = win.getContentSize();
  ui.setBounds({ x: 0, y: 0, width: SIDEBAR, height });
  const page = {
    x: SIDEBAR,
    y: 0,
    width: capturing ? SHOT_WIDTH : Math.max(width - SIDEBAR, 640),
    height,
  };
  baidu.setBounds(page);
  shield.setBounds(page);
  toast.setBounds({
    x: Math.round((width - TOAST_W) / 2),
    y: Math.round((height - TOAST_H) / 2),
    width: TOAST_W,
    height: TOAST_H,
  });
}

function setShield(on) {
  shield.setVisible(on);
}

function showToast() {
  layout();
  toast.setVisible(true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.setVisible(false), 2500);
}

function sendStatus(payload) {
  ui.webContents.send("status", payload);
}

function extractScript() {
  return `(() => {
    const containers = Array.from(document.querySelectorAll("#content_left .c-container, #content_left .result"));
    const seen = new Set();
    const rows = [];
    const moduleTitle = /视频大全|精选笔记|全网热卖|百度图片|相关搜索|大家还在搜|百度热搜|你觉得满意吗|上一条搜索/;
    for (const el of containers) {
      if (el.closest("#rs, .c-rs, .result-molecule")) continue;
      const titleNode = el.querySelector("h3");
      const title = titleNode?.innerText?.replace(/\\s+/g, " ").trim() || "";
      if (!title || seen.has(title) || moduleTitle.test(title)) continue;
      const link = titleNode?.querySelector("a");
      const href = link?.href || "";
      const mu = el.getAttribute("mu") || "";
      const url = mu || href;
      const adBadge = el.querySelector(".ec-tuiguang, .ec_tuiguang, [data-tuiguang], .c-icon-ad");
      if (adBadge || href.includes("baidu.php") || mu.includes("baidu.php") || url.includes("baidu.php")) continue;
      seen.add(title);
      const snippetNode = el.querySelector(".c-abstract, .content-right_8Zs40, [class*='summary'], .c-span-last");
      rows.push({ title, snippet: snippetNode?.innerText?.replace(/\\s+/g, " ").trim() || "", url });
    }
    const blocked = document.body.innerText.includes("百度安全验证") || document.body.innerText.includes("拖动滑块");
    return { rows, blocked };
  })()`;
}

function pageMatches(word, index) {
  let url;
  try {
    url = new URL(baidu.webContents.getURL());
  } catch {
    return false;
  }
  const wd = url.searchParams.get("wd") || url.searchParams.get("word") || "";
  const pn = url.searchParams.get("pn") || "0";
  return url.hostname === "www.baidu.com" && url.pathname === "/s" && wd === word && pn === String(index * 10);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pageBox() {
  return baidu.webContents.executeJavaScript(`(() => {
    const scrolling = document.scrollingElement || document.documentElement;
    return {
      scrollHeight: Math.max(scrolling.scrollHeight || 0, document.body ? document.body.scrollHeight : 0),
      viewHeight: window.innerHeight,
    };
  })()`);
}

async function freezePinned() {
  await baidu.webContents.executeJavaScript(`(() => {
    for (const el of document.querySelectorAll("*")) {
      const pos = getComputedStyle(el).position;
      if (pos !== "fixed" && pos !== "sticky") continue;
      const rect = el.getBoundingClientRect();
      el.style.position = "absolute";
      el.style.top = (rect.top + window.scrollY) + "px";
      el.style.left = (rect.left + window.scrollX) + "px";
      el.style.width = rect.width + "px";
    }
  })()`);
}

function stitch(parts) {
  const width = Math.min(...parts.map((part) => part.image.getSize().width));
  let totalH = 0;
  const slices = parts.map((part) => {
    const size = part.image.getSize();
    const scale = size.height / part.viewHeight;
    const skip = Math.round(part.skipCss * scale);
    const keep = Math.min(size.height - skip, Math.round(part.keepCss * scale));
    totalH += keep;
    return { part, skip, keep, size };
  });
  const rowBytes = width * 4;
  const buffer = Buffer.alloc(rowBytes * totalH);
  let destY = 0;
  for (const slice of slices) {
    const bitmap = slice.part.image.toBitmap();
    const srcRow = slice.size.width * 4;
    for (let row = 0; row < slice.keep; row += 1) {
      bitmap.copy(buffer, (destY + row) * rowBytes, (slice.skip + row) * srcRow, (slice.skip + row) * srcRow + rowBytes);
    }
    destY += slice.keep;
  }
  return nativeImage.createFromBitmap(buffer, { width, height: totalH }).toPNG();
}

async function shoot() {
  await freezePinned();
  await baidu.webContents.executeJavaScript("window.scrollTo(0, 0)");
  await wait(300);
  const parts = [];
  let covered = 0;
  for (let guard = 0; guard < 40; guard += 1) {
    const box = await pageBox();
    if (covered >= box.scrollHeight - 2) break;
    const scrollTo = Math.min(covered, Math.max(0, box.scrollHeight - box.viewHeight));
    await baidu.webContents.executeJavaScript(`window.scrollTo(0, ${scrollTo})`);
    await wait(350);
    const image = await baidu.webContents.capturePage();
    const again = await pageBox();
    const visibleEnd = Math.min(again.scrollHeight, scrollTo + again.viewHeight);
    const keepCss = visibleEnd - covered;
    if (keepCss <= 0) break;
    parts.push({
      image,
      viewHeight: again.viewHeight,
      skipCss: Math.max(0, covered - scrollTo),
      keepCss,
    });
    covered = visibleEnd;
  }
  if (parts.length === 0) throw new Error("没有截到页面");
  await baidu.webContents.executeJavaScript("window.scrollTo(0, 0)");
  return stitch(parts);
}

function waitForVerify() {
  return new Promise((resolve) => {
    resumeVerify = resolve;
  });
}

async function openPage(word, index) {
  const url = `https://www.baidu.com/s?wd=${encodeURIComponent(word)}&pn=${index * 10}&rn=10`;
  await baidu.webContents.loadURL(url);
  await new Promise((resolve) => setTimeout(resolve, 1600));
}

async function readPage(word, index) {
  const pageNo = index + 1;
  sendStatus({ busy: true, waiting: false, message: `正在打开第 ${pageNo} 页…` });
  await openPage(word, index);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let extracted = await baidu.webContents.executeJavaScript(extractScript());
    while (extracted.blocked) {
      setShield(false);
      sendStatus({ busy: true, waiting: true, message: `第 ${pageNo} 页需要验证。划完滑块后点继续。` });
      await waitForVerify();
      setShield(true);
      sendStatus({ busy: true, waiting: false, message: `正在继续第 ${pageNo} 页…` });
      await new Promise((resolve) => setTimeout(resolve, 800));
      extracted = await baidu.webContents.executeJavaScript(extractScript());
    }
    if (pageMatches(word, index)) return extracted;
    sendStatus({ busy: true, waiting: false, message: `第 ${pageNo} 页被打开到别的地址，正在重新打开…` });
    await openPage(word, index);
  }
  throw new Error(`第 ${pageNo} 页没有打开到搜索结果`);
}

async function capture(enterpriseId, keyword) {
  const saved = [];
  const shots = [];
  let rank = 1;
  const [width, height] = win.getContentSize();
  capturing = true;
  win.setContentSize(Math.max(width, SIDEBAR + SHOT_WIDTH), Math.max(height, 900));
  layout();
  setShield(true);
  try {
    for (let index = 0; index < 3; index += 1) {
      const pageNo = index + 1;
      const extracted = await readPage(keyword, index);
      if (!pageMatches(keyword, index)) throw new Error(`第 ${pageNo} 页没有停在搜索结果上`);
      const shotName = `p${pageNo}.png`;
      const bytes = await shoot();
      if (!pageMatches(keyword, index)) throw new Error(`第 ${pageNo} 页在截图时被打开到别的地址`);
      shots.push({ name: shotName, bytes });
      for (const item of extracted.rows) {
        saved.push({ ...item, page: pageNo, rank: rank++, shotFile: shotName });
      }
    }
    if (saved.length === 0) return { ok: false, message: "没有自然结果" };
    showToast();
    sendStatus({ busy: true, waiting: false, message: "截图已完成，正在入库…" });
    const form = new FormData();
    form.append("enterpriseId", enterpriseId);
    form.append("keyword", keyword);
    form.append("rows", JSON.stringify(saved.map(({ bytes, ...row }) => row)));
    for (const shot of shots) form.append("shots", new Blob([shot.bytes]), shot.name);
    const response = await fetch(`${session.api}/api/serp/import`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.token}` },
      body: form,
    });
    const payload = await response.json();
    if (!response.ok) return { ok: false, message: payload.message || "入库失败" };
    return { ok: true, message: `已入库 ${payload.inserted} 条。到管理后台「百度结果」查看。` };
  } finally {
    setShield(false);
    capturing = false;
    win.setContentSize(width, height);
    layout();
    sendStatus({ busy: false, waiting: false });
  }
}

app.commandLine.appendSwitch("disable-blink-features", "AutomationControlled");

app.whenReady().then(() => {
  app.userAgentFallback = CHROME_UA;
  win = new BaseWindow({ width: 1280, height: 860, title: "网道客户端" });
  ui = new WebContentsView({
    webPreferences: { preload: join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  baidu = new WebContentsView({
    webPreferences: { contextIsolation: true, nodeIntegration: false, partition: "persist:wangdao-baidu" },
  });
  baidu.webContents.setUserAgent(CHROME_UA);
  shield = new WebContentsView({
    webPreferences: { contextIsolation: true, nodeIntegration: false, transparent: true },
  });
  shield.setBackgroundColor("#00000000");
  toast = new WebContentsView({
    webPreferences: { contextIsolation: true, nodeIntegration: false, transparent: true },
  });
  toast.setBackgroundColor("#00000000");
  win.contentView.addChildView(ui);
  win.contentView.addChildView(baidu);
  win.contentView.addChildView(shield);
  win.contentView.addChildView(toast);
  layout();
  shield.webContents.loadURL(SHIELD_PAGE);
  shield.setVisible(false);
  toast.webContents.loadURL(TOAST_PAGE);
  toast.setVisible(false);
  win.on("resize", layout);
  ui.webContents.loadFile(join(__dirname, "index.html"));
  baidu.webContents.loadURL("https://www.baidu.com");

  ipcMain.handle("login", async (_event, payload) => {
    const response = await fetch(`${session.api}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: payload.username, password: payload.password }),
    });
    const data = await response.json();
    if (!response.ok) return { ok: false, message: data.message || "登录失败" };
    session.token = data.token;
    const enterprises = await fetch(`${session.api}/api/enterprises`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    return { ok: true, enterprises: await enterprises.json() };
  });

  ipcMain.handle("capture", async (_event, payload) => {
    if (!session.token) return { ok: false, message: "请先登录" };
    if (!payload.enterpriseId) return { ok: false, message: "请选择企业" };
    if (!String(payload.keyword || "").trim()) return { ok: false, message: "请填写搜索词" };
    try {
      return await capture(payload.enterpriseId, payload.keyword.trim());
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "抓取失败" };
    }
  });

  ipcMain.on("continue", () => {
    if (!resumeVerify) return;
    const next = resumeVerify;
    resumeVerify = null;
    next();
  });
});

app.on("window-all-closed", () => app.quit());
