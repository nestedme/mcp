import type { McpServer } from "@modelcontextprotocol/server";
import { userPrompt } from "@nestedme/mcp-core";
import * as z from "zod/v4";

export function registerXPrompts(server: McpServer): void {
  server.registerPrompt(
    "draft_post",
    {
      title: "Draft X Post",
      description: "Draft a concise, high-signal post for X.",
      argsSchema: z.object({
        topic: z.string().min(1).describe("Main topic or announcement."),
        tone: z
          .string()
          .optional()
          .describe("Desired tone (e.g. direct, technical, conversational)."),
        audience: z.string().optional().describe("Target audience."),
        max_length: z
          .string()
          .optional()
          .describe("Character limit (defaults to 280)."),
        cta: z.string().optional().describe("Optional call to action."),
      }),
    },
    ({ topic, tone, audience, max_length, cta }) =>
      userPrompt(
        [
          `Draft an X post about: ${topic}.`,
          `Constraints: Stay within ${max_length ?? "280"} characters, lead with a strong hook, avoid fluff, and keep formatting easy to scan.`,
          tone ? `Tone: ${tone}.` : undefined,
          audience ? `Audience: ${audience}.` : undefined,
          cta ? `Call to action: ${cta}.` : undefined,
          "Provide 3 distinct variations with character counts. Ask for confirmation before calling create_post.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_thread",
    {
      title: "Draft X Thread",
      description: "Plan and draft a numbered multi-post thread for X.",
      argsSchema: z.object({
        topic: z.string().min(1).describe("Thread topic or source notes."),
        post_count: z
          .string()
          .optional()
          .describe("Target number of posts (default 5)."),
        tone: z.string().optional(),
        key_points: z.string().optional(),
      }),
    },
    ({ topic, post_count, tone, key_points }) =>
      userPrompt(
        [
          `Draft a ${post_count ?? "5"}-post X thread about: ${topic}.`,
          tone ? `Tone: ${tone}.` : undefined,
          key_points ? `Key points to include: ${key_points}.` : undefined,
          "Keep every post under 280 characters. Post 1 must stand alone as a clear hook; the final post should summarize the takeaway.",
          "Show each numbered post with character count, and wait for approval before publishing sequentially with create_post + reply_to_post_id.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "reply_to_post",
    {
      title: "Reply to X Post",
      description: "Read a target X post and craft a tailored reply.",
      argsSchema: z.object({
        post_id: z.string().min(1).describe("Target X post ID."),
        stance: z
          .string()
          .optional()
          .describe(
            "Intended angle (agree, add context, ask question, counter).",
          ),
        tone: z.string().optional(),
      }),
    },
    ({ post_id, stance, tone }) =>
      userPrompt(
        [
          `First call get_post (and get_conversation_thread if needed) for post_id "${post_id}" to understand the full context.`,
          stance ? `Desired stance: ${stance}.` : undefined,
          tone ? `Tone: ${tone}.` : undefined,
          "Draft 2 concise reply options under 280 characters. Wait for approval before calling create_post with reply_to_post_id.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "summarize_thread",
    {
      title: "Summarize X Thread",
      description:
        "Fetch an X conversation thread and summarize key arguments.",
      argsSchema: z.object({
        post_id: z.string().min(1).describe("Any post ID in the thread."),
        focus: z.string().optional().describe("Optional focus question."),
      }),
    },
    ({ post_id, focus }) =>
      userPrompt(
        [
          `Call get_conversation_thread for post_id "${post_id}".`,
          focus ? `Focus especially on: ${focus}.` : undefined,
          "Summarize: (1) the original claim, (2) main supporting points, (3) notable pushback or questions from replies, and (4) key takeaways.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "analyze_user_profile",
    {
      title: "Analyze X User Profile",
      description:
        "Inspect an X user's profile and recent posts for themes and engagement.",
      argsSchema: z.object({
        username: z.string().min(1).describe("X username handle."),
        post_count: z
          .string()
          .optional()
          .describe("Recent posts to inspect (default 20)."),
      }),
    },
    ({ username, post_count }) =>
      userPrompt(
        [
          `Call get_user_by_username for "${username}", then call get_user_posts for that user's ID (max_results: ${post_count ?? "20"}).`,
          "Analyze: profile positioning, posting frequency, top recurring themes, best-performing post formats, and audience engagement patterns.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "research_topic",
    {
      title: "Research Topic on X",
      description:
        "Search recent posts on a topic and synthesize sentiment and top voices.",
      argsSchema: z.object({
        query: z.string().min(1).describe("Topic or X search query."),
        days: z.string().optional().describe("Lookback window note."),
        focus: z.string().optional().describe("Specific angle to investigate."),
      }),
    },
    ({ query, days, focus }) =>
      userPrompt(
        [
          `Call search_recent_posts and get_post_counts_recent for query "${query}" (exclude retweets with -is:retweet if appropriate).`,
          days ? `Time window focus: last ${days} days.` : undefined,
          focus ? `Specific focus: ${focus}.` : undefined,
          "Synthesize: volume trend, dominant narratives, top posts/voices, and open questions.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "triage_mentions",
    {
      title: "Triage X Mentions",
      description:
        "Review recent mentions, group by priority, and suggest replies.",
      argsSchema: z.object({
        max_results: z
          .string()
          .optional()
          .describe("Mentions to review (default 20)."),
        brand_voice: z
          .string()
          .optional()
          .describe("Voice guide for suggested replies."),
      }),
    },
    ({ max_results, brand_voice }) =>
      userPrompt(
        [
          `Call get_user_mentions with max_results=${max_results ?? "20"}.`,
          brand_voice ? `Brand voice: ${brand_voice}.` : undefined,
          "Group mentions into: Urgent Issues, Direct Questions, Feedback/Praise, and Ignore/Spam. Draft suggested replies for the actionable items, and wait for approval before posting.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "curate_list_digest",
    {
      title: "Curate X List Digest",
      description: "Summarize the top recent posts from a specific X list.",
      argsSchema: z.object({
        list_id: z.string().min(1).describe("X List ID."),
        max_posts: z
          .string()
          .optional()
          .describe("Number of posts to inspect (default 30)."),
      }),
    },
    ({ list_id, max_posts }) =>
      userPrompt(
        [
          `Call get_list and get_list_posts for list_id "${list_id}" (max_results: ${max_posts ?? "30"}).`,
          "Produce a clean digest highlighting the top 5–8 stories/insights, grouped by theme, with author handles and post IDs.",
        ].join("\n"),
      ),
  );
}
