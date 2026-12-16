import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { cookies } = vi.hoisted(() => ({
  cookies: vi.fn(() => {
    throw new Error("dev sign-in touched the cookie jar");
  }),
}));

vi.mock("next/headers", () => ({
  cookies: () => cookies(),
}));

import { devJoin, devSignIn } from "@/actions/bets";
import { proxy } from "@/proxy";

afterEach(() => {
  vi.unstubAllEnvs();
  cookies.mockClear();
});

function disableDevLogin() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ALLOW_DEV_LOGIN", "");
}

describe("dev-login when local sign-in is disabled", () => {
  it("returns a real 404 for /dev-login and every path under it", async () => {
    disableDevLogin();
    for (const path of ["/dev-login", "/dev-login/", "/dev-login/extra"]) {
      const response = await proxy(new NextRequest(`http://localhost${path}`));
      expect(response.status, path).toBe(404);
      expect(await response.text()).toContain("could not be found");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    const posted = await proxy(new NextRequest("http://localhost/dev-login", { method: "POST" }));
    expect(posted.status).toBe(404);
  });

  it("leaves unrelated paths alone", async () => {
    disableDevLogin();
    const response = await proxy(new NextRequest("http://localhost/dev-login-other"));
    expect(response.status).toBe(200);
  });

  it("rejects both dev sign-in actions before they write a session", async () => {
    disableDevLogin();
    await expect(devSignIn("00000000-0000-0000-0000-000000000001")).rejects.toThrow("Dev sign-in is disabled.");
    await expect(devJoin("invite", "ada@example.com", "Ada")).rejects.toThrow("Dev sign-in is disabled.");
    expect(cookies).not.toHaveBeenCalled();
  });

  it("keeps /dev-login open when local sign-in is enabled at runtime", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOW_DEV_LOGIN", "1");
    const response = await proxy(new NextRequest("http://localhost/dev-login"));
    expect(response.status).toBe(200);
  });
});
