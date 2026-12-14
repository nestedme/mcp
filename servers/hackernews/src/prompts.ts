import type { McpServer } from "@modelcontextprotocol/server";
import { userPrompt } from "@nestedme/mcp-core";
import * as z from "zod/v4";

export function registerHnPrompts(server: McpServer): void {
  server.registerPrompt(
    "summarize_discussion",
    {
      title: "Summarize HN Discussion",
      description: "Summarize a Hacker News story and its comment thread.",
      argsSchema: z.object({
        story_id: z.string().min(1).describe("Hacker News story ID."),
        focus: z.string().optional().describe("Optional angle to emphasize."),
      }),
    },
    ({ story_id, focus }) =>
      userPrompt(
        [
          `Summarize the Hacker News discussion for story ${story_id}.`,
          "Call get_story_with_comments (depth 3, up to 100 comments) and read the story first.",
          "Output: one-paragraph story summary, the main viewpoints with representative quotes and authors, points of consensus and disagreement, and notable corrections or links.",
          focus ? `Emphasize: ${focus}.` : undefined,
          "Say if the tree was truncated (truncated and unfetched_children).",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "find_trending_topics",
    {
      title: "Find Trending HN Topics",
      description: "Identify themes in current Hacker News top stories.",
      argsSchema: z.object({
        sample_size: z
          .string()
          .optional()
          .describe("Stories to sample (default 50)."),
        interest: z.string().optional().describe("Optional area of interest."),
      }),
    },
    ({ sample_size, interest }) =>
      userPrompt(
        [
          `Find trending topics on Hacker News. Use get_top_stories with limit ${sample_size ?? "50"} and search_front_page for cross-checks.`,
          "Group stories into themes, rank themes by points and comment counts, and note anything surprising.",
          interest ? `Prioritize themes related to: ${interest}.` : undefined,
          "Return a ranked list with story links (https://news.ycombinator.com/item?id=ID).",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "research_topic",
    {
      title: "Research a Topic on HN",
      description: "Research a topic using Hacker News search and discussions.",
      argsSchema: z.object({
        topic: z.string().min(1).describe("Topic or question."),
        since: z
          .string()
          .optional()
          .describe("Only consider content after this date (ISO 8601)."),
      }),
    },
    ({ topic, since }) =>
      userPrompt(
        [
          `Research this topic on Hacker News: ${topic}.`,
          since
            ? `Use search_by_time_range from ${since} and search_stories for the best-known threads.`
            : "Use search_stories and search_comments, then search_by_date for recent activity.",
          "Open the most relevant threads with get_story_with_comments.",
          "Report key findings, common opinions, expert comments, links shared, and open questions. Cite item IDs.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "profile_user",
    {
      title: "Profile an HN User",
      description: "Summarize a Hacker News user's interests and style.",
      argsSchema: z.object({
        username: z.string().min(1).describe("Hacker News username."),
      }),
    },
    ({ username }) =>
      userPrompt(
        [
          `Profile the Hacker News user ${username}.`,
          "Use get_user, get_user_submissions, and get_user_comments.",
          "Cover: account age and karma, favorite topics, typical comment style, notable posts, and recurring positions.",
          "Stay factual, avoid speculation about identity, and cite item IDs.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "compare_viewpoints",
    {
      title: "Compare HN Viewpoints",
      description:
        "Compare opposing viewpoints in a Hacker News discussion or across searches.",
      argsSchema: z.object({
        topic: z
          .string()
          .optional()
          .describe("Topic to search for, if no story_id."),
        story_id: z.string().optional().describe("Story ID to analyze."),
      }),
    },
    ({ topic, story_id }) =>
      userPrompt(
        [
          story_id
            ? `Analyze the viewpoints in Hacker News story ${story_id} using get_story_with_comments.`
            : `Find and compare viewpoints on "${topic ?? "the given topic"}" using search_comments and search_stories.`,
          "Identify the main camps, the strongest argument from each with quotes and authors, shared assumptions, and what evidence would change minds.",
          "Present a balanced comparison table, then a neutral conclusion.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_show_hn",
    {
      title: "Draft a Show HN Post",
      description: "Draft a Show HN title and first comment.",
      argsSchema: z.object({
        project: z.string().min(1).describe("What you built."),
        url: z.string().optional().describe("Project URL."),
        details: z.string().optional().describe("Background and notes."),
      }),
    },
    ({ project, url, details }) =>
      userPrompt(
        [
          `Draft a Show HN post for: ${project}.`,
          url ? `URL: ${url}.` : undefined,
          details ? `Notes: ${details}.` : undefined,
          "First check recent Show HN posts with search_by_tag (tag show_hn) for tone and duplicates.",
          "Provide 3 titles starting with 'Show HN:' (max 80 characters, no hype) and a plain first comment explaining what it is, why you built it, and what feedback you want.",
          "Do not call submit_story or post_comment until the user confirms. Those tools need HN_ENABLE_WRITES=true.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );
}
