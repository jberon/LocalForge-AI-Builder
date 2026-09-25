import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { TemplateGallery } from "./template-gallery";

const useQuery = vi.fn();
const useMutation = vi.fn();
const apiRequest = vi.fn();
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: any) => useQuery(options), useMutation: (options: any) => useMutation(options) }));
vi.mock("@/lib/queryClient", () => ({
  apiRequest: (...args: any[]) => apiRequest(...args),
  queryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/save-as-template-dialog", () => ({ SaveAsTemplateDialog: () => null }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("starter selection in existing template gallery", () => {
  it("shows read-only preview, provenance and separate user/legacy templates, then creates starter without an LLM call", async () => {
    const onSelectProject = vi.fn();
    useQuery.mockImplementation(({ queryKey }: { queryKey: string[] }) => ({
      isLoading: false, isError: false, data: queryKey[0] === "/api/proven-starters" ? [{
        id: "internal-records", name: "Internal records", version: "1.0.0", category: "productivity",
        description: "Private records", provenance: "localforge-first-party",
        storage: "browser-localStorage", screens: ["Records", "Settings"], fields: ["Title", "Details", "Status"],
        statuses: ["Open", "Archived"], compatibility: "React 18", evidence: "contract suite",
        dependencies: { react: "18.3.1" }, components: [], releaseSha256: "abc",
      }] : queryKey[0] === "/api/project-templates" ? [{
        id: "user-1", name: "My template", category: "other", description: "Saved project", usageCount: 0,
      }] : [{ id: "legacy-1", name: "Prompt starter", category: "other", description: "Prompt only", difficulty: "beginner", usageCount: 0 }],
    }));
    useMutation.mockImplementation((options: any) => ({
      isPending: false, mutate: async (value: any) => {
        const result = await options.mutationFn(value);
        options.onSuccess?.(result);
      },
    }));
    apiRequest.mockResolvedValue({ json: () => Promise.resolve({ id: "created-project", name: "Internal records" }) });
    render(<TemplateGallery onSelectTemplate={vi.fn()} onSelectProject={onSelectProject} />);
    expect(screen.getByTestId("card-starter-internal-records")).toBeTruthy();
    expect(screen.getByTestId("card-user-template-user-1")).toBeTruthy();
    expect(screen.getByTestId("card-template-legacy-1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-preview-starter-internal-records"));
    expect(screen.getByText(/Read-only starter preview/)).toBeTruthy();
    expect(screen.getByText(/Clearing site data deletes records/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-use-starter-internal-records"));
    await vi.waitFor(() => expect(onSelectProject).toHaveBeenCalledWith("created-project"));
    expect(apiRequest).toHaveBeenCalledWith("POST", "/api/proven-starters/internal-records/use", { name: "Internal records" });
  });
});