import { afterEach, expect, it, vi } from "vitest";
import { orthancClient } from "@/services/orthancClient";

afterEach(() => vi.unstubAllGlobals());

it("keeps the patient filter when it retries without the extra fields", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, json: async () => [] });
  vi.stubGlobal("fetch", fetchMock);

  await orthancClient.listStudies({ patientId: "P1" });

  const [first, second] = fetchMock.mock.calls.map(([url]) => new URL(url).searchParams);
  expect(first.get("includefield")).toBe("00081030");
  expect(first.has("limit")).toBe(false);
  expect([...second]).toEqual([["PatientID", "P1"]]);
});
