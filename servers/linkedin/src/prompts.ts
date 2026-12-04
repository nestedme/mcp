import type { McpServer } from "@modelcontextprotocol/server";
import { userPrompt } from "@nestedme/mcp-core";
import * as z from "zod/v4";

export function registerLinkedInPrompts(server: McpServer): void {
  server.registerPrompt(
    "draft_linkedin_post",
    {
      title: "Draft LinkedIn Post",
      description:
        "Draft a high-signal LinkedIn post for a personal profile or company page.",
      argsSchema: z.object({
        topic: z.string().min(1).describe("Topic, launch, or story."),
        voice: z
          .string()
          .optional()
          .describe(
            "Voice (personal founder, technical engineer, company brand).",
          ),
        audience: z.string().optional(),
        goal: z
          .string()
          .optional()
          .describe("Goal (discussion, traffic, hiring, awareness)."),
        include_hashtags: z.string().optional(),
      }),
    },
    ({ topic, voice, audience, goal, include_hashtags }) =>
      userPrompt(
        [
          `Draft a LinkedIn post about: ${topic}.`,
          voice ? `Voice: ${voice}.` : undefined,
          audience ? `Audience: ${audience}.` : undefined,
          goal ? `Goal: ${goal}.` : undefined,
          include_hashtags
            ? `Include hashtags: ${include_hashtags}.`
            : "Use at most 3 relevant hashtags at the end.",
          "Structure: strong 2-line opening hook (visible before 'See more'), short scannable paragraphs, concrete insight, and one clear closing question or CTA. Stay under 3000 characters.",
          "Present 2 variations and ask for confirmation before calling create_post.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_carousel_outline",
    {
      title: "Draft LinkedIn Document Carousel",
      description:
        "Plan a multi-slide PDF document post (carousel) with slide copy and caption.",
      argsSchema: z.object({
        topic: z.string().min(1),
        slide_count: z
          .string()
          .optional()
          .describe("Target slide count (default 8)."),
        audience: z.string().optional(),
      }),
    },
    ({ topic, slide_count, audience }) =>
      userPrompt(
        [
          `Design a ${slide_count ?? "8"}-slide LinkedIn PDF carousel about: ${topic}.`,
          audience ? `Audience: ${audience}.` : undefined,
          "Include: Slide 1 (cover hook), middle slides (one idea per slide, <= 35 words each), final slide (summary + CTA), plus the accompanying post commentary.",
          "Explain how to publish using upload_document followed by create_post with media_urn.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "draft_poll",
    {
      title: "Draft LinkedIn Poll",
      description:
        "Draft a LinkedIn poll question, 2–4 short choices, and post commentary.",
      argsSchema: z.object({
        topic: z.string().min(1),
        audience: z.string().optional(),
      }),
    },
    ({ topic, audience }) =>
      userPrompt(
        [
          `Draft a LinkedIn poll about: ${topic}.`,
          audience ? `Audience: ${audience}.` : undefined,
          "Follow LinkedIn API limits: question <= 140 characters, 2 to 4 options each <= 30 characters, recommended duration (ONE_DAY, THREE_DAYS, SEVEN_DAYS, or FOURTEEN_DAYS), and engaging commentary inviting comments.",
          "Wait for approval before calling create_poll_post.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "repurpose_content",
    {
      title: "Repurpose Content for LinkedIn",
      description:
        "Adapt a blog post, changelog, or X thread into a native LinkedIn post.",
      argsSchema: z.object({
        source_content: z.string().min(1),
        source_format: z
          .string()
          .optional()
          .describe("e.g. blog, changelog, X thread."),
        tone: z.string().optional(),
      }),
    },
    ({ source_content, source_format, tone }) =>
      userPrompt(
        [
          `Repurpose this ${source_format ?? "content"} into a native LinkedIn post:`,
          source_content,
          tone ? `Tone: ${tone}.` : undefined,
          "Keep it self-contained so readers get value without clicking away. Offer a short version and a detailed version, and wait for approval before calling create_post.",
        ]
          .filter(Boolean)
          .join("\n\n"),
      ),
  );

  server.registerPrompt(
    "reply_to_comments",
    {
      title: "Reply to LinkedIn Post Comments",
      description:
        "Fetch comments on a LinkedIn post and draft thoughtful replies.",
      argsSchema: z.object({
        post_urn: z.string().min(1),
        brand_voice: z.string().optional(),
      }),
    },
    ({ post_urn, brand_voice }) =>
      userPrompt(
        [
          `Call get_post and get_comments for "${post_urn}".`,
          brand_voice ? `Voice: ${brand_voice}.` : undefined,
          "Identify comments that deserve a reply, draft concise and authentic responses for each, and wait for confirmation before calling create_comment.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "analyze_org_performance",
    {
      title: "Analyze LinkedIn Organization Performance",
      description:
        "Pull organization follower, share, and page stats and summarize insights.",
      argsSchema: z.object({
        organization_id: z.string().min(1),
        timeframe: z.string().optional(),
      }),
    },
    ({ organization_id, timeframe }) =>
      userPrompt(
        [
          `Call get_organization, get_organization_follower_count, get_organization_follower_statistics, get_organization_share_statistics, and get_organization_page_statistics for organization "${organization_id}".`,
          timeframe ? `Timeframe focus: ${timeframe}.` : undefined,
          "Summarize: follower growth, engagement rate trends, top-performing content patterns, and 3 concrete actions to improve reach.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "create_event_announcement",
    {
      title: "Draft LinkedIn Event Announcement",
      description:
        "Prepare LinkedIn Event metadata and a launch announcement post.",
      argsSchema: z.object({
        event_title: z.string().min(1),
        event_details: z.string().min(1),
        target_audience: z.string().optional(),
      }),
    },
    ({ event_title, event_details, target_audience }) =>
      userPrompt(
        [
          `Prepare a LinkedIn Event listing and announcement post for: ${event_title}.`,
          `Details: ${event_details}`,
          target_audience ? `Target audience: ${target_audience}.` : undefined,
          "Deliver: (1) Event name (<= 75 chars), (2) Event description, (3) Launch post commentary with agenda bullets and CTA. Ask for confirmation before calling create_event and create_post.",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );

  server.registerPrompt(
    "audit_ad_campaigns",
    {
      title: "Audit LinkedIn Ad Campaigns",
      description:
        "Inspect campaigns and ad analytics for an Ad Account and surface optimization actions.",
      argsSchema: z.object({
        ad_account_id: z.string().min(1),
        date_range: z
          .string()
          .optional()
          .describe("Date range note (e.g. last 30 days)."),
      }),
    },
    ({ ad_account_id, date_range }) =>
      userPrompt(
        [
          `Call get_ad_account, get_campaigns, and get_ad_analytics (pivot: CAMPAIGN) for ad_account_id "${ad_account_id}".`,
          date_range ? `Date range: ${date_range}.` : undefined,
          "Evaluate CTR, CPC/CPM, conversions, and lead efficiency. Highlight top performers, underperforming spend, and recommended status/budget adjustments (do not modify campaigns without explicit approval).",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
  );
}
