import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { getListenConfig, localAccess } from "./local-access";

function appFor(mode: "local" | "replit" = "local") {
  const app = express();
  app.use(localAccess({ mode, host: mode === "local" ? "127.0.0.1" : "0.0.0.0", port: 5000 }));
  app.all(/.*/, (_req, res) => res.status(204).end());
  return app;
}

describe("listen configuration", () => {
  it("binds only loopback locally in both development and production", () => {
    for (const NODE_ENV of ["development", "production"]) {
      expect(getListenConfig({ ...{ NODE_ENV }, PORT: "5050" })).toEqual({
        mode: "local", host: "127.0.0.1", port: 5050,
      });
    }
    expect(getListenConfig({})).toEqual({ mode: "local", host: "127.0.0.1", port: 5000 });
  });

  it("preserves Replit preview bind without relying on NODE_ENV", () => {
    expect(getListenConfig({ REPL_ID: "present", PORT: "5000" })).toEqual({
      mode: "replit", host: "0.0.0.0", port: 5000,
    });
  });

  it.each(["0", "65536", "-1", "5000abc", "NaN"])("rejects invalid PORT %s", PORT => {
    expect(() => getListenConfig({ PORT })).toThrow("PORT");
  });
});

describe("local request boundary (in-memory routes; no database)", () => {
  const app = appFor();
  const api = "/api/projects";

  it.each(["localhost:5000", "127.0.0.1:5000", "[::1]:5000"])(
    "accepts local API browser requests on %s",
    async host => {
      expect((await request(app).post(api).set("Host", host)
        .set("Origin", `http://${host}`).set("Sec-Fetch-Site", "same-origin")
        .set("Content-Type", "text/plain").send("payload")).status).toBe(204);
      expect((await request(app).get(api).set("Host", host)
        .set("Origin", `http://${host}`).set("Sec-Fetch-Site", "same-origin")).status).toBe(204);
      // CLI tools normally send Host but no browser-specific headers.
      expect((await request(app).post(api).set("Host", host).send("payload")).status).toBe(204);
    },
  );

  it.each([
    "attacker.example:5000", "localhost.evil.example:5000",
    "127.1:5000", "0.0.0.0:5000", "[::ffff:127.0.0.1]:5000",
    "localhost:9999", "localhost", "localhost.:5000",
    "localhost:5000@evil.example", "localhost:5000,evil.example",
  ])("rejects hostile or unexpected Host %s, even without Origin", async host => {
    expect((await request(app).get(api).set("Host", host)).status).toBe(403);
    expect((await request(app).get("/").set("Host", host)).status).toBe(403);
  });

  it.each([
    "null", "https://localhost:5000", "http://attacker.example:5000",
    "http://localhost.evil.example:5000", "http://127.0.0.1:5000",
    "http://localhost:9999", "http://localhost:5000/",
    "http://user@localhost:5000", "http://localhost:5000/path",
    "http://localhost:5000,http://attacker.example",
    "garbage",
  ])("rejects malformed or nonmatching Origin %s for safe and unsafe API", async origin => {
    for (const method of ["get", "post"] as const) {
      expect((await request(app)[method](api).set("Host", "localhost:5000")
        .set("Origin", origin)).status).toBe(403);
    }
  });

  it.each(["cross-site", "same-site", "invalid"])(
    "rejects browser %s Fetch Metadata even without Origin", async site => {
      for (const method of ["get", "post"] as const) {
        expect((await request(app)[method](api).set("Host", "localhost:5000")
          .set("Sec-Fetch-Site", site)).status).toBe(403);
      }
    },
  );

  it("permits a user-initiated safe API navigation but not unsafe one", async () => {
    expect((await request(app).get(api).set("Host", "localhost:5000")
      .set("Sec-Fetch-Site", "none")).status).toBe(204);
    expect((await request(app).post(api).set("Host", "localhost:5000")
      .set("Sec-Fetch-Site", "none").send("payload")).status).toBe(403);
  });

  it("rejects cross-origin unsafe non-API requests regardless of content type", async () => {
    for (const contentType of ["application/x-www-form-urlencoded", "text/plain", "application/json"]) {
      expect((await request(app).post("/other").set("Host", "localhost:5000")
        .set("Origin", "http://evil.example").set("Content-Type", contentType)
        .send("payload")).status).toBe(403);
    }
  });

  it("does not impose a localhost Host policy on Replit proxied preview", async () => {
    const preview = appFor("replit");
    expect((await request(preview).post(api).set("Host", "preview.example")
      .set("Origin", "https://preview.example").send("payload")).status).toBe(204);
  });
});