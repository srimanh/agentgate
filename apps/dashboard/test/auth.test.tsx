import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";

const navState = vi.hoisted(() => ({
  cookieToken: undefined as string | undefined,
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "agentgate_session" && navState.cookieToken
        ? { value: navState.cookieToken }
        : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => navState.redirect(url),
}));

import {
  createSession,
  DEFAULT_DASHBOARD_PATH,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifySession,
} from "@/lib/auth";
import { config as middlewareConfig, middleware } from "@/middleware";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import LoginPage from "@/app/login/page";
import { LoginForm } from "@/components/dashboard/LoginForm";
import { LogoutButton } from "@/components/dashboard/LogoutButton";

const TEST_PASSWORD = "synthetic-dashboard-password-123";
const TEST_SECRET = "synthetic-session-signing-secret-456";

function loginReq(body: unknown) {
  return new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function formLoginReq(fields: Record<string, string> | string) {
  const body = typeof fields === "string" ? fields : new URLSearchParams(fields).toString();
  return new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
}

beforeEach(() => {
  navState.cookieToken = undefined;
  navState.redirect.mockClear();
  vi.stubEnv("DASHBOARD_PASSWORD", TEST_PASSWORD);
  vi.stubEnv("DASHBOARD_SESSION_SECRET", TEST_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auth session helpers (DSH-7)", () => {
  it("creates and verifies a signed session token", async () => {
    const now = Date.parse("2026-12-03T03:00:00.000Z");
    const token = await createSession(now);
    expect(token.split(".")).toHaveLength(2);
    await expect(verifySession(token, now + 1000)).resolves.toBe(true);
  });

  it("rejects tampered, malformed, or wrong-secret tokens", async () => {
    const now = Date.parse("2026-12-03T03:00:00.000Z");
    const token = await createSession(now);
    const [payload, sig] = token.split(".");
    const flippedSig = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    const forgedPayload = Buffer.from(
      JSON.stringify({ exp: now + 999_999_999, jti: "forged" }),
    ).toString("base64url");

    await expect(verifySession(`${payload}.${flippedSig}`, now)).resolves.toBe(false);
    await expect(verifySession(`${forgedPayload}.${sig}`, now)).resolves.toBe(false);
    await expect(verifySession("not-a-token", now)).resolves.toBe(false);
    await expect(verifySession("", now)).resolves.toBe(false);
    await expect(verifySession(null, now)).resolves.toBe(false);

    vi.stubEnv("DASHBOARD_SESSION_SECRET", "different-secret");
    await expect(verifySession(token, now)).resolves.toBe(false);
  });

  it("rejects expired session tokens", async () => {
    const now = Date.parse("2026-12-03T03:00:00.000Z");
    const token = await createSession(now);
    const expiryMs = now + SESSION_MAX_AGE_SECONDS * 1000;

    await expect(verifySession(token, expiryMs - 1)).resolves.toBe(true);
    await expect(verifySession(token, expiryMs)).resolves.toBe(false);
    await expect(verifySession(token, expiryMs + 1)).resolves.toBe(false);
  });

  it("fails closed when DASHBOARD_SESSION_SECRET is missing and never falls back to password", async () => {
    const now = Date.parse("2026-12-03T03:00:00.000Z");
    const token = await createSession(now);

    vi.stubEnv("DASHBOARD_SESSION_SECRET", "");
    await expect(createSession(now)).rejects.toThrow("DASHBOARD_SESSION_SECRET");
    await expect(verifySession(token, now)).resolves.toBe(false);

    vi.stubEnv("DASHBOARD_SESSION_SECRET", "   ");
    await expect(createSession(now)).rejects.toThrow("DASHBOARD_SESSION_SECRET");
    await expect(verifySession(token, now)).resolves.toBe(false);
  });

  it("sanitizes next redirect destinations against open redirects", () => {
    expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard?demo=1")).toBe("/dashboard?demo=1");
    expect(sanitizeNextPath("/dashboard/events/123?demo=1")).toBe("/dashboard/events/123?demo=1");

    for (const bad of [
      "",
      null,
      undefined,
      "https://evil.com",
      "http://evil.com/dashboard",
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      "/dashboard\r\nLocation: https://evil.com",
    ]) {
      expect(sanitizeNextPath(bad)).toBe(DEFAULT_DASHBOARD_PATH);
    }
  });
});

describe("POST /api/auth/login & POST /api/auth/logout", () => {
  it("issues an HTTP-only signed session cookie on valid password", async () => {
    const res = await loginPost(
      loginReq({ password: TEST_PASSWORD, next: "/dashboard/events/123?demo=1" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, redirectTo: "/dashboard/events/123?demo=1" });

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);

    const token = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    await expect(verifySession(token)).resolves.toBe(true);
  });

  it("sets Secure cookie flag in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await loginPost(loginReq({ password: TEST_PASSWORD }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toContain("Secure");
  });

  it("sanitizes unsafe next redirect values during login", async () => {
    const res = await loginPost(loginReq({ password: TEST_PASSWORD, next: "https://evil.com" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, redirectTo: "/dashboard" });
  });

  it("rejects wrong passwords generically without setting a cookie", async () => {
    for (const bad of ["wrong", TEST_PASSWORD.slice(0, -1), TEST_PASSWORD + "x"]) {
      const res = await loginPost(loginReq({ password: bad }));
      expect(res.status).toBe(401);
      expect(res.headers.get("set-cookie")).toBeNull();
      const body = await res.json();
      expect(body).toEqual({ error: "Invalid password." });
      expect(JSON.stringify(body)).not.toContain(TEST_PASSWORD);
    }
  });

  it("rejects invalid JSON, empty/missing body, or empty password with 400", async () => {
    expect((await loginPost(loginReq("{bad"))).status).toBe(400);
    expect((await loginPost(loginReq(""))).status).toBe(400);
    expect(
      (await loginPost(new Request("http://localhost/api/auth/login", { method: "POST" }))).status,
    ).toBe(400);
    expect((await loginPost(loginReq({ password: "" }))).status).toBe(400);
    expect((await loginPost(loginReq({}))).status).toBe(400);
  });

  it("rejects requests exceeding 4 KB with 413 and no-store", async () => {
    const oversized = JSON.stringify({ password: "x".repeat(4 * 1024 + 1) });
    const res = await loginPost(loginReq(oversized));
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "Request body too large." });
  });

  it("cancels and rejects large streamed requests without a trustworthy Content-Length", async () => {
    let pulledChunks = 0;
    const cancelSpy = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulledChunks += 1;
        controller.enqueue(new Uint8Array(1024).fill(97));
        if (pulledChunks >= 20) {
          controller.close();
        }
      },
      cancel() {
        cancelSpy();
      },
    });

    const req = new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": "128",
      },
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    const res = await loginPost(req);
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "Request body too large." });
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(pulledChunks).toBeLessThan(10);
  });

  it("fails closed with 503 when DASHBOARD_PASSWORD or DASHBOARD_SESSION_SECRET is missing", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "");
    expect((await loginPost(loginReq({ password: TEST_PASSWORD }))).status).toBe(503);

    vi.stubEnv("DASHBOARD_PASSWORD", TEST_PASSWORD);
    vi.stubEnv("DASHBOARD_SESSION_SECRET", "");
    expect((await loginPost(loginReq({ password: TEST_PASSWORD }))).status).toBe(503);
  });

  it("clears the session cookie on logout with matching attributes", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await logoutPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("Max-Age=0");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie).toContain("Path=/");
  });

  it("redirects 303 and sets HTTP-only cookie on valid URL-encoded form submission", async () => {
    const res = await loginPost(
      formLoginReq({ password: TEST_PASSWORD, next: "/dashboard/events/123?demo=1" }),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("location")).toBe("http://localhost/dashboard/events/123?demo=1");

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);

    const token = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    await expect(verifySession(token)).resolves.toBe(true);
  });

  it("sanitizes unsafe next values on URL-encoded form submission", async () => {
    for (const unsafeNext of ["https://evil.com", "//evil.com", "/\\evil.com"]) {
      const res = await loginPost(formLoginReq({ password: TEST_PASSWORD, next: unsafeNext }));
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost/dashboard");
    }
  });

  it("redirects 303 to /login?error=1 without cookie on wrong password in form submission", async () => {
    const res = await loginPost(formLoginReq({ password: "wrong-password", next: "/dashboard" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("location")).toBe("http://localhost/login?error=1");
    expect(res.headers.get("location")).not.toContain("wrong-password");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects invalid or empty URL-encoded form bodies safely with 303 to /login?error=1", async () => {
    for (const badForm of [
      "",
      "foo=bar",
      "password=",
      formLoginReq({ password: "" }),
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      }),
    ]) {
      const req = typeof badForm === "string" ? formLoginReq(badForm) : badForm;
      const res = await loginPost(req);
      expect(res.status).toBe(303);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("location")).toBe("http://localhost/login?error=1");
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("rejects oversized URL-encoded bodies safely with 303 to /login?error=1", async () => {
    const oversized = new URLSearchParams({ password: "x".repeat(4 * 1024 + 1) }).toString();
    const res = await loginPost(formLoginReq(oversized));
    expect(res.status).toBe(303);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("location")).toBe("http://localhost/login?error=1");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("dashboard middleware", () => {
  it("redirects unauthenticated /dashboard and nested /dashboard/* requests to /login with next", async () => {
    const rootDash = await middleware(new NextRequest("http://localhost/dashboard"));
    expect(rootDash.status).toBe(307);
    expect(rootDash.headers.get("location")).toBe("http://localhost/login?next=%2Fdashboard");

    const nestedDash = await middleware(
      new NextRequest("http://localhost/dashboard/events/123?demo=1"),
    );
    expect(nestedDash.status).toBe(307);
    expect(nestedDash.headers.get("location")).toBe(
      "http://localhost/login?next=%2Fdashboard%2Fevents%2F123%3Fdemo%3D1",
    );
  });

  it("rejects invalid session cookies on dashboard routes", async () => {
    const req = new NextRequest("http://localhost/dashboard", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=tampered.token` },
    });
    const res = await middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/login?next=%2Fdashboard");
  });

  it("allows authenticated requests to /dashboard and /dashboard/*", async () => {
    const token = await createSession();
    const req = new NextRequest("http://localhost/dashboard/events/123", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const res = await middleware(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("excludes /, /login, /events/*, and /api/* from middleware matcher and handling", async () => {
    expect(middlewareConfig.matcher).toEqual(["/dashboard", "/dashboard/:path*"]);

    for (const publicPath of [
      "/",
      "/login",
      "/events/00000000-0000-0000-0000-000000000000",
      "/api/events",
      "/api/approvals",
      "/api/approvals/00000000-0000-0000-0000-000000000000",
      "/api/slack/actions",
    ]) {
      const res = await middleware(new NextRequest(`http://localhost${publicPath}`));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });
});

describe("login and logout UI components", () => {
  it("renders LoginForm with native POST fallback, hidden next input, and no exposed secrets", () => {
    const html = renderToStaticMarkup(<LoginForm nextPath="/dashboard/events/123" />);
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/api/auth/login"');
    expect(html).toContain('type="hidden"');
    expect(html).toContain('name="next"');
    expect(html).toContain('value="/dashboard/events/123"');
    expect(html).toContain('type="password"');
    expect(html).toContain("Unlock dashboard");
    expect(html).not.toContain(TEST_PASSWORD);
    expect(html).not.toContain(TEST_SECRET);
  });

  it("displays a generic error message on /login?error=1 without exposing submitted data", async () => {
    const element = await LoginPage({
      searchParams: Promise.resolve({ error: "1", next: "/dashboard/events/123" }),
    });
    const html = renderToStaticMarkup(element);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Invalid password or unable to sign in.");
    expect(html).toContain('value="/dashboard/events/123"');
    expect(html).not.toContain(TEST_PASSWORD);
    expect(html).not.toContain(TEST_SECRET);
  });

  it("renders LogoutButton", () => {
    const html = renderToStaticMarkup(<LogoutButton />);
    expect(html).toContain("Sign out");
  });
});
