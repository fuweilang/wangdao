import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from "@nestjs/common";
import { IsArray, IsOptional, IsString } from "class-validator";
import { AdminOnly, AuthGuard } from "./auth.guard";
import { EnterprisesService } from "./enterprises.service";
import { AuthUser } from "./scope";

class EnterpriseDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  brandName?: string;

  @IsOptional()
  @IsString()
  aliases?: string;

  @IsOptional()
  @IsArray()
  negativeKeywords?: string[];
}

@Controller("enterprises")
@UseGuards(AuthGuard)
export class EnterprisesController {
  constructor(private readonly enterprises: EnterprisesService) {}

  @Get()
  list(@Req() request: { user: AuthUser }) {
    return this.enterprises.list(request.user);
  }

  @Post()
  @AdminOnly()
  create(@Body() body: EnterpriseDto) {
    return this.enterprises.create(body);
  }

  @Put(":id")
  update(@Req() request: { user: AuthUser }, @Param("id") id: string, @Body() body: EnterpriseDto) {
    return this.enterprises.update(request.user, id, body);
  }

  @Delete(":id")
  @AdminOnly()
  remove(@Param("id") id: string) {
    return this.enterprises.remove(id);
  }
}
