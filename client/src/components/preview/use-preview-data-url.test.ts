import { describe, expect, it } from "vitest";
import { processCodeForPreview } from "./use-preview-data-url";

describe("multi-component starter quick preview", () => {
  it("renders App instead of the first reusable component", () => {
    const result = processCodeForPreview(`function StarterNavigation(){return null;}
      function App(){return <main>Private records</main>}`);
    expect(result).toContain("root.render(React.createElement(App))");
    expect(result).not.toContain("React.createElement(StarterNavigation)");
  });
  it("keeps an existing root mount instead of mounting twice", () => {
    const result = processCodeForPreview(`function StarterNavigation(){return null;}
      function App(){return <main>Private records</main>}
      ReactDOM.createRoot(document.getElementById("root")).render(<App />);`);
    expect(result).toContain("createRoot(document.getElementById");
    expect(result).not.toContain("root.render(React.createElement(App))");
  });
});