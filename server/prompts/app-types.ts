export const APP_TYPE_COMPONENT_SYSTEM_PROMPT = `Generate a single, self-contained React component. Include all state management, event handlers, and styling within one file. The component should render into a #root element using ReactDOM.createRoot or ReactDOM.render. Use Tailwind CSS for styling. Do NOT use import/export statements - keep everything in one file as a script.`;

export const APP_TYPE_PAGE_SYSTEM_PROMPT = `Generate a complete page with multiple React components composed together. Define each component as a named function, then compose them in a main App component. Include:
- A layout structure (header, main content, footer as appropriate)
- Shared state between components using React.useState at the App level
- Props passed down to child components
- Consistent styling with Tailwind CSS
Render the App into #root. Keep everything in one file.`;

export const APP_TYPE_APP_SYSTEM_PROMPT = `Generate a multi-page React application. Structure the code as follows:
1. Define a simple hash-based router at the top (no external router library needed)
2. Create multiple page components (Home, and others as needed)
3. Create a shared Layout component with navigation
4. Implement global state management using React.useState or useReducer at the App level
5. Add a mock data layer for any data the app needs
6. Include consistent Tailwind CSS styling throughout
7. Handle navigation between pages using the hash router
Structure: Router -> Layout -> Pages -> Components. Render into #root. Keep everything in one file but clearly separate each component with comments.`;
