// First-party code only, executed in jsdom's disposable localStorage. This is
// not a security sandbox and does not qualify arbitrary generated code.
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import * as ReactDOM from "react-dom/client";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ts from "typescript";
import { assembleProvenStarter, listProvenStarters } from "./proven-starters.service";
import { processCodeForPreview } from "../../client/src/components/preview/use-preview-data-url";

const instances: Array<ReturnType<typeof ReactDOM.createRoot>> = [];
vi.mock("react-dom/client", async original => {
  const actual = await original<typeof import("react-dom/client")>();
  return { ...actual, createRoot: (element: Element) => {
    const root = actual.createRoot(element);
    instances.push(root);
    return root;
  } };
});

function launch(id: string, instanceId: string) {
  document.body.innerHTML = '<div id="root"></div>';
  const assembled = assembleProvenStarter(id, instanceId);
  const transformed = ts.transpileModule(assembled.code, {
    fileName: "Starter.tsx", compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  });
  act(() => {
    new Function("React", "ReactDOM", "window", "document", "crypto", transformed.outputText)(
      React, ReactDOM, window, document, crypto,
    );
  });
  return assembled;
}

function launchQuickPreview(id: string, instanceId: string) {
  document.body.innerHTML = '<div id="root"></div>';
  const processed = processCodeForPreview(assembleProvenStarter(id, instanceId).code);
  const transformed = ts.transpileModule(processed, {
    fileName: "StarterPreview.tsx", compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  });
  act(() => new Function("React", "ReactDOM", "window", "document", "crypto", transformed.outputText)(
    React, ReactDOM, window, document, crypto,
  ));
}

const ids = ["internal-records", "project-tracker", "workflow-dashboard"] as const;
afterEach(() => {
  act(() => instances.splice(0).forEach(root => root.unmount()));
  cleanup();
  delete (window as Window & { __LOCALFORGE_PREVIEW_STORE__?: unknown }).__LOCALFORGE_PREVIEW_STORE__;
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("first-party starters", () => {
  it("uses parent-controlled preview persistence, not iframe localStorage, and loads independent projects", async () => {
    let projectOne: string | null = null;
    let projectTwo: string | null = null;
    let active = "one";
    Object.defineProperty(window, "__LOCALFORGE_PREVIEW_STORE__", {
      configurable: true, value: {
        read: async () => active === "one" ? projectOne : projectTwo,
        write: async (value: string) => { if (active === "one") projectOne = value; else projectTwo = value; },
      },
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Unsafe storage access"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Unsafe storage access"); });
    launch("internal-records", "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
    fireEvent.change(await screen.findByRole("textbox", { name: "Title" }), { target: { value: "Private one" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Record" }));
    expect(await screen.findByRole("rowheader", { name: "Private one" })).toBeTruthy();
    act(() => instances.splice(0).forEach(root => root.unmount()));
    active = "two";
    launch("internal-records", "4d1889c8-1463-4e0b-81e9-f7e40c411de8");
    expect(await screen.findByText(/Nothing matches yet/)).toBeTruthy();
    expect(screen.queryByRole("rowheader", { name: "Private one" })).toBeNull();
    act(() => instances.splice(0).forEach(root => root.unmount()));
    active = "one";
    launch("internal-records", "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
    expect(await screen.findByRole("rowheader", { name: "Private one" })).toBeTruthy();
    expect(projectOne).toContain("Private one");
    expect(projectTwo).toBeNull();
  });
  it("supports keyboard navigation and labeled actions without pointer input", async () => {
    launch("internal-records", "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Records" }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Settings" }));
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("textbox", { name: "Display name" })).toBeTruthy();
  });
  it("the existing quick-preview normalization mounts the actual starter App", async () => {
    launchQuickPreview("workflow-dashboard", "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
    expect(screen.getByRole("heading", { name: "Workflow dashboard" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Work overview" })).toBeTruthy();
  });
  it("exposes only versioned first-party contracts and reproducible package source", () => {
    expect(listProvenStarters()).toHaveLength(3);
    for (const id of ids) {
      const first = assembleProvenStarter(id, "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
      const second = assembleProvenStarter(id, "98eb5f46-1dc2-48d6-9773-5918a9202aa0");
      expect(first).toEqual(second);
      expect(first.files.find(f => f.path === "package.json")?.content).toContain('"vite": "7.3.5"');
      expect(first.files.find(f => f.path === "localforge-starter.json")?.content).toContain('"sourceSha256"');
      expect(first.metadata.components).toEqual(["StarterNavigation", "StarterForm", "StarterTable", "StarterStatus", "StarterSettings"]);
      expect(first.code).not.toContain("__CONFIG__");
    }
  });

  for (const id of ids) {
    it(`${id} supports accessible CRUD, filter, reload, settings and error states`, async () => {
      const instanceId = "98eb5f46-1dc2-48d6-9773-5918a9202aa0";
      const label = id === "project-tracker" ? "Project" : id === "internal-records" ? "Title" : "Work item";
      const name = `Disposable ${id}`;
      launch(id, instanceId);
      expect(await screen.findByText(/Nothing matches yet/)).toBeTruthy();
      expect(screen.getByRole("navigation", { name: "Sections" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
      expect(screen.getByRole("textbox", { name: label })).toBeTruthy();
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: name } });
      fireEvent.click(screen.getByRole("button", { name: `Add ${id === "project-tracker" ? "Project" : id === "internal-records" ? "Record" : "Work item"}` }));
      expect(await screen.findByRole("rowheader", { name })).toBeTruthy();
      expect(screen.getByRole("status").textContent).toContain("Item added");
      expect(JSON.parse(window.localStorage.getItem(`localforge-starter:${instanceId}`)!).records).toHaveLength(1);

      fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "no match" } });
      expect(screen.getByText(/Nothing matches yet/)).toBeTruthy();
      fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "" } });
      const alternateStatus = id === "internal-records" ? "Archived" : id === "project-tracker" ? "Completed" : "Done";
      fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), { target: { value: alternateStatus } });
      expect(screen.getByText(/Nothing matches yet/)).toBeTruthy();
      fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), { target: { value: "all" } });
      fireEvent.click(screen.getByRole("button", { name: `Edit ${name}` }));
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: `${name} updated` } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByRole("rowheader", { name: `${name} updated` })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
      expect(screen.getByRole("button", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
      fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), { target: { value: "My private tracker" } });
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
      expect(await screen.findByRole("heading", { name: "My private tracker" })).toBeTruthy();

      act(() => instances.splice(0).forEach(root => root.unmount()));
      launch(id, instanceId);
      expect(await screen.findByRole("rowheader", { name: `${name} updated` })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "My private tracker" })).toBeTruthy();
      vi.spyOn(window, "confirm").mockImplementation(() => { throw new Error("Native dialogs are unavailable in isolated previews"); });
      const deleteButton = screen.getByRole("button", { name: `Delete ${name} updated` });
      fireEvent.click(deleteButton);
      expect(screen.getByRole("group", { name: `Delete ${name} updated?` })).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Confirm delete" }));
      expect(JSON.parse(window.localStorage.getItem(`localforge-starter:${instanceId}`)!).records).toHaveLength(1);
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Cancel delete" }));
      expect(screen.queryByRole("button", { name: "Confirm delete" })).toBeNull();
      expect(document.activeElement).toBe(deleteButton);
      expect(screen.getByRole("rowheader", { name: `${name} updated` })).toBeTruthy();
      expect(JSON.parse(window.localStorage.getItem(`localforge-starter:${instanceId}`)!).records).toHaveLength(1);
      await user.keyboard("{Enter}");
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Confirm delete" }));
      await user.keyboard("{Enter}");
      await waitFor(() => expect(JSON.parse(window.localStorage.getItem(`localforge-starter:${instanceId}`)!).records).toHaveLength(0));
      expect(screen.getByText(/Nothing matches yet/)).toBeTruthy();
      expect(JSON.parse(window.localStorage.getItem(`localforge-starter:${instanceId}`)!).records).toHaveLength(0);
    });
  }

  it("does not overwrite persisted records when writes fail", async () => {
    const id = "98eb5f46-1dc2-48d6-9773-5918a9202aa0";
    launch("internal-records", id);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage full"); });
    fireEvent.change(await screen.findByRole("textbox", { name: "Title" }), { target: { value: "A" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Record" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Storage full");
    expect(screen.getByText(/Nothing matches yet/)).toBeTruthy();
  });

  it("does not overwrite unexpected persisted data on load", async () => {
    const id = "98eb5f46-1dc2-48d6-9773-5918a9202aa0";
    localStorage.setItem(`localforge-starter:${id}`, '{"records":[{"id":1}],"title":"bad"}');
    launch("internal-records", id);
    expect((await screen.findByRole("alert")).textContent).toContain("unexpected format");
    expect(localStorage.getItem(`localforge-starter:${id}`)).toContain('"id":1');
  });
});