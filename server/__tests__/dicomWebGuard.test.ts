import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDicomWebGuard, isAllowedDicomWebRequest } from "../dicomWebGuard";

const INSTANCE = "/dicom-web/studies/1.2.3/series/4.5/instances/6.7";

describe("isAllowedDicomWebRequest", () => {
  it.each([
    "/dicom-web/studies",
    "/dicom-web/studies?includefield=all&limit=25",
    "/dicom-web/studies/1.2.3/series?includefield=all",
    `${INSTANCE}/metadata`,
    `${INSTANCE}/frames/1`,
    `${INSTANCE}/frames/1,2,3`,
    `${INSTANCE}/frames/1/rendered`,
    `${INSTANCE}/bulk/7fe00010`,
  ])("lets the viewer read %s", (url) => {
    expect(isAllowedDicomWebRequest("GET", url)).toBe(true);
    expect(isAllowedDicomWebRequest("HEAD", url)).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS", undefined])("refuses %s", (method) => {
    expect(isAllowedDicomWebRequest(method, "/dicom-web/studies")).toBe(false);
  });

  it.each([
    "/dicom-web/../instances/abc",
    "/dicom-web/studies/../../instances/abc",
    "/dicom-web/studies/%2e%2e/%2e%2e/instances/abc",
    "/dicom-web/studies/..%2f..%2finstances/abc",
    "/dicom-web/studies/..\\..\\instances",
    "/dicom-web/studies//../x",
    "/dicom-web/servers",
    "/dicom-web",
    "/dicom-webfoo/studies",
  ])("refuses %s", (url) => {
    expect(isAllowedDicomWebRequest("GET", url)).toBe(false);
  });
});

describe("createDicomWebGuard", () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  /** Runs the guard in a real server whose next handler stands for the proxy. */
  const start = async (session: typeof fetch) => {
    const guard = createDicomWebGuard("http://backend:8000", session);
    server = createServer((req, res) => {
      void guard(req, res, () => res.end("forwarded"));
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  const answering = (status: number) =>
    vi.fn<typeof fetch>(async () => new Response(null, { status }));

  it("forwards a request whose session the backend confirms", async () => {
    const session = answering(204);
    const base = await start(session);

    const response = await fetch(`${base}/dicom-web/studies`, {
      headers: { cookie: "radiolyze_token=abc" },
    });

    expect(await response.text()).toBe("forwarded");
    const [url, init] = session.mock.calls[0];
    expect(String(url)).toBe("http://backend:8000/api/v1/auth/session");
    expect(init?.headers).toEqual({ cookie: "radiolyze_token=abc" });
  });

  it.each([
    [401, 401],
    [403, 403],
    [200, 502], // not the session endpoint's answer, so not a yes
    [302, 502],
    [500, 502],
  ])("does not forward when the backend answers %i", async (backend, expected) => {
    const base = await start(answering(backend));
    const response = await fetch(`${base}/dicom-web/studies`);
    expect(response.status).toBe(expected);
    expect(await response.text()).toBe("");
  });

  it("does not forward when the backend is unreachable", async () => {
    const base = await start(vi.fn<typeof fetch>().mockRejectedValue(new Error("ECONNREFUSED")));
    expect((await fetch(`${base}/dicom-web/studies`)).status).toBe(502);
  });

  it("refuses a write before asking the backend", async () => {
    const session = answering(204);
    const base = await start(session);
    const response = await fetch(`${base}/dicom-web/studies/1.2.3`, { method: "DELETE" });
    expect(response.status).toBe(403);
    expect(session).not.toHaveBeenCalled();
  });

  it("stays out of the way of every other path", async () => {
    const session = answering(401);
    const base = await start(session);
    expect(await (await fetch(`${base}/api/v1/health`)).text()).toBe("forwarded");
    expect(session).not.toHaveBeenCalled();
  });
});
