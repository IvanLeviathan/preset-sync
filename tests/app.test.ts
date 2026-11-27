// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ExperimentalBadge } from "@get-bb/plugin-sdk/app";

function badgeProbe(useBadge: () => ExperimentalBadge | null) {
  return function BadgeProbe() {
    const badge = useBadge();
    return badge === null ? null : createElement("output", { "aria-label": badge.label }, badge.text);
  };
}
import type { SyncStatus } from "../lib/preset";

describe("plugin app registration", { timeout: 15_000 }, () => {
  it("exposes Preset Sync in settings and the sidebar", async () => {
    const app = await loadPluginApp(() => import("../app"));

    expect(app.settingsSections).toEqual([
      expect.objectContaining({ id: "preset-sync", title: "Preset Sync" }),
    ]);
    expect(app.navPanels).toEqual([
      expect.objectContaining({
        id: "preset-sync",
        title: "Preset Sync",
        icon: "Cloud",
        path: "preset-sync",
      }),
    ]);
    expect(app.navPanels[0]?.experimental_useBadge).toBeTypeOf("function");
  });

  it("searches installed plugins by name and saves multiple exclusions without losing existing ones", async () => {
    const app = await loadPluginApp(() => import("../app"));
    const configuration = { ok: true as const, schema: {}, values: { excludePluginSettings: "tasks, other-machine" } };
    const updateSettings = vi.fn()
      .mockRejectedValueOnce(new Error("Could not save exclusions"))
      .mockResolvedValueOnce(configuration);
    const slot = renderSlot(app.settingsSections[0]!, {}, {
      pluginId: "preset-sync",
      sdk: {
        plugins: {
          list: vi.fn().mockResolvedValue({
            plugins: [
              { id: "preset-sync", name: "Preset Sync", hasSettings: true },
              { id: "thread-focus", name: "Thread Focus", hasSettings: true },
              { id: "tasks", name: "Tasks", hasSettings: true },
              { id: "no-settings", name: "No Settings", hasSettings: false },
            ],
          }),
          getSettings: async () => configuration,
          updateSettings,
        },
      },
    });

    try {
      fireEvent.click(slot.getByRole("button", { name: "Choose plugins to exclude" }));
      expect(await screen.findByRole("checkbox", { name: /Tasks/ })).toHaveProperty("checked", true);
      expect(screen.getByRole("checkbox", { name: /other-machine/ })).toHaveProperty("checked", true);
      expect(screen.queryByRole("checkbox", { name: /Preset Sync|No Settings/ })).toBeNull();
      expect(screen.getByRole("button", { name: "Save exclusions" })).toHaveProperty("disabled", true);

      fireEvent.change(screen.getByRole("searchbox", { name: "Search plugins" }), { target: { value: "focus" } });
      expect(screen.queryByRole("checkbox", { name: /Tasks/ })).toBeNull();
      fireEvent.click(screen.getByRole("checkbox", { name: /Thread Focus/ }));
      fireEvent.click(screen.getByRole("button", { name: "Save exclusions" }));
      expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Could not save exclusions");
      expect(screen.getByRole("checkbox", { name: /Thread Focus/ })).toHaveProperty("checked", true);

      fireEvent.click(screen.getByRole("button", { name: "Save exclusions" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(updateSettings).toHaveBeenLastCalledWith({
        pluginId: "preset-sync",
        values: { excludePluginSettings: "other-machine\ntasks\nthread-focus" },
      });
    } finally {
      slot.lifecycle.unmount();
    }
  });

  it("shows directional actions and the exact remote and local changes", async () => {
    const app = await loadPluginApp(() => import("../app"));
    const status: SyncStatus = {
      checkedAt: "2026-09-04T08:00:00.000Z",
      repository: "https://github.com/example/preset.git",
      branch: "main",
      remoteHead: "0123456789abcdef",
      remoteCapturedAt: "2026-09-04T07:00:00.000Z",
      localCapturedAt: "2026-09-04T08:00:00.000Z",
      stagedAt: null,
      changeCount: 1,
      pushChangeCount: 1,
      pullChanges: [
        {
          kind: "plugin-install",
          action: "install",
          target: "remote-plugin",
          summary: "Install remote-plugin from remote-plugin@y5k",
          risk: "full-trust",
        },
      ],
      pushChanges: [
        {
          kind: "appearance",
          action: "update",
          target: "Theme",
          summary: "Record theme dark in the preset",
          risk: "configuration",
        },
      ],
      warnings: [],
      lastOperation: null,
    };
    const slot = renderSlot(
      app.navPanels[0]!,
      { subPath: "" },
      {
        settings: {
          repositoryUrl: status.repository,
          branch: "main",
          backgroundCheckInterval: "5 minutes",
        },
        rpc: {
          sync_status: () => status,
          sync_cached_check: () => ({
            checkedAt: status.checkedAt,
            status,
            error: null,
          }),
        },
      },
    );

    expect(await slot.findByText("Available sync")).toBeTruthy();
    expect(slot.getByText("Install remote-plugin from remote-plugin@y5k")).toBeTruthy();
    expect(slot.getByText("Record theme dark in the preset")).toBeTruthy();
    expect(slot.getByRole("button", { name: /Pull remote/i })).toBeTruthy();
    expect(slot.getByRole("button", { name: /Push local/i })).toBeTruthy();
    slot.lifecycle.unmount();

    const accessory = app.navPanels[0]?.experimental_useBadge;
    if (accessory === undefined) throw new Error("Sidebar accessory is missing");
    const indicator = renderSlot(
      { component: badgeProbe(accessory) },
      {},
      {
        settings: { repositoryUrl: status.repository },
        rpc: {
          sync_cached_check: () => ({
            checkedAt: status.checkedAt,
            status,
            error: null,
          }),
        },
      },
    );
    expect(await indicator.findByText("↓1 ↑1")).toBeTruthy();
    expect(indicator.getByRole("status").getAttribute("aria-label")).toContain("1 remote and 1 local preset changes");
    indicator.lifecycle.unmount();
  });

  it("renders no sidebar indicator while both sides match", async () => {
    const app = await loadPluginApp(() => import("../app"));
    const accessory = app.navPanels[0]?.experimental_useBadge;
    if (accessory === undefined) throw new Error("Sidebar accessory is missing");
    const repository = "https://github.com/example/preset.git";
    const indicator = renderSlot(
      { component: badgeProbe(accessory) },
      {},
      {
        settings: { repositoryUrl: repository },
        rpc: {
          sync_cached_check: () => ({
            checkedAt: "2026-09-04T08:00:00.000Z",
            status: {
              checkedAt: "2026-09-04T08:00:00.000Z",
              repository,
              branch: "main",
              remoteHead: "0123456789abcdef",
              remoteCapturedAt: "2026-09-04T07:00:00.000Z",
              localCapturedAt: "2026-09-04T08:00:00.000Z",
              stagedAt: null,
              changeCount: 0,
              pushChangeCount: 0,
              pullChanges: [],
              pushChanges: [],
              warnings: [],
              lastOperation: null,
            },
            error: null,
          }),
        },
      },
    );

    await waitFor(() => expect(indicator.inspection.rpcCalls).toHaveLength(1));
    expect(indicator.container.textContent).toBe("");
    indicator.lifecycle.unmount();
  });
});
