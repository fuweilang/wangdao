import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "./prisma.service";
import { SHOT_DIR } from "./paths";
import { assertEnterpriseAccess, AuthUser, enterpriseFilter } from "./scope";
import { EnterprisesService } from "./enterprises.service";
import { SettingsService } from "./settings.service";

type IncomingRow = { page: number; rank: number; title: string; snippet?: string; url?: string; shotFile?: string };

@Injectable()
export class SerpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enterprises: EnterprisesService,
    private readonly settings: SettingsService,
  ) {}

  list(user: AuthUser, enterpriseId?: string) {
    return this.prisma.serpResult.findMany({
      where: { ...enterpriseFilter(user), ...(enterpriseId ? { enterpriseId } : {}) },
      include: { enterprise: { select: { name: true, brandName: true } } },
      orderBy: [{ page: "asc" }, { rank: "asc" }],
      take: 300,
    });
  }

  async import(user: AuthUser, enterpriseId: string, keyword: string, rows: IncomingRow[], files: Express.Multer.File[]) {
    if (!assertEnterpriseAccess(user, enterpriseId)) throw new BadRequestException("不能操作这家企业");
    const word = keyword.trim();
    if (!word) throw new BadRequestException("请填写搜索词");
    if (!rows.length) throw new BadRequestException("没有自然结果");
    await mkdir(SHOT_DIR, { recursive: true });
    const savedShots = new Map<string, string>();
    for (const file of files || []) {
      const safeName = `${Date.now()}-${file.originalname.replace(/[^\w.\-]/g, "")}`;
      await writeFile(join(SHOT_DIR, safeName), file.buffer);
      savedShots.set(file.originalname, safeName);
      savedShots.set(file.fieldname, safeName);
    }
    const profile = await this.enterprises.names(user, enterpriseId);
    await this.prisma.serpResult.deleteMany({ where: { enterpriseId, keyword: word } });
    const created = [];
    for (const row of rows) {
      const title = String(row.title || "").trim();
      if (!title) continue;
      const snippet = String(row.snippet || "");
      const text = `${title}\n${snippet}`;
      const hit = profile.negativeKeywords.filter((item) => item && text.includes(item));
      const shotFile = savedShots.get(String(row.shotFile || "")) || savedShots.get(`p${row.page}`) || "";
      created.push(await this.prisma.serpResult.create({
        data: {
          enterpriseId,
          keyword: word,
          page: Number(row.page) || 1,
          rank: Number(row.rank) || created.length + 1,
          title,
          snippet,
          url: String(row.url || ""),
          shotFile,
          mentioned: profile.names.some((name) => text.includes(name)),
          negativeHit: hit.length > 0,
          negativeWords: hit.join("、"),
        },
      }));
    }
    return { inserted: created.length };
  }

  async evaluate(user: AuthUser, id: string) {
    const row = await this.prisma.serpResult.findUnique({
      where: { id },
      include: { enterprise: true },
    });
    if (!row || !assertEnterpriseAccess(user, row.enterpriseId)) throw new NotFoundException("记录不存在");
    const setting = await this.settings.get();
    if (!setting.aiBaseUrl.trim() || !setting.aiApiKey.trim() || !setting.aiModel.trim()) {
      throw new BadRequestException("请先在配置页填写 AI 接口、Key 和模型名");
    }
    const brand = row.enterprise.brandName || row.enterprise.name;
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
            content: `判断下面这条百度搜索结果对「${brand}」是正面、负面还是不确定。只输出 JSON：{"sentiment":"positive|negative|uncertain","reason":"不超过40字"}\n标题：${row.title}\n摘要：${row.snippet}`,
          },
        ],
      }),
    });
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    const content = payload.choices?.[0]?.message?.content || "";
    const matched = content.match(/\{[\s\S]*\}/);
    if (!matched) throw new BadRequestException(payload.error?.message || "AI 没有返回评价");
    const parsed = JSON.parse(matched[0]) as { sentiment?: string; reason?: string };
    const sentiment = ["positive", "negative", "uncertain"].includes(String(parsed.sentiment)) ? String(parsed.sentiment) : "uncertain";
    return this.prisma.serpResult.update({
      where: { id },
      data: { aiSentiment: sentiment, aiReason: String(parsed.reason || "").slice(0, 80) },
    });
  }
}
