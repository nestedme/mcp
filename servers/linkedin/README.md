# LinkedIn MCP server

This package is the MCP server for LinkedIn REST APIs and OpenID Connect.

It exposes 68 LinkedIn API tools (plus `server_status`), 5 static resources, 6 resource templates, and 8 workflow prompts.

## Credentials

- **Required:** `LINKEDIN_ACCESS_TOKEN` — OAuth 2.0 access token from the LinkedIn developer portal.
- **Optional:** `LINKEDIN_API_VERSION` — `Linkedin-Version` header in `YYYYMM` format (defaults to `202602`).
- **Optional:** `LINKEDIN_API_BASE_URL` — Overrides `https://api.linkedin.com` for testing or proxies.

For step-by-step instructions on creating a LinkedIn Developer App, enabling Products, getting `LINKEDIN_ACCESS_TOKEN`, configuring `mcp.json`, and installing in a Nested pack, read [docs/setup-and-usage.md](../../docs/setup-and-usage.md).

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-linkedin start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Capabilities

### Tool domains (68 tools + `server_status`)

- **Profile & Creator Analytics (4):** `get_me`, `get_member_profile`, `get_connection_count`, `get_member_post_analytics`
- **Posts (8):** `create_post`, `get_post`, `get_posts_by_author`, `update_post`, `delete_post`, `create_poll_post`, `create_article_post`, `reshare_post`
- **Media (12):** `initialize_image_upload`, `upload_binary_to_url`, `upload_image`, `get_image`, `get_images`, `initialize_video_upload`, `finalize_video_upload`, `upload_video`, `get_video`, `initialize_document_upload`, `upload_document`, `get_document`
- **Social Actions (12):** `get_social_metadata`, `get_comments`, `get_comment`, `create_comment`, `update_comment`, `delete_comment`, `get_reactions`, `create_reaction`, `delete_reaction`, `get_likes`, `create_like`, `delete_like`
- **Organizations, Showcase Pages & Analytics (11):** `get_organization`, `get_showcase_pages`, `get_organization_brand`, `lookup_organization_by_vanity_name`, `lookup_organization_by_email_domain`, `get_my_organization_acls`, `get_organization_acls`, `get_organization_follower_count`, `get_organization_follower_statistics`, `get_organization_share_statistics`, `get_organization_page_statistics`
- **Events (5):** `create_event`, `get_event`, `get_events_by_organizer`, `update_event`, `get_event_leads`
- **Marketing & Ads (11):** `get_ad_accounts`, `get_ad_account`, `get_campaign_groups`, `create_campaign_group`, `get_campaigns`, `get_campaign`, `create_campaign`, `update_campaign`, `get_creatives`, `get_ad_analytics`, `get_lead_forms`
- **Reference & Compliance (5):** `get_geo_location`, `get_industries`, `get_functions`, `get_seniorities`, `get_member_changelog`

### Resources and templates

- Static: `linkedin://me`, `linkedin://me/organizations`, `linkedin://me/posts`, `linkedin://rate-limits`, `linkedin://reference/urns-and-scopes`
- Templates: `linkedin://posts/{urn}`, `linkedin://posts/{urn}/comments`, `linkedin://organizations/{id}`, `linkedin://organizations/{id}/posts`, `linkedin://organizations/{id}/analytics`, `linkedin://events/{id}`

### Prompts

`draft_linkedin_post`, `draft_carousel_outline`, `draft_poll`, `repurpose_content`, `reply_to_comments`, `analyze_org_performance`, `create_event_announcement`, `audit_ad_campaigns`
