import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CloudTab, DEFAULT_CLOUD_SETTINGS } from "./cloud-tab";

describe("CloudTab", () => {
  it("renders without crashing", () => {
    const mockSetCloudSettings = vi.fn();
    const mockToggleApiKeyVisibility = vi.fn();
    const mockTestCloudConnection = vi.fn();
    const mockUpdateCloudProvider = vi.fn();
    const mockSaveCloudSettings = vi.fn();

    render(
      <CloudTab
        cloudSettings={DEFAULT_CLOUD_SETTINGS}
        setCloudSettings={mockSetCloudSettings}
        showApiKeys={{}}
        toggleApiKeyVisibility={mockToggleApiKeyVisibility}
        testingProvider={null}
        testResults={{}}
        testCloudConnection={mockTestCloudConnection}
        updateCloudProvider={mockUpdateCloudProvider}
        saveCloudSettings={mockSaveCloudSettings}
      />
    );

    expect(screen.getByTestId("section-cloud")).toBeInTheDocument();
  });

  it("displays cloud settings section with provider controls", () => {
    const mockSetCloudSettings = vi.fn();
    const mockToggleApiKeyVisibility = vi.fn();
    const mockTestCloudConnection = vi.fn();
    const mockUpdateCloudProvider = vi.fn();
    const mockSaveCloudSettings = vi.fn();

    render(
      <CloudTab
        cloudSettings={DEFAULT_CLOUD_SETTINGS}
        setCloudSettings={mockSetCloudSettings}
        showApiKeys={{}}
        toggleApiKeyVisibility={mockToggleApiKeyVisibility}
        testingProvider={null}
        testResults={{}}
        testCloudConnection={mockTestCloudConnection}
        updateCloudProvider={mockUpdateCloudProvider}
        saveCloudSettings={mockSaveCloudSettings}
      />
    );

    expect(screen.getByTestId("switch-settings-use-cloud")).toBeInTheDocument();
  });

  it("renders cloud LLM providers heading", () => {
    const mockSetCloudSettings = vi.fn();
    const mockToggleApiKeyVisibility = vi.fn();
    const mockTestCloudConnection = vi.fn();
    const mockUpdateCloudProvider = vi.fn();
    const mockSaveCloudSettings = vi.fn();

    render(
      <CloudTab
        cloudSettings={DEFAULT_CLOUD_SETTINGS}
        setCloudSettings={mockSetCloudSettings}
        showApiKeys={{}}
        toggleApiKeyVisibility={mockToggleApiKeyVisibility}
        testingProvider={null}
        testResults={{}}
        testCloudConnection={mockTestCloudConnection}
        updateCloudProvider={mockUpdateCloudProvider}
        saveCloudSettings={mockSaveCloudSettings}
      />
    );

    expect(screen.getAllByText(/Cloud LLM Providers/i).length).toBeGreaterThan(0);
  });

  it("visibly asks for re-entry when a browser-only key has no server confirmation", () => {
    render(
      <CloudTab
        cloudSettings={DEFAULT_CLOUD_SETTINGS}
        reentryProviders={["custom"]}
        setCloudSettings={vi.fn()}
        showApiKeys={{}}
        toggleApiKeyVisibility={vi.fn()}
        testingProvider={null}
        testResults={{}}
        testCloudConnection={vi.fn()}
        updateCloudProvider={vi.fn()}
        saveCloudSettings={vi.fn()}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Re-enter the key for custom");
  });
});
