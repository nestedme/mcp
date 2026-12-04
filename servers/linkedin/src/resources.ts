import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import {
  jsonResource,
  markdownResource,
  templateVar,
} from "@nestedme/mcp-core";
import { encodeUrn, getLinkedInClient, normalizeOrgUrn } from "./client.js";

const LINKEDIN_URNS_AND_SCOPES_GUIDE = `# LinkedIn REST API URNs, Versioning & OAuth Scopes

## Common URN Formats
- **Member:** \`urn:li:person:<id>\` (use \`sub\` from \`get_me\` / \`/v2/userinfo\`)
- **Organization:** \`urn:li:organization:<numericId>\`
- **Posts:** \`urn:li:share:<id>\` or \`urn:li:ugcPost:<id>\`
- **Media:** \`urn:li:image:<id>\`, \`urn:li:video:<id>\`, \`urn:li:document:<id>\`
- **Ads:** \`urn:li:sponsoredAccount:<id>\`, \`urn:li:sponsoredCampaignGroup:<id>\`, \`urn:li:sponsoredCampaign:<id>\`

## Versioning Header
- All \`/rest/...\` endpoints send \`Linkedin-Version: YYYYMM\` and \`X-Restli-Protocol-Version: 2.0.0\`.
- Override the version at any time with \`LINKEDIN_API_VERSION\` (default \`202602\`).

## Common OAuth 2.0 Scopes
- **Sign In with LinkedIn (OpenID Connect):** \`openid\`, \`profile\`, \`email\`
- **Share on LinkedIn (Member Posts):** \`w_member_social\`
- **Community Management (Org Posts, Comments, Analytics):** \`r_organization_social\`, \`w_organization_social\`, \`rw_organization_admin\`, \`r_organization_admin\`
- **Events & Leads:** \`r_events\`, \`rw_events\`, \`r_marketing_leadgen_automation\`
- **Advertising:** \`r_ads\`, \`rw_ads\`, \`r_ads_reporting\`
`;

export function registerLinkedInResources(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerResource(
    "linkedin_me",
    "linkedin://me",
    {
      title: "Authenticated LinkedIn Member",
      description:
        "OpenID Connect profile for the authenticated LinkedIn member.",
      mimeType: "application/json",
    },
    async (uri) =>
      jsonResource(
        uri.href,
        await client.get("/v2/userinfo", { versioned: false }),
      ),
  );

  server.registerResource(
    "linkedin_me_organizations",
    "linkedin://me/organizations",
    {
      title: "Authenticated Member Organizations",
      description:
        "Organizations where the authenticated member holds ACL roles.",
      mimeType: "application/json",
    },
    async (uri) =>
      jsonResource(
        uri.href,
        await client.get("/rest/organizationAcls", {
          query: { q: "roleAssignee" },
        }),
      ),
  );

  server.registerResource(
    "linkedin_me_posts",
    "linkedin://me/posts",
    {
      title: "Authenticated Member Posts",
      description:
        "Recent posts authored by the authenticated LinkedIn member.",
      mimeType: "application/json",
    },
    async (uri) => {
      const meUrn = await client.resolveMeUrn();
      const data = await client.get("/rest/posts", {
        query: { author: meUrn, q: "author", count: 20 },
      });
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "linkedin_rate_limits",
    "linkedin://rate-limits",
    {
      title: "LinkedIn Session Rate Limits",
      description:
        "Live snapshot of LinkedIn API rate-limit headers observed during this session.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri.href, client.getRateLimits()),
  );

  server.registerResource(
    "linkedin_reference_urns_and_scopes",
    "linkedin://reference/urns-and-scopes",
    {
      title: "LinkedIn URNs & Scopes Reference",
      description:
        "Offline reference for LinkedIn URN formats, headers, and OAuth scopes.",
      mimeType: "text/markdown",
    },
    async (uri) => markdownResource(uri.href, LINKEDIN_URNS_AND_SCOPES_GUIDE),
  );

  // Resource templates
  server.registerResource(
    "linkedin_post",
    new ResourceTemplate("linkedin://posts/{urn}", { list: undefined }),
    {
      title: "LinkedIn Post",
      description: "Read a LinkedIn post and its social metadata by URN.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const urn = templateVar(variables, "urn");
      const [post, socialMetadata] = await Promise.all([
        client.get(`/rest/posts/${encodeUrn(urn)}`),
        client.get(`/rest/socialMetadata/${encodeUrn(urn)}`),
      ]);
      return jsonResource(uri.href, { post, socialMetadata });
    },
  );

  server.registerResource(
    "linkedin_post_comments",
    new ResourceTemplate("linkedin://posts/{urn}/comments", {
      list: undefined,
    }),
    {
      title: "LinkedIn Post Comments",
      description: "Read comments on a LinkedIn post by URN.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const urn = templateVar(variables, "urn");
      const data = await client.get(
        `/rest/socialActions/${encodeUrn(urn)}/comments`,
        { query: { count: 25 } },
      );
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "linkedin_organization",
    new ResourceTemplate("linkedin://organizations/{id}", { list: undefined }),
    {
      title: "LinkedIn Organization",
      description: "Read organization details and follower count.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const orgUrn = normalizeOrgUrn(id);
      const [organization, followers] = await Promise.all([
        client.get(`/rest/organizations/${encodeURIComponent(id)}`),
        client.get(`/rest/networkSizes/${encodeUrn(orgUrn)}`, {
          query: { edgeType: "COMPANY_FOLLOWED_BY_MEMBER" },
        }),
      ]);
      return jsonResource(uri.href, { organization, followers });
    },
  );

  server.registerResource(
    "linkedin_organization_posts",
    new ResourceTemplate("linkedin://organizations/{id}/posts", {
      list: undefined,
    }),
    {
      title: "LinkedIn Organization Posts",
      description: "Read recent posts authored by a LinkedIn organization.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const orgUrn = normalizeOrgUrn(id);
      const data = await client.get("/rest/posts", {
        query: { author: orgUrn, q: "author", count: 20 },
      });
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "linkedin_organization_analytics",
    new ResourceTemplate("linkedin://organizations/{id}/analytics", {
      list: undefined,
    }),
    {
      title: "LinkedIn Organization Analytics",
      description:
        "Read combined follower, share, and page statistics for an organization.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const orgUrn = normalizeOrgUrn(id);
      const [followerStats, shareStats, pageStats] = await Promise.all([
        client.get("/rest/organizationalEntityFollowerStatistics", {
          query: { q: "organizationalEntity", organizationalEntity: orgUrn },
        }),
        client.get("/rest/organizationalEntityShareStatistics", {
          query: { q: "organizationalEntity", organizationalEntity: orgUrn },
        }),
        client.get("/rest/organizationPageStatistics", {
          query: { q: "organization", organization: orgUrn },
        }),
      ]);
      return jsonResource(uri.href, { followerStats, shareStats, pageStats });
    },
  );

  server.registerResource(
    "linkedin_event",
    new ResourceTemplate("linkedin://events/{id}", { list: undefined }),
    {
      title: "LinkedIn Event",
      description: "Read details for a LinkedIn Event by ID.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const data = await client.get(`/rest/events/${encodeURIComponent(id)}`);
      return jsonResource(uri.href, data);
    },
  );
}
