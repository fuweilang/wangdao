<script setup>
import { onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { http } from "../api";

const saving = ref(false);
const setting = reactive({ suggestApiUrl: "", suggestApiKey: "", aiBaseUrl: "", aiApiKey: "", aiModel: "" });

async function load() {
  const { data } = await http.get("/settings");
  Object.assign(setting, data);
}

async function save() {
  saving.value = true;
  try {
    const { data } = await http.put("/settings", setting);
    Object.assign(setting, data);
    ElMessage.success("已保存");
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-bar">
      <h2>配置</h2>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </div>

    <h2 class="section-title">5118 下拉词</h2>
    <p class="hint">只给「下拉词」抓词用。不填就抓不了词。</p>
    <section class="panel">
      <el-form label-width="120px">
        <el-form-item label="下拉词接口">
          <el-input v-model="setting.suggestApiUrl" disabled />
        </el-form-item>
        <el-form-item label="5118 Key">
          <el-input v-model="setting.suggestApiKey" type="password" show-password placeholder="网道自己充值，或代购后填在这里" />
        </el-form-item>
      </el-form>
    </section>

    <h2 class="section-title">AI 评价</h2>
    <p class="hint">只给「百度结果」里的评价用。不填不影响下拉词和截图，那一列保持未评价。</p>
    <section class="panel">
      <el-form label-width="120px">
        <el-form-item label="AI 接口">
          <el-input v-model="setting.aiBaseUrl" placeholder="OpenAI 兼容地址，例如 https://api.openai.com/v1" />
        </el-form-item>
        <el-form-item label="AI Key">
          <el-input v-model="setting.aiApiKey" type="password" show-password />
        </el-form-item>
        <el-form-item label="模型名">
          <el-input v-model="setting.aiModel" placeholder="例如 gpt-4o-mini" />
        </el-form-item>
      </el-form>
    </section>
  </div>
</template>

<style scoped>
.section-title { margin: 4px 0 8px; }
.panel + .section-title { margin-top: 8px; }
</style>
