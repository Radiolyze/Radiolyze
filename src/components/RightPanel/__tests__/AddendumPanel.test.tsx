import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AddendumPanel } from "../AddendumPanel";
import "@/i18n";
import { AUTH_USER_KEY } from "@/lib/authStorage";

const panel = (reportId: string, onAdd = vi.fn(), isFinal = true) => (
  <AddendumPanel reportId={reportId} addenda={[]} isFinal={isFinal} onAdd={onAdd} />
);
const textbox = () => screen.getByRole("textbox", { name: "Addendum" });
const type = (value: string) => fireEvent.change(textbox(), { target: { value } });
const sign = () => act(async () => fireEvent.click(screen.getByText("Sign addendum")));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify({ id: "1", username: "dr.meier" }));
});

describe("AddendumPanel", () => {
  it("is only there for a signed report", () => {
    render(panel("a", vi.fn(), false));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps an addendum in progress with its report", () => {
    const { rerender } = render(panel("a"));
    type("Links, nicht rechts.");

    rerender(panel("b"));
    expect(textbox()).toHaveValue("");

    rerender(panel("a"));
    expect(textbox()).toHaveValue("Links, nicht rechts.");
  });

  it("clears the text only once the addendum was added", async () => {
    const onAdd = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(panel("a", onAdd));
    type(" Links. ");

    await sign();
    expect(onAdd).toHaveBeenCalledWith("Links.", "dr.meier");
    expect(textbox()).toHaveValue(" Links. ");

    await sign();
    expect(textbox()).toHaveValue("");
  });
});
