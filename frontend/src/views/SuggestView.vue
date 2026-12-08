<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { http } from "../api";
import PlatformMark from "../components/PlatformMark.vue";
import ShotUpload from "../components/ShotUpload.vue";
import { downloadWorkbook } from "../workbook";

const fetchPlatforms = [
  { id: "baidu", label: "百度 PC" },
  { id: "baidumobile", label: "百度移动" },
  { id: "xiaohongshu", label: "小红书" },
  { id: "douyin", label: "抖音" },
  { id: "toutiao", label: "今日头条" },
  { id: "zhihu", label: "知乎" },
];
const platforms = [...fetchPlatforms, { id: "weixin", label: "微信" }];
const platformName = {
  ...Object.fromEntries(platforms.map((item) => [item.id, item.label])),
  "360": "360搜索",
};
const enterprises = ref([]);
const rows = ref([]);
const fetching = ref(false);
const currentPlatform = ref("");
const logs = ref([]);
const page = ref(1);
const pageSize = ref(20);
const exporting = ref(false);
const view = ref("detail");
const form = reactive({ brandName: "", word: "薄盐酱油", platform: "baidu" });
const shotOpen = ref(false);
const shotInitial = reactive({ brandName: "", word: "", platform: "" });
const shotPreview = ref("");
const shotPreviewName = ref("截图.png");
const shotPreviewOpen = ref(false);
const editOpen = ref(false);
const editSaving = ref(false);
const editId = ref("");
const editWord = ref("");
const filters = reactive({ brandName: "", platform: "", source: "", seed: "", word: "" });
const applied = reactive({ brandName: "", platform: "", source: "", seed: "", word: "" });
let searchTimer = 0;
const brands = computed(() => [...new Set(enterprises.value.map((item) => item.brandName).filter(Boolean))]);

function rowBrand(row) {
  return row.enterprise?.brandName || enterprises.value.find((item) => item.id === row.enterpriseId)?.brandName || "";
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function fetchResult(item) {
  if (item.errcode !== "0") return item.errmsg || "没有返回";
  return `新增 ${item.added || 0}，已有 ${item.existing || 0}`;
}

function applyFilters() {
  window.clearTimeout(searchTimer);
  searchTimer = 0;
  applied.brandName = filters.brandName;
  applied.platform = filters.platform;
  applied.source = filters.source;
  applied.seed = filters.seed;
  applied.word = filters.word;
  page.value = 1;
}

function scheduleSearch() {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(applyFilters, 300);
}

function resetFilters() {
  filters.brandName = "";
  filters.platform = "";
  filters.source = "";
  filters.seed = "";
  filters.word = "";
  applyFilters();
}

function sourceList(row) {
  if (Array.isArray(row.sources)) return row.sources;
  return String(row.source || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function matches(row, platform, source) {
  const seed = applied.seed.trim().toLowerCase();
  const word = applied.word.trim().toLowerCase();
  if (applied.brandName && rowBrand(row) !== applied.brandName) return false;
  if (platform && row.platform !== platform) return false;
  if (source && !sourceList(row).includes(source)) return false;
  if (seed && !String(row.seed || "").toLowerCase().includes(seed)) return false;
  if (word && !String(row.word || "").toLowerCase().includes(word)) return false;
  return true;
}

function byFetchedAt(a, b) {
  return new Date(b.fetchedAt).getTime() - new Date(a.fetchedAt).getTime();
}

function detailOf(list) {
  return list.filter((row) => matches(row, applied.platform, applied.source)).sort(byFetchedAt);
}

function groupOf(list) {
  const map = new Map();
  for (const row of list.filter((item) => matches(item, "", ""))) {
    const key = `${row.enterpriseId}\0${row.seed}\0${row.word}`;
    let current = map.get(key);
    if (!current) {
      current = { ...row, platforms: [], sources: [], hitCount: 0 };
      map.set(key, current);
    }
    if (row.platform && !current.platforms.includes(row.platform)) current.platforms.push(row.platform);
    for (const source of String(row.source || "").split(",").filter(Boolean)) {
      if (!current.sources.includes(source)) current.sources.push(source);
    }
    current.hitCount += row.hitCount || 0;
    if (!current.firstSeenAt || new Date(row.firstSeenAt) < new Date(current.firstSeenAt)) current.firstSeenAt = row.firstSeenAt;
    if (!current.fetchedAt || new Date(row.fetchedAt) > new Date(current.fetchedAt)) {
      current.fetchedAt = row.fetchedAt;
      if (row.sourceAt) current.sourceAt = row.sourceAt;
    }
    if (row.shotFile) current.shotFile = row.shotFile;
  }
  return [...map.values()]
    .filter((row) => (!applied.platform || row.platforms.includes(applied.platform)) && (!applied.source || row.sources.includes(applied.source)))
    .sort(byFetchedAt);
}

const detailRows = computed(() => detailOf(rows.value));
const groupedRows = computed(() => groupOf(rows.value));
const filteredRows = computed(() => (view.value === "group" ? groupedRows.value : detailRows.value));
const pageRows = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredRows.value.slice(start, start + pageSize.value);
});
const emptyText = computed(() => (rows.value.length ? "当前筛选下没有下拉词" : "还没有下拉词"));

watch(() => filters.brandName, applyFilters);
watch(() => filters.platform, applyFilters);
watch(() => filters.source, applyFilters);
watch(() => filters.seed, (value) => (value ? scheduleSearch() : applyFilters()));
watch(() => filters.word, (value) => (value ? scheduleSearch() : applyFilters()));

function platformText(row) {
  const ids = row.platforms || String(row.platform || "").split(",").filter(Boolean);
  return ids.map((id) => platformName[id] || id).join("、");
}

async function exportTable() {
  try {
    await ElMessageBox.confirm("确认导出当前下拉词？", "导出");
  } catch {
    return;
  }
  exporting.value = true;
  try {
    const { data } = await http.get("/suggests", { params: { full: "1" } });
    const list = view.value === "group" ? groupOf(data) : detailOf(data);
    if (!list.length) {
      ElMessage.warning("没有可导出的数据");
      return;
    }
    const header = ["品牌", "种子词", "平台", "5118", "截图", "下拉词", "出现次数", "第一次抓到", "最近一次抓到", "5118采集时间"];
    const body = list.map((row) => [
      rowBrand(row),
      row.seed,
      platformText(row),
      sourceList(row).includes("5118") ? "有" : "",
      row.shotFile ? "有" : "",
      row.word,
      row.hitCount,
      formatTime(row.firstSeenAt),
      formatTime(row.fetchedAt),
      row.sourceAt || "",
    ]);
    await downloadWorkbook([header, ...body], view.value === "group" ? "下拉词-归集.xlsx" : "下拉词-明细.xlsx", {
      sheetName: "下拉词",
      textColumns: [7, 8, 9],
    });
  } finally {
    exporting.value = false;
  }
}

async function load() {
  const [enterpriseRes, suggestRes] = await Promise.all([http.get("/enterprises"), http.get("/suggests")]);
  enterprises.value = enterpriseRes.data;
  rows.value = suggestRes.data;
  page.value = 1;
}

async function fetchWords() {
  const enterprise = enterprises.value.find((item) => item.brandName === form.brandName);
  if (!enterprise || !form.platform) return;
  fetching.value = true;
  currentPlatform.value = form.platform;
  logs.value = [];
  try {
    const { data } = await http.post("/suggests/fetch", {
      enterpriseId: enterprise.id,
      word: form.word,
      platforms: [form.platform],
    });
    const item = (data.results || [])[0] || { platform: form.platform, errcode: "", errmsg: "没有返回", inserted: 0 };
    logs.value = [item];
    if (item.errcode === "0") {
      const { data: list } = await http.get("/suggests");
      rows.value = list;
      resetFilters();
    }
  } finally {
    currentPlatform.value = "";
    fetching.value = false;
  }
}

function openShot() {
  shotInitial.brandName = form.brandName;
  shotInitial.word = form.word;
  shotInitial.platform = form.platform || "weixin";
  shotOpen.value = true;
}

async function reloadAfterShot() {
  const { data: list } = await http.get("/suggests");
  rows.value = list;
  resetFilters();
}

function openShotPreview(row) {
  shotPreview.value = `/shots/${row.shotFile}`;
  const ext = String(row.shotFile).match(/\.(png|jpe?g|webp|gif)$/i)?.[0] || ".png";
  const name = String(row.word || "截图").replace(/[\\/:*?"<>|]/g, "");
  shotPreviewName.value = `${name}${ext}`;
  shotPreviewOpen.value = true;
}

async function downloadShotPreview() {
  if (!shotPreview.value) return;
  const response = await fetch(shotPreview.value);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = shotPreviewName.value;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openEdit(row) {
  editId.value = row.id;
  editWord.value = row.word;
  editOpen.value = true;
}

async function saveEdit() {
  const word = editWord.value.trim();
  const current = rows.value.find((item) => item.id === editId.value);
  if (!current || !word) return;
  if (word === current.word) {
    editOpen.value = false;
    return;
  }
  editSaving.value = true;
  try {
    const { data } = await http.put(`/suggests/${current.id}`, { word });
    const index = rows.value.findIndex((item) => item.id === current.id);
    if (index >= 0) rows.value[index] = data;
    editOpen.value = false;
    ElMessage.success("已保存");
  } finally {
    editSaving.value = false;
  }
}

async function removeRow(row) {
  try {
    await ElMessageBox.confirm(`删除「${row.word}」？`, "删除下拉词");
  } catch {
    return;
  }
  await http.delete(`/suggests/${row.id}`);
  rows.value = rows.value.filter((item) => item.id !== row.id);
  const maxPage = Math.max(1, Math.ceil(filteredRows.value.length / pageSize.value));
  if (page.value > maxPage) page.value = maxPage;
  ElMessage.success("已删除");
}

onMounted(load);
onBeforeUnmount(() => {
  window.clearTimeout(searchTimer);
});
</script>

<template>
  <div>
    <el-form class="action-row" inline>
      <el-form-item>
        <span class="row-label">抓取</span>
      </el-form-item>
      <el-form-item label="品牌">
        <el-select v-model="form.brandName" clearable placeholder="选择品牌" style="width: 140px">
          <el-option v-for="name in brands" :key="name" :label="name" :value="name" />
        </el-select>
      </el-form-item>
      <el-form-item label="种子词">
        <el-input v-model="form.word" style="width: 180px" />
      </el-form-item>
      <el-form-item label="平台">
        <el-select v-model="form.platform" class="platform-select" clearable placeholder="选择平台" style="width: 168px">
          <template #label="{ value }">
            <PlatformMark :id="value" :label="platformName[value] || value" />
          </template>
          <el-option v-for="item in fetchPlatforms" :key="item.id" :label="item.label" :value="item.id">
            <PlatformMark :id="item.id" :label="item.label" />
          </el-option>
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="button" :loading="fetching" :disabled="!form.brandName || !form.platform" @click="fetchWords">抓取并入库</el-button>
        <el-button native-type="button" @click="openShot">上传截图</el-button>
      </el-form-item>
    </el-form>
    <p v-if="logs.length || currentPlatform" class="hint">
      <span v-for="item in logs" :key="item.platform">{{ platformName[item.platform] }} {{ fetchResult(item) }}；</span>
      <span v-if="currentPlatform">正在抓取 {{ platformName[currentPlatform] }}…</span>
    </p>

    <div class="row-split"></div>
    <el-form class="table-filters" inline @submit.prevent="applyFilters">
      <el-form-item>
        <span class="row-label">筛选</span>
      </el-form-item>
      <el-form-item>
        <el-select v-model="filters.brandName" clearable placeholder="全部品牌" style="width: 140px">
          <el-option v-for="name in brands" :key="name" :label="name" :value="name" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-select v-model="filters.platform" class="platform-select" clearable placeholder="全部平台" style="width: 168px">
          <template #label="{ value }">
            <PlatformMark :id="value" :label="platformName[value] || value" />
          </template>
          <el-option v-for="item in platforms" :key="item.id" :label="item.label" :value="item.id">
            <PlatformMark :id="item.id" :label="item.label" />
          </el-option>
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-select v-model="filters.source" clearable placeholder="全部来源" style="width: 120px">
          <el-option label="5118" value="5118" />
          <el-option label="截图" value="截图" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-input v-model="filters.seed" clearable placeholder="筛选种子词" style="width: 160px" @keyup.enter="applyFilters" />
      </el-form-item>
      <el-form-item>
        <el-input v-model="filters.word" clearable placeholder="筛选下拉词" style="width: 180px" @keyup.enter="applyFilters" />
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="button" @click="applyFilters">搜索</el-button>
        <el-button native-type="button" @click="resetFilters">重置</el-button>
      </el-form-item>
    </el-form>

    <div class="tab-row">
      <el-tabs v-model="view" class="suggest-tabs" @tab-change="page = 1">
        <el-tab-pane label="明细" name="detail" />
        <el-tab-pane label="归集" name="group" />
      </el-tabs>
      <el-button native-type="button" :loading="exporting" @click="exportTable">导出</el-button>
    </div>
    <el-table :data="pageRows" border :empty-text="emptyText">
      <el-table-column label="品牌" width="120">
        <template #default="{ row }">{{ rowBrand(row) }}</template>
      </el-table-column>
      <el-table-column prop="seed" label="种子词" width="140" />
      <el-table-column label="平台" :min-width="view === 'group' ? 220 : 140">
        <template #default="{ row }">
          <span class="platform-list">
            <PlatformMark v-for="id in (row.platforms || String(row.platform || '').split(',')).filter(Boolean)" :key="id" :id="id" :label="platformName[id] || id" />
          </span>
        </template>
      </el-table-column>
      <el-table-column label="5118" width="72" align="center">
        <template #default="{ row }">{{ sourceList(row).includes("5118") ? "有" : "" }}</template>
      </el-table-column>
      <el-table-column label="截图" width="72" align="center">
        <template #default="{ row }">
          <el-button v-if="row.shotFile" link type="primary" @click="openShotPreview(row)">查看</el-button>
        </template>
      </el-table-column>
      <el-table-column prop="word" label="下拉词" min-width="220" />
      <el-table-column prop="hitCount" label="出现次数" width="90" align="center" />
      <el-table-column label="第一次抓到" min-width="168">
        <template #default="{ row }">{{ formatTime(row.firstSeenAt) }}</template>
      </el-table-column>
      <el-table-column label="最近一次抓到" min-width="168">
        <template #default="{ row }">{{ formatTime(row.fetchedAt) }}</template>
      </el-table-column>
      <el-table-column prop="sourceAt" label="5118采集时间" min-width="168" />
      <el-table-column v-if="view === 'detail'" label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" @click="removeRow(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <div class="table-pager">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="filteredRows.length"
        layout="total, sizes, prev, pager, next"
        @size-change="page = 1"
      />
    </div>

    <ShotUpload
      v-model="shotOpen"
      :enterprises="enterprises"
      :platforms="platforms"
      :platform-name="platformName"
      :initial="shotInitial"
      recognize-url="/suggests/recognize"
      save-url="/suggests/screenshot"
      lines-placeholder="一行一个下拉词"
      empty-text="没有识别到下拉词，可以手工补上"
      @saved="reloadAfterShot"
    />
    <el-dialog v-model="editOpen" title="编辑下拉词" width="420px" :close-on-click-modal="false">
      <el-form @submit.prevent="saveEdit">
        <el-form-item label="下拉词">
          <el-input v-model="editWord" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button native-type="button" @click="editOpen = false">取消</el-button>
        <el-button type="primary" native-type="button" :loading="editSaving" :disabled="!editWord.trim()" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="shotPreviewOpen" title="截图" width="720px" align-center>
      <img v-if="shotPreview" :src="shotPreview" alt="截图" class="shot-preview" />
      <template #footer>
        <el-button type="primary" @click="downloadShotPreview">下载</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.action-row :deep(.el-form-item),
.table-filters :deep(.el-form-item) {
  margin-bottom: 12px;
  margin-right: 8px;
}

.action-row :deep(.el-button),
.table-filters :deep(.el-button),
:deep(.el-dialog .el-button) {
  height: 32px;
  padding: 0 16px;
}

.row-label {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  color: #2563eb;
  background: #eff4fe;
  font-size: 12px;
  font-weight: 600;
}

.row-split {
  height: 1px;
  margin: 0 0 12px;
  background: #edf1f6;
}

.tab-row {
  align-items: flex-start;
  display: flex;
  gap: 12px;
}

.tab-row .suggest-tabs { flex: 1; min-width: 0; }

.tab-row > .el-button { height: 32px; margin-top: 4px; padding: 0 16px; }

.suggest-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.suggest-tabs :deep(.el-tabs__content) {
  display: none;
}

.platform-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.platform-select :deep(.el-select__selected-item) {
  display: flex;
  align-items: center;
}

.table-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

.shot-preview {
  display: block;
  width: 100%;
  max-height: calc(100vh - 220px);
  object-fit: contain;
  background: #f5f7fb;
}
</style>

