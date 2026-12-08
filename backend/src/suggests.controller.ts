import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsArray, IsString } from "class-validator";
import { AuthGuard } from "./auth.guard";
import { AuthUser } from "./scope";
import { SuggestsService } from "./suggests.service";

class FetchDto {
  @IsString()
  enterpriseId!: string;

  @IsString()
  word!: string;

  @IsArray()
  platforms!: string[];
}

class WordDto {
  @IsString()
  word!: string;
}

class ShotDto {
  @IsString()
  enterpriseId!: string;

  @IsString()
  word!: string;

  @IsString()
  platform!: string;

  @IsString()
  shotFile!: string;

  @IsArray()
  @IsString({ each: true })
  words!: string[];
}

// 下拉词：5118 抓取，以及截图识别后入库。
@Controller("suggests")
@UseGuards(AuthGuard)
export class SuggestsController {
  constructor(private readonly suggests: SuggestsService) {}

  @Get()
  list(@Req() request: { user: AuthUser }, @Query("enterpriseId") enterpriseId?: string, @Query("full") full?: string) {
    return this.suggests.list(request.user, enterpriseId, full === "1");
  }

  @Post("fetch")
  fetch(@Req() request: { user: AuthUser }, @Body() body: FetchDto) {
    return this.suggests.fetch(request.user, body.enterpriseId, body.word, body.platforms || []);
  }

  @Post("recognize")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 8 * 1024 * 1024 } }))
  recognize(
    @Req() request: { user: AuthUser },
    @Body() body: { enterpriseId?: string; word?: string; platform?: string },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.suggests.recognize(request.user, body.enterpriseId || "", body.word || "", body.platform || "", file);
  }

  @Post("screenshot")
  saveShot(@Req() request: { user: AuthUser }, @Body() body: ShotDto) {
    return this.suggests.saveShot(request.user, body.enterpriseId, body.word, body.platform, body.shotFile, body.words || []);
  }

  @Put(":id")
  update(@Req() request: { user: AuthUser }, @Param("id") id: string, @Body() body: WordDto) {
    return this.suggests.updateWord(request.user, id, body.word || "");
  }

  @Delete(":id")
  remove(@Req() request: { user: AuthUser }, @Param("id") id: string) {
    return this.suggests.remove(request.user, id);
  }
}
