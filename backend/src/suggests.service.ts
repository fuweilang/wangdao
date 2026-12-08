import { BadRequestException, Injectable } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "./prisma.service";
import { SHOT_DIR } from "./paths";
import { assertEnterpriseAccess, AuthUser, enterpriseFilter } from "./scope";
import { SettingsService } from "./settings.service";

const PLATFORMS = new Set(["baidu", "baidumobile", "xiaohongshu", "douyin", "toutiao", "zhihu"]);
const SHOT_PLATFORMS = new Set([...PLATFORMS, "weixin"]);
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};
const GAP_MS = 1100;
const RETRY_MS = 3000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sourceTime(value: unknown) {
  const text = String(value || "").trim();
  const matched = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/);
  return matched ? `${matched[1]} ${matched[2]}` : text;
}

@Injectable()
export class SuggestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  list(user: AuthUser, enterpriseId?: string, full = false) {
    return this.prisma.suggestTerm.findMany({
      where: {
        ...enterpriseFilter(user),
        ...(enterpriseId ? { enterpriseId } : {}),
      },
      include: { enterprise: { select: { brandName: true } } },
      orderBy: { fetchedAt: "desc" },
      ...(full ? {} : { take: 500 }),
    });
  }

  async fetch(user: AuthUser, enterpriseId: string, word: string, platforms: string[]) {
    if (!assertEnterpriseAccess(user, enterpriseId)) throw new BadRequestException("不能操作这家企业");
    const seed = word.trim();
    if (!seed) throw new BadRequestException("请填写搜索词");
    const selected = platforms.filter((item) => PLATFORMS.has(item));
    if (selected.length === 0) throw new BadRequestException("请至少选一个平台");
    const setting = await this.settings.get();
    if (!setting.suggestApiKey.trim()) throw new BadRequestException("请先在配置页填写 5118 API Key");

    const results = [];
    for (let index = 0; index < selected.length; index += 1) {
      if (index > 0) await sleep(GAP_MS);
      let item = await this.pullPlatform(setting.suggestApiUrl, setting.suggestApiKey.trim(), enterpriseId, seed, selected[index]);
      if (item.errmsg.includes("超限")) {
        await sleep(RETRY_MS);
        item = await this.pullPlatform(setting.suggestApiUrl, setting.suggestApiKey.trim(), enterpriseId, seed, selected[index]);
      }
      results.push(item);
    }
    return { results };
  }

  private async pullPlatform(url: string, apiKey: string, enterpriseId: string, seed: string, platform: string) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      },
      body: new URLSearchParams({ word: seed, platform }),
    });
    const payload = (await response.json()) as { errcode?: string; errmsg?: string; data?: Array<{ promote_word?: string; add_time?: string }> };
    const list = Array.isArray(payload.data) ? payload.data : [];
    let added = 0;
    let existing = 0;
    if (String(payload.errcode) === "0") {
      const now = new Date();
      for (const item of list) {
        const text = String(item.promote_word || "").trim();
        if (!text) continue;
        const sourceAt = sourceTime(item.add_time);
        const created = await this.accumulate(enterpriseId, seed, platform, text, "5118", { sourceAt }, now);
        if (created) added += 1;
        else existing += 1;
      }
    }
    return { platform, errcode: String(payload.errcode ?? ""), errmsg: payload.errmsg || "", count: list.length, added, existing };
  }

  async recognize(user: AuthUser, enterpriseId: string, word: string, platform: string, file?: Express.Multer.File) {
    const seed = this.shotContext(user, enterpriseId, word, platform);
    if (!file) throw new BadRequestException("请上传截图");
    const ext = IMAGE_EXT[file.mimetype];
    if (!ext) throw new BadRequestException("请上传图片");
    const setting = await this.settings.get();
    if (!setting.aiBaseUrl.trim() || !setting.aiApiKey.trim() || !setting.aiModel.trim()) {
      throw new BadRequestException("请先在配置页填写 AI 接口、Key 和模型名");
    }
    await mkdir(SHOT_DIR, { recursive: true });
    const shotFile = `${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`;
    await writeFile(join(SHOT_DIR, shotFile), file.buffer);
    const response = await fetch(setting.aiBaseUrl.replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${setting.aiApiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: setting.aiModel.trim(),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "这是一张手机搜索下拉截图。只提取搜索框下方的下拉建议词，不要历史记录标题、按钮、广告和状态栏。只输出 JSON：{\"words\":[\"词1\",\"词2\"] }。没有下拉词就返回 {\"words\":[]}。",
              },
              { type: "image_url", image_url: { url: `data:${file.mimetype};base64,${file.buffer.toString("base64")}`, detail: "high" } },
            ],
          },
        ],
      }),
    });
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    const content = payload.choices?.[0]?.message?.content || "";
    const matched = content.match(/\{[\s\S]*\}/);
    if (!response.ok || !matched) throw new BadRequestException(payload.error?.message || "没有识别到下拉词");
    let parsed: { words?: unknown };
    try {
      parsed = JSON.parse(matched[0]) as { words?: unknown };
    } catch {
      throw new BadRequestException("没有识别到下拉词");
    }
    const words = [...new Set((Array.isArray(parsed.words) ? parsed.words : []).map((item) => String(item || "").trim()).filter(Boolean))];
    return { shotFile, words, seed };
  }

  async saveShot(user: AuthUser, enterpriseId: string, word: string, platform: string, shotFile: string, words: string[]) {
    const seed = this.shotContext(user, enterpriseId, word, platform);
    if (!/^[\w.\-]+$/.test(shotFile)) throw new BadRequestException("截图无效");
    const list = [...new Set(words.map((item) => String(item || "").trim()).filter(Boolean))];
    if (!list.length) throw new BadRequestException("请至少保留一个下拉词");
    const now = new Date();
    let added = 0;
    let existing = 0;
    for (const text of list) {
      const created = await this.accumulate(enterpriseId, seed, platform, text, "截图", { shotFile }, now);
      if (created) added += 1;
      else existing += 1;
    }
    return { added, existing };
  }

  async updateWord(user: AuthUser, id: string, word: string) {
    const current = await this.prisma.suggestTerm.findUnique({ where: { id } });
    if (!current || !assertEnterpriseAccess(user, current.enterpriseId)) throw new BadRequestException("找不到这条下拉词");
    const next = word.trim();
    if (!next) throw new BadRequestException("请填写下拉词");
    if (next !== current.word) {
      const duplicated = await this.prisma.suggestTerm.findFirst({
        where: { enterpriseId: current.enterpriseId, seed: current.seed, platform: current.platform, word: next, NOT: { id: current.id } },
        select: { id: true },
      });
      if (duplicated) throw new BadRequestException("这个词已经有了");
      await this.prisma.suggestTerm.update({ where: { id }, data: { word: next } });
    }
    return this.prisma.suggestTerm.findUnique({
      where: { id },
      include: { enterprise: { select: { brandName: true } } },
    });
  }

  async remove(user: AuthUser, id: string) {
    const current = await this.prisma.suggestTerm.findUnique({ where: { id }, select: { id: true, enterpriseId: true } });
    if (!current || !assertEnterpriseAccess(user, current.enterpriseId)) throw new BadRequestException("找不到这条下拉词");
    await this.prisma.suggestTerm.delete({ where: { id } });
    return { ok: true };
  }

  private tags(value: string) {
    return [...new Set(String(value || "").split(",").map((item) => item.trim()).filter(Boolean))];
  }

  private joinTag(current: string, next: string) {
    const list = this.tags(current);
    if (next && !list.includes(next)) list.push(next);
    return list.join(",");
  }

  private async accumulate(
    enterpriseId: string,
    seed: string,
    platform: string,
    word: string,
    source: string,
    extra: { sourceAt?: string; shotFile?: string },
    now: Date,
  ) {
    const current = await this.prisma.suggestTerm.findFirst({ where: { enterpriseId, seed, platform, word } });
    if (current) {
      await this.prisma.suggestTerm.update({
        where: { id: current.id },
        data: {
          hitCount: { increment: 1 },
          fetchedAt: now,
          source: this.joinTag(current.source, source),
          ...(extra.sourceAt ? { sourceAt: extra.sourceAt } : {}),
          ...(extra.shotFile ? { shotFile: extra.shotFile } : {}),
        },
      });
      return false;
    }
    await this.prisma.suggestTerm.create({
      data: {
        enterpriseId,
        seed,
        platform,
        word,
        source,
        hitCount: 1,
        firstSeenAt: now,
        fetchedAt: now,
        sourceAt: extra.sourceAt || "",
        shotFile: extra.shotFile || "",
      },
    });
    return true;
  }

  private shotContext(user: AuthUser, enterpriseId: string, word: string, platform: string) {
    if (!assertEnterpriseAccess(user, enterpriseId)) throw new BadRequestException("不能操作这家企业");
    const seed = word.trim();
    if (!seed) throw new BadRequestException("请填写种子词");
    if (!SHOT_PLATFORMS.has(platform)) throw new BadRequestException("请选择平台");
    return seed;
  }
}
