<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { ArrowRight, Lock, UserRound } from "lucide-vue-next";
import { http } from "../api";

const router = useRouter();
const form = ref({ username: "wangdao", password: "123456" });
const loading = ref(false);
const error = ref("");

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    const { data } = await http.post("/auth/login", form.value);
    localStorage.setItem("wangdao-token", data.token);
    localStorage.setItem("wangdao-user", JSON.stringify(data.user));
    await router.push("/enterprises");
  } catch (err) {
    error.value = err.response?.data?.message || "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <section class="login-page">
    <div class="login-shell">
      <form class="login-card" @submit.prevent="submit">
        <div class="login-card-head">
          <div class="login-mark">网</div>
          <h2>网道</h2>
          <p>使用账号和密码进入系统</p>
        </div>

        <label class="field">
          <span>账号</span>
          <el-input v-model="form.username" placeholder="请输入账号" autocomplete="username">
            <template #prefix><UserRound class="field-icon" /></template>
          </el-input>
        </label>

        <label class="field">
          <span>密码</span>
          <el-input v-model="form.password" type="password" show-password placeholder="请输入密码" autocomplete="current-password" @keyup.enter="submit">
            <template #prefix><Lock class="field-icon" /></template>
          </el-input>
        </label>

        <p v-if="error" class="error">{{ error }}</p>

        <el-button class="submit-button" type="primary" native-type="submit" :loading="loading">
          登录
          <ArrowRight class="button-icon" />
        </el-button>
      </form>
    </div>
  </section>
</template>

<style scoped>
.login-page { align-items: center; background: #f5f7fb; display: flex; justify-content: center; min-height: 100vh; padding: 16px; }
.login-shell { width: min(440px, 100%); }
.login-card { background: #fff; border: 1px solid #e7eaf0; box-shadow: 0 24px 60px rgba(16, 24, 40, 0.08); display: flex; flex-direction: column; gap: 16px; padding: 28px; width: 100%; }
.login-card-head { align-items: center; display: flex; flex-direction: column; gap: 8px; padding-bottom: 4px; text-align: center; }
.login-mark { align-items: center; background: #2563eb; color: #fff; display: flex; font-size: 32px; font-weight: 800; height: 72px; justify-content: center; width: 72px; }
.login-card-head h2 { color: #333946; font-size: 22px; font-weight: 600; margin: 0; }
.login-card-head p { color: #666; font-size: 13px; margin: 0; }
.field { display: grid; gap: 8px; }
.field > span { color: #666; font-size: 13px; font-weight: 500; }
.field-icon { color: #7c8cb5; height: 16px; width: 16px; }
.error { color: #f04438; font-size: 12px; margin: 0; }
.submit-button { width: 100%; }
.button-icon { height: 16px; margin-left: 8px; width: 16px; }
:deep(.el-input__wrapper) { background: #f8fafc; border: 1px solid #e7eaf0; box-shadow: none; height: 44px; }
:deep(.el-input__wrapper.is-focus) { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1); }
:deep(.el-input__inner) { color: #667085; }
:deep(.submit-button.el-button--primary) { background: #2563eb; border-color: #2563eb; border-radius: 10px !important; height: 44px; }
</style>
