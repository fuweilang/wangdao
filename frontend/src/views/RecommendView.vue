<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { http } from "../api";
import { downloadWorkbook } from "../workbook";
import PlatformMark from "../components/PlatformMark.vue";
import ShotUpload from "../components/ShotUpload.vue";

const platforms = [
  { id: "baidu", label: "百度 PC" },
  { id: "baidumobile", label: "百度移动" },
  { id: "xiaohongshu", label: "小红书" },
  { id: "douyin", label: "抖音" },
  { id: "toutiao", label: "今日头条" },
  { id: "zhihu", label: "知乎" },
  { id: "weixin", label: "微信" },
];
const platformName = Object.fromEntries(platforms.map((item) => [item.id, item.label]));
const enterprises = ref([]);
const rows = ref([]);
const page = ref(1);
const pageSize = ref(20);
const exporting = ref(false);
const shotOpen = ref(false);
const shotInitial = reactive({ brandName: "", word: "", platform: "xiaohongshu" });
const shotPreview = ref("");
const shotPreviewName = ref("截图.png");
const shotPreviewOpen = ref(false);
const editOpen = ref(false);
const editSaving = ref(false);
const editId = ref("");
const editWord = ref("");
const filters = reactive({ brandName: "", platform: "", seed: "", word: "" });
const applied = reactive({ brandName: "", platform: "", seed: "", word: "" });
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

function applyFilters() {
  window.clearTimeout(searchTimer);
  searchTimer = 0;
  applied.brandName = filters.brandName;
  applied.platform = filters.platform;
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
  filters.seed = "";
  filters.word = "";
  applyFilters();
}

function filterRows(list) {
  const seed = applied.seed.trim().toLowerCase();
  const word = applied.word.trim().toLowerCase();
  return list
    .filter((row) => {
      if (applied.brandName && rowBrand(row) !== applied.brandName) return false;
      if (applied.platform && row.platform !== applied.platform) return false;
      if (seed && !String(row.seed || "").toLowerCase().includes(seed)) return false;
      if (word && !String(row.word || "").toLowerCase().includes(word)) return false;
      return true;
    })
    .sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt));
}

const filteredRows = computed(() => filterRows(rows.value));

const pageRows = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredRows.value.slice(start, start + pageSize.value);
});

const emptyText = computed(() => (rows.value.length ? "当前筛选下没有推荐词" : "还没有推荐词"));

watch(() => filters.brandName, applyFilters);
watch(() => filters.platform, applyFilters);
watch(() => filters.seed, (value) => (value ? scheduleSearch() : applyFilters()));
watch(() => filters.word, (value) => (value ? scheduleSearch() : applyFilters()));

async function exportTable() {
  try {
    await ElMessageBox.confirm("确认导出当前推荐词？", "导出");
  } catch {
    return;
  }
  exporting.value = true;
  try {
    const { data } = await http.get("/recommends", { params: { full: "1" } });
    const list = filterRows(data);
    if (!list.length) {
      ElMessage.warning("没有可导出的数据");
      return;
    }
    const header = ["品牌", "种子词", "平台", "推荐词", "出现次数", "第一次抓到", "最近一次抓到"];
    const body = list.map((row) => [
      rowBrand(row),
      row.seed,
      platformName[row.platform] || row.platform,
      row.word,
      row.hitCount,
      formatTime(row.firstSeenAt),
      formatTime(row.fetchedAt),
    ]);
    await downloadWorkbook([header, ...body], "推荐词.xlsx", {
      sheetName: "推荐词",
      textColumns: [5, 6],
    });
  } finally {
    exporting.value = false;
  }
}

async function load() {
  const [enterpriseRes, recommendRes] = await Promise.all([http.get("/enterprises"), http.get("/recommends")]);
  enterprises.value = enterpriseRes.data;
  rows.value = recommendRes.data;
  page.value = 1;
}

function openShot() {
  shotInitial.brandName = "";
  shotInitial.word = "";
  shotInitial.platform = "xiaohongshu";
  shotOpen.value = true;
}

async function reloadAfterShot() {
  const { data: list } = await http.get("/recommends");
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
    const { data } = await http.put(`/recommends/${current.id}`, { word });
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
    await ElMessageBox.confirm(`删除「${row.word}」？`, "删除推荐词");
  } catch {
    return;
  }
  await http.delete(`/recommends/${row.id}`);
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
    <div class="page-bar">
      <h2>推荐词</h2>
      <div class="page-actions">
        <el-button native-type="button" :loading="exporting" @click="exportTable">导出</el-button>
        <el-button type="primary" native-type="button" @click="openShot">上传截图</el-button>
      </div>
    </div>
    <p class="hint">上传搜索结果截图，只识别推荐词。小红书认「大家都在搜」。和下拉词分开存。</p>
    <el-form class="table-filters" inline @submit.prevent="applyFilters">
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
        <el-input v-model="filters.seed" clearable placeholder="筛选种子词" style="width: 160px" @keyup.enter="applyFilters" />
      </el-form-item>
      <el-form-item>
        <el-input v-model="filters.word" clearable placeholder="筛选推荐词" style="width: 180px" @keyup.enter="applyFilters" />
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="button" @click="applyFilters">搜索</el-button>
        <el-button native-type="button" @click="resetFilters">重置</el-button>
      </el-form-item>
    </el-form>
    <el-table :data="pageRows" border :empty-text="emptyText">
      <el-table-column label="品牌" width="120">
        <template #default="{ row }">{{ rowBrand(row) }}</template>
      </el-table-column>
      <el-table-column prop="seed" label="种子词" width="140" />
      <el-table-column label="平台" width="140">
        <template #default="{ row }">
          <PlatformMark :id="row.platform" :label="platformName[row.platform] || row.platform" />
        </template>
      </el-table-column>
      <el-table-column prop="word" label="推荐词" min-width="220" />
      <el-table-column prop="hitCount" label="出现次数" width="90" align="center" />
      <el-table-column label="第一次抓到" min-width="168">
        <template #default="{ row }">{{ formatTime(row.firstSeenAt) }}</template>
      </el-table-column>
      <el-table-column label="最近一次抓到" min-width="168">
        <template #default="{ row }">{{ formatTime(row.fetchedAt) }}</template>
      </el-table-column>
      <el-table-column label="截图" width="72" align="center">
        <template #default="{ row }">
          <el-button v-if="row.shotFile" link type="primary" @click="openShotPreview(row)">查看</el-button>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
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
      recognize-url="/recommends/recognize"
      save-url="/recommends"
      lines-placeholder="一行一个推荐词"
      seed-placeholder="例如 薄盐酱油"
      empty-text="没有识别到推荐词，可以手工补上"
      save-needs-platform
      @saved="reloadAfterShot"
    />
    <el-dialog v-model="editOpen" title="编辑推荐词" width="420px" :close-on-click-modal="false">
      <el-form @submit.prevent="saveEdit">
        <el-form-item label="推荐词">
          <el-input v-model="editWord" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button native-type="button" @click="editOpen = false">取消</el-button>
        <el-button type="primary" native-type="button" :loading="editSaving" :disabled="!editWord.trim()" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="shotPreviewOpen" class="shot-dialog" title="截图" width="720px" align-center>
      <img v-if="shotPreview" :src="shotPreview" alt="截图" class="shot-preview" />
      <template #footer>
        <el-button type="primary" @click="downloadShotPreview">下载</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page-actions {
  display: flex;
  gap: 8px;
}

.table-filters :deep(.el-form-item) {
  margin-bottom: 12px;
  margin-right: 8px;
}

.table-filters :deep(.el-button),
:deep(.el-dialog .el-button) {
  height: 32px;
  padding: 0 16px;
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
