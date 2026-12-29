import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { AppError, getRepo } from "./db";
import type { UserProfile, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "dailysale_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "dailysale-local-dev-secret-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: UserProfile): Promise<string> {
  return new SignJWT({
    sub: user.id,
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function setSessionCookie(user: UserProfile): Promise<void> {
  const token = await createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && process.env.HTTPS === "true",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser(): Promise<UserProfile | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const userId = payload.sub;
    if (!userId || typeof userId !== "string") return null;

    const repo = getRepo();
    const user = await repo.findUserById(userId);
    if (!user || user.is_banned) return null;
    return user;
  } catch {
    return null;
  }
}

export async function requireAuth(): Promise<UserProfile> {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError("กรุณาเข้าสู่ระบบก่อนใช้งาน", 401);
  }
  if (user.is_banned) {
    throw new AppError("บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อ Admin", 403);
  }
  return user;
}

export async function requireRole(allowedRoles: UserRole[]): Promise<UserProfile> {
  const user = await requireAuth();
  if (!allowedRoles.includes(user.role)) {
    throw new AppError("คุณไม่มีสิทธิ์เข้าถึงส่วนนี้", 403);
  }
  return user;
}
