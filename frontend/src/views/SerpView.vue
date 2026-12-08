<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Check, Download } from "lucide-vue-next";
import { http } from "../api";
import { downloadWorkbook } from "../workbook";

const enterprises = ref([]);
const enterpriseId = ref("");
const rows = ref([]);
const previewOpen = ref(false);
const preview = ref("");
const previewName = ref("截图.png");
const detailOpen = ref(false);
const detail = ref(null);
const pageSize = ref(20);
const pages = reactive({});
const mentionFilters = reactive({});
const negativeFilters = reactive({});
const filterPop = ref("");
const downloadOpen = ref(false);
const startedDownload = ref("");
const clientDownloads = [
  { id: "mac-arm64", title: "Apple 芯片 Mac", sub: "M1 / M2 / M3 / M4 · .dmg", href: "/downloads/wangdao-mac-apple.dmg" },
  { id: "mac-x64", title: "Intel 芯片 Mac", sub: "Intel 处理器 · .dmg", href: "/downloads/wangdao-mac-intel.dmg" },
  { id: "win", title: "Windows", sub: "Windows 10 / 11 · .exe", href: "/downloads/wangdao-windows.exe" },
];
const currentClientId = /Win/i.test(navigator.userAgent || "") || /Win/i.test(navigator.platform || "") ? "win" : "";

function startClientDownload(item) {
  startedDownload.value = item.id;
  window.location.assign(item.href);
}
const aiText = { positive: "正面", negative: "负面", uncertain: "不确定" };

function formatTime(value) {
  const date = new Date(value);
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const groups = computed(() => {
  const map = new Map();
  for (const row of rows.value) {
    if (enterpriseId.value && row.enterpriseId !== enterpriseId.value) continue;
    const key = `${row.enterpriseId}\0${row.keyword}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        enterpriseName: row.enterprise?.name || "",
        keyword: row.keyword,
        capturedAt: row.createdAt,
        rows: [],
        shots: new Map(),
      };
      map.set(key, group);
    }
    group.rows.push(row);
    if (row.createdAt < group.capturedAt) group.capturedAt = row.createdAt;
    if (row.shotFile && !group.shots.has(row.page)) group.shots.set(row.page, row.shotFile);
  }
  return [...map.values()]
    .map((group) => ({
      ...group,
      timeText: formatTime(group.capturedAt),
      rows: [...group.rows].sort((a, b) => a.page - b.page || a.rank - b.rank),
      shots: [...group.shots.entries()].sort((a, b) => a[0] - b[0]).map(([page, file]) => ({ page, file })),
    }))
    .sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt));
});

function filteredRows(group) {
  const mention = mentionFilters[group.key] || "";
  const negative = negativeFilters[group.key] || "";
  return group.rows.filter((row) => {
    if (mention === "yes" && !row.mentioned) return false;
    if (mention === "no" && row.mentioned) return false;
    if (negative === "yes" && !row.negativeHit) return false;
    if (negative === "no" && row.negativeHit) return false;
    return true;
  });
}

function currentPage(group) {
  const maxPage = Math.max(1, Math.ceil(filteredRows(group).length / pageSize.value));
  return Math.min(pages[group.key] || 1, maxPage);
}

function pageRows(group) {
  const list = filteredRows(group);
  const start = (currentPage(group) - 1) * pageSize.value;
  return list.slice(start, start + pageSize.value);
}

function chooseFilter(store, key, value) {
  store[key] = value;
  pages[key] = 1;
  filterPop.value = "";
}

function filtered(group) {
  return Boolean(mentionFilters[group.key] || negativeFilters[group.key]);
}

function clearFilters(key) {
  mentionFilters[key] = "";
  negativeFilters[key] = "";
  pages[key] = 1;
  if (filterPop.value.startsWith(`${key}:`)) filterPop.value = "";
}

async function exportBatch(group) {
  try {
    await ElMessageBox.confirm("确认导出这批百度结果？", "导出");
  } catch {
    return;
  }
  const header = ["企业", "搜索词", "抓取时间", "第几页", "序号", "标题", "摘要", "提到品牌", "负面词", "AI评价", "评价说明", "链接"];
  const body = group.rows.map((row) => [
    group.enterpriseName,
    group.keyword,
    group.timeText,
    row.page,
    row.rank,
    row.title,
    row.snippet,
    row.mentioned ? "是" : "否",
    row.negativeHit ? row.negativeWords : "—",
    aiText[row.aiSentiment] || "未评价",
    row.aiReason || "",
    row.url || "",
  ]);
  const name = `${group.enterpriseName}-${group.keyword}`.replace(/[\\/:*?"<>|]/g, "");
  await downloadWorkbook([header, ...body], `${name || "百度结果"}.xlsx`, {
    sheetName: "百度结果",
    textColumns: [2],
    maxWidth: 80,
  });
}

function changePage(key, value) {
  pages[key] = value;
}

function changePageSize() {
  for (const key of Object.keys(pages)) pages[key] = 1;
}

watch(enterpriseId, changePageSize);

async function load() {
  const [enterpriseRes, serpRes] = await Promise.all([http.get("/enterprises"), http.get("/serp")]);
  enterprises.value = enterpriseRes.data;
  rows.value = serpRes.data;
}

async function evaluate(row) {
  row.evaluating = true;
  try {
    const { data } = await http.post(`/serp/${row.id}/ai`);
    row.aiSentiment = data.aiSentiment;
    row.aiReason = data.aiReason;
  } finally {
    row.evaluating = false;
  }
}

function openDetail(row) {
  detail.value = row;
  detailOpen.value = true;
}

function openShot(file, page, keyword) {
  preview.value = `/shots/${file}`;
  const name = String(keyword || "截图").replace(/[\\/:*?"<>|]/g, "");
  previewName.value = `${name}-第${page}页.png`;
  previewOpen.value = true;
}

async function downloadShot() {
  if (!preview.value) return;
  const response = await fetch(preview.value);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = previewName.value;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openSource() {
  if (!detail.value?.url) return;
  window.open(detail.value.url, "_blank", "noopener");
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-bar">
      <h2>百度结果</h2>
      <div class="page-tools">
      <el-button native-type="button" @click="downloadOpen = true">下载客户端</el-button>
      <el-select
        v-model="enterpriseId"
        class="enterprise-select"
        clearable
        filterable
        placement="bottom-end"
        :fallback-placements="['bottom-end', 'top-end']"
        placeholder="全部企业"
        no-match-text="没有匹配的企业"
        style="width: 280px"
      >
        <el-option v-for="item in enterprises" :key="item.id" :label="item.name" :value="item.id" />
      </el-select>
      </div>
    </div>
    <p class="hint">由桌面客户端抓取前三页后写入。点一行可看完整标题和摘要。负面词匹配到才标负面，没匹配到不标正面。</p>
    <section v-for="group in groups" :key="group.key" class="batch">
      <div class="batch-head">
        <div>
          <strong>{{ group.enterpriseName }}</strong>
          <span class="batch-keyword">{{ group.keyword }}</span>
          <span class="batch-meta">抓取时间 {{ group.timeText }}</span>
        </div>
        <div class="shots">
          <span class="shot-actions">
            <el-button link type="primary" @click="exportBatch(group)">导出</el-button>
            <el-button v-if="filtered(group)" link type="primary" @click="clearFilters(group.key)">清空筛选</el-button>
          </span>
          <span v-if="group.shots.length" class="shot-split" aria-hidden="true"></span>
          <span v-if="group.shots.length" class="shot-pages">
            <span>截图</span>
            <el-button v-for="shot in group.shots" :key="shot.page" link type="primary" @click="openShot(shot.file, shot.page, group.keyword)">第 {{ shot.page }} 页</el-button>
          </span>
        </div>
      </div>
      <el-table :data="pageRows(group)" border @row-click="openDetail">
        <el-table-column label="第几页" width="88">
          <template #default="{ row }">第 {{ row.page }} 页</template>
        </el-table-column>
        <el-table-column prop="rank" label="序号" width="70" />
        <el-table-column label="标题" min-width="220" class-name="wrap-cell">
          <template #default="{ row }"><div class="clamp">{{ row.title }}</div></template>
        </el-table-column>
        <el-table-column label="摘要" min-width="260" class-name="wrap-cell">
          <template #default="{ row }"><div class="clamp">{{ row.snippet }}</div></template>
        </el-table-column>
        <el-table-column width="112">
          <template #header>
            <span class="col-filter">
              提到品牌
              <el-popover :visible="filterPop === group.key + ':m'" trigger="click" placement="bottom" :width="88" popper-class="col-filter-pop" @update:visible="(open) => { filterPop = open ? group.key + ':m' : (filterPop === group.key + ':m' ? '' : filterPop); }">
                <template #reference>
                  <button type="button" class="filter-btn" :class="{ on: mentionFilters[group.key] }" aria-label="筛选提到品牌" @click.stop>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" d="M2.5 3.5h11L9.4 8.1V12.4L6.6 11.1V8.1L2.5 3.5z" /></svg>
                  </button>
                </template>
                <div class="filter-menu">
                  <button type="button" :class="{ on: !mentionFilters[group.key] }" @click="chooseFilter(mentionFilters, group.key, '')">全部</button>
                  <button type="button" :class="{ on: mentionFilters[group.key] === 'yes' }" @click="chooseFilter(mentionFilters, group.key, 'yes')">是</button>
                  <button type="button" :class="{ on: mentionFilters[group.key] === 'no' }" @click="chooseFilter(mentionFilters, group.key, 'no')">否</button>
                </div>
              </el-popover>
            </span>
          </template>
          <template #default="{ row }">{{ row.mentioned ? "是" : "否" }}</template>
        </el-table-column>
        <el-table-column width="148">
          <template #header>
            <span class="col-filter">
              负面词
              <el-popover :visible="filterPop === group.key + ':n'" trigger="click" placement="bottom" :width="88" popper-class="col-filter-pop" @update:visible="(open) => { filterPop = open ? group.key + ':n' : (filterPop === group.key + ':n' ? '' : filterPop); }">
                <template #reference>
                  <button type="button" class="filter-btn" :class="{ on: negativeFilters[group.key] }" aria-label="筛选负面词" @click.stop>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" d="M2.5 3.5h11L9.4 8.1V12.4L6.6 11.1V8.1L2.5 3.5z" /></svg>
                  </button>
                </template>
                <div class="filter-menu">
                  <button type="button" :class="{ on: !negativeFilters[group.key] }" @click="chooseFilter(negativeFilters, group.key, '')">全部</button>
                  <button type="button" :class="{ on: negativeFilters[group.key] === 'yes' }" @click="chooseFilter(negativeFilters, group.key, 'yes')">有</button>
                  <button type="button" :class="{ on: negativeFilters[group.key] === 'no' }" @click="chooseFilter(negativeFilters, group.key, 'no')">无</button>
                </div>
              </el-popover>
            </span>
          </template>
          <template #default="{ row }">{{ row.negativeHit ? row.negativeWords : "—" }}</template>
        </el-table-column>
        <el-table-column label="AI 评价" width="150">
          <template #default="{ row }">
            <div>{{ aiText[row.aiSentiment] || "未评价" }}</div>
            <div v-if="row.aiReason" class="reason">{{ row.aiReason }}</div>
            <el-button link type="primary" :loading="row.evaluating" @click.stop="evaluate(row)">评价</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="table-pager">
        <el-pagination
          :current-page="currentPage(group)"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="filteredRows(group).length"
          layout="total, sizes, prev, pager, next"
          @current-change="(value) => changePage(group.key, value)"
          @size-change="changePageSize"
        />
      </div>
    </section>
    <el-empty v-if="groups.length === 0" description="还没有百度结果。用桌面客户端抓取。">
      <el-button type="primary" native-type="button" @click="downloadOpen = true">下载客户端</el-button>
    </el-empty>
    <el-dialog v-model="downloadOpen" class="client-download-dialog" title="下载客户端" width="460px" align-center append-to-body @closed="startedDownload = ''">
      <p class="client-download-tip">选择与你的电脑匹配的安装包。</p>
      <ul class="client-option-list">
        <li v-for="item in clientDownloads" :key="item.id" class="client-option" @click="startClientDownload(item)">
          <span class="client-option-icon">
            <svg v-if="item.id === 'mac-arm64'" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            <svg v-else-if="item.id === 'mac-x64'" viewBox="0 0 24 24" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <rect x="6" y="6" width="12" height="12" rx="2" />
                <rect x="10" y="10" width="4" height="4" rx="1" />
                <path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3" />
              </g>
            </svg>
            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M3 5.6 10.6 4.5v6.9H3V5.6Zm0 12.8 7.6 1.1v-6.9H3v5.8ZM11.6 4.4 21 3.1v8.3h-9.4V4.4Zm0 8.4H21v8.3l-9.4-1.3v-7Z" />
            </svg>
          </span>
          <span class="client-option-text">
            <span class="client-option-title">
              {{ item.title }}
              <span v-if="item.id === currentClientId" class="client-option-badge">当前系统</span>
            </span>
            <span class="client-option-sub">{{ item.sub }}</span>
          </span>
          <span class="client-option-action">
            <template v-if="startedDownload === item.id">
              <Check class="client-option-action-icon" :stroke-width="2" />
              已开始下载
            </template>
            <template v-else>
              <Download class="client-option-action-icon" :stroke-width="1.8" />
              下载
            </template>
          </span>
        </li>
      </ul>
    </el-dialog>
    <el-dialog v-model="detailOpen" class="detail-dialog" width="640px">
      <template #header>
        <span class="detail-title">{{ detail?.title }}</span>
      </template>
      <template v-if="detail">
        <p class="detail-meta">第 {{ detail.page }} 页 · 序号 {{ detail.rank }} · {{ detail.mentioned ? "提到品牌" : "未提到品牌" }}<template v-if="detail.negativeHit"> · 负面词 {{ detail.negativeWords }}</template></p>
        <p v-if="detail.snippet" class="detail-snippet">{{ detail.snippet }}</p>
      </template>
      <template v-if="detail?.url" #footer>
        <el-button type="primary" @click="openSource">打开原链接</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="previewOpen" class="shot-dialog" title="截图" width="92%" align-center>
      <img v-if="preview" :src="preview" alt="截图" class="shot" />
      <template #footer>
        <el-button type="primary" @click="downloadShot">下载</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page-tools { align-items: center; display: flex; gap: 8px; }
.batch { margin-bottom: 18px; }
.batch-head {
  align-items: center;
  color: #333946;
  display: flex;
  font-size: 13px;
  gap: 12px;
  justify-content: space-between;
  margin-bottom: 8px;
}
.batch-head strong { font-weight: 600; margin-right: 12px; }
.batch-keyword { color: #2563eb; }
.batch-meta { color: #8b909b; margin-left: 12px; }
.shots { align-items: center; color: #8b909b; display: flex; flex-shrink: 0; }
.shot-actions, .shot-pages { align-items: center; display: inline-flex; gap: 4px; }
.shot-split { background: #d9dde3; flex-shrink: 0; height: 12px; margin: 0 10px; width: 1px; }
.reason { color: #8b909b; font-size: 12px; }
.batch :deep(td.wrap-cell .cell) { text-overflow: clip; white-space: normal; }
.clamp {
  -webkit-box-orient: vertical;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-height: 1.45;
  overflow: hidden;
  word-break: break-all;
}
.col-filter { align-items: center; display: inline-flex; gap: 4px; }
.filter-btn {
  align-items: center;
  background: transparent;
  border: 0;
  color: #333946;
  cursor: pointer;
  display: inline-flex;
  height: 18px;
  padding: 0;
  width: 18px;
}
.filter-btn svg { display: block; height: 16px; width: 16px; }
.filter-btn.on { color: #2563eb; }
:global(.col-filter-pop) { min-width: 88px !important; padding: 4px !important; }
:global(.col-filter-pop .filter-menu) { display: flex; flex-direction: column; }
:global(.col-filter-pop .filter-menu button) {
  background: #fff;
  border: 0;
  color: #333946;
  cursor: pointer;
  font-size: 13px;
  height: 28px;
  padding: 0 8px;
  text-align: left;
}
:global(.col-filter-pop .filter-menu button.on) { color: #2563eb; font-weight: 600; }
.batch :deep(.el-table__row) { cursor: pointer; }
.table-pager { display: flex; justify-content: flex-end; margin-top: 14px; }
.detail-dialog :deep(.el-dialog__header) { padding-right: 48px; }
.detail-title { color: #333946; display: block; font-size: 16px; font-weight: 600; line-height: 1.5; word-break: break-all; }
.detail-meta { color: #8b909b; font-size: 13px; line-height: 1.5; margin: 0 0 10px; }
.detail-snippet { color: #333946; font-size: 13px; line-height: 1.6; margin: 0; white-space: pre-wrap; word-break: break-all; }
:global(.shot-dialog .el-dialog__body) { max-height: calc(100vh - 220px); overflow: auto; }
.shot { display: block; height: auto; width: 100%; }
</style>

<style>
.client-download-dialog { border-radius: 0; max-width: calc(100vw - 32px); }
.client-download-dialog .el-dialog__header { border-bottom: 1px solid #dfe5ef; margin-right: 0; padding: 18px 24px; }
.client-download-dialog .el-dialog__title { color: #333946; font-size: 16px; font-weight: 600; }
.client-download-dialog .el-dialog__headerbtn { height: 52px; width: 52px; }
.client-download-dialog .el-dialog__body { color: #333946; font-size: 13px; padding: 18px 24px 22px; }
.client-download-tip { color: #667085; font-size: 13px; line-height: 1.7; margin: 0 0 14px; }
.client-option-list { display: flex; flex-direction: column; gap: 12px; list-style: none; margin: 0; padding: 0; }
.client-option {
  align-items: center;
  background: #fff;
  border: 1px solid #dfe5ef;
  cursor: pointer;
  display: flex;
  gap: 14px;
  padding: 14px 16px;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.client-option:hover { background: #eef0f8; border-color: #c9cbe3; }
.client-option-icon {
  align-items: center;
  background: #fff;
  border: 1px solid #e4e9f2;
  color: #667085;
  display: inline-flex;
  flex-shrink: 0;
  height: 38px;
  justify-content: center;
  width: 38px;
}
.client-option:hover .client-option-icon { border-color: #c9cbe3; color: var(--app-primary-color); }
.client-option-icon svg { height: 20px; width: 20px; }
.client-option-text { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.client-option-title { align-items: center; color: #333946; display: flex; font-size: 14px; font-weight: 600; gap: 8px; }
.client-option-badge { background: #eff4fe; border: 1px solid #c3d5fa; color: var(--app-primary-color); font-size: 11px; font-weight: 400; line-height: 18px; padding: 0 6px; }
.client-option-sub { color: #667085; font-size: 12px; }
.client-option-action {
  align-items: center;
  border: 1px solid #dfe5ef;
  color: #333946;
  display: inline-flex;
  flex-shrink: 0;
  font-size: 13px;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.client-option:hover .client-option-action { background: var(--app-primary-color); border-color: var(--app-primary-color); color: #fff; }
.client-option-action-icon { height: 14px; width: 14px; }
</style>
