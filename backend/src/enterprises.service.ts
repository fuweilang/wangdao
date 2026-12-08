import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { AuthUser, assertEnterpriseAccess, enterpriseFilter } from "./scope";

export type EnterpriseInput = {
  name: string;
  brandName?: string;
  aliases?: string;
  negativeKeywords?: string[];
};

function requiredText(value: string | undefined, label: string) {
  const text = String(value || "").trim();
  if (!text) throw new BadRequestException(`请填写${label}`);
  return text;
}

function requiredAliases(value: string | undefined) {
  const text = String(value || "").trim();
  if (!splitWords(text).length) throw new BadRequestException("请填写别名");
  return text;
}

function splitWords(value: string) {
  return value
    .split(/[\n,，、､;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

@Injectable()
export class EnterprisesService {
  constructor(private readonly prisma: PrismaService) {}

  private requiredFields(input: EnterpriseInput) {
    return {
      name: requiredText(input.name, "企业名称"),
      brandName: requiredText(input.brandName, "品牌名"),
      aliases: requiredAliases(input.aliases),
    };
  }

  private async load(id: string) {
    const row = await this.prisma.enterprise.findUnique({
      where: { id },
      include: { negativeKeywords: { orderBy: { text: "asc" } } },
    });
    if (!row) throw new NotFoundException("企业不存在");
    return this.present(row);
  }

  private present(row: {
    id: string;
    name: string;
    brandName: string;
    aliases: string;
    createdAt: Date;
    updatedAt: Date;
    negativeKeywords: Array<{ text: string }>;
  }) {
    return {
      id: row.id,
      name: row.name,
      brandName: row.brandName,
      aliases: row.aliases,
      negativeKeywords: row.negativeKeywords.map((item) => item.text),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.enterprise.findMany({
      where: user.role === "enterprise" && user.enterpriseId ? { id: user.enterpriseId } : {},
      include: { negativeKeywords: { orderBy: { text: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.present(row));
  }

  async create(input: EnterpriseInput) {
    const fields = this.requiredFields(input);
    const keywords = [...new Set((input.negativeKeywords || []).map((item) => item.trim()).filter(Boolean))];
    const row = await this.prisma.enterprise.create({
      data: {
        ...fields,
        negativeKeywords: { create: keywords.map((text) => ({ text })) },
      },
      include: { negativeKeywords: true },
    });
    return this.present(row);
  }

  async update(user: AuthUser, id: string, input: EnterpriseInput) {
    if (!assertEnterpriseAccess(user, id)) throw new NotFoundException("企业不存在");
    await this.load(id);
    const fields = this.requiredFields(input);
    const incomingKeywords = input.negativeKeywords;
    const replaceKeywords = Array.isArray(incomingKeywords);
    const keywords = replaceKeywords
      ? [...new Set(incomingKeywords.map((item) => item.trim()).filter(Boolean))]
      : [];
    const row = await this.prisma.$transaction(async (tx) => {
      if (replaceKeywords) await tx.negativeKeyword.deleteMany({ where: { enterpriseId: id } });
      return tx.enterprise.update({
        where: { id },
        data: {
          ...fields,
          ...(replaceKeywords ? { negativeKeywords: { create: keywords.map((text) => ({ text })) } } : {}),
        },
        include: { negativeKeywords: { orderBy: { text: "asc" } } },
      });
    });
    await this.recomputeSerp(id);
    return this.present(row);
  }

  async remove(id: string) {
    await this.load(id);
    await this.prisma.enterprise.delete({ where: { id } });
    return { ok: true };
  }

  async names(user: AuthUser, enterpriseId: string) {
    if (!assertEnterpriseAccess(user, enterpriseId)) throw new NotFoundException("企业不存在");
    const row = await this.prisma.enterprise.findUnique({
      where: { id: enterpriseId },
      include: { negativeKeywords: true },
    });
    if (!row) throw new NotFoundException("企业不存在");
    const names = [row.brandName, row.name, ...splitWords(row.aliases)].map((item) => item.trim()).filter(Boolean);
    return {
      names: [...new Set(names)],
      negativeKeywords: row.negativeKeywords.map((item) => item.text),
    };
  }

  async recomputeSerp(enterpriseId: string) {
    const profile = await this.names({ id: "", username: "", role: "admin", enterpriseId: null }, enterpriseId);
    const rows = await this.prisma.serpResult.findMany({ where: { enterpriseId } });
    for (const row of rows) {
      const text = `${row.title}\n${row.snippet}`;
      const hit = profile.negativeKeywords.filter((word) => word && text.includes(word));
      await this.prisma.serpResult.update({
        where: { id: row.id },
        data: {
          mentioned: profile.names.some((name) => text.includes(name)),
          negativeHit: hit.length > 0,
          negativeWords: hit.join("、"),
        },
      });
    }
  }

  scopedWhere(user: AuthUser) {
    return enterpriseFilter(user);
  }
}
