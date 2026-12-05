import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { definition as linkedinDefinition } from "../servers/linkedin/src/definition.js";
import { withEnv } from "./env.js";
import { connect, textOf } from "./harness.js";

type RecordedRequest = {
  method: string;
  path: string;
  rawUrl: string;
  auth: string | null;
  linkedinVersion: string | null;
  restliProtocol: string | null;
  restliMethod: string | null;
  contentType: string | null;
  body: unknown;
};

let server: ReturnType<typeof Bun.serve>;
let baseUrl: string;
const requests: RecordedRequest[] = [];

const EXPECTED_LINKEDIN_TOOLS = [
  "server_status",
  // profile (4)
  "get_me",
  "get_member_profile",
  "get_connection_count",
  "get_member_post_analytics",
  // posts (8)
  "create_post",
  "get_post",
  "get_posts_by_author",
  "update_post",
  "delete_post",
  "create_poll_post",
  "create_article_post",
  "reshare_post",
  // media (12)
  "initialize_image_upload",
  "upload_binary_to_url",
  "upload_image",
  "get_image",
  "get_images",
  "initialize_video_upload",
  "finalize_video_upload",
  "upload_video",
  "get_video",
  "initialize_document_upload",
  "upload_document",
  "get_document",
  // social actions (12)
  "get_social_metadata",
  "get_comments",
  "get_comment",
  "create_comment",
  "update_comment",
  "delete_comment",
  "get_reactions",
  "create_reaction",
  "delete_reaction",
  "get_likes",
  "create_like",
  "delete_like",
  // organizations (11)
  "get_organization",
  "get_showcase_pages",
  "get_organization_brand",
  "lookup_organization_by_vanity_name",
  "lookup_organization_by_email_domain",
  "get_my_organization_acls",
  "get_organization_acls",
  "get_organization_follower_count",
  "get_organization_follower_statistics",
  "get_organization_share_statistics",
  "get_organization_page_statistics",
  // events (5)
  "create_event",
  "get_event",
  "get_events_by_organizer",
  "update_event",
  "get_event_leads",
  // marketing & ads (11)
  "get_ad_accounts",
  "get_ad_account",
  "get_campaign_groups",
  "create_campaign_group",
  "get_campaigns",
  "get_campaign",
  "create_campaign",
  "update_campaign",
  "get_creatives",
  "get_ad_analytics",
  "get_lead_forms",
  // reference & compliance (5)
  "get_geo_location",
  "get_industries",
  "get_functions",
  "get_seniorities",
  "get_member_changelog",
];

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const contentType = req.headers.get("content-type");
      let body: unknown = null;
      if (contentType?.includes("application/json")) {
        const text = await req.text();
        body = text ? JSON.parse(text) : null;
      } else if (req.method === "PUT" && url.pathname.startsWith("/upload/")) {
        const buf = new Uint8Array(await req.arrayBuffer());
        body = { bytes: buf.byteLength };
      } else {
        const text = await req.text();
        body = text || null;
      }

      requests.push({
        method: req.method,
        path: url.pathname,
        rawUrl: req.url,
        auth: req.headers.get("authorization"),
        linkedinVersion: req.headers.get("linkedin-version"),
        restliProtocol: req.headers.get("x-restli-protocol-version"),
        restliMethod: req.headers.get("x-restli-method"),
        contentType,
        body,
      });

      if (url.pathname === "/v2/userinfo") {
        return Response.json(
          {
            sub: "member123",
            name: "Ehsan Test",
            email: "ehsan@example.com",
          },
          {
            headers: {
              "x-rate-limit-limit": "500",
              "x-rate-limit-remaining": "499",
            },
          },
        );
      }

      if (url.pathname.includes("403-urn")) {
        return Response.json(
          {
            serviceErrorCode: 100,
            message: "Not enough permissions for li-secret-token",
          },
          { status: 403 },
        );
      }

      if (url.pathname.includes("426-urn")) {
        return Response.json(
          { code: "NONEXISTENT_VERSION", message: "Version sunset" },
          { status: 426 },
        );
      }

      if (url.pathname.includes("429-urn")) {
        return Response.json(
          { message: "Throttle limit reached" },
          { status: 429, headers: { "retry-after": "120" } },
        );
      }

      if (req.method === "POST" && url.pathname === "/rest/posts") {
        return new Response(null, {
          status: 201,
          headers: { "x-restli-id": "urn:li:share:999" },
        });
      }

      if (
        req.method === "POST" &&
        url.pathname === "/rest/images" &&
        url.searchParams.get("action") === "initializeUpload"
      ) {
        return Response.json({
          value: {
            uploadUrl: `${baseUrl}/upload/img-1`,
            image: "urn:li:image:img-1",
          },
        });
      }

      if (
        req.method === "POST" &&
        url.pathname === "/rest/videos" &&
        url.searchParams.get("action") === "initializeUpload"
      ) {
        return Response.json({
          value: {
            video: "urn:li:video:vid-1",
            uploadToken: "tok-v1",
            uploadInstructions: [
              {
                uploadUrl: `${baseUrl}/upload/vid-1-part-0`,
                firstByte: 0,
                lastByte: 4,
              },
            ],
          },
        });
      }

      if (
        req.method === "POST" &&
        url.pathname === "/rest/documents" &&
        url.searchParams.get("action") === "initializeUpload"
      ) {
        return Response.json({
          value: {
            uploadUrl: `${baseUrl}/upload/doc-1`,
            document: "urn:li:document:doc-1",
          },
        });
      }

      if (req.method === "PUT" && url.pathname.startsWith("/upload/")) {
        return new Response(null, {
          status: 201,
          headers: { etag: '"etag-123"' },
        });
      }

      if (req.method === "DELETE") {
        return new Response(null, { status: 204 });
      }

      return Response.json({
        ok: true,
        method: req.method,
        path: url.pathname,
      });
    },
  });
  baseUrl = `http://127.0.0.1:${server.port}`;
});

afterAll(() => {
  server.stop(true);
});

async function withLinkedinEnv(fn: () => Promise<void>): Promise<void> {
  await withEnv("LINKEDIN_ACCESS_TOKEN", "li-secret-token", () =>
    withEnv("LINKEDIN_API_VERSION", "202602", () =>
      withEnv("LINKEDIN_API_BASE_URL", baseUrl, fn),
    ),
  );
}

describe("LinkedIn MCP server", () => {
  it("registers all 69 tools, 5 static resources, 6 resource templates, and 8 prompts", async () => {
    await withLinkedinEnv(async () => {
      const session = await connect(linkedinDefinition);
      try {
        const { tools } = await session.client.listTools();
        const names = tools.map((t) => t.name);
        expect(names.length).toBe(EXPECTED_LINKEDIN_TOOLS.length);
        for (const expected of EXPECTED_LINKEDIN_TOOLS) {
          expect(names).toContain(expected);
        }
        for (const tool of tools) {
          expect(tool.description?.trim().length).toBeGreaterThan(0);
          expect(tool.annotations).toBeDefined();
        }

        const { resources } = await session.client.listResources();
        expect(resources.map((r) => r.uri).sort()).toEqual([
          "linkedin://me",
          "linkedin://me/organizations",
          "linkedin://me/posts",
          "linkedin://rate-limits",
          "linkedin://reference/urns-and-scopes",
        ]);

        const { resourceTemplates } =
          await session.client.listResourceTemplates();
        expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual([
          "linkedin://events/{id}",
          "linkedin://organizations/{id}",
          "linkedin://organizations/{id}/analytics",
          "linkedin://organizations/{id}/posts",
          "linkedin://posts/{urn}",
          "linkedin://posts/{urn}/comments",
        ]);

        const { prompts } = await session.client.listPrompts();
        expect(prompts.map((p) => p.name).sort()).toEqual([
          "analyze_org_performance",
          "audit_ad_campaigns",
          "create_event_announcement",
          "draft_carousel_outline",
          "draft_linkedin_post",
          "draft_poll",
          "reply_to_comments",
          "repurpose_content",
        ]);
      } finally {
        await session.close();
      }
    });
  });

  it("calls tools across all 8 domains with proper LinkedIn REST headers and URN encoding", async () => {
    requests.length = 0;
    await withLinkedinEnv(async () => {
      const session = await connect(linkedinDefinition);
      try {
        const call = async (name: string, args: Record<string, unknown>) => {
          const res = await session.client.callTool({ name, arguments: args });
          expect(res.isError).toBeFalsy();
          return JSON.parse(textOf(res));
        };

        // Profile
        await call("get_me", {});
        expect(requests.at(-1)?.path).toBe("/v2/userinfo");
        expect(requests.at(-1)?.linkedinVersion).toBeNull();
        await call("get_member_profile", {});
        expect(requests.at(-1)?.linkedinVersion).toBe("202602");
        expect(requests.at(-1)?.restliProtocol).toBe("2.0.0");
        await call("get_connection_count", {});
        await call("get_member_post_analytics", { query_type: "IMPRESSION" });

        // Posts
        const createdPost = await call("create_post", {
          commentary: "Hello LinkedIn!",
          visibility: "PUBLIC",
        });
        expect(createdPost.id).toBe("urn:li:share:999");
        await call("get_post", { post_urn: "urn:li:share:999" });
        expect(requests.at(-1)?.rawUrl).toContain("urn%3Ali%3Ashare%3A999");
        await call("get_posts_by_author", {});
        await call("update_post", {
          post_urn: "urn:li:share:999",
          commentary: "Updated commentary",
        });
        expect(requests.at(-1)?.restliMethod).toBe("PARTIAL_UPDATE");
        await call("delete_post", { post_urn: "urn:li:share:999" });
        await call("create_poll_post", {
          commentary: "Vote!",
          question: "Best runtime?",
          options: ["Bun", "Node"],
          duration: "THREE_DAYS",
        });
        await call("create_article_post", {
          commentary: "Great read",
          source_url: "https://example.com/post",
          title: "Example",
        });
        await call("reshare_post", {
          root_post_urn: "urn:li:share:999",
          commentary: "Agree!",
        });

        // Media
        await call("initialize_image_upload", {});
        await call("upload_binary_to_url", {
          upload_url: `${baseUrl}/upload/raw-1`,
          content_type: "image/png",
          data_base64: Buffer.from("png!").toString("base64"),
        });
        const uploadedImg = await call("upload_image", {
          content_type: "image/png",
          data_base64: Buffer.from("hello").toString("base64"),
        });
        expect(uploadedImg.image).toBe("urn:li:image:img-1");
        await call("get_image", { image_urn: "urn:li:image:img-1" });
        await call("get_images", {
          image_urns: ["urn:li:image:img-1", "urn:li:image:img-2"],
        });
        await call("initialize_video_upload", { file_size_bytes: 5 });
        await call("finalize_video_upload", {
          video_urn: "urn:li:video:vid-1",
          upload_token: "tok-v1",
          uploaded_part_ids: ["etag-123"],
        });
        const uploadedVid = await call("upload_video", {
          content_type: "video/mp4",
          data_base64: Buffer.from("12345").toString("base64"),
        });
        expect(uploadedVid.video).toBe("urn:li:video:vid-1");
        await call("get_video", { video_urn: "urn:li:video:vid-1" });
        await call("initialize_document_upload", {});
        const uploadedDoc = await call("upload_document", {
          content_type: "application/pdf",
          data_base64: Buffer.from("%PDF-").toString("base64"),
        });
        expect(uploadedDoc.document).toBe("urn:li:document:doc-1");
        await call("get_document", { document_urn: "urn:li:document:doc-1" });

        // Social Actions
        await call("get_social_metadata", { entity_urn: "urn:li:share:999" });
        await call("get_comments", { entity_urn: "urn:li:share:999" });
        await call("get_comment", {
          entity_urn: "urn:li:share:999",
          comment_id: "c1",
        });
        await call("create_comment", {
          entity_urn: "urn:li:share:999",
          message: "Nice post!",
        });
        await call("update_comment", {
          entity_urn: "urn:li:share:999",
          comment_id: "c1",
          message: "Edited comment",
        });
        await call("delete_comment", {
          entity_urn: "urn:li:share:999",
          comment_id: "c1",
        });
        await call("get_reactions", { entity_urn: "urn:li:share:999" });
        await call("create_reaction", {
          entity_urn: "urn:li:share:999",
          reaction_type: "CELEBRATE",
        });
        await call("delete_reaction", { entity_urn: "urn:li:share:999" });
        await call("get_likes", { entity_urn: "urn:li:share:999" });
        await call("create_like", { entity_urn: "urn:li:share:999" });
        await call("delete_like", { entity_urn: "urn:li:share:999" });

        // Organizations & Showcase Pages
        await call("get_organization", { organization_id: "42" });
        await call("get_showcase_pages", {
          parent_organization_urn: "urn:li:organization:42",
        });
        expect(requests.at(-1)?.rawUrl).toContain("q=parentOrganization");
        await call("get_organization_brand", { organization_brand_id: "77" });
        expect(requests.at(-1)?.path).toBe("/rest/organizationBrands/77");

        // Showcase Page post with media + comment as Showcase Page
        const showcaseImg = await call("upload_image", {
          owner_urn: "urn:li:organization:99",
          content_type: "image/png",
          data_base64: Buffer.from("showcase-img").toString("base64"),
        });
        await call("create_post", {
          author: "urn:li:organization:99",
          commentary: "Showcase launch with image",
          media_urn: showcaseImg.image,
          media_alt_text: "Product banner",
        });
        expect((requests.at(-1)?.body as Record<string, unknown>)?.author).toBe(
          "urn:li:organization:99",
        );
        await call("create_comment", {
          entity_urn: "urn:li:share:999",
          actor_urn: "urn:li:organization:99",
          message: "Thanks from the Showcase Page!",
        });
        expect((requests.at(-1)?.body as Record<string, unknown>)?.actor).toBe(
          "urn:li:organization:99",
        );

        await call("lookup_organization_by_vanity_name", {
          vanity_name: "nested",
        });
        await call("lookup_organization_by_email_domain", {
          email_domain: "nested.me",
        });
        await call("get_my_organization_acls", {});
        await call("get_organization_acls", {
          organization_urn: "urn:li:organization:42",
        });
        await call("get_organization_follower_count", {
          organization_urn: "urn:li:organization:42",
        });
        await call("get_organization_follower_statistics", {
          organization_urn: "urn:li:organization:42",
        });
        await call("get_organization_share_statistics", {
          organization_urn: "urn:li:organization:42",
        });
        await call("get_organization_page_statistics", {
          organization_urn: "urn:li:organization:42",
        });

        // Events
        await call("create_event", {
          organizer_urn: "urn:li:organization:42",
          name: "Launch Live",
          starts_at: 1765000000000,
          ends_at: 1765003600000,
        });
        await call("get_event", { event_id: "e1" });
        await call("get_events_by_organizer", {
          organizer_urn: "urn:li:organization:42",
        });
        await call("update_event", { event_id: "e1", name: "Launch Live 2" });
        await call("get_event_leads", {
          owner_urn: "urn:li:organization:42",
        });

        // Marketing & Ads
        await call("get_ad_accounts", {});
        await call("get_ad_account", { ad_account_id: "1001" });
        await call("get_campaign_groups", { ad_account_id: "1001" });
        await call("create_campaign_group", {
          ad_account_id: "1001",
          name: "Q1 Growth",
          status: "DRAFT",
        });
        await call("get_campaigns", { ad_account_id: "1001" });
        await call("get_campaign", {
          ad_account_id: "1001",
          campaign_id: "2001",
        });
        await call("create_campaign", {
          ad_account_id: "1001",
          campaign_group_urn: "urn:li:sponsoredCampaignGroup:3001",
          name: "Awareness",
          type: "SPONSORED_UPDATES",
          cost_type: "CPM",
          status: "DRAFT",
        });
        await call("update_campaign", {
          ad_account_id: "1001",
          campaign_id: "2001",
          status: "PAUSED",
        });
        await call("get_creatives", { ad_account_id: "1001" });
        await call("get_ad_analytics", {
          pivot: "CAMPAIGN",
          time_granularity: "DAILY",
          start_year: 2026,
          start_month: 12,
          start_day: 1,
        });
        await call("get_lead_forms", {
          owner_urn: "urn:li:organization:42",
        });

        // Reference & Compliance
        await call("get_geo_location", { geo_id: "103644278" });
        await call("get_industries", {});
        await call("get_functions", {});
        await call("get_seniorities", {});
        await call("get_member_changelog", {});
      } finally {
        await session.close();
      }
    });
  });

  it("reads all resources, resource templates, and prompts", async () => {
    await withLinkedinEnv(async () => {
      const session = await connect(linkedinDefinition);
      try {
        await session.client.callTool({ name: "get_me", arguments: {} });

        for (const uri of [
          "linkedin://me",
          "linkedin://me/organizations",
          "linkedin://me/posts",
          "linkedin://rate-limits",
          "linkedin://reference/urns-and-scopes",
          "linkedin://posts/urn%3Ali%3Ashare%3A999",
          "linkedin://posts/urn%3Ali%3Ashare%3A999/comments",
          "linkedin://organizations/42",
          "linkedin://organizations/42/posts",
          "linkedin://organizations/42/analytics",
          "linkedin://events/e1",
        ]) {
          const res = await session.client.readResource({ uri });
          expect(res.contents.length).toBeGreaterThan(0);
        }

        const promptCases: Array<{
          name: string;
          arguments?: Record<string, string>;
        }> = [
          { name: "draft_linkedin_post", arguments: { topic: "MCP launch" } },
          { name: "draft_carousel_outline", arguments: { topic: "MCP guide" } },
          { name: "draft_poll", arguments: { topic: "Dev tools" } },
          {
            name: "repurpose_content",
            arguments: { source_content: "We shipped v2!" },
          },
          {
            name: "reply_to_comments",
            arguments: { post_urn: "urn:li:share:999" },
          },
          {
            name: "analyze_org_performance",
            arguments: { organization_id: "42" },
          },
          {
            name: "create_event_announcement",
            arguments: {
              event_title: "MCP Demo",
              event_details: "Live stream Friday",
            },
          },
          {
            name: "audit_ad_campaigns",
            arguments: { ad_account_id: "1001" },
          },
        ];

        for (const p of promptCases) {
          const res = await session.client.getPrompt(p);
          expect(res.messages.length).toBeGreaterThan(0);
        }
      } finally {
        await session.close();
      }
    });
  });

  it("handles missing credentials, 403 redaction, 426 version sunset, and 429 limits", async () => {
    await withEnv("LINKEDIN_ACCESS_TOKEN", "", async () => {
      const session = await connect(linkedinDefinition);
      try {
        const res = await session.client.callTool({
          name: "get_me",
          arguments: {},
        });
        expect(res.isError).toBe(true);
        expect(textOf(res)).toContain("LINKEDIN_ACCESS_TOKEN");
      } finally {
        await session.close();
      }
    });

    await withLinkedinEnv(async () => {
      const session = await connect(linkedinDefinition);
      try {
        const forbidden = await session.client.callTool({
          name: "get_post",
          arguments: { post_urn: "urn:li:share:403-urn" },
        });
        expect(forbidden.isError).toBe(true);
        const text403 = textOf(forbidden);
        expect(text403).toContain("403");
        expect(text403).not.toContain("li-secret-token");
        expect(text403).toContain("[REDACTED]");

        const sunset = await session.client.callTool({
          name: "get_post",
          arguments: { post_urn: "urn:li:share:426-urn" },
        });
        expect(sunset.isError).toBe(true);
        expect(textOf(sunset)).toContain("LINKEDIN_API_VERSION");

        const throttled = await session.client.callTool({
          name: "get_post",
          arguments: { post_urn: "urn:li:share:429-urn" },
        });
        expect(throttled.isError).toBe(true);
        expect(textOf(throttled)).toContain("429");
      } finally {
        await session.close();
      }
    });
  });
});
