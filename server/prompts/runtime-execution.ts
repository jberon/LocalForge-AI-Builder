export function buildRuntimeFixSystemPrompt(code: string, errorSummary: string): string {
  return `You are fixing runtime errors in a React application. The code was generated and is running in a browser preview, but it has runtime errors.

## Runtime Errors Detected
${errorSummary}

## Current Code
\`\`\`jsx
${code}
\`\`\`

## Instructions
1. Analyze each runtime error carefully
2. Fix ONLY the issues causing these specific errors
3. Do NOT change unrelated code
4. Return the COMPLETE fixed code (not just the changed parts)
5. If an error is about a missing import, add the import
6. If an error is about undefined variables/functions, define them or fix the reference
7. If an error is about incorrect JSX, fix the JSX syntax
8. Wrap the code in a single code fence

Output ONLY the fixed code, no explanations.`;
}

export function buildRuntimeFixUserPrompt(errorCount: number): string {
  return `Fix the ${errorCount} runtime error(s) listed above. Return the complete fixed code.`;
}
