import { createHmac, timingSafeEqual } from "node:crypto";
import { AuthUser } from "./scope";

const SECRET = process.env.WANGDAO_SECRET || "wangdao-demo-secret";

export function signUser(user: AuthUser) {
  const body = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + 7 * 86400000 })).toString("base64url");
  const sig = createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readUser(token: string): AuthUser | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", SECRET).update(body).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AuthUser & { exp: number };
  if (!payload.exp || payload.exp < Date.now()) return null;
  return {
    id: payload.id,
    username: payload.username,
    role: payload.role === "enterprise" ? "enterprise" : "admin",
    enterpriseId: payload.enterpriseId || null,
  };
}
