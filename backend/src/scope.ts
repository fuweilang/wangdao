export type AuthUser = {
  id: string;
  username: string;
  role: "admin" | "enterprise";
  enterpriseId: string | null;
};

export function enterpriseFilter(user: AuthUser): { enterpriseId?: string } {
  if (user.role === "enterprise" && user.enterpriseId) return { enterpriseId: user.enterpriseId };
  return {};
}

export function assertEnterpriseAccess(user: AuthUser, enterpriseId: string) {
  if (user.role === "enterprise" && user.enterpriseId && user.enterpriseId !== enterpriseId) {
    return false;
  }
  return true;
}
