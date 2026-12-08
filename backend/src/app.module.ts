import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { EnterprisesController } from "./enterprises.controller";
import { EnterprisesService } from "./enterprises.service";
import { PrismaModule } from "./prisma.module";
import { SerpController } from "./serp.controller";
import { SerpService } from "./serp.service";
import { SettingsController } from "./settings.controller";
import { SettingsService } from "./settings.service";
import { RecommendsController } from "./recommends.controller";
import { RecommendsService } from "./recommends.service";
import { SuggestsController } from "./suggests.controller";
import { SuggestsService } from "./suggests.service";

@Module({
  imports: [PrismaModule],
  controllers: [AuthController, EnterprisesController, SettingsController, SuggestsController, RecommendsController, SerpController],
  providers: [EnterprisesService, SettingsService, SuggestsService, RecommendsService, SerpService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
