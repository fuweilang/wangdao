import { Body, Controller, Get, Param, Post, Query, Req, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { IsString } from "class-validator";
import { AuthGuard } from "./auth.guard";
import { AuthUser } from "./scope";
import { SerpService } from "./serp.service";

class ImportDto {
  @IsString()
  enterpriseId!: string;

  @IsString()
  keyword!: string;

  @IsString()
  rows!: string;
}

@Controller("serp")
@UseGuards(AuthGuard)
export class SerpController {
  constructor(private readonly serp: SerpService) {}

  @Get()
  list(@Req() request: { user: AuthUser }, @Query("enterpriseId") enterpriseId?: string) {
    return this.serp.list(request.user, enterpriseId);
  }

  @Post("import")
  @UseInterceptors(FilesInterceptor("shots", 6))
  import(
    @Req() request: { user: AuthUser },
    @Body() body: ImportDto,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const rows = JSON.parse(body.rows || "[]");
    return this.serp.import(request.user, body.enterpriseId, body.keyword, Array.isArray(rows) ? rows : [], files || []);
  }

  @Post(":id/ai")
  evaluate(@Req() request: { user: AuthUser }, @Param("id") id: string) {
    return this.serp.evaluate(request.user, id);
  }
}
