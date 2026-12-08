<script setup>
defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
});

const marks = {
  baidu: { color: "#2932E1", text: "百" },
  baidumobile: { color: "#0E9FD8", text: "移" },
  "360": { color: "#22AC38", text: "360" },
  xiaohongshu: { color: "#FF2442", text: "红" },
  douyin: { color: "#161823", text: "抖" },
  toutiao: { color: "#F85959", text: "头" },
  zhihu: { color: "#1772F6", text: "知" },
  weixin: { color: "#07C160", text: "微" },
};
</script>

<template>
  <span class="platform-item">
    <span class="platform-mark" :class="{ wide: (marks[id]?.text || '').length > 1 }" :style="{ background: marks[id]?.color || '#667085' }">{{ marks[id]?.text || "·" }}</span>
    <span class="platform-label" :style="{ color: marks[id]?.color || '#333946' }">{{ label }}</span>
  </span>
</template>

<style scoped>
.platform-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  line-height: 1;
}

.platform-mark {
  width: 16px;
  height: 16px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 10px;
  font-weight: 600;
}

.platform-mark.wide {
  width: auto;
  min-width: 16px;
  padding: 0 3px;
  font-size: 8px;
}

.platform-label {
  font-size: 13px;
}
</style>
