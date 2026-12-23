import { expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { orthancClient } from "@/services/orthancClient";
import { useStudyLookup } from "../useStudyLookup";

vi.mock("@/services/orthancClient", () => ({ orthancClient: { listStudies: vi.fn() } }));

const record = (uid: string, name: string) => ({
  "0020000D": { vr: "UI", Value: [uid] },
  "00100010": { vr: "PN", Value: [{ Alphabetic: name }] },
});

it("never names another study's patient, even if the server ignores the filter", async () => {
  vi.mocked(orthancClient.listStudies).mockResolvedValue([
    record("1.2.1", "Doe^Jane"),
    record("1.2.2", "Roe^Jim"),
  ]);
  const ids = ["1.2.2", "1.2.3"];
  const { result } = renderHook(() => useStudyLookup(ids));

  await waitFor(() => expect(result.current.studyMap["1.2.2"]).toBeDefined());
  expect(result.current.studyMap["1.2.2"]?.patientName).toContain("Roe");
  // Nor invents one: the caller has to see that nothing is known.
  expect(result.current.studyMap["1.2.3"]).toBeNull();
});
