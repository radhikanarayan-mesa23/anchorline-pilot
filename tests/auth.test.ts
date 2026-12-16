import { describe, it, expect, beforeAll } from "vitest";
import { authorised } from "@/lib/auth";

const SECRET = "0123456789abcdef0123456789abcdef";
const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("cron route auth", () => {
  beforeAll(() => { process.env.CRON_SECRET = SECRET; });
  it("accepts the bearer header", () => expect(authorised(req("http://x/api/cycle", { authorization: "Bearer " + SECRET }))).toBe(true));
  it("accepts ?key= for schedulers without header support", () => expect(authorised(req("http://x/api/cycle?key=" + SECRET))).toBe(true));
  it("rejects no secret, wrong secret and wrong length", () => {
    expect(authorised(req("http://x/api/cycle"))).toBe(false);
    expect(authorised(req("http://x/api/cycle?key=wrong"))).toBe(false);
    expect(authorised(req("http://x/api/cycle", { authorization: "Bearer " + SECRET + "x" }))).toBe(false);
  });
  it("is closed when CRON_SECRET is unset or too short", () => {
    process.env.CRON_SECRET = "short";
    expect(authorised(req("http://x/api/cycle?key=short"))).toBe(false);
    process.env.CRON_SECRET = "";
    expect(authorised(req("http://x/api/cycle?key="))).toBe(false);
    process.env.CRON_SECRET = SECRET;
  });
});
