import { BaseService, ManagedMap } from "../lib/base-service";
import { listProvenStarters } from "./proven-starters.service";

export interface ComponentTemplate {
  id: string;
  name: string;
  category: "layout" | "navigation" | "form" | "list" | "card" | "modal" | "crud" | "auth" | "chart" | "hero" | "footer" | "sidebar" | "data-table" | "search" | "notification";
  description: string;
  tags: string[];
  code: string;
  props: string[];
  dependencies: string[];
  complexity: "simple" | "moderate" | "complex";
  successRate: number;
}

export interface CompositionResult {
  composedCode: string;
  templatesUsed: string[];
  customizationHints: string[];
  estimatedComplexity: "simple" | "moderate" | "complex";
}

// First-party application packages are separate from the legacy snippet
// successRate heuristic. Expose them through the existing registry instead of
// treating keyword-matched, unverified snippets as vetted components.
export function getVerifiedApplicationStarters() {
  return listProvenStarters();
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  layout: ["layout", "page", "container", "wrapper", "grid", "responsive"],
  navigation: ["nav", "navigation", "menu", "header", "topbar", "navbar"],
  form: ["form", "input", "validation", "submit", "field", "email", "password"],
  list: ["list", "items", "collection", "array", "entries"],
  card: ["card", "tile", "panel", "box", "grid"],
  modal: ["modal", "dialog", "popup", "overlay", "confirm"],
  crud: ["crud", "create", "read", "update", "delete", "manage", "add", "edit", "remove"],
  auth: ["auth", "login", "signup", "register", "sign in", "sign up", "authentication"],
  chart: ["chart", "graph", "analytics", "visualization", "data viz"],
  hero: ["hero", "landing", "banner", "headline", "cta", "call to action"],
  footer: ["footer", "bottom", "copyright"],
  sidebar: ["sidebar", "side nav", "drawer", "side panel"],
  "data-table": ["table", "data table", "sortable", "paginated", "columns", "rows"],
  search: ["search", "filter", "find", "query", "lookup", "debounce"],
  notification: ["notification", "toast", "alert", "message", "snackbar"],
};

const COMPONENT_TEMPLATES: Omit<ComponentTemplate, "id">[] = [
  {
    name: "sidebar-layout",
    category: "sidebar",
    description: "A responsive sidebar + main content layout with navigation state",
    tags: ["sidebar", "layout", "navigation", "responsive", "menu"],
    props: ["menuItems", "title"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.94,
    code: `function SidebarItem({ label, icon, active, onClick }) {
  return (
    <div
      onClick={onClick}
      style={{
        padding: "10px 16px",
        cursor: "pointer",
        backgroundColor: active ? "#e0e7ff" : "transparent",
        borderRadius: "6px",
        margin: "2px 8px",
        display: "flex",
        alignItems: "center",
        gap: "10px",
        fontWeight: active ? "600" : "400",
        color: active ? "#3730a3" : "#374151",
        transition: "background-color 0.15s",
      }}
    >
      <span>{icon}</span>
      <span>{label}</span>
    </div>
  );
}

function App() {
  const [activeItem, setActiveItem] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const menuItems = [
    { id: "dashboard", label: "Dashboard", icon: "\\u{1F4CA}" },
    { id: "projects", label: "Projects", icon: "\\u{1F4C1}" },
    { id: "tasks", label: "Tasks", icon: "\\u{2705}" },
    { id: "settings", label: "Settings", icon: "\\u{2699}" },
  ];

  return (
    <div style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif" }}>
      {sidebarOpen && (
        <aside style={{
          width: "240px",
          borderRight: "1px solid #e5e7eb",
          backgroundColor: "#f9fafb",
          padding: "16px 0",
          display: "flex",
          flexDirection: "column",
        }}>
          <div style={{ padding: "0 16px 16px", fontWeight: "700", fontSize: "18px", color: "#111827" }}>
            MyApp
          </div>
          <nav style={{ flex: 1 }}>
            {menuItems.map(item => (
              <SidebarItem
                key={item.id}
                label={item.label}
                icon={item.icon}
                active={activeItem === item.id}
                onClick={() => setActiveItem(item.id)}
              />
            ))}
          </nav>
        </aside>
      )}
      <main style={{ flex: 1, padding: "24px", overflow: "auto" }}>
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          style={{ marginBottom: "16px", padding: "6px 12px", border: "1px solid #d1d5db", borderRadius: "6px", cursor: "pointer", backgroundColor: "#fff" }}
        >
          {sidebarOpen ? "Close Sidebar" : "Open Sidebar"}
        </button>
        <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "16px" }}>
          {menuItems.find(i => i.id === activeItem)?.label || "Dashboard"}
        </h1>
        <p style={{ color: "#6b7280" }}>Content for {activeItem} goes here.</p>
      </main>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "top-nav-layout",
    category: "navigation",
    description: "A top navigation bar layout with logo area and nav links",
    tags: ["navigation", "navbar", "header", "topbar", "responsive", "links"],
    props: ["logoText", "navLinks"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function App() {
  const [activeLink, setActiveLink] = useState("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    { id: "home", label: "Home" },
    { id: "features", label: "Features" },
    { id: "pricing", label: "Pricing" },
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];

  return (
    <div style={{ fontFamily: "system-ui, sans-serif" }}>
      <nav style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "12px 24px",
        borderBottom: "1px solid #e5e7eb",
        backgroundColor: "#fff",
        position: "sticky",
        top: 0,
        zIndex: 50,
      }}>
        <div style={{ fontWeight: "700", fontSize: "20px", color: "#111827" }}>
          MyApp
        </div>
        <div style={{ display: "flex", gap: "4px" }}>
          {navLinks.map(link => (
            <button
              key={link.id}
              onClick={() => setActiveLink(link.id)}
              style={{
                padding: "8px 16px",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                backgroundColor: activeLink === link.id ? "#e0e7ff" : "transparent",
                color: activeLink === link.id ? "#3730a3" : "#374151",
                fontWeight: activeLink === link.id ? "600" : "400",
                fontSize: "14px",
              }}
            >
              {link.label}
            </button>
          ))}
        </div>
      </nav>
      <main style={{ padding: "32px 24px", maxWidth: "1200px", margin: "0 auto" }}>
        <h1 style={{ fontSize: "28px", fontWeight: "700", marginBottom: "16px" }}>
          {navLinks.find(l => l.id === activeLink)?.label}
        </h1>
        <p style={{ color: "#6b7280" }}>Page content for {activeLink} appears here.</p>
      </main>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "crud-list",
    category: "crud",
    description: "A list with add/edit/delete operations using useState",
    tags: ["crud", "list", "add", "edit", "delete", "manage", "items"],
    props: ["initialItems"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.93,
    code: `function App() {
  const [items, setItems] = useState([
    { id: 1, title: "First item", description: "Description for first item" },
    { id: 2, title: "Second item", description: "Description for second item" },
  ]);
  const [editingId, setEditingId] = useState(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const addItem = () => {
    if (!newTitle.trim()) return;
    setItems(prev => [...prev, {
      id: Date.now(),
      title: newTitle.trim(),
      description: newDesc.trim(),
    }]);
    setNewTitle("");
    setNewDesc("");
  };

  const deleteItem = (id) => {
    setItems(prev => prev.filter(item => item.id !== id));
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description);
  };

  const saveEdit = (id) => {
    setItems(prev => prev.map(item =>
      item.id === id ? { ...item, title: editTitle, description: editDesc } : item
    ));
    setEditingId(null);
  };

  const cancelEdit = () => setEditingId(null);

  const inputStyle = { padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", width: "100%" };
  const btnStyle = { padding: "8px 16px", border: "none", borderRadius: "6px", cursor: "pointer", fontSize: "14px", fontWeight: "500" };

  return (
    <div style={{ maxWidth: "600px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Item Manager</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "24px", padding: "16px", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
        <input style={inputStyle} placeholder="Title" value={newTitle} onChange={e => setNewTitle(e.target.value)} />
        <input style={inputStyle} placeholder="Description" value={newDesc} onChange={e => setNewDesc(e.target.value)} />
        <button onClick={addItem} style={{ ...btnStyle, backgroundColor: "#3b82f6", color: "#fff" }}>Add Item</button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {items.map(item => (
          <div key={item.id} style={{ padding: "12px 16px", border: "1px solid #e5e7eb", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            {editingId === item.id ? (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px" }}>
                <input style={inputStyle} value={editTitle} onChange={e => setEditTitle(e.target.value)} />
                <input style={inputStyle} value={editDesc} onChange={e => setEditDesc(e.target.value)} />
                <div style={{ display: "flex", gap: "6px" }}>
                  <button onClick={() => saveEdit(item.id)} style={{ ...btnStyle, backgroundColor: "#10b981", color: "#fff" }}>Save</button>
                  <button onClick={cancelEdit} style={{ ...btnStyle, backgroundColor: "#e5e7eb" }}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: "600" }}>{item.title}</div>
                  <div style={{ fontSize: "13px", color: "#6b7280" }}>{item.description}</div>
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button onClick={() => startEdit(item)} style={{ ...btnStyle, backgroundColor: "#e0e7ff", color: "#3730a3" }}>Edit</button>
                  <button onClick={() => deleteItem(item.id)} style={{ ...btnStyle, backgroundColor: "#fee2e2", color: "#dc2626" }}>Delete</button>
                </div>
              </>
            )}
          </div>
        ))}
        {items.length === 0 && <p style={{ textAlign: "center", color: "#9ca3af", padding: "24px" }}>No items yet. Add one above.</p>}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "search-filter",
    category: "search",
    description: "Search input with debounced filtering",
    tags: ["search", "filter", "debounce", "query", "find", "lookup"],
    props: ["items", "searchKey"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.95,
    code: `function App() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const allItems = useMemo(() => [
    { id: 1, name: "React Framework", category: "Frontend" },
    { id: 2, name: "Node.js Runtime", category: "Backend" },
    { id: 3, name: "PostgreSQL Database", category: "Database" },
    { id: 4, name: "TypeScript Language", category: "Language" },
    { id: 5, name: "Express Server", category: "Backend" },
    { id: 6, name: "Tailwind CSS", category: "Styling" },
    { id: 7, name: "GraphQL API", category: "API" },
    { id: 8, name: "Redis Cache", category: "Database" },
  ], []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const filtered = useMemo(() => {
    if (!debouncedQuery.trim()) return allItems;
    const lower = debouncedQuery.toLowerCase();
    return allItems.filter(item =>
      item.name.toLowerCase().includes(lower) ||
      item.category.toLowerCase().includes(lower)
    );
  }, [debouncedQuery, allItems]);

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "16px" }}>Search Items</h1>
      <input
        type="text"
        placeholder="Search by name or category..."
        value={query}
        onChange={e => setQuery(e.target.value)}
        style={{ width: "100%", padding: "10px 14px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", marginBottom: "16px", boxSizing: "border-box" }}
      />
      <p style={{ fontSize: "13px", color: "#6b7280", marginBottom: "12px" }}>{filtered.length} result(s)</p>
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        {filtered.map(item => (
          <div key={item.id} style={{ padding: "10px 14px", border: "1px solid #e5e7eb", borderRadius: "6px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: "500" }}>{item.name}</span>
            <span style={{ fontSize: "12px", padding: "2px 8px", backgroundColor: "#f3f4f6", borderRadius: "12px", color: "#6b7280" }}>{item.category}</span>
          </div>
        ))}
        {filtered.length === 0 && <p style={{ textAlign: "center", color: "#9ca3af", padding: "24px" }}>No results found.</p>}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "form-validated",
    category: "form",
    description: "A form with validation state and error messages",
    tags: ["form", "validation", "input", "errors", "submit", "fields"],
    props: ["fields", "onSubmit"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.92,
    code: `function App() {
  const [formData, setFormData] = useState({ name: "", email: "", message: "" });
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const validate = useCallback(() => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = "Name is required";
    if (!formData.email.trim()) newErrors.email = "Email is required";
    else if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(formData.email)) newErrors.email = "Invalid email format";
    if (!formData.message.trim()) newErrors.message = "Message is required";
    else if (formData.message.trim().length < 10) newErrors.message = "Message must be at least 10 characters";
    return newErrors;
  }, [formData]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length === 0) {
      setSubmitted(true);
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => { const next = { ...prev }; delete next[field]; return next; });
    }
  };

  const inputStyle = { width: "100%", padding: "10px 12px", border: "1px solid", borderRadius: "6px", fontSize: "14px", boxSizing: "border-box" };

  if (submitted) {
    return (
      <div style={{ maxWidth: "480px", margin: "40px auto", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "40px 16px" }}>
        <div style={{ fontSize: "48px", marginBottom: "16px" }}>\\u2705</div>
        <h2 style={{ fontSize: "20px", fontWeight: "600", marginBottom: "8px" }}>Form Submitted!</h2>
        <p style={{ color: "#6b7280" }}>Thank you, {formData.name}.</p>
        <button onClick={() => { setSubmitted(false); setFormData({ name: "", email: "", message: "" }); }}
          style={{ marginTop: "16px", padding: "8px 20px", border: "1px solid #d1d5db", borderRadius: "6px", cursor: "pointer", backgroundColor: "#fff" }}>
          Submit Another
        </button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "480px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Contact Form</h1>
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", marginBottom: "4px" }}>Name</label>
          <input style={{ ...inputStyle, borderColor: errors.name ? "#ef4444" : "#d1d5db" }}
            value={formData.name} onChange={e => handleChange("name", e.target.value)} placeholder="Your name" />
          {errors.name && <p style={{ color: "#ef4444", fontSize: "12px", marginTop: "4px" }}>{errors.name}</p>}
        </div>
        <div>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", marginBottom: "4px" }}>Email</label>
          <input style={{ ...inputStyle, borderColor: errors.email ? "#ef4444" : "#d1d5db" }}
            type="email" value={formData.email} onChange={e => handleChange("email", e.target.value)} placeholder="you@example.com" />
          {errors.email && <p style={{ color: "#ef4444", fontSize: "12px", marginTop: "4px" }}>{errors.email}</p>}
        </div>
        <div>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", marginBottom: "4px" }}>Message</label>
          <textarea style={{ ...inputStyle, borderColor: errors.message ? "#ef4444" : "#d1d5db", minHeight: "100px", resize: "vertical" }}
            value={formData.message} onChange={e => handleChange("message", e.target.value)} placeholder="Your message..." />
          {errors.message && <p style={{ color: "#ef4444", fontSize: "12px", marginTop: "4px" }}>{errors.message}</p>}
        </div>
        <button type="submit" style={{ padding: "10px 20px", backgroundColor: "#3b82f6", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500", fontSize: "14px" }}>
          Submit
        </button>
      </form>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "card-grid",
    category: "card",
    description: "A responsive grid of cards with title, description, optional image",
    tags: ["card", "grid", "tile", "responsive", "gallery"],
    props: ["cards"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function CardItem({ title, description, image, tag }) {
  return (
    <div style={{
      border: "1px solid #e5e7eb",
      borderRadius: "8px",
      overflow: "hidden",
      backgroundColor: "#fff",
      transition: "box-shadow 0.15s",
    }}>
      {image && (
        <div style={{ height: "160px", backgroundColor: "#f3f4f6", display: "flex", alignItems: "center", justifyContent: "center", color: "#9ca3af", fontSize: "14px" }}>
          {image}
        </div>
      )}
      <div style={{ padding: "16px" }}>
        {tag && <span style={{ fontSize: "11px", padding: "2px 8px", backgroundColor: "#e0e7ff", color: "#3730a3", borderRadius: "12px", fontWeight: "500" }}>{tag}</span>}
        <h3 style={{ fontSize: "16px", fontWeight: "600", marginTop: tag ? "8px" : "0", marginBottom: "6px" }}>{title}</h3>
        <p style={{ fontSize: "13px", color: "#6b7280", lineHeight: "1.5" }}>{description}</p>
      </div>
    </div>
  );
}

function App() {
  const cards = [
    { id: 1, title: "Getting Started", description: "Learn the basics of building with our platform.", tag: "Guide", image: "Image 1" },
    { id: 2, title: "Advanced Patterns", description: "Explore advanced architecture patterns and best practices.", tag: "Tutorial", image: "Image 2" },
    { id: 3, title: "API Reference", description: "Complete API documentation with examples.", tag: "Docs", image: "Image 3" },
    { id: 4, title: "Community", description: "Join discussions and share your projects.", tag: "Social", image: null },
    { id: 5, title: "Changelog", description: "Latest updates, features, and improvements.", tag: "News", image: null },
    { id: 6, title: "Support", description: "Get help from our team and community.", tag: "Help", image: null },
  ];

  return (
    <div style={{ maxWidth: "1000px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Resources</h1>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "16px" }}>
        {cards.map(card => (
          <CardItem key={card.id} title={card.title} description={card.description} image={card.image} tag={card.tag} />
        ))}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "modal-dialog",
    category: "modal",
    description: "A modal dialog with open/close state and overlay",
    tags: ["modal", "dialog", "popup", "overlay", "confirm", "close"],
    props: ["title", "children", "isOpen", "onClose"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.95,
    code: `function Modal({ isOpen, onClose, title, children }) {
  useEffect(() => {
    const handleEsc = (e) => { if (e.key === "Escape") onClose(); };
    if (isOpen) document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.5)" }} />
      <div style={{
        position: "relative", backgroundColor: "#fff", borderRadius: "12px",
        padding: "24px", width: "90%", maxWidth: "480px", maxHeight: "80vh",
        overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", margin: 0 }}>{title}</h2>
          <button onClick={onClose} style={{ border: "none", background: "none", fontSize: "20px", cursor: "pointer", color: "#6b7280", padding: "4px" }}>
            \\u2715
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function App() {
  const [showModal, setShowModal] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <div style={{ padding: "40px", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Modal Demo</h1>
      <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
        <button onClick={() => setShowModal(true)}
          style={{ padding: "10px 20px", backgroundColor: "#3b82f6", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500" }}>
          Open Info Modal
        </button>
        <button onClick={() => setShowConfirm(true)}
          style={{ padding: "10px 20px", backgroundColor: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500" }}>
          Open Confirm Modal
        </button>
      </div>
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Information">
        <p style={{ color: "#374151", lineHeight: "1.6" }}>This is an informational modal dialog. Press Escape or click outside to close.</p>
        <button onClick={() => setShowModal(false)}
          style={{ marginTop: "16px", padding: "8px 20px", backgroundColor: "#3b82f6", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}>
          Got It
        </button>
      </Modal>
      <Modal isOpen={showConfirm} onClose={() => setShowConfirm(false)} title="Confirm Action">
        <p style={{ color: "#374151", marginBottom: "16px" }}>Are you sure you want to proceed?</p>
        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
          <button onClick={() => setShowConfirm(false)}
            style={{ padding: "8px 16px", border: "1px solid #d1d5db", borderRadius: "6px", cursor: "pointer", backgroundColor: "#fff" }}>
            Cancel
          </button>
          <button onClick={() => { setShowConfirm(false); }}
            style={{ padding: "8px 16px", backgroundColor: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}>
            Confirm
          </button>
        </div>
      </Modal>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "data-table-sortable",
    category: "data-table",
    description: "A sortable, paginated data table",
    tags: ["table", "sort", "pagination", "data", "columns", "rows"],
    props: ["data", "columns", "pageSize"],
    dependencies: [],
    complexity: "complex",
    successRate: 0.91,
    code: `function App() {
  const data = useMemo(() => [
    { id: 1, name: "Alice Johnson", email: "alice@example.com", role: "Admin", status: "Active" },
    { id: 2, name: "Bob Smith", email: "bob@example.com", role: "Editor", status: "Active" },
    { id: 3, name: "Charlie Brown", email: "charlie@example.com", role: "Viewer", status: "Inactive" },
    { id: 4, name: "Diana Prince", email: "diana@example.com", role: "Admin", status: "Active" },
    { id: 5, name: "Eve Davis", email: "eve@example.com", role: "Editor", status: "Active" },
    { id: 6, name: "Frank Miller", email: "frank@example.com", role: "Viewer", status: "Inactive" },
    { id: 7, name: "Grace Lee", email: "grace@example.com", role: "Editor", status: "Active" },
    { id: 8, name: "Hank Wilson", email: "hank@example.com", role: "Viewer", status: "Active" },
  ], []);

  const columns = ["name", "email", "role", "status"];
  const pageSize = 5;

  const [sortKey, setSortKey] = useState(null);
  const [sortDir, setSortDir] = useState("asc");
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const arr = [...data];
    if (sortKey) {
      arr.sort((a, b) => {
        const av = a[sortKey], bv = b[sortKey];
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return arr;
  }, [data, sortKey, sortDir]);

  const paged = sorted.slice(page * pageSize, (page + 1) * pageSize);
  const totalPages = Math.ceil(sorted.length / pageSize);

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const thStyle = { padding: "10px 14px", textAlign: "left", borderBottom: "2px solid #e5e7eb", cursor: "pointer", userSelect: "none", fontSize: "13px", fontWeight: "600", color: "#374151" };
  const tdStyle = { padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontSize: "14px" };

  return (
    <div style={{ maxWidth: "800px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "16px" }}>Users</h1>
      <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {columns.map(col => (
                <th key={col} style={thStyle} onClick={() => toggleSort(col)}>
                  {col.charAt(0).toUpperCase() + col.slice(1)} {sortKey === col ? (sortDir === "asc" ? "\\u2191" : "\\u2193") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map(row => (
              <tr key={row.id}>
                {columns.map(col => (
                  <td key={col} style={tdStyle}>{row[col]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px" }}>
        <span style={{ fontSize: "13px", color: "#6b7280" }}>{sorted.length} total rows</span>
        <div style={{ display: "flex", gap: "6px" }}>
          <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
            style={{ padding: "6px 12px", border: "1px solid #d1d5db", borderRadius: "6px", cursor: page === 0 ? "default" : "pointer", opacity: page === 0 ? 0.5 : 1, backgroundColor: "#fff" }}>
            Prev
          </button>
          <span style={{ padding: "6px 12px", fontSize: "13px" }}>Page {page + 1} of {totalPages}</span>
          <button disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}
            style={{ padding: "6px 12px", border: "1px solid #d1d5db", borderRadius: "6px", cursor: page >= totalPages - 1 ? "default" : "pointer", opacity: page >= totalPages - 1 ? 0.5 : 1, backgroundColor: "#fff" }}>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "hero-section",
    category: "hero",
    description: "A hero section with title, subtitle, CTA button",
    tags: ["hero", "landing", "banner", "headline", "cta", "call to action"],
    props: ["title", "subtitle", "ctaText", "onCtaClick"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.97,
    code: `function App() {
  const [clicked, setClicked] = useState(false);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif" }}>
      <section style={{
        minHeight: "80vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "60px 24px",
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
        color: "#fff",
      }}>
        <h1 style={{ fontSize: "48px", fontWeight: "800", lineHeight: "1.1", maxWidth: "700px", margin: "0 0 16px" }}>
          Build Something Amazing
        </h1>
        <p style={{ fontSize: "18px", maxWidth: "550px", opacity: 0.9, lineHeight: "1.6", margin: "0 0 32px" }}>
          The fastest way to go from idea to production. Start building with our powerful platform today.
        </p>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", justifyContent: "center" }}>
          <button
            onClick={() => setClicked(true)}
            style={{
              padding: "14px 32px", fontSize: "16px", fontWeight: "600",
              backgroundColor: "#fff", color: "#667eea", border: "none",
              borderRadius: "8px", cursor: "pointer",
            }}
          >
            {clicked ? "Welcome!" : "Get Started"}
          </button>
          <button
            style={{
              padding: "14px 32px", fontSize: "16px", fontWeight: "600",
              backgroundColor: "transparent", color: "#fff",
              border: "2px solid rgba(255,255,255,0.5)", borderRadius: "8px", cursor: "pointer",
            }}
          >
            Learn More
          </button>
        </div>
      </section>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "auth-form",
    category: "auth",
    description: "Login/signup form with tab switching",
    tags: ["auth", "login", "signup", "register", "authentication", "password"],
    props: ["onLogin", "onSignup"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.92,
    code: `function App() {
  const [tab, setTab] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!email || !password) { setError("All fields are required"); return; }
    if (tab === "signup") {
      if (!name) { setError("Name is required"); return; }
      if (password !== confirmPassword) { setError("Passwords do not match"); return; }
      if (password.length < 6) { setError("Password must be at least 6 characters"); return; }
      setSuccess("Account created successfully!");
    } else {
      setSuccess("Logged in successfully!");
    }
  };

  const reset = () => { setEmail(""); setPassword(""); setConfirmPassword(""); setName(""); setError(""); setSuccess(""); };
  const switchTab = (t) => { setTab(t); reset(); };

  const inputStyle = { width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", boxSizing: "border-box" };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif", backgroundColor: "#f9fafb" }}>
      <div style={{ width: "100%", maxWidth: "400px", padding: "32px", backgroundColor: "#fff", borderRadius: "12px", boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }}>
        <h1 style={{ textAlign: "center", fontSize: "22px", fontWeight: "700", marginBottom: "24px" }}>Welcome</h1>
        <div style={{ display: "flex", marginBottom: "24px", borderBottom: "2px solid #e5e7eb" }}>
          {["login", "signup"].map(t => (
            <button key={t} onClick={() => switchTab(t)}
              style={{
                flex: 1, padding: "10px", border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "500",
                backgroundColor: "transparent", borderBottom: tab === t ? "2px solid #3b82f6" : "2px solid transparent",
                color: tab === t ? "#3b82f6" : "#6b7280", marginBottom: "-2px",
              }}>
              {t === "login" ? "Log In" : "Sign Up"}
            </button>
          ))}
        </div>
        {error && <div style={{ padding: "8px 12px", backgroundColor: "#fee2e2", color: "#dc2626", borderRadius: "6px", fontSize: "13px", marginBottom: "16px" }}>{error}</div>}
        {success && <div style={{ padding: "8px 12px", backgroundColor: "#dcfce7", color: "#16a34a", borderRadius: "6px", fontSize: "13px", marginBottom: "16px" }}>{success}</div>}
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {tab === "signup" && (
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "500", marginBottom: "4px" }}>Name</label>
              <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="Your name" />
            </div>
          )}
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "500", marginBottom: "4px" }}>Email</label>
            <input style={inputStyle} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: "500", marginBottom: "4px" }}>Password</label>
            <input style={inputStyle} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" />
          </div>
          {tab === "signup" && (
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: "500", marginBottom: "4px" }}>Confirm Password</label>
              <input style={inputStyle} type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Confirm password" />
            </div>
          )}
          <button type="submit" style={{ padding: "10px", backgroundColor: "#3b82f6", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500", fontSize: "14px" }}>
            {tab === "login" ? "Log In" : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "notification-toast",
    category: "notification",
    description: "A toast notification system with auto-dismiss",
    tags: ["notification", "toast", "alert", "message", "snackbar", "auto-dismiss"],
    props: ["position"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.93,
    code: `function App() {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const typeStyles = {
    success: { bg: "#dcfce7", border: "#16a34a", color: "#15803d", icon: "\\u2713" },
    error: { bg: "#fee2e2", border: "#dc2626", color: "#dc2626", icon: "\\u2717" },
    warning: { bg: "#fef3c7", border: "#f59e0b", color: "#b45309", icon: "\\u26A0" },
    info: { bg: "#dbeafe", border: "#3b82f6", color: "#2563eb", icon: "\\u2139" },
  };

  const btnStyle = { padding: "10px 20px", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500", fontSize: "14px", color: "#fff" };

  return (
    <div style={{ padding: "40px", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Notifications</h1>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button onClick={() => addToast("Operation completed successfully!", "success")} style={{ ...btnStyle, backgroundColor: "#16a34a" }}>Success</button>
        <button onClick={() => addToast("Something went wrong.", "error")} style={{ ...btnStyle, backgroundColor: "#dc2626" }}>Error</button>
        <button onClick={() => addToast("Please check your input.", "warning")} style={{ ...btnStyle, backgroundColor: "#f59e0b" }}>Warning</button>
        <button onClick={() => addToast("Here is some useful info.", "info")} style={{ ...btnStyle, backgroundColor: "#3b82f6" }}>Info</button>
      </div>
      <div style={{ position: "fixed", top: "16px", right: "16px", display: "flex", flexDirection: "column", gap: "8px", zIndex: 200, maxWidth: "360px" }}>
        {toasts.map(toast => {
          const s = typeStyles[toast.type] || typeStyles.info;
          return (
            <div key={toast.id} style={{
              padding: "12px 16px", backgroundColor: s.bg, border: "1px solid " + s.border,
              borderRadius: "8px", display: "flex", alignItems: "center", gap: "10px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.1)", animation: "slideIn 0.2s ease",
            }}>
              <span style={{ fontWeight: "700", fontSize: "16px", color: s.color }}>{s.icon}</span>
              <span style={{ flex: 1, fontSize: "14px", color: s.color }}>{toast.message}</span>
              <button onClick={() => removeToast(toast.id)}
                style={{ border: "none", background: "none", cursor: "pointer", color: s.color, fontSize: "16px", padding: "0 2px" }}>
                \\u2715
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "stats-dashboard",
    category: "chart",
    description: "A stats cards row with numbers and trend indicators",
    tags: ["stats", "dashboard", "metrics", "numbers", "trend", "kpi", "analytics"],
    props: ["stats"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function StatCard({ label, value, change, icon }) {
  const isPositive = change >= 0;
  return (
    <div style={{
      flex: "1 1 200px",
      padding: "20px",
      border: "1px solid #e5e7eb",
      borderRadius: "8px",
      backgroundColor: "#fff",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
        <span style={{ fontSize: "13px", color: "#6b7280", fontWeight: "500" }}>{label}</span>
        <span style={{ fontSize: "20px" }}>{icon}</span>
      </div>
      <div style={{ fontSize: "28px", fontWeight: "700", color: "#111827", marginBottom: "4px" }}>{value}</div>
      <div style={{ fontSize: "13px", color: isPositive ? "#16a34a" : "#dc2626" }}>
        {isPositive ? "\\u2191" : "\\u2193"} {Math.abs(change)}% vs last period
      </div>
    </div>
  );
}

function App() {
  const [stats] = useState([
    { label: "Total Revenue", value: "$45,231", change: 12.5, icon: "\\uD83D\\uDCB0" },
    { label: "Active Users", value: "2,350", change: 8.2, icon: "\\uD83D\\uDC65" },
    { label: "Conversion Rate", value: "3.24%", change: -2.1, icon: "\\uD83D\\uDCC8" },
    { label: "Avg. Order Value", value: "$89.50", change: 5.7, icon: "\\uD83D\\uDED2" },
  ]);

  return (
    <div style={{ maxWidth: "1000px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Dashboard</h1>
      <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
        {stats.map((stat, i) => (
          <StatCard key={i} label={stat.label} value={stat.value} change={stat.change} icon={stat.icon} />
        ))}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "pricing-table",
    category: "card",
    description: "A responsive pricing table with tiers and feature comparison",
    tags: ["pricing", "plans", "subscription", "tiers", "features", "comparison"],
    props: ["plans"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.93,
    code: `function PricingCard({ name, price, period, features, highlighted, onSelect }) {
  return (
    <div style={{
      flex: "1 1 280px", maxWidth: "340px", padding: "32px 24px", border: highlighted ? "2px solid #4f46e5" : "1px solid #e5e7eb",
      borderRadius: "12px", backgroundColor: highlighted ? "#eef2ff" : "#fff", position: "relative", textAlign: "center",
    }}>
      {highlighted && <div style={{ position: "absolute", top: "-12px", left: "50%", transform: "translateX(-50%)", backgroundColor: "#4f46e5", color: "#fff", padding: "4px 16px", borderRadius: "12px", fontSize: "12px", fontWeight: "600" }}>Most Popular</div>}
      <h3 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "8px" }}>{name}</h3>
      <div style={{ fontSize: "36px", fontWeight: "800", color: "#111827" }}>\${price}<span style={{ fontSize: "16px", fontWeight: "400", color: "#6b7280" }}>/{period}</span></div>
      <ul style={{ listStyle: "none", padding: 0, margin: "24px 0", textAlign: "left" }}>
        {features.map((f, i) => <li key={i} style={{ padding: "8px 0", borderBottom: "1px solid #f3f4f6", color: "#374151", fontSize: "14px" }}>{f}</li>)}
      </ul>
      <button onClick={onSelect} style={{ width: "100%", padding: "12px", border: "none", borderRadius: "8px", backgroundColor: highlighted ? "#4f46e5" : "#f3f4f6", color: highlighted ? "#fff" : "#374151", fontWeight: "600", cursor: "pointer", fontSize: "15px" }}>Get Started</button>
    </div>
  );
}

function App() {
  const [selected, setSelected] = useState(null);
  const plans = [
    { name: "Starter", price: "$9", period: "mo", features: ["5 Projects", "Basic Analytics", "Email Support", "1GB Storage"], highlighted: false },
    { name: "Pro", price: "$29", period: "mo", features: ["Unlimited Projects", "Advanced Analytics", "Priority Support", "10GB Storage", "API Access"], highlighted: true },
    { name: "Enterprise", price: "$99", period: "mo", features: ["Everything in Pro", "Custom Integrations", "Dedicated Support", "Unlimited Storage", "SSO"], highlighted: false },
  ];

  return (
    <div style={{ maxWidth: "1100px", margin: "60px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <div style={{ textAlign: "center", marginBottom: "48px" }}>
        <h1 style={{ fontSize: "32px", fontWeight: "800" }}>Choose Your Plan</h1>
        <p style={{ color: "#6b7280", marginTop: "8px" }}>Start free, upgrade when you need to</p>
      </div>
      <div style={{ display: "flex", gap: "24px", flexWrap: "wrap", justifyContent: "center" }}>
        {plans.map(p => <PricingCard key={p.name} {...p} onSelect={() => setSelected(p.name)} />)}
      </div>
      {selected && <p style={{ textAlign: "center", marginTop: "24px", color: "#4f46e5", fontWeight: "600" }}>Selected: {selected}</p>}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "tabs-panel",
    category: "navigation",
    description: "A tabbed interface with content panels",
    tags: ["tabs", "panels", "navigation", "switch", "views"],
    props: ["tabs"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function App() {
  const [activeTab, setActiveTab] = useState("overview");
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "features", label: "Features" },
    { id: "settings", label: "Settings" },
  ];
  const content = {
    overview: "Welcome to the overview. Here you can see a summary of your project status and recent activity.",
    features: "Explore the features available in this application including real-time updates and collaboration tools.",
    settings: "Configure your preferences, manage notifications, and adjust display settings here.",
  };

  return (
    <div style={{ maxWidth: "700px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <div style={{ display: "flex", borderBottom: "2px solid #e5e7eb" }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            padding: "12px 24px", border: "none", background: "none", cursor: "pointer", fontWeight: activeTab === tab.id ? "600" : "400",
            color: activeTab === tab.id ? "#4f46e5" : "#6b7280", borderBottom: activeTab === tab.id ? "2px solid #4f46e5" : "2px solid transparent", marginBottom: "-2px", fontSize: "14px",
          }}>{tab.label}</button>
        ))}
      </div>
      <div style={{ padding: "24px 0", color: "#374151", lineHeight: "1.6" }}>{content[activeTab]}</div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "file-upload",
    category: "form",
    description: "A drag-and-drop file upload area with preview",
    tags: ["upload", "file", "drag", "drop", "image", "attachment"],
    props: ["onUpload", "accept"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.90,
    code: `function App() {
  const [files, setFiles] = useState([]);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e) => { e.preventDefault(); setDragging(false); const dropped = Array.from(e.dataTransfer.files); setFiles(prev => [...prev, ...dropped.map(f => ({ name: f.name, size: f.size, type: f.type }))]); };
  const handleDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const handleDragLeave = () => setDragging(false);
  const removeFile = (idx) => setFiles(prev => prev.filter((_, i) => i !== idx));

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "16px" }}>Upload Files</h2>
      <div onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave} style={{
        border: "2px dashed " + (dragging ? "#4f46e5" : "#d1d5db"), borderRadius: "12px", padding: "40px", textAlign: "center",
        backgroundColor: dragging ? "#eef2ff" : "#f9fafb", cursor: "pointer", transition: "all 0.2s",
      }}>
        <div style={{ fontSize: "32px", marginBottom: "8px" }}>\\u{2601}</div>
        <p style={{ color: "#6b7280", fontSize: "14px" }}>Drag and drop files here or click to browse</p>
      </div>
      {files.length > 0 && (
        <div style={{ marginTop: "16px" }}>
          {files.map((f, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", border: "1px solid #e5e7eb", borderRadius: "8px", marginBottom: "8px" }}>
              <div><div style={{ fontWeight: "500", fontSize: "14px" }}>{f.name}</div><div style={{ fontSize: "12px", color: "#9ca3af" }}>{(f.size / 1024).toFixed(1)} KB</div></div>
              <button onClick={() => removeFile(i)} style={{ border: "none", background: "none", color: "#ef4444", cursor: "pointer", fontSize: "18px" }}>\\u{2717}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "accordion",
    category: "layout",
    description: "An expandable/collapsible accordion FAQ section",
    tags: ["accordion", "faq", "expand", "collapse", "questions", "answers"],
    props: ["items"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.95,
    code: `function AccordionItem({ question, answer, isOpen, onToggle }) {
  return (
    <div style={{ borderBottom: "1px solid #e5e7eb" }}>
      <button onClick={onToggle} style={{ width: "100%", padding: "16px 0", border: "none", background: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left" }}>
        <span style={{ fontWeight: "600", fontSize: "15px", color: "#111827" }}>{question}</span>
        <span style={{ fontSize: "20px", color: "#9ca3af", transform: isOpen ? "rotate(45deg)" : "none", transition: "transform 0.2s" }}>+</span>
      </button>
      {isOpen && <div style={{ padding: "0 0 16px", color: "#6b7280", lineHeight: "1.6", fontSize: "14px" }}>{answer}</div>}
    </div>
  );
}

function App() {
  const [openId, setOpenId] = useState(null);
  const items = [
    { id: 1, question: "How do I get started?", answer: "Sign up for a free account and follow our quick start guide to set up your first project in minutes." },
    { id: 2, question: "What payment methods are accepted?", answer: "We accept all major credit cards, PayPal, and bank transfers for annual plans." },
    { id: 3, question: "Can I cancel my subscription?", answer: "Yes, you can cancel anytime from your account settings. Your access continues until the end of the billing period." },
    { id: 4, question: "Is there a free trial?", answer: "Yes, we offer a 14-day free trial with full access to all features. No credit card required." },
  ];

  return (
    <div style={{ maxWidth: "600px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Frequently Asked Questions</h2>
      {items.map(item => <AccordionItem key={item.id} question={item.question} answer={item.answer} isOpen={openId === item.id} onToggle={() => setOpenId(openId === item.id ? null : item.id)} />)}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "timeline",
    category: "list",
    description: "A vertical timeline showing events or steps",
    tags: ["timeline", "history", "steps", "progress", "events", "milestones"],
    props: ["events"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.94,
    code: `function App() {
  const [events] = useState([
    { id: 1, title: "Project Started", date: "Jan 2025", description: "Initial planning and requirements gathering completed.", status: "done" },
    { id: 2, title: "Design Phase", date: "Feb 2025", description: "UI/UX mockups created and approved by stakeholders.", status: "done" },
    { id: 3, title: "Development", date: "Mar 2025", description: "Core features built and integrated with backend services.", status: "current" },
    { id: 4, title: "Testing & QA", date: "Apr 2025", description: "Comprehensive testing and bug fixes before launch.", status: "upcoming" },
    { id: 5, title: "Launch", date: "May 2025", description: "Public release and marketing campaign.", status: "upcoming" },
  ]);

  return (
    <div style={{ maxWidth: "600px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "32px" }}>Project Timeline</h2>
      {events.map((ev, i) => (
        <div key={ev.id} style={{ display: "flex", gap: "16px", paddingBottom: i < events.length - 1 ? "32px" : "0" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ width: "12px", height: "12px", borderRadius: "50%", backgroundColor: ev.status === "done" ? "#16a34a" : ev.status === "current" ? "#4f46e5" : "#d1d5db", border: ev.status === "current" ? "3px solid #c7d2fe" : "none" }} />
            {i < events.length - 1 && <div style={{ width: "2px", flex: 1, backgroundColor: "#e5e7eb", marginTop: "4px" }} />}
          </div>
          <div><div style={{ fontSize: "12px", color: "#9ca3af", marginBottom: "4px" }}>{ev.date}</div><div style={{ fontWeight: "600", fontSize: "15px", color: "#111827", marginBottom: "4px" }}>{ev.title}</div><p style={{ color: "#6b7280", fontSize: "14px", margin: 0, lineHeight: "1.5" }}>{ev.description}</p></div>
        </div>
      ))}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "kanban-board",
    category: "crud",
    description: "A simple kanban board with draggable columns",
    tags: ["kanban", "board", "columns", "tasks", "project", "management", "drag"],
    props: ["columns", "tasks"],
    dependencies: [],
    complexity: "complex",
    successRate: 0.88,
    code: `function TaskCard({ task, onMove, columns, currentCol }) {
  return (
    <div style={{ padding: "12px", backgroundColor: "#fff", border: "1px solid #e5e7eb", borderRadius: "8px", marginBottom: "8px" }}>
      <div style={{ fontWeight: "500", fontSize: "14px", marginBottom: "6px" }}>{task.title}</div>
      <div style={{ fontSize: "12px", color: "#9ca3af", marginBottom: "8px" }}>{task.description}</div>
      <div style={{ display: "flex", gap: "4px" }}>
        {columns.filter(c => c !== currentCol).map(c => (
          <button key={c} onClick={() => onMove(task.id, c)} style={{ fontSize: "11px", padding: "2px 8px", border: "1px solid #d1d5db", borderRadius: "4px", background: "none", cursor: "pointer", color: "#6b7280" }}>{c}</button>
        ))}
      </div>
    </div>
  );
}

function App() {
  const columns = ["To Do", "In Progress", "Done"];
  const [tasks, setTasks] = useState([
    { id: 1, title: "Design homepage", description: "Create wireframes", column: "To Do" },
    { id: 2, title: "Set up database", description: "PostgreSQL schema", column: "In Progress" },
    { id: 3, title: "Write API docs", description: "OpenAPI spec", column: "To Do" },
    { id: 4, title: "Auth system", description: "JWT implementation", column: "Done" },
  ]);
  const [newTask, setNewTask] = useState("");

  const moveTask = (id, col) => setTasks(prev => prev.map(t => t.id === id ? { ...t, column: col } : t));
  const addTask = () => { if (!newTask.trim()) return; setTasks(prev => [...prev, { id: Date.now(), title: newTask, description: "", column: "To Do" }]); setNewTask(""); };

  return (
    <div style={{ maxWidth: "900px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "16px" }}>Kanban Board</h2>
      <div style={{ display: "flex", gap: "8px", marginBottom: "24px" }}>
        <input value={newTask} onChange={e => setNewTask(e.target.value)} onKeyDown={e => e.key === "Enter" && addTask()} placeholder="New task..." style={{ flex: 1, padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px" }} />
        <button onClick={addTask} style={{ padding: "8px 16px", backgroundColor: "#4f46e5", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "500" }}>Add</button>
      </div>
      <div style={{ display: "flex", gap: "16px" }}>
        {columns.map(col => (
          <div key={col} style={{ flex: 1, backgroundColor: "#f9fafb", borderRadius: "8px", padding: "12px", minHeight: "200px" }}>
            <div style={{ fontWeight: "600", fontSize: "14px", marginBottom: "12px", color: "#374151" }}>{col} ({tasks.filter(t => t.column === col).length})</div>
            {tasks.filter(t => t.column === col).map(task => <TaskCard key={task.id} task={task} onMove={moveTask} columns={columns} currentCol={col} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "profile-card",
    category: "card",
    description: "A user profile card with avatar, bio and social links",
    tags: ["profile", "user", "avatar", "bio", "social", "about"],
    props: ["user"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.97,
    code: `function App() {
  const [user] = useState({
    name: "Alex Johnson", role: "Senior Developer", bio: "Passionate about building great products. 10+ years of experience in full-stack development.",
    stats: [{ label: "Projects", value: "142" }, { label: "Followers", value: "8.5K" }, { label: "Following", value: "234" }],
    links: [{ label: "Website", url: "#" }, { label: "GitHub", url: "#" }, { label: "Twitter", url: "#" }],
  });

  return (
    <div style={{ maxWidth: "400px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <div style={{ border: "1px solid #e5e7eb", borderRadius: "12px", overflow: "hidden" }}>
        <div style={{ height: "100px", background: "linear-gradient(135deg, #4f46e5, #7c3aed)" }} />
        <div style={{ padding: "0 24px 24px", textAlign: "center" }}>
          <div style={{ width: "80px", height: "80px", borderRadius: "50%", backgroundColor: "#e0e7ff", border: "4px solid #fff", margin: "-40px auto 12px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "28px", fontWeight: "700", color: "#4f46e5" }}>{user.name.charAt(0)}</div>
          <h3 style={{ fontSize: "20px", fontWeight: "700", margin: "0 0 4px" }}>{user.name}</h3>
          <p style={{ color: "#6b7280", fontSize: "14px", margin: "0 0 12px" }}>{user.role}</p>
          <p style={{ color: "#374151", fontSize: "14px", lineHeight: "1.5", marginBottom: "16px" }}>{user.bio}</p>
          <div style={{ display: "flex", justifyContent: "center", gap: "24px", padding: "16px 0", borderTop: "1px solid #f3f4f6", borderBottom: "1px solid #f3f4f6" }}>
            {user.stats.map(s => <div key={s.label}><div style={{ fontWeight: "700", fontSize: "18px" }}>{s.value}</div><div style={{ fontSize: "12px", color: "#9ca3af" }}>{s.label}</div></div>)}
          </div>
          <div style={{ display: "flex", gap: "8px", marginTop: "16px", justifyContent: "center" }}>
            {user.links.map(l => <a key={l.label} href={l.url} style={{ padding: "6px 14px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", color: "#374151", textDecoration: "none" }}>{l.label}</a>)}
          </div>
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "settings-form",
    category: "form",
    description: "A settings form with toggles, selects and grouped sections",
    tags: ["settings", "preferences", "configuration", "toggle", "switch", "options"],
    props: ["settings"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.91,
    code: `function Toggle({ checked, onChange, label }) {
  return (
    <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", cursor: "pointer" }}>
      <span style={{ fontSize: "14px", color: "#374151" }}>{label}</span>
      <div onClick={() => onChange(!checked)} style={{ width: "44px", height: "24px", borderRadius: "12px", backgroundColor: checked ? "#4f46e5" : "#d1d5db", position: "relative", cursor: "pointer", transition: "background-color 0.2s" }}>
        <div style={{ width: "20px", height: "20px", borderRadius: "50%", backgroundColor: "#fff", position: "absolute", top: "2px", left: checked ? "22px" : "2px", transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
      </div>
    </label>
  );
}

function App() {
  const [settings, setSettings] = useState({ notifications: true, darkMode: false, autoSave: true, language: "en", fontSize: "medium" });
  const update = (key, val) => setSettings(prev => ({ ...prev, [key]: val }));

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Settings</h2>
      <div style={{ marginBottom: "24px" }}>
        <h3 style={{ fontSize: "16px", fontWeight: "600", color: "#111827", marginBottom: "8px" }}>General</h3>
        <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", padding: "4px 16px" }}>
          <Toggle label="Email Notifications" checked={settings.notifications} onChange={v => update("notifications", v)} />
          <Toggle label="Dark Mode" checked={settings.darkMode} onChange={v => update("darkMode", v)} />
          <Toggle label="Auto-save" checked={settings.autoSave} onChange={v => update("autoSave", v)} />
        </div>
      </div>
      <div style={{ marginBottom: "24px" }}>
        <h3 style={{ fontSize: "16px", fontWeight: "600", color: "#111827", marginBottom: "8px" }}>Preferences</h3>
        <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px" }}>
          <div style={{ marginBottom: "12px" }}>
            <label style={{ fontSize: "14px", color: "#374151", display: "block", marginBottom: "6px" }}>Language</label>
            <select value={settings.language} onChange={e => update("language", e.target.value)} style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px" }}>
              <option value="en">English</option><option value="es">Spanish</option><option value="fr">French</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: "14px", color: "#374151", display: "block", marginBottom: "6px" }}>Font Size</label>
            <div style={{ display: "flex", gap: "8px" }}>
              {["small", "medium", "large"].map(s => (
                <button key={s} onClick={() => update("fontSize", s)} style={{ flex: 1, padding: "8px", border: settings.fontSize === s ? "2px solid #4f46e5" : "1px solid #d1d5db", borderRadius: "6px", background: settings.fontSize === s ? "#eef2ff" : "none", cursor: "pointer", fontSize: "13px", fontWeight: "500", textTransform: "capitalize" }}>{s}</button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <button style={{ width: "100%", padding: "12px", backgroundColor: "#4f46e5", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "600", cursor: "pointer", fontSize: "15px" }}>Save Changes</button>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "chat-interface",
    category: "layout",
    description: "A chat/messaging interface with message bubbles and input",
    tags: ["chat", "messaging", "conversation", "messages", "input", "send"],
    props: ["messages"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.92,
    code: `function App() {
  const [messages, setMessages] = useState([
    { id: 1, text: "Hey, how's the project going?", sender: "other", time: "10:30 AM" },
    { id: 2, text: "Going great! Just finished the main features.", sender: "me", time: "10:32 AM" },
    { id: 3, text: "Awesome! When can I see a demo?", sender: "other", time: "10:33 AM" },
  ]);
  const [input, setInput] = useState("");

  const sendMessage = () => {
    if (!input.trim()) return;
    setMessages(prev => [...prev, { id: Date.now(), text: input, sender: "me", time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }]);
    setInput("");
  };

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", height: "600px", display: "flex", flexDirection: "column", border: "1px solid #e5e7eb", borderRadius: "12px", overflow: "hidden" }}>
      <div style={{ padding: "16px 20px", borderBottom: "1px solid #e5e7eb", backgroundColor: "#f9fafb" }}>
        <div style={{ fontWeight: "600", fontSize: "16px" }}>Chat</div>
        <div style={{ fontSize: "12px", color: "#16a34a" }}>Online</div>
      </div>
      <div style={{ flex: 1, overflow: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {messages.map(msg => (
          <div key={msg.id} style={{ display: "flex", justifyContent: msg.sender === "me" ? "flex-end" : "flex-start" }}>
            <div style={{ maxWidth: "75%", padding: "10px 14px", borderRadius: "12px", backgroundColor: msg.sender === "me" ? "#4f46e5" : "#f3f4f6", color: msg.sender === "me" ? "#fff" : "#111827" }}>
              <div style={{ fontSize: "14px", lineHeight: "1.4" }}>{msg.text}</div>
              <div style={{ fontSize: "11px", marginTop: "4px", opacity: 0.7, textAlign: "right" }}>{msg.time}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ padding: "12px 16px", borderTop: "1px solid #e5e7eb", display: "flex", gap: "8px" }}>
        <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && sendMessage()} placeholder="Type a message..." style={{ flex: 1, padding: "10px 14px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", outline: "none" }} />
        <button onClick={sendMessage} style={{ padding: "10px 20px", backgroundColor: "#4f46e5", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: "600" }}>Send</button>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "image-gallery",
    category: "card",
    description: "A responsive image gallery grid with lightbox preview",
    tags: ["gallery", "images", "photos", "grid", "lightbox", "preview", "media"],
    props: ["images"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.91,
    code: `function App() {
  const [selectedIdx, setSelectedIdx] = useState(null);
  const images = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, title: "Photo " + (i + 1),
    color: ["#4f46e5", "#7c3aed", "#2563eb", "#0891b2", "#059669", "#d97706", "#dc2626", "#ec4899", "#8b5cf6"][i],
  }));

  return (
    <div style={{ maxWidth: "800px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Gallery</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "12px" }}>
        {images.map((img, i) => (
          <div key={img.id} onClick={() => setSelectedIdx(i)} style={{ aspectRatio: "1", borderRadius: "8px", backgroundColor: img.color, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: "600", fontSize: "18px", transition: "transform 0.15s" }}>{img.title}</div>
        ))}
      </div>
      {selectedIdx !== null && (
        <div onClick={() => setSelectedIdx(null)} style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
          <div style={{ width: "80vw", maxWidth: "600px", aspectRatio: "1", borderRadius: "12px", backgroundColor: images[selectedIdx].color, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: "32px", fontWeight: "700" }}>
            {images[selectedIdx].title}
          </div>
          <div style={{ position: "absolute", top: "20px", right: "24px", color: "#fff", fontSize: "28px", cursor: "pointer" }} onClick={() => setSelectedIdx(null)}>\\u{2717}</div>
          {selectedIdx > 0 && <div onClick={e => { e.stopPropagation(); setSelectedIdx(selectedIdx - 1); }} style={{ position: "absolute", left: "20px", color: "#fff", fontSize: "36px", cursor: "pointer" }}>\\u{2190}</div>}
          {selectedIdx < images.length - 1 && <div onClick={e => { e.stopPropagation(); setSelectedIdx(selectedIdx + 1); }} style={{ position: "absolute", right: "20px", color: "#fff", fontSize: "36px", cursor: "pointer" }}>\\u{2192}</div>}
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "stepper-wizard",
    category: "form",
    description: "A multi-step form wizard with progress indicator",
    tags: ["stepper", "wizard", "multi-step", "form", "progress", "steps"],
    props: ["steps"],
    dependencies: [],
    complexity: "complex",
    successRate: 0.89,
    code: `function App() {
  const [step, setStep] = useState(0);
  const [formData, setFormData] = useState({ name: "", email: "", plan: "pro", agree: false });
  const steps = ["Personal Info", "Choose Plan", "Confirm"];
  const update = (key, val) => setFormData(prev => ({ ...prev, [key]: val }));

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <div style={{ display: "flex", marginBottom: "32px" }}>
        {steps.map((s, i) => (
          <div key={s} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ width: "32px", height: "32px", borderRadius: "50%", backgroundColor: i <= step ? "#4f46e5" : "#e5e7eb", color: i <= step ? "#fff" : "#9ca3af", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: "600", fontSize: "14px" }}>{i + 1}</div>
            <div style={{ fontSize: "12px", marginTop: "6px", color: i <= step ? "#4f46e5" : "#9ca3af", fontWeight: i === step ? "600" : "400" }}>{s}</div>
          </div>
        ))}
      </div>
      <div style={{ border: "1px solid #e5e7eb", borderRadius: "12px", padding: "24px", minHeight: "200px" }}>
        {step === 0 && (
          <div>
            <div style={{ marginBottom: "16px" }}><label style={{ display: "block", fontSize: "14px", fontWeight: "500", marginBottom: "6px" }}>Full Name</label><input value={formData.name} onChange={e => update("name", e.target.value)} style={{ width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", boxSizing: "border-box" }} /></div>
            <div><label style={{ display: "block", fontSize: "14px", fontWeight: "500", marginBottom: "6px" }}>Email</label><input value={formData.email} onChange={e => update("email", e.target.value)} type="email" style={{ width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", boxSizing: "border-box" }} /></div>
          </div>
        )}
        {step === 1 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {["starter", "pro", "enterprise"].map(p => (
              <div key={p} onClick={() => update("plan", p)} style={{ padding: "16px", border: formData.plan === p ? "2px solid #4f46e5" : "1px solid #d1d5db", borderRadius: "8px", cursor: "pointer", backgroundColor: formData.plan === p ? "#eef2ff" : "#fff" }}>
                <div style={{ fontWeight: "600", textTransform: "capitalize" }}>{p}</div>
                <div style={{ fontSize: "13px", color: "#6b7280", marginTop: "4px" }}>{p === "starter" ? "$9/mo" : p === "pro" ? "$29/mo" : "$99/mo"}</div>
              </div>
            ))}
          </div>
        )}
        {step === 2 && (
          <div style={{ fontSize: "14px", color: "#374151", lineHeight: "2" }}>
            <div><strong>Name:</strong> {formData.name || "Not provided"}</div>
            <div><strong>Email:</strong> {formData.email || "Not provided"}</div>
            <div><strong>Plan:</strong> {formData.plan}</div>
            <label style={{ display: "flex", gap: "8px", marginTop: "16px", alignItems: "center", cursor: "pointer" }}>
              <input type="checkbox" checked={formData.agree} onChange={e => update("agree", e.target.checked)} />
              <span>I agree to the terms and conditions</span>
            </label>
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "20px" }}>
        <button onClick={() => setStep(s => s - 1)} disabled={step === 0} style={{ padding: "10px 20px", border: "1px solid #d1d5db", borderRadius: "6px", background: "none", cursor: step === 0 ? "not-allowed" : "pointer", opacity: step === 0 ? 0.5 : 1 }}>Back</button>
        <button onClick={() => step < steps.length - 1 ? setStep(s => s + 1) : alert("Submitted!")} style={{ padding: "10px 20px", backgroundColor: "#4f46e5", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: "600" }}>{step === steps.length - 1 ? "Submit" : "Next"}</button>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "breadcrumb-nav",
    category: "navigation",
    description: "A breadcrumb navigation trail component",
    tags: ["breadcrumb", "navigation", "trail", "path", "hierarchy"],
    props: ["items"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.97,
    code: `function App() {
  const [path, setPath] = useState(["Home", "Products", "Electronics", "Laptops"]);

  const navigateTo = (idx) => setPath(prev => prev.slice(0, idx + 1));

  return (
    <div style={{ maxWidth: "600px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <nav style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "24px" }}>
        {path.map((item, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {i > 0 && <span style={{ color: "#d1d5db" }}>/</span>}
            {i < path.length - 1 ? (
              <span onClick={() => navigateTo(i)} style={{ color: "#4f46e5", cursor: "pointer", fontSize: "14px" }}>{item}</span>
            ) : (
              <span style={{ color: "#374151", fontWeight: "600", fontSize: "14px" }}>{item}</span>
            )}
          </div>
        ))}
      </nav>
      <div style={{ padding: "24px", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
        <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "8px" }}>{path[path.length - 1]}</h2>
        <p style={{ color: "#6b7280", fontSize: "14px" }}>You are viewing the {path[path.length - 1]} section. Click on breadcrumb links above to navigate back.</p>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "toast-notifications",
    category: "notification",
    description: "A toast notification system with auto-dismiss",
    tags: ["toast", "notification", "alert", "message", "snackbar", "feedback", "popup"],
    props: ["position"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.93,
    code: `function Toast({ message, type, onClose }) {
  const colors = { success: { bg: "#dcfce7", text: "#166534", border: "#86efac" }, error: { bg: "#fee2e2", text: "#991b1b", border: "#fca5a5" }, info: { bg: "#dbeafe", text: "#1e40af", border: "#93c5fd" } };
  const c = colors[type] || colors.info;
  return (
    <div style={{ padding: "12px 16px", backgroundColor: c.bg, border: "1px solid " + c.border, borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
      <span style={{ fontSize: "14px", color: c.text }}>{message}</span>
      <button onClick={onClose} style={{ border: "none", background: "none", color: c.text, cursor: "pointer", fontSize: "16px", fontWeight: "700" }}>\\u{2717}</button>
    </div>
  );
}

function App() {
  const [toasts, setToasts] = useState([]);
  const addToast = (message, type) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };
  const removeToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "16px" }}>Toast Notifications</h2>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button onClick={() => addToast("Operation completed successfully!", "success")} style={{ padding: "10px 16px", backgroundColor: "#16a34a", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}>Success</button>
        <button onClick={() => addToast("Something went wrong. Please try again.", "error")} style={{ padding: "10px 16px", backgroundColor: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}>Error</button>
        <button onClick={() => addToast("Your session will expire in 5 minutes.", "info")} style={{ padding: "10px 16px", backgroundColor: "#2563eb", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}>Info</button>
      </div>
      <div style={{ position: "fixed", top: "20px", right: "20px", display: "flex", flexDirection: "column", gap: "8px", zIndex: 100, maxWidth: "360px" }}>
        {toasts.map(t => <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />)}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "dropdown-menu",
    category: "navigation",
    description: "A dropdown menu with nested items and separators",
    tags: ["dropdown", "menu", "context", "actions", "popup"],
    props: ["items"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.94,
    code: `function App() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const items = [
    { label: "Edit", action: "edit" }, { label: "Duplicate", action: "duplicate" },
    { type: "separator" },
    { label: "Archive", action: "archive" }, { label: "Move to...", action: "move" },
    { type: "separator" },
    { label: "Delete", action: "delete", danger: true },
  ];

  return (
    <div style={{ maxWidth: "400px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "16px" }}>Dropdown Menu</h2>
      <div style={{ position: "relative", display: "inline-block" }}>
        <button onClick={() => setOpen(!open)} style={{ padding: "10px 20px", border: "1px solid #d1d5db", borderRadius: "6px", background: "#fff", cursor: "pointer", fontWeight: "500", fontSize: "14px" }}>
          Actions \\u{25BE}
        </button>
        {open && (
          <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "4px", minWidth: "180px", border: "1px solid #e5e7eb", borderRadius: "8px", backgroundColor: "#fff", boxShadow: "0 4px 16px rgba(0,0,0,0.12)", zIndex: 10, overflow: "hidden" }}>
            {items.map((item, i) => item.type === "separator" ? (
              <div key={i} style={{ height: "1px", backgroundColor: "#f3f4f6", margin: "4px 0" }} />
            ) : (
              <div key={i} onClick={() => { setSelected(item.action); setOpen(false); }} style={{ padding: "10px 14px", fontSize: "14px", cursor: "pointer", color: item.danger ? "#dc2626" : "#374151" }}>{item.label}</div>
            ))}
          </div>
        )}
      </div>
      {selected && <p style={{ marginTop: "16px", color: "#6b7280", fontSize: "14px" }}>Selected action: {selected}</p>}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "progress-bar",
    category: "layout",
    description: "Progress indicators including linear bar and circular",
    tags: ["progress", "bar", "loading", "percentage", "indicator", "completion"],
    props: ["value", "max"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function ProgressBar({ value, label, color }) {
  return (
    <div style={{ marginBottom: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
        <span style={{ fontSize: "14px", fontWeight: "500", color: "#374151" }}>{label}</span>
        <span style={{ fontSize: "14px", color: "#6b7280" }}>{value}%</span>
      </div>
      <div style={{ height: "8px", backgroundColor: "#e5e7eb", borderRadius: "4px", overflow: "hidden" }}>
        <div style={{ height: "100%", width: value + "%", backgroundColor: color, borderRadius: "4px", transition: "width 0.5s ease" }} />
      </div>
    </div>
  );
}

function App() {
  const [tasks] = useState([
    { label: "Design", value: 100, color: "#16a34a" },
    { label: "Frontend", value: 72, color: "#4f46e5" },
    { label: "Backend", value: 45, color: "#d97706" },
    { label: "Testing", value: 18, color: "#dc2626" },
  ]);
  const overall = Math.round(tasks.reduce((a, t) => a + t.value, 0) / tasks.length);

  return (
    <div style={{ maxWidth: "500px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "8px" }}>Project Progress</h2>
      <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "32px" }}>Overall: {overall}% complete</p>
      {tasks.map(t => <ProgressBar key={t.label} {...t} />)}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "shopping-cart",
    category: "crud",
    description: "A shopping cart with item management and total calculation",
    tags: ["cart", "shopping", "ecommerce", "checkout", "quantity", "total", "order"],
    props: ["items"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.90,
    code: `function App() {
  const [items, setItems] = useState([
    { id: 1, name: "Wireless Headphones", price: 79.99, qty: 1 },
    { id: 2, name: "USB-C Cable", price: 12.99, qty: 2 },
    { id: 3, name: "Laptop Stand", price: 45.00, qty: 1 },
  ]);

  const updateQty = (id, delta) => setItems(prev => prev.map(i => i.id === id ? { ...i, qty: Math.max(0, i.qty + delta) } : i).filter(i => i.qty > 0));
  const removeItem = (id) => setItems(prev => prev.filter(i => i.id !== id));
  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);

  return (
    <div style={{ maxWidth: "550px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "24px" }}>Shopping Cart ({items.length})</h2>
      {items.length === 0 ? (
        <p style={{ color: "#6b7280", textAlign: "center", padding: "40px 0" }}>Your cart is empty</p>
      ) : (
        <div>
          {items.map(item => (
            <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 0", borderBottom: "1px solid #f3f4f6" }}>
              <div style={{ flex: 1 }}><div style={{ fontWeight: "500", fontSize: "15px" }}>{item.name}</div><div style={{ fontSize: "14px", color: "#6b7280", marginTop: "4px" }}>\${item.price.toFixed(2)}</div></div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button onClick={() => updateQty(item.id, -1)} style={{ width: "28px", height: "28px", border: "1px solid #d1d5db", borderRadius: "4px", background: "none", cursor: "pointer", fontSize: "16px" }}>-</button>
                <span style={{ minWidth: "24px", textAlign: "center", fontWeight: "600" }}>{item.qty}</span>
                <button onClick={() => updateQty(item.id, 1)} style={{ width: "28px", height: "28px", border: "1px solid #d1d5db", borderRadius: "4px", background: "none", cursor: "pointer", fontSize: "16px" }}>+</button>
                <button onClick={() => removeItem(item.id)} style={{ border: "none", background: "none", color: "#ef4444", cursor: "pointer", fontSize: "18px", marginLeft: "8px" }}>\\u{2717}</button>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "20px 0", fontWeight: "700", fontSize: "18px" }}>
            <span>Total</span><span>\${total.toFixed(2)}</span>
          </div>
          <button style={{ width: "100%", padding: "14px", backgroundColor: "#4f46e5", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "600", cursor: "pointer", fontSize: "16px" }}>Checkout</button>
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "testimonials",
    category: "card",
    description: "A testimonials/reviews carousel with rating stars",
    tags: ["testimonials", "reviews", "quotes", "rating", "stars", "feedback", "carousel"],
    props: ["testimonials"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.95,
    code: `function StarRating({ rating }) {
  return (
    <div style={{ display: "flex", gap: "2px" }}>
      {[1, 2, 3, 4, 5].map(i => <span key={i} style={{ color: i <= rating ? "#f59e0b" : "#e5e7eb", fontSize: "16px" }}>\\u{2605}</span>)}
    </div>
  );
}

function App() {
  const [activeIdx, setActiveIdx] = useState(0);
  const testimonials = [
    { name: "Sarah Chen", role: "Product Manager", text: "This tool has completely transformed our workflow. We shipped features 3x faster.", rating: 5 },
    { name: "Marcus Rodriguez", role: "Lead Developer", text: "The code quality is outstanding. Best investment for our development team.", rating: 5 },
    { name: "Emily Park", role: "CTO", text: "Reliable, fast, and the support team is incredibly responsive. Highly recommend.", rating: 4 },
    { name: "James Wilson", role: "Freelancer", text: "Perfect for solo developers. Saves me hours every week on repetitive tasks.", rating: 5 },
  ];

  return (
    <div style={{ maxWidth: "600px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px", textAlign: "center" }}>
      <h2 style={{ fontSize: "24px", fontWeight: "700", marginBottom: "32px" }}>What People Say</h2>
      <div style={{ padding: "32px 24px", border: "1px solid #e5e7eb", borderRadius: "12px", minHeight: "180px" }}>
        <StarRating rating={testimonials[activeIdx].rating} />
        <p style={{ fontSize: "16px", color: "#374151", lineHeight: "1.6", margin: "16px 0", fontStyle: "italic" }}>"{testimonials[activeIdx].text}"</p>
        <div style={{ fontWeight: "600", fontSize: "15px" }}>{testimonials[activeIdx].name}</div>
        <div style={{ fontSize: "13px", color: "#6b7280" }}>{testimonials[activeIdx].role}</div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: "8px", marginTop: "20px" }}>
        {testimonials.map((_, i) => (
          <button key={i} onClick={() => setActiveIdx(i)} style={{ width: "10px", height: "10px", borderRadius: "50%", border: "none", backgroundColor: i === activeIdx ? "#4f46e5" : "#d1d5db", cursor: "pointer" }} />
        ))}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "sidebar-filters",
    category: "search",
    description: "A sidebar with checkbox and range filters for product filtering",
    tags: ["filter", "sidebar", "checkbox", "range", "products", "category", "faceted"],
    props: ["categories", "priceRange"],
    dependencies: [],
    complexity: "moderate",
    successRate: 0.91,
    code: `function App() {
  const [filters, setFilters] = useState({ categories: [], priceMax: 500, inStock: false });
  const categories = ["Electronics", "Clothing", "Home & Garden", "Sports", "Books"];
  const products = [
    { name: "Wireless Mouse", category: "Electronics", price: 29, inStock: true },
    { name: "Running Shoes", category: "Sports", price: 89, inStock: true },
    { name: "Desk Lamp", category: "Home & Garden", price: 45, inStock: false },
    { name: "Novel Collection", category: "Books", price: 24, inStock: true },
    { name: "Winter Jacket", category: "Clothing", price: 120, inStock: true },
    { name: "Keyboard", category: "Electronics", price: 75, inStock: false },
  ];

  const toggleCategory = (cat) => setFilters(prev => ({ ...prev, categories: prev.categories.includes(cat) ? prev.categories.filter(c => c !== cat) : [...prev.categories, cat] }));
  const filtered = products.filter(p => (filters.categories.length === 0 || filters.categories.includes(p.category)) && p.price <= filters.priceMax && (!filters.inStock || p.inStock));

  return (
    <div style={{ display: "flex", gap: "24px", maxWidth: "900px", margin: "40px auto", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
      <aside style={{ width: "220px", flexShrink: 0 }}>
        <h3 style={{ fontSize: "16px", fontWeight: "700", marginBottom: "16px" }}>Filters</h3>
        <div style={{ marginBottom: "20px" }}>
          <h4 style={{ fontSize: "14px", fontWeight: "600", marginBottom: "8px" }}>Category</h4>
          {categories.map(cat => (
            <label key={cat} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", cursor: "pointer", fontSize: "14px", color: "#374151" }}>
              <input type="checkbox" checked={filters.categories.includes(cat)} onChange={() => toggleCategory(cat)} /> {cat}
            </label>
          ))}
        </div>
        <div style={{ marginBottom: "20px" }}>
          <h4 style={{ fontSize: "14px", fontWeight: "600", marginBottom: "8px" }}>Max Price: \${filters.priceMax}</h4>
          <input type="range" min="0" max="500" value={filters.priceMax} onChange={e => setFilters(prev => ({ ...prev, priceMax: Number(e.target.value) }))} style={{ width: "100%" }} />
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "14px" }}>
          <input type="checkbox" checked={filters.inStock} onChange={e => setFilters(prev => ({ ...prev, inStock: e.target.checked }))} /> In Stock Only
        </label>
      </aside>
      <div style={{ flex: 1 }}>
        <div style={{ marginBottom: "16px", fontSize: "14px", color: "#6b7280" }}>{filtered.length} results</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {filtered.map(p => (
            <div key={p.name} style={{ padding: "16px", border: "1px solid #e5e7eb", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div><div style={{ fontWeight: "500" }}>{p.name}</div><div style={{ fontSize: "13px", color: "#6b7280" }}>{p.category}</div></div>
              <div style={{ textAlign: "right" }}><div style={{ fontWeight: "600" }}>\${p.price}</div><div style={{ fontSize: "12px", color: p.inStock ? "#16a34a" : "#dc2626" }}>{p.inStock ? "In Stock" : "Out of Stock"}</div></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "footer-links",
    category: "footer",
    description: "A responsive footer with link columns and social icons",
    tags: ["footer", "links", "social", "columns", "copyright", "bottom"],
    props: ["columns", "social"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.96,
    code: `function App() {
  const columns = [
    { title: "Product", links: ["Features", "Pricing", "Changelog", "Documentation"] },
    { title: "Company", links: ["About", "Blog", "Careers", "Press"] },
    { title: "Support", links: ["Help Center", "Contact", "Status", "API"] },
    { title: "Legal", links: ["Privacy", "Terms", "License", "Cookies"] },
  ];

  return (
    <div style={{ fontFamily: "system-ui, sans-serif" }}>
      <div style={{ padding: "60px 24px", textAlign: "center" }}>
        <h1 style={{ fontSize: "24px" }}>Page Content</h1>
      </div>
      <footer style={{ backgroundColor: "#111827", color: "#9ca3af", padding: "48px 24px 24px" }}>
        <div style={{ maxWidth: "1000px", margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "32px", marginBottom: "32px" }}>
          {columns.map(col => (
            <div key={col.title}>
              <h4 style={{ color: "#f9fafb", fontWeight: "600", fontSize: "14px", marginBottom: "16px" }}>{col.title}</h4>
              {col.links.map(link => <a key={link} href="#" style={{ display: "block", color: "#9ca3af", textDecoration: "none", fontSize: "14px", marginBottom: "10px" }}>{link}</a>)}
            </div>
          ))}
        </div>
        <div style={{ borderTop: "1px solid #374151", paddingTop: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", maxWidth: "1000px", margin: "0 auto" }}>
          <div style={{ fontSize: "13px" }}>\\u{00A9} 2025 YourCompany. All rights reserved.</div>
          <div style={{ display: "flex", gap: "16px" }}>
            {["Twitter", "GitHub", "LinkedIn"].map(s => <a key={s} href="#" style={{ color: "#9ca3af", textDecoration: "none", fontSize: "13px" }}>{s}</a>)}
          </div>
        </div>
      </footer>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
  {
    name: "countdown-timer",
    category: "layout",
    description: "A countdown timer with configurable target date",
    tags: ["countdown", "timer", "date", "event", "launch", "coming-soon"],
    props: ["targetDate"],
    dependencies: [],
    complexity: "simple",
    successRate: 0.94,
    code: `function App() {
  const targetDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    const timer = setInterval(() => {
      const diff = targetDate.getTime() - Date.now();
      if (diff <= 0) { clearInterval(timer); return; }
      setTimeLeft({ days: Math.floor(diff / (1000 * 60 * 60 * 24)), hours: Math.floor((diff / (1000 * 60 * 60)) % 24), minutes: Math.floor((diff / (1000 * 60)) % 60), seconds: Math.floor((diff / 1000) % 60) });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const units = [
    { label: "Days", value: timeLeft.days },
    { label: "Hours", value: timeLeft.hours },
    { label: "Minutes", value: timeLeft.minutes },
    { label: "Seconds", value: timeLeft.seconds },
  ];

  return (
    <div style={{ maxWidth: "600px", margin: "80px auto", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "0 16px" }}>
      <h2 style={{ fontSize: "28px", fontWeight: "800", marginBottom: "8px" }}>Coming Soon</h2>
      <p style={{ color: "#6b7280", marginBottom: "40px" }}>Something amazing is on the way. Stay tuned!</p>
      <div style={{ display: "flex", justifyContent: "center", gap: "16px" }}>
        {units.map(u => (
          <div key={u.label} style={{ minWidth: "80px" }}>
            <div style={{ fontSize: "40px", fontWeight: "800", color: "#111827", backgroundColor: "#f3f4f6", borderRadius: "12px", padding: "16px 8px" }}>{String(u.value).padStart(2, "0")}</div>
            <div style={{ fontSize: "13px", color: "#6b7280", marginTop: "8px", fontWeight: "500" }}>{u.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);`,
  },
];

class ComponentTemplateRegistry extends BaseService {
  private static instance: ComponentTemplateRegistry;
  private templates!: ManagedMap<string, ComponentTemplate>;

  private constructor() {
    super("ComponentTemplateRegistry");
    this.templates = this.createManagedMap<string, ComponentTemplate>({ maxSize: 200, strategy: "lru" });
    this.initializeTemplates();
  }

  static getInstance(): ComponentTemplateRegistry {
    if (!ComponentTemplateRegistry.instance) {
      ComponentTemplateRegistry.instance = new ComponentTemplateRegistry();
    }
    return ComponentTemplateRegistry.instance;
  }

  private initializeTemplates(): void {
    for (const tmpl of COMPONENT_TEMPLATES) {
      this.templates.set(tmpl.name, { ...tmpl, id: tmpl.name });
    }
    this.log("Component templates initialized", { count: this.templates.size });
  }

  getTemplates(): ComponentTemplate[] {
    return this.templates.values();
  }

  getTemplateById(id: string): ComponentTemplate | undefined {
    return this.templates.get(id);
  }

  getTemplatesByCategory(category: string): ComponentTemplate[] {
    return this.templates.values().filter(t => t.category === category);
  }

  findTemplatesForPrompt(prompt: string): { template: ComponentTemplate; relevance: number; reason: string }[] {
    const lower = prompt.toLowerCase();
    const matches: { template: ComponentTemplate; relevance: number; reason: string }[] = [];

    for (const template of this.templates.values()) {
      let relevance = 0;
      const reasons: string[] = [];

      const categoryKeywords = CATEGORY_KEYWORDS[template.category] || [];
      let catHits = 0;
      for (const kw of categoryKeywords) {
        if (lower.includes(kw)) catHits++;
      }
      if (catHits > 0) {
        relevance += catHits * 0.25;
        reasons.push(`Category keyword match (${catHits})`);
      }

      let tagHits = 0;
      for (const tag of template.tags) {
        if (lower.includes(tag)) tagHits++;
      }
      if (tagHits > 0) {
        relevance += tagHits * 0.15;
        reasons.push(`${tagHits} tag match(es)`);
      }

      if (lower.includes(template.name.toLowerCase())) {
        relevance += 0.5;
        reasons.push("Name match");
      }

      relevance *= template.successRate;

      if (relevance > 0.1) {
        matches.push({ template, relevance, reason: reasons.join("; ") });
      }
    }

    matches.sort((a, b) => b.relevance - a.relevance);
    return matches;
  }

  suggestTemplatesForPrompt(prompt: string, maxSuggestions: number = 5): { template: ComponentTemplate; relevance: number }[] {
    const all = this.findTemplatesForPrompt(prompt);
    return all.slice(0, maxSuggestions).map(({ template, relevance }) => ({ template, relevance }));
  }

  composeFromTemplates(
    templateIds: string[],
    projectName: string,
    customizations?: Record<string, string>,
  ): CompositionResult {
    const found: ComponentTemplate[] = [];
    const missing: string[] = [];

    for (const id of templateIds) {
      const t = this.templates.get(id);
      if (t) found.push(t);
      else missing.push(id);
    }

    if (found.length === 0) {
      return {
        composedCode: "",
        templatesUsed: [],
        customizationHints: ["No valid templates were found for the given IDs."],
        estimatedComplexity: "simple",
      };
    }

    const hints: string[] = [];
    if (missing.length > 0) {
      hints.push(`Templates not found: ${missing.join(", ")}`);
    }

    const sidebarTemplate = found.find(t => t.category === "sidebar" || t.category === "layout");
    const navTemplate = found.find(t => t.category === "navigation");
    const contentTemplates = found.filter(t => t !== sidebarTemplate && t !== navTemplate);

    const sections: string[] = [];
    const stateLines: string[] = [];
    const renderSections: string[] = [];

    stateLines.push(`  const [activeSection, setActiveSection] = useState("${contentTemplates[0]?.name || "main"}");`);

    if (sidebarTemplate) {
      hints.push(`Sidebar layout from '${sidebarTemplate.name}' used as wrapper`);
    }

    if (navTemplate) {
      hints.push(`Navigation from '${navTemplate.name}' included at the top`);
    }

    for (const tmpl of contentTemplates) {
      hints.push(`Content section '${tmpl.name}' included in main area`);
    }

    if (customizations) {
      for (const [key, value] of Object.entries(customizations)) {
        hints.push(`Customization applied: ${key} = ${value}`);
      }
    }

    const componentFunctions: string[] = [];

    for (let i = 0; i < contentTemplates.length; i++) {
      const tmpl = contentTemplates[i];
      const fnName = tmpl.name
        .split("-")
        .map(p => p.charAt(0).toUpperCase() + p.slice(1))
        .join("") + "Section";

      const codeBody = tmpl.code
        .replace(/function\s+App\s*\(\)\s*\{/, `function ${fnName}() {`)
        .replace(/const\s+root\s*=\s*ReactDOM\.createRoot\([^)]+\);\s*root\.render\([^)]+\);?\s*$/, "")
        .trim();

      componentFunctions.push(codeBody);
      renderSections.push(`        <${fnName} />`);
    }

    const appTitle = customizations?.title || projectName || "My Application";

    let composedCode = "";

    for (const fn of componentFunctions) {
      composedCode += fn + "\n\n";
    }

    composedCode += `function App() {\n`;
    composedCode += stateLines.join("\n") + "\n\n";

    if (sidebarTemplate) {
      composedCode += `  const menuItems = [\n`;
      for (const tmpl of contentTemplates) {
        composedCode += `    { id: "${tmpl.name}", label: "${tmpl.name.split("-").map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(" ")}" },\n`;
      }
      composedCode += `  ];\n\n`;

      composedCode += `  return (\n`;
      composedCode += `    <div style={{ display: "flex", height: "100vh", fontFamily: "system-ui, sans-serif" }}>\n`;
      composedCode += `      <aside style={{ width: "240px", borderRight: "1px solid #e5e7eb", backgroundColor: "#f9fafb", padding: "16px 0" }}>\n`;
      composedCode += `        <div style={{ padding: "0 16px 16px", fontWeight: "700", fontSize: "18px" }}>${appTitle}</div>\n`;
      composedCode += `        <nav>\n`;
      composedCode += `          {menuItems.map(item => (\n`;
      composedCode += `            <div key={item.id} onClick={() => setActiveSection(item.id)}\n`;
      composedCode += `              style={{ padding: "10px 16px", cursor: "pointer", backgroundColor: activeSection === item.id ? "#e0e7ff" : "transparent", margin: "2px 8px", borderRadius: "6px" }}>\n`;
      composedCode += `              {item.label}\n`;
      composedCode += `            </div>\n`;
      composedCode += `          ))}\n`;
      composedCode += `        </nav>\n`;
      composedCode += `      </aside>\n`;
      composedCode += `      <main style={{ flex: 1, overflow: "auto", padding: "24px" }}>\n`;
      composedCode += renderSections.join("\n") + "\n";
      composedCode += `      </main>\n`;
      composedCode += `    </div>\n`;
      composedCode += `  );\n`;
    } else {
      composedCode += `  return (\n`;
      composedCode += `    <div style={{ fontFamily: "system-ui, sans-serif" }}>\n`;
      if (navTemplate) {
        composedCode += `      <nav style={{ padding: "12px 24px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center" }}>\n`;
        composedCode += `        <div style={{ fontWeight: "700", fontSize: "20px" }}>${appTitle}</div>\n`;
        composedCode += `      </nav>\n`;
      }
      composedCode += `      <main style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>\n`;
      composedCode += renderSections.join("\n") + "\n";
      composedCode += `      </main>\n`;
      composedCode += `    </div>\n`;
      composedCode += `  );\n`;
    }

    composedCode += `}\n\n`;
    composedCode += `const root = ReactDOM.createRoot(document.getElementById('root'));\nroot.render(<App />);\n`;

    const complexityScores = found.map(t => t.complexity === "complex" ? 3 : t.complexity === "moderate" ? 2 : 1);
    const avgComplexity = complexityScores.reduce((a, b) => a + b, 0) / complexityScores.length;
    const estimatedComplexity: "simple" | "moderate" | "complex" =
      avgComplexity > 2.3 ? "complex" : avgComplexity > 1.5 ? "moderate" : "simple";

    return {
      composedCode,
      templatesUsed: found.map(t => t.id),
      customizationHints: hints,
      estimatedComplexity,
    };
  }

  destroy(): void {
    this.templates.clear();
    this.log("ComponentTemplateRegistry destroyed");
  }
}

export const componentTemplateRegistryService = ComponentTemplateRegistry.getInstance();
