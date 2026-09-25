import { BaseService } from "../lib/base-service";
import { getVerifiedApplicationStarters } from "./component-template-registry.service";

interface Template {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  promptStarter: string;
  complexity: "simple" | "medium" | "complex";
  features: string[];
}

const BUILTIN_TEMPLATES: Template[] = [
  {
    id: "todo-app",
    name: "Todo App",
    category: "Productivity",
    description: "A simple todo list application with CRUD operations",
    tags: ["todo", "crud", "beginner"],
    promptStarter: "Build a todo app with add, edit, delete, and mark complete",
    complexity: "simple",
    features: ["Add tasks", "Mark complete", "Delete tasks", "Filter by status"],
  },
  {
    id: "dashboard",
    name: "Analytics Dashboard",
    category: "Business",
    description: "An analytics dashboard with charts and statistics",
    tags: ["dashboard", "analytics", "charts"],
    promptStarter: "Build an analytics dashboard with statistics cards and charts",
    complexity: "medium",
    features: ["Stats cards", "Charts", "Date filters", "Export data"],
  },
  {
    id: "ecommerce-store",
    name: "E-Commerce Store",
    category: "Business",
    description: "Online store with products, cart, and checkout",
    tags: ["ecommerce", "store", "shopping", "cart"],
    promptStarter: "Build an online store with product listing, cart, and checkout",
    complexity: "complex",
    features: ["Product catalog", "Shopping cart", "Checkout", "Order history"],
  },
  {
    id: "chat-app",
    name: "Chat Application",
    category: "Social",
    description: "Real-time messaging app",
    tags: ["chat", "messaging", "real-time"],
    promptStarter: "Build a chat application with real-time messaging",
    complexity: "medium",
    features: ["Send messages", "Message history", "User presence", "Typing indicator"],
  },
  {
    id: "blog-platform",
    name: "Blog Platform",
    category: "Content",
    description: "Blog with posts, categories, and markdown editor",
    tags: ["blog", "content", "markdown", "publishing"],
    promptStarter: "Build a blog platform with a markdown editor",
    complexity: "medium",
    features: ["Create posts", "Markdown editor", "Categories", "Comments"],
  },
  {
    id: "portfolio",
    name: "Portfolio Website",
    category: "Personal",
    description: "Personal portfolio to showcase projects",
    tags: ["portfolio", "personal", "showcase"],
    promptStarter: "Build a portfolio website to showcase my projects",
    complexity: "simple",
    features: ["Project gallery", "About section", "Contact form", "Responsive design"],
  },
];

class TemplateGalleryService extends BaseService {
  private static instance: TemplateGalleryService;
  private templates: Template[] = [...BUILTIN_TEMPLATES];

  private constructor() {
    super("TemplateGalleryService");
  }

  static getInstance(): TemplateGalleryService {
    if (!TemplateGalleryService.instance) {
      TemplateGalleryService.instance = new TemplateGalleryService();
    }
    return TemplateGalleryService.instance;
  }

  destroy(): void {
    this.log("Shutting down TemplateGalleryService");
  }

  getTemplates(): Template[] {
    return this.templates;
  }

  getApplicationStarters() {
    return getVerifiedApplicationStarters();
  }

  getTemplate(id: string): Template | undefined {
    return this.templates.find((t) => t.id === id);
  }

  getTemplatesByCategory(category: string): Template[] {
    return this.templates.filter((t) => t.category.toLowerCase() === category.toLowerCase());
  }

  getCategories(): string[] {
    const categories = new Set(this.templates.map((t) => t.category));
    return Array.from(categories);
  }

  searchTemplates(query: string): Template[] {
    const trimmed = query.trim();
    if (!trimmed) return this.templates;

    const lower = trimmed.toLowerCase();
    return this.templates.filter((t) => {
      return (
        t.name.toLowerCase().includes(lower) ||
        t.description.toLowerCase().includes(lower) ||
        t.category.toLowerCase().includes(lower) ||
        t.tags.some((tag) => tag.toLowerCase().includes(lower))
      );
    });
  }
}

export const templateGalleryService = TemplateGalleryService.getInstance();
