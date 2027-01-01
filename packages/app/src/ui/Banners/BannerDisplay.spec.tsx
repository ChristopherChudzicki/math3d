import React, { act } from "react";
import { renderHook, screen } from "@testing-library/react";
import user from "@testing-library/user-event";
import { BannersProvider, useBanners } from "./BannerContext";
import BannerDisplay from "./BannerDisplay";

const Wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <BannersProvider>
    <BannerDisplay />
    {children}
  </BannersProvider>
);

describe("BannerDisplay and useBanners", () => {
  test("multiple banners are shown stacked", async () => {
    const { result } = renderHook(useBanners, { wrapper: Wrapper });
    act(() => {
      result.current.show({ id: "a", severity: "warning", content: "First" });
      result.current.show({ id: "b", severity: "info", content: "Second" });
    });

    expect(await screen.findByText("First")).toBeVisible();
    expect(await screen.findByText("Second")).toBeVisible();
  });

  test("calling show() again with an id already present is a no-op", async () => {
    const { result } = renderHook(useBanners, { wrapper: Wrapper });
    act(() => {
      result.current.show({ id: "a", severity: "warning", content: "First" });
      result.current.show({ id: "a", severity: "warning", content: "Second" });
    });

    expect(await screen.findByText("First")).toBeVisible();
    expect(screen.queryByText("Second")).not.toBeInTheDocument();
  });

  test("dismissing removes only that banner", async () => {
    const { result } = renderHook(useBanners, { wrapper: Wrapper });
    act(() => {
      result.current.show({
        id: "a",
        severity: "warning",
        content: "First",
        ariaLabel: "Dismiss first",
      });
      result.current.show({ id: "b", severity: "info", content: "Second" });
    });

    await user.click(screen.getByRole("button", { name: "Dismiss first" }));

    expect(screen.queryByText("First")).not.toBeInTheDocument();
    expect(screen.getByText("Second")).toBeVisible();
  });

  test("show and dismiss throw errors without BannersProvider", () => {
    const { result } = renderHook(useBanners);
    expect(() =>
      result.current.show({ id: "a", severity: "warning", content: "Hi" }),
    ).toThrow();
    expect(() => result.current.dismiss("a")).toThrow();
  });
});
