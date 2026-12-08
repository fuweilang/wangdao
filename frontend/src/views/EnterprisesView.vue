<script setup>
import { onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { http } from "../api";

const rows = ref([]);
const visible = ref(false);
const saving = ref(false);
const editingId = ref("");
const form = reactive({ name: "", brandName: "", aliases: "" });
const errors = reactive({ name: "", brandName: "", aliases: "" });
const negativeVisible = ref(false);
const negativeSaving = ref(false);
const negativeRow = ref(null);
const negativeText = ref("");

function resetErrors() {
  errors.name = "";
  errors.brandName = "";
  errors.aliases = "";
}

function openCreate() {
  editingId.value = "";
  Object.assign(form, { name: "", brandName: "", aliases: "" });
  resetErrors();
  visible.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  Object.assign(form, {
    name: row.name,
    brandName: row.brandName,
    aliases: row.aliases,
  });
  resetErrors();
  visible.value = true;
}

function openNegative(row) {
  negativeRow.value = row;
  negativeText.value = (row.negativeKeywords || []).join("\n");
  negativeVisible.value = true;
}

function splitAliases(value) {
  return String(value || "")
    .split(/[\n,，、､;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function validate() {
  errors.name = form.name.trim() ? "" : "请填写企业名称";
  errors.brandName = form.brandName.trim() ? "" : "请填写品牌名";
  errors.aliases = splitAliases(form.aliases).length ? "" : "请填写别名";
  return !errors.name && !errors.brandName && !errors.aliases;
}

async function load() {
  const { data } = await http.get("/enterprises");
  rows.value = data;
}

async function save() {
  if (!validate()) return;
  const payload = {
    name: form.name,
    brandName: form.brandName,
    aliases: form.aliases,
  };
  saving.value = true;
  try {
    if (editingId.value) await http.put(`/enterprises/${editingId.value}`, payload);
    else await http.post("/enterprises", payload);
    visible.value = false;
    await load();
  } finally {
    saving.value = false;
  }
}

async function saveNegative() {
  const row = negativeRow.value;
  if (!row) return;
  negativeSaving.value = true;
  try {
    await http.put(`/enterprises/${row.id}`, {
      name: row.name,
      brandName: row.brandName,
      aliases: row.aliases,
      negativeKeywords: negativeText.value.split(/\n+/).map((item) => item.trim()).filter(Boolean),
    });
    negativeVisible.value = false;
    await load();
  } finally {
    negativeSaving.value = false;
  }
}

async function remove(row) {
  await ElMessageBox.confirm(`删除「${row.name}」及其下拉词、百度结果？`, "删除企业");
  await http.delete(`/enterprises/${row.id}`);
  ElMessage.success("已删除");
  await load();
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-bar">
      <h2>企业管理</h2>
      <el-button type="primary" @click="openCreate">新建企业</el-button>
    </div>
    <el-table :data="rows" border>
      <el-table-column prop="name" label="企业" min-width="160" />
      <el-table-column prop="brandName" label="品牌名" min-width="140" />
      <el-table-column prop="aliases" label="别名" min-width="180" />
      <el-table-column label="负面词" min-width="220">
        <template #default="{ row }">{{ (row.negativeKeywords || []).join("、") }}</template>
      </el-table-column>
      <el-table-column label="操作" width="200">
        <template #default="{ row }">
          <el-button link type="primary" @click="openNegative(row)">负面词</el-button>
          <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-button link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="visible" :title="editingId ? '编辑企业' : '新建企业'" width="520px" :close-on-click-modal="false">
      <el-form label-width="88px" @submit.prevent>
        <el-form-item label="企业名称" required :error="errors.name">
          <el-input v-model="form.name" placeholder="海天酱油" @input="errors.name = ''" />
        </el-form-item>
        <el-form-item label="品牌名" required :error="errors.brandName">
          <el-input v-model="form.brandName" placeholder="用来判断搜索结果是否提及" @input="errors.brandName = ''" />
        </el-form-item>
        <el-form-item label="别名" required :error="errors.aliases">
          <el-input v-model="form.aliases" placeholder="逗号或顿号分开，全角半角都可以，如 海天、海天味业" @input="errors.aliases = ''" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">确认</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="negativeVisible" :title="negativeRow ? `${negativeRow.name} · 负面词` : '负面词'" width="520px" :close-on-click-modal="false">
      <el-input v-model="negativeText" type="textarea" :rows="6" placeholder="可不填。一行一个，撞上就标负面" />
      <template #footer>
        <el-button @click="negativeVisible = false">取消</el-button>
        <el-button type="primary" :loading="negativeSaving" @click="saveNegative">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

