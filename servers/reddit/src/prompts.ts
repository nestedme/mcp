import type { McpServer } from "@modelcontextprotocol/server";
import { userPrompt } from "@nestedme/mcp-core";
import * as z from "zod/v4";

export function registerRedditPrompts(server: McpServer): void {
  server.registerPrompt(
    "summarize_thread",
    {
      title: "Summarize Reddit Thread",
      description: "Summarize a Reddit post and its comment tree.",
      argsSchema: z.object({
        post: z.string().min(1).describe("Post id, fullname, or URL."),
        focus: z.string().optional().describe("Aspect to focus on."),
      }),
    },
    ({ post, focus }) =>
      userPrompt(
        [
          `Summarize the Reddit thread ${post}.`,
          "Use get_comment_tree (or get_post_by_url for a URL) and expand more comments.",
          "Report: the original post, the main viewpoints, points of agreement and disagreement, notable corrections, and the top-voted answers with scores.",
          focus ? `Focus on: ${focus}.` : undefined,
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "research_subreddit",
    {
      title: "Research Subreddit",
      description:
        "Profile a subreddit: purpose, rules, culture, and top content.",
      argsSchema: z.object({
        subreddit: z.string().min(1),
        goal: z.string().optional().describe("What you want to learn or post."),
      }),
    },
    ({ subreddit, goal }) =>
      userPrompt(
        [
          `Research r/${subreddit}.`,
          "Call get_subreddit, get_subreddit_rules, get_subreddit_flairs, then get_subreddit_posts with sort=top (t=month) and sort=new.",
          "Summarize the community purpose, posting rules, tone, recurring topics, what gets upvoted, and what gets removed.",
          goal ? `Goal: ${goal}.` : undefined,
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_post",
    {
      title: "Draft Reddit Post",
      description: "Draft a post that fits a subreddit's rules and culture.",
      argsSchema: z.object({
        subreddit: z.string().min(1),
        topic: z.string().min(1),
        kind: z.string().optional().describe("text, link, image, or poll."),
      }),
    },
    ({ subreddit, topic, kind }) =>
      userPrompt(
        [
          `Draft a ${kind ?? "text"} post for r/${subreddit} about: ${topic}.`,
          "First read the subreddit rules and flairs with get_subreddit_rules and get_subreddit_flairs, and look at top posts for style.",
          "Provide 3 title options, the body, and the flair to use. Disclose any self-promotion as the rules require.",
          "Ask for confirmation before calling a submit tool.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_reply",
    {
      title: "Draft Reddit Reply",
      description: "Draft a helpful reply to a post or comment.",
      argsSchema: z.object({
        target: z.string().min(1).describe("Post or comment id or URL."),
        stance: z.string().optional().describe("What the reply should say."),
      }),
    },
    ({ target, stance }) =>
      userPrompt(
        [
          `Draft a reply to ${target}.`,
          "Read the thread with get_comment_tree for context and the subreddit rules.",
          "Keep it on topic, specific, and civil. Use Markdown sparingly.",
          stance ? `Position to convey: ${stance}.` : undefined,
          "Ask for confirmation before calling reply.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "find_communities",
    {
      title: "Find Communities",
      description: "Find subreddits that match a topic or interest.",
      argsSchema: z.object({
        topic: z.string().min(1),
        size: z.string().optional().describe("small, medium, or large."),
      }),
    },
    ({ topic, size }) =>
      userPrompt(
        [
          `Find subreddits about: ${topic}.`,
          "Use search_subreddits with several phrasings, then get_subreddit and get_subreddit_rules for the best candidates.",
          "Return a ranked table: name, subscribers, activity, rules that matter, and fit.",
          size ? `Prefer ${size} communities.` : undefined,
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "analyze_user",
    {
      title: "Analyze Reddit User",
      description:
        "Summarize a user's activity, interests, and tone from public data.",
      argsSchema: z.object({ username: z.string().min(1) }),
    },
    ({ username }) =>
      userPrompt(
        [
          `Analyze the public Reddit activity of u/${username}.`,
          "Use get_user, get_user_posts, get_user_comments, and get_user_trophies.",
          "Summarize account age, karma, main subreddits, topics, tone, and posting patterns. Stick to public facts; do not guess identity.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "moderation_review",
    {
      title: "Moderation Review",
      description: "Review the mod queue and reports and propose actions.",
      argsSchema: z.object({
        subreddit: z.string().min(1),
        limit: z.string().optional().describe("Items to review (default 25)."),
      }),
    },
    ({ subreddit, limit }) =>
      userPrompt(
        [
          `Review the moderation queue of r/${subreddit} (up to ${limit ?? "25"} items).`,
          "Read get_subreddit_rules, then get_modqueue and get_reports.",
          "For each item propose approve, remove (with reason), or escalate, citing the rule. Do not call approve, remove, or ban_user until the user confirms.",
        ].join("\n"),
      ),
  );

  server.registerPrompt(
    "weekly_digest",
    {
      title: "Weekly Reddit Digest",
      description:
        "Build a digest of the week's best posts in chosen subreddits.",
      argsSchema: z.object({
        subreddits: z
          .string()
          .min(1)
          .describe("Comma-separated subreddit names."),
        top_n: z
          .string()
          .optional()
          .describe("Posts per subreddit (default 5)."),
      }),
    },
    ({ subreddits, top_n }) =>
      userPrompt(
        [
          `Create a weekly digest for: ${subreddits}.`,
          `For each subreddit call get_subreddit_posts with sort=top and t=week, and keep the top ${top_n ?? "5"}.`,
          "Group by subreddit with title, score, comment count, link, and one-line takeaway. End with cross-community themes.",
        ].join("\n"),
      ),
  );
}
