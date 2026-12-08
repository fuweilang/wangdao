import axios from "axios";
import { ElMessage } from "element-plus";

export const http = axios.create({ baseURL: "/api" });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem("wangdao-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.message;
    const text = Array.isArray(message) ? message.join("；") : message || "请求失败";
    if (error.response?.status !== 401) ElMessage.error(text);
    if (error.response?.status === 401 && !location.pathname.startsWith("/login")) {
      localStorage.removeItem("wangdao-token");
      location.href = "/login";
    }
    return Promise.reject(error);
  },
);
