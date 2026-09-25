import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ConnectionTab } from "./connection-tab";
import type { LLMSettings } from "@shared/schema";

describe("ConnectionTab", () => {
  const mockSettings: LLMSettings = {
    endpoint: "http://127.0.0.1:1234/v1",
    model: "llama2",
    temperature: 0.7,
    useDualModels: false,
    plannerModel: "",
    plannerTemperature: 0.3,
    builderModel: "",
    builderTemperature: 0.5,
    webSearchEnabled: false,
    serperApiKey: "",
    productionMode: true,
    performanceProfile: "balanced" as const,
  };

  it("renders without crashing", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("section-connection")).toBeInTheDocument();
  });

  it("displays server URL input field", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("input-settings-endpoint")).toBeInTheDocument();
  });

  it("displays model input field", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("input-settings-model")).toBeInTheDocument();
  });

  it("displays temperature slider", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("slider-connection-temperature")).toBeInTheDocument();
  });

  it("displays connection status", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={true}
        loadedModel="llama2"
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("text-connection-status")).toBeInTheDocument();
  });

  it("displays test connection button", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("button-test-connection")).toBeInTheDocument();
  });

  it("displays save button", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("button-save-connection")).toBeInTheDocument();
  });

  it("displays temperature value", () => {
    const mockSetSettings = vi.fn();
    const mockCheckConnection = vi.fn();
    const mockSaveConnectionSettings = vi.fn();

    render(
      <ConnectionTab
        settings={mockSettings}
        setSettings={mockSetSettings}
        isConnected={false}
        loadedModel={null}
        isChecking={false}
        checkConnection={mockCheckConnection}
        saveConnectionSettings={mockSaveConnectionSettings}
      />
    );

    expect(screen.getByTestId("text-connection-temperature")).toBeInTheDocument();
  });
});
