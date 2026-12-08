<script setup>
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Building2, ChevronLeft, LogOut, Quote, Search, Settings, TextSearch } from "lucide-vue-next";

const route = useRoute();
const router = useRouter();
const collapsed = ref(false);
const user = JSON.parse(localStorage.getItem("wangdao-user") || "{}");
const username = user.username || "网道";
const nav = [
  { path: "/enterprises", label: "企业管理", icon: Building2 },
  { path: "/serp", label: "百度结果", icon: Search },
  { path: "/suggests", label: "下拉词", icon: TextSearch },
  { path: "/recommends", label: "推荐词", icon: Quote },
  { path: "/settings", label: "配置", icon: Settings },
];
const title = computed(() => route.meta.title || "网道");

function logout() {
  localStorage.removeItem("wangdao-token");
  localStorage.removeItem("wangdao-user");
  router.push("/login");
}
</script>

<template>
  <main class="app-shell" :class="{ 'sidebar-collapsed': collapsed }">
    <aside class="sidebar">
      <div class="brand">{{ collapsed ? "网" : "网道" }}</div>
      <nav class="sidebar-nav">
        <RouterLink v-for="item in nav" :key="item.path" :class="{ active: route.path === item.path }" :to="item.path">
          <component :is="item.icon" class="nav-icon" />
          <span class="nav-label">{{ item.label }}</span>
        </RouterLink>
      </nav>
      <button class="sidebar-collapse" type="button" @click="collapsed = !collapsed">
        <ChevronLeft class="collapse-icon" />
      </button>
    </aside>
    <section class="main-area">
      <header class="navbar">
        <el-breadcrumb separator="/">
          <el-breadcrumb-item>网道</el-breadcrumb-item>
          <el-breadcrumb-item>{{ title }}</el-breadcrumb-item>
        </el-breadcrumb>
        <el-dropdown trigger="click">
          <span class="user-menu">
            <span class="user-avatar">{{ username.slice(0, 1) }}</span>
            <span class="username">{{ username }}</span>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item @click="logout">
                <LogOut class="dropdown-icon" />
                退出系统
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </header>
      <section class="workspace">
        <router-view />
      </section>
    </section>
  </main>
</template>
