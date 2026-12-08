import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { readUser } from "./token";

export const ADMIN_ONLY = "adminOnly";
export const IS_PUBLIC = "isPublic";
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);
export const Public = () => SetMetadata(IS_PUBLIC, true);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest();
    const header = String(request.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const user = token ? readUser(token) : null;
    if (!user) throw new UnauthorizedException("请先登录");
    const adminOnly = this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, [context.getHandler(), context.getClass()]);
    if (adminOnly && user.role !== "admin") throw new ForbiddenException("需要网道管理员");
    request.user = user;
    return true;
  }
}
