import { Body, Controller, Get, Put, Req, UseGuards } from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import { AuthGuard } from "./auth.guard";
import { AuthUser } from "./scope";
import { SettingsService } from "./settings.service";

class SettingsDto {
  @IsOptional() @IsString() suggestApiUrl?: string;
  @IsOptional() @IsString() suggestApiKey?: string;
  @IsOptional() @IsString() aiBaseUrl?: string;
  @IsOptional() @IsString() aiApiKey?: string;
  @IsOptional() @IsString() aiModel?: string;
}

@Controller("settings")
@UseGuards(AuthGuard)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(@Req() request: { user: AuthUser }) {
    this.settings.assertAdmin(request.user);
    return this.settings.get();
  }

  @Put()
  update(@Req() request: { user: AuthUser }, @Body() body: SettingsDto) {
    this.settings.assertAdmin(request.user);
    return this.settings.update(body);
  }
}
