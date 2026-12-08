import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
    const users = await this.user.count();
    if (users === 0) {
      await this.user.create({
        data: {
          username: "wangdao",
          passwordHash: bcrypt.hashSync("123456", 10),
          role: "admin",
        },
      });
    }
    await this.appSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    });
  }
}
