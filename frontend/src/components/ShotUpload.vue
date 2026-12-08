<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { http } from "../api";
import PlatformMark from "./PlatformMark.vue";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  enterprises: { type: Array, default: () => [] },
  platforms: { type: Array, default: () => [] },
  platformName: { type: Object, default: () => ({}) },
  initial: { type: Object, default: () => ({ brandName: "", word: "", platform: "" }) },
  recognizeUrl: { type: String, required: true },
  saveUrl: { type: String, required: true },
  linesPlaceholder: { type: String, default: "一行一个" },
  seedPlaceholder: { type: String, default: "" },
  emptyText: { type: String, default: "没有识别到词，可以手工补上" },
  saveNeedsPlatform: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "saved"]);

const form = reactive({ brandName: "", word: "", platform: "" });
const shotInput = ref(null);
const dragOver = ref(false);
const localUrl = ref("");
const recognizing = ref(false);
const saving = ref(false);
const file = ref(null);
const fileName = ref("");
const words = ref("");
const brands = computed(() => [...new Set(props.enterprises.map((item) => item.brandName).filter(Boolean))]);

function clearLocal() {
  if (localUrl.value) URL.revokeObjectURL(localUrl.value);
  localUrl.value = "";
}

function reset(next) {
  form.brandName = next?.brandName || "";
  form.word = next?.word || "";
  form.platform = next?.platform || "";
  file.value = null;
  fileName.value = "";
  words.value = "";
  dragOver.value = false;
  clearLocal();
}

function asImageFile(item) {
  if (!item) return null;
  if (String(item.type || "").startsWith("image/")) return item;
  const matched = String(item.name || "").toLowerCase().match(/\.(jpe?g|png|webp|gif)$/);
  if (!matched) return null;
  const mime = matched[1] === "png" ? "image/png" : matched[1] === "webp" ? "image/webp" : matched[1] === "gif" ? "image/gif" : "image/jpeg";
  return new File([item], item.name || `shot${matched[0]}`, { type: mime });
}

function setFile(item) {
  const image = asImageFile(item);
  if (!image) {
    ElMessage.warning("请使用图片");
    return;
  }
  clearLocal();
  file.value = image;
  localUrl.value = URL.createObjectURL(image);
  fileName.value = "";
  words.value = "";
}

function pick() {
  shotInput.value?.click();
}

function onInput(event) {
  const next = event.target.files?.[0];
  if (next) setFile(next);
  event.target.value = "";
}

function onDrop(event) {
  dragOver.value = false;
  const next = [...(event.dataTransfer?.files || [])].map(asImageFile).find(Boolean);
  if (!next) {
    ElMessage.warning("请拖入图片");
    return;
  }
  setFile(next);
}

function onDragLeave(event) {
  if (event.currentTarget.contains(event.relatedTarget)) return;
  dragOver.value = false;
}

function imageFromClipboard(data) {
  if (!data) return null;
  for (const item of data.items || []) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const image = item.getAsFile();
      if (image) return image;
    }
  }
  return [...(data.files || [])].find((item) => item.type.startsWith("image/")) || null;
}

function onPaste(event) {
  if (!props.modelValue) return;
  if (event.target instanceof HTMLElement && event.target.closest("textarea")) return;
  const image = imageFromClipboard(event.clipboardData);
  if (!image) return;
  event.preventDefault();
  setFile(image);
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      reset(props.initial);
      window.addEventListener("paste", onPaste);
    } else {
      window.removeEventListener("paste", onPaste);
    }
  },
);

async function recognize() {
  const enterprise = props.enterprises.find((item) => item.brandName === form.brandName);
  if (!enterprise || !form.platform || !form.word.trim() || !file.value) return;
  const body = new FormData();
  body.append("enterpriseId", enterprise.id);
  body.append("word", form.word.trim());
  body.append("platform", form.platform);
  body.append("file", file.value);
  recognizing.value = true;
  try {
    const { data } = await http.post(props.recognizeUrl, body);
    fileName.value = data.shotFile || "";
    words.value = (data.words || []).join("\n");
    if (!words.value) ElMessage.warning(props.emptyText);
  } finally {
    recognizing.value = false;
  }
}

async function save() {
  const enterprise = props.enterprises.find((item) => item.brandName === form.brandName);
  const list = [...new Set(words.value.split(/\n+/).map((item) => item.trim()).filter(Boolean))];
  if (!enterprise || !fileName.value || !list.length) return;
  if (props.saveNeedsPlatform && !form.platform) return;
  saving.value = true;
  try {
    const { data } = await http.post(props.saveUrl, {
      enterpriseId: enterprise.id,
      word: form.word.trim(),
      platform: form.platform,
      shotFile: fileName.value,
      words: list,
    });
    ElMessage.success(`新增 ${data.added || 0}，已有 ${data.existing || 0}`);
    emit("update:modelValue", false);
    emit("saved");
  } finally {
    saving.value = false;
  }
}

function setOpen(open) {
  emit("update:modelValue", open);
}

onBeforeUnmount(() => {
  window.removeEventListener("paste", onPaste);
  clearLocal();
});
</script>

<template>
  <el-dialog :model-value="modelValue" title="上传截图" width="760px" :close-on-click-modal="false" @update:model-value="setOpen">
    <el-form inline>
      <el-form-item label="品牌">
        <el-select v-model="form.brandName" clearable placeholder="选择品牌" style="width: 140px">
          <el-option v-for="name in brands" :key="name" :label="name" :value="name" />
        </el-select>
      </el-form-item>
      <el-form-item label="种子词">
        <el-input v-model="form.word" :placeholder="seedPlaceholder" style="width: 180px" />
      </el-form-item>
      <el-form-item label="平台">
        <el-select v-model="form.platform" class="platform-select" clearable placeholder="选择平台" style="width: 168px">
          <template #label="{ value }">
            <PlatformMark :id="value" :label="platformName[value] || value" />
          </template>
          <el-option v-for="item in platforms" :key="item.id" :label="item.label" :value="item.id">
            <PlatformMark :id="item.id" :label="item.label" />
          </el-option>
        </el-select>
      </el-form-item>
    </el-form>
    <div class="shot-panel" :class="{ split: fileName }">
      <div
        class="shot-drop"
        :class="{ 'is-over': dragOver, 'has-image': localUrl }"
        @click="pick"
        @dragover.prevent="dragOver = true"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <input ref="shotInput" class="shot-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" @click.stop @change="onInput" />
        <img v-if="localUrl" :src="localUrl" alt="截图" />
        <template v-else>
          <svg class="shot-drop-icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" fill="none" stroke="currentColor" stroke-width="1.6" />
            <circle cx="8.5" cy="9" r="1.4" fill="currentColor" />
            <path d="M4 17l4.5-4.5 2.5 2.5 2.5-3 6.5 5" fill="none" stroke="currentColor" stroke-width="1.6" />
          </svg>
          <div class="shot-drop-title">点击、拖入或粘贴图片</div>
          <div class="shot-drop-hint">JPG、PNG、WebP、GIF，一次一张</div>
        </template>
      </div>
      <el-input v-if="fileName" v-model="words" type="textarea" :rows="14" :placeholder="linesPlaceholder" />
    </div>
    <p v-if="localUrl" class="shot-drop-note">{{ fileName ? "再点击、拖入或粘贴，会换掉这张图，已识别的词会清空" : "再点击、拖入或粘贴，会换掉这张图" }}</p>
    <template #footer>
      <el-button v-if="fileName" native-type="button" :loading="recognizing" :disabled="!form.brandName || !form.platform || !form.word.trim() || !file" @click="recognize">重新识别</el-button>
      <el-button v-else type="primary" native-type="button" :loading="recognizing" :disabled="!form.brandName || !form.platform || !form.word.trim() || !file" @click="recognize">识别</el-button>
      <el-button v-if="fileName" type="primary" native-type="button" :loading="saving" :disabled="(saveNeedsPlatform && !form.platform) || !words.trim()" @click="save">确认入库</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.platform-select :deep(.el-select__selected-item) {
  display: flex;
  align-items: center;
}

.shot-panel.split {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 12px;
}

.shot-drop {
  min-height: 168px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 16px;
  border: 1px dashed #d5dbe3;
  background: #fafbfd;
  cursor: pointer;
  text-align: center;
}

.shot-drop.is-over {
  border-color: #2563eb;
  background: #eff4fe;
}

.shot-drop.has-image {
  min-height: 0;
  padding: 8px;
}

.shot-drop img {
  display: block;
  width: 100%;
  max-height: 320px;
  object-fit: contain;
  background: #f5f7fb;
}

.shot-input { display: none; }

.shot-drop-icon {
  width: 28px;
  height: 28px;
  color: #2563eb;
}

.shot-drop-title { color: #333946; font-size: 13px; }

.shot-drop-hint,
.shot-drop-note {
  margin: 0;
  color: #8b909b;
  font-size: 12px;
}

.shot-drop-note { margin-top: 8px; }
</style>
