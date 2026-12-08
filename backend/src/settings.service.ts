import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { AuthUser } from "./scope";

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.appSetting.findUniqueOrThrow({ where: { id: "default" } });
  }

  async update(input: { suggestApiUrl?: string; suggestApiKey?: string; aiBaseUrl?: string; aiApiKey?: string; aiModel?: string }) {
    const current = await this.get();
    return this.prisma.appSetting.update({
      where: { id: "default" },
      data: {
        suggestApiUrl: input.suggestApiUrl?.trim() || current.suggestApiUrl,
        suggestApiKey: input.suggestApiKey ?? current.suggestApiKey,
        aiBaseUrl: input.aiBaseUrl?.trim() ?? current.aiBaseUrl,
        aiApiKey: input.aiApiKey ?? current.aiApiKey,
        aiModel: input.aiModel?.trim() ?? current.aiModel,
      },
    });
  }

  assertAdmin(user: AuthUser) {
    if (user.role !== "admin") throw new BadRequestException("接口配置只对网道管理员开放");
  }
}
