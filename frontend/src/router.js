import { createRouter, createWebHistory } from "vue-router";
import LoginView from "./views/LoginView.vue";
import LayoutView from "./views/LayoutView.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", component: LoginView },
    {
      path: "/",
      component: LayoutView,
      children: [
        { path: "", redirect: "/enterprises" },
        { path: "enterprises", component: () => import("./views/EnterprisesView.vue"), meta: { title: "企业管理" } },
        { path: "serp", component: () => import("./views/SerpView.vue"), meta: { title: "百度结果" } },
        { path: "suggests", component: () => import("./views/SuggestView.vue"), meta: { title: "下拉词" } },
        { path: "recommends", component: () => import("./views/RecommendView.vue"), meta: { title: "推荐词" } },
        { path: "settings", component: () => import("./views/SettingsView.vue"), meta: { title: "配置" } },
      ],
    },
  ],
});

router.beforeEach((to) => {
  const token = localStorage.getItem("wangdao-token");
  if (to.path !== "/login" && !token) return "/login";
  if (to.path === "/login" && token) return "/enterprises";
  return true;
});
