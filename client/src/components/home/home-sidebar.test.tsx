import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { HomeSidebar } from "./home-sidebar";

vi.mock("@/contexts/experience-level-context", () => ({
  useExperienceLevel: () => ({ isFeatureVisible: () => true }),
}));

vi.mock("@/components/ui/sidebar", () => ({
  Sidebar: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  SidebarContent: ({ children }: any) => <div>{children}</div>,
  SidebarFooter: ({ children }: any) => <div>{children}</div>,
  SidebarGroup: ({ children }: any) => <div>{children}</div>,
  SidebarGroupContent: ({ children }: any) => <div>{children}</div>,
  SidebarGroupLabel: ({ children }: any) => <div>{children}</div>,
  SidebarHeader: ({ children }: any) => <div>{children}</div>,
  SidebarMenu: ({ children }: any) => <div>{children}</div>,
  SidebarMenuButton: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>{children}</button>
  ),
  SidebarMenuItem: ({ children }: any) => <div>{children}</div>,
  SidebarTrigger: ({ children, ...props }: any) => (
    <button {...props}>{children}</button>
  ),
}));

describe("HomeSidebar", () => {
  const defaultProps = {
    activeNav: "Home",
    onNavClick: vi.fn(),
    onCreateProject: vi.fn(),
  };

  it("renders sidebar", () => {
    render(<HomeSidebar {...defaultProps} />);
    expect(screen.getByTestId("nav-sidebar")).toBeInTheDocument();
  });

  it("renders create app button", () => {
    render(<HomeSidebar {...defaultProps} />);
    expect(screen.getByTestId("button-create-app")).toBeInTheDocument();
    expect(screen.getByText("Create App")).toBeInTheDocument();
  });

  it("calls onCreateProject when create button clicked", () => {
    render(<HomeSidebar {...defaultProps} />);
    fireEvent.click(screen.getByTestId("button-create-app"));
    expect(defaultProps.onCreateProject).toHaveBeenCalled();
  });

  it("renders nav items", () => {
    render(<HomeSidebar {...defaultProps} />);
    expect(screen.getByTestId("nav-home")).toBeInTheDocument();
    expect(screen.getByTestId("nav-projects")).toBeInTheDocument();
    expect(screen.getByTestId("nav-agents")).toBeInTheDocument();
  });

  it("calls onNavClick when nav item is clicked", () => {
    render(<HomeSidebar {...defaultProps} />);
    fireEvent.click(screen.getByTestId("nav-projects"));
    expect(defaultProps.onNavClick).toHaveBeenCalledWith("Projects");
  });

  it("renders logo", () => {
    render(<HomeSidebar {...defaultProps} />);
    expect(screen.getByTestId("img-logo")).toBeInTheDocument();
  });
});
