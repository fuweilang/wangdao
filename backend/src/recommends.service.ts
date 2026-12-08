import { BadRequestException, Injectable } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "./prisma.service";
import { SHOT_DIR } from "./paths";
import { assertEnterpriseAccess, AuthUser, enterpriseFilter } from "./scope";
import { SettingsService } from "./settings.service";

const PLATFORMS: Record<string, string> = {
  baidu: "百度 PC",
  baidumobile: "百度移动",
  xiaohongshu: "小红书",
  douyin: "抖音",
  toutiao: "今日头条",
  zhihu: "知乎",
  weixin: "微信",
};
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

function promptFor(platform: string) {
  const name = PLATFORMS[platform] || platform;
  const where = platform === "xiaohongshu" ? "只提取标有「大家都在搜」的推荐卡片上的文字。" : "只提取搜索结果页里的推荐词，不要输入时弹出的下拉词。";
  return `这是一张${name}搜索结果截图。${where}不要笔记标题、正文、用户名、点赞数、话题、按钮、状态栏，也不要搜索框里的原词。字被截断就只保留看得见的部分，不要自行补全。只输出 JSON：{"words":["词1","词2"]}。没有就返回 {"words":[]}。`;
}

@Injectable()
export class RecommendsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  list(user: AuthUser, enterpriseId?: string, full = false) {
    return this.prisma.recommendTerm.findMany({
      where: { ...enterpriseFilter(user), ...(enterpriseId ? { enterpriseId } : {}) },
      include: { enterprise: { select: { brandName: true } } },
      orderBy: { fetchedAt: "desc" },
      ...(full ? {} : { take: 500 }),
    });
  }

  async recognize(user: AuthUser, enterpriseId: string, word: string, platform: string, file?: Express.Multer.File) {
    this.context(user, enterpriseId, word, platform);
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
              { type: "text", text: promptFor(platform) },
              { type: "image_url", image_url: { url: `data:${file.mimetype};base64,${file.buffer.toString("base64")}`, detail: "high" } },
            ],
          },
        ],
      }),
    });
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    const content = payload.choices?.[0]?.message?.content || "";
    const matched = content.match(/\{[\s\S]*\}/);
    if (!response.ok || !matched) throw new BadRequestException(payload.error?.message || "没有识别到推荐词");
    let parsed: { words?: unknown };
    try {
      parsed = JSON.parse(matched[0]) as { words?: unknown };
    } catch {
      throw new BadRequestException("没有识别到推荐词");
    }
    const words = [...new Set((Array.isArray(parsed.words) ? parsed.words : []).map((item) => String(item || "").trim()).filter(Boolean))];
    return { shotFile, words };
  }

  async save(user: AuthUser, enterpriseId: string, word: string, platform: string, shotFile: string, words: string[]) {
    const seed = this.context(user, enterpriseId, word, platform);
    if (!/^[\w.\-]+$/.test(shotFile)) throw new BadRequestException("截图无效");
    const list = [...new Set(words.map((item) => String(item || "").trim()).filter(Boolean))];
    if (!list.length) throw new BadRequestException("请至少保留一个推荐词");
    const now = new Date();
    let added = 0;
    let existing = 0;
    for (const text of list) {
      const current = await this.prisma.recommendTerm.findFirst({ where: { enterpriseId, seed, platform, word: text } });
      if (current) {
        await this.prisma.recommendTerm.update({
          where: { id: current.id },
          data: { hitCount: { increment: 1 }, fetchedAt: now, shotFile },
        });
        existing += 1;
      } else {
        await this.prisma.recommendTerm.create({
          data: { enterpriseId, seed, platform, word: text, shotFile, hitCount: 1, firstSeenAt: now, fetchedAt: now },
        });
        added += 1;
      }
    }
    return { added, existing };
  }

  async updateWord(user: AuthUser, id: string, word: string) {
    const current = await this.prisma.recommendTerm.findUnique({ where: { id } });
    if (!current || !assertEnterpriseAccess(user, current.enterpriseId)) throw new BadRequestException("找不到这条推荐词");
    const next = word.trim();
    if (!next) throw new BadRequestException("请填写推荐词");
    if (next !== current.word) {
      const duplicated = await this.prisma.recommendTerm.findFirst({
        where: { enterpriseId: current.enterpriseId, seed: current.seed, platform: current.platform, word: next, NOT: { id: current.id } },
        select: { id: true },
      });
      if (duplicated) throw new BadRequestException("这个词已经有了");
      await this.prisma.recommendTerm.update({ where: { id }, data: { word: next } });
    }
    return this.prisma.recommendTerm.findUnique({
      where: { id },
      include: { enterprise: { select: { brandName: true } } },
    });
  }

  async remove(user: AuthUser, id: string) {
    const current = await this.prisma.recommendTerm.findUnique({ where: { id }, select: { id: true, enterpriseId: true } });
    if (!current || !assertEnterpriseAccess(user, current.enterpriseId)) throw new BadRequestException("找不到这条推荐词");
    await this.prisma.recommendTerm.delete({ where: { id } });
    return { ok: true };
  }

  private context(user: AuthUser, enterpriseId: string, word: string, platform: string) {
    if (!assertEnterpriseAccess(user, enterpriseId)) throw new BadRequestException("不能操作这家企业");
    const seed = word.trim();
    if (!seed) throw new BadRequestException("请填写种子词");
    if (!PLATFORMS[platform]) throw new BadRequestException("请选择平台");
    return seed;
  }
}
