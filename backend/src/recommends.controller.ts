import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsArray, IsString } from "class-validator";
import { AuthGuard } from "./auth.guard";
import { AuthUser } from "./scope";
import { RecommendsService } from "./recommends.service";

class WordDto {
  @IsString()
  word!: string;
}

class SaveDto {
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

@Controller("recommends")
@UseGuards(AuthGuard)
export class RecommendsController {
  constructor(private readonly recommends: RecommendsService) {}

  @Get()
  list(@Req() request: { user: AuthUser }, @Query("enterpriseId") enterpriseId?: string, @Query("full") full?: string) {
    return this.recommends.list(request.user, enterpriseId, full === "1");
  }

  @Post("recognize")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 8 * 1024 * 1024 } }))
  recognize(
    @Req() request: { user: AuthUser },
    @Body() body: { enterpriseId?: string; word?: string; platform?: string },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.recommends.recognize(request.user, body.enterpriseId || "", body.word || "", body.platform || "", file);
  }

  @Post()
  save(@Req() request: { user: AuthUser }, @Body() body: SaveDto) {
    return this.recommends.save(request.user, body.enterpriseId, body.word, body.platform, body.shotFile, body.words || []);
  }

  @Put(":id")
  update(@Req() request: { user: AuthUser }, @Param("id") id: string, @Body() body: WordDto) {
    return this.recommends.updateWord(request.user, id, body.word || "");
  }

  @Delete(":id")
  remove(@Req() request: { user: AuthUser }, @Param("id") id: string) {
    return this.recommends.remove(request.user, id);
  }
}
