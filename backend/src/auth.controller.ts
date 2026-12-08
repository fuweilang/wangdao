import { Body, Controller, Post } from "@nestjs/common";
import { IsString } from "class-validator";
import bcrypt from "bcryptjs";
import { PrismaService } from "./prisma.service";
import { UnauthorizedException } from "@nestjs/common";
import { Public } from "./auth.guard";
import { signUser } from "./token";
import { AuthUser } from "./scope";

class LoginDto {
  @IsString()
  username!: string;

  @IsString()
  password!: string;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Post("login")
  async login(@Body() body: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { username: body.username.trim() } });
    if (!user || !bcrypt.compareSync(body.password, user.passwordHash)) {
      throw new UnauthorizedException("账号或密码不对");
    }
    const authUser: AuthUser = {
      id: user.id,
      username: user.username,
      role: user.role === "enterprise" ? "enterprise" : "admin",
      enterpriseId: user.enterpriseId,
    };
    return { token: signUser(authUser), user: authUser };
  }
}
