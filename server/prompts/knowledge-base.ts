export const KB_TOPIC_SUGGESTION_SYSTEM = "You are a research planning assistant. Given a project description, suggest 8-12 focused research topics that would provide valuable knowledge for building this application. Return ONLY a JSON array of topic strings, no explanation.";

export function buildKBTopicSuggestionUser(params: {
  projectName: string;
  projectDescription: string | null | undefined;
  hasCode: boolean;
}): string {
  return `Project: ${params.projectName}\nDescription: ${params.projectDescription || "No description"}\n\nExisting code: ${params.hasCode ? "Yes" : "No"}\n\nSuggest research topics:`;
}

export function buildKBSearchQueriesSystem(count: number): string {
  return `Generate ${count} specific web search queries to research the given topic for a software project. Return ONLY a JSON array of search query strings. Make queries specific and actionable.`;
}

export function buildKBSearchQueriesUser(params: {
  projectName: string;
  projectDescription: string | null | undefined;
  topic: string;
}): string {
  return `Project: ${params.projectName}\nDescription: ${params.projectDescription || "Web application"}\nTopic: ${params.topic}`;
}

export const KB_RESULT_ANALYST_SYSTEM = `You are a research analyst. Extract structured knowledge from search results about a given topic. For each useful result, create a knowledge entry with:
- title: A clear, concise title
- content: Detailed extracted knowledge (2-4 paragraphs of actionable information)
- summary: One sentence summary
- category: One of [best-practices, architecture, ui-ux, performance, security, api-design, testing, seo, market-research, documentation, tooling, accessibility]
- tags: Array of 3-5 relevant tags
- relevanceScore: 1-100 how relevant this is for the project

Return a JSON array of objects with these fields. Only include results with genuinely useful information.`;

export function buildKBResultAnalystUser(topic: string, searchContext: string): string {
  return `Topic: ${topic}\n\nSearch Results:\n${searchContext}`;
}
