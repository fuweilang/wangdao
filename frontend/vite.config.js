import os from "node:os";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

function lanAddresses() {
  const addresses = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family !== "IPv4" && item.family !== 4) continue;
      if (item.internal) continue;
      const [a, b] = item.address.split(".").map(Number);
      const privateLan = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
      if (privateLan) addresses.push(item.address);
    }
  }
  return [...new Set(addresses)];
}

function printDevUrls() {
  return {
    name: "print-dev-urls",
    configureServer(server) {
      server.printUrls = () => {
        const address = server.httpServer?.address();
        const port = address && typeof address === "object" ? address.port : server.config.server.port;
        const info = server.config.logger.info.bind(server.config.logger);
        for (const ip of lanAddresses()) info(`  ➜  http://${ip}:${port}/`);
        info(`  ➜  http://127.0.0.1:${port}/`);
      };
    },
  };
}

export default defineConfig({
  plugins: [vue(), printDevUrls()],
  server: {
    host: true,
    port: 5180,
    allowedHosts: true,
    proxy: {
      "/api": "http://127.0.0.1:3100",
      "/shots": "http://127.0.0.1:3100",
    },
  },
});
