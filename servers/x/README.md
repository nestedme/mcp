# X MCP server

This package is the MCP server for X (Twitter) API v2.

It exposes 89 X API v2 tools (plus `server_status`), 7 static resources, 6 resource templates, and 8 workflow prompts.

## Credentials

- **Required:** `X_ACCESS_TOKEN` — OAuth 2.0 user access token from the X developer portal.
- **Optional:** `X_BEARER_TOKEN` — App-only Bearer token for public read endpoints (`use_app_token: true`).
- **Optional:** `X_API_BASE_URL` — Overrides `https://api.x.com/2` for testing or proxies.

For step-by-step instructions on creating an X Developer App, getting `X_ACCESS_TOKEN`, configuring `mcp.json`, and installing in a Nested pack, read [docs/setup-and-usage.md](../../docs/setup-and-usage.md).

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-x start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Capabilities

### Tool domains (89 tools + `server_status`)

- **Posts (11):** `get_post`, `get_posts`, `create_post`, `edit_post`, `delete_post`, `hide_reply`, `get_quote_posts`, `get_post_counts_recent`, `get_post_counts_all`, `search_recent_posts`, `search_all_posts`
- **Timelines (4):** `get_home_timeline`, `get_user_posts`, `get_user_mentions`, `get_conversation_thread`
- **Users (6):** `get_me`, `get_user_by_id`, `get_users_by_ids`, `get_user_by_username`, `get_users_by_usernames`, `search_users`
- **Relationships (10):** `get_followers`, `get_following`, `follow_user`, `unfollow_user`, `get_blocked_users`, `block_user`, `unblock_user`, `get_muted_users`, `mute_user`, `unmute_user`
- **Engagement (13):** `like_post`, `unlike_post`, `get_liking_users`, `get_liked_posts`, `repost`, `unrepost`, `get_reposted_by`, `get_reposts_of_me`, `get_bookmarks`, `bookmark_post`, `remove_bookmark`, `get_bookmark_folders`, `get_bookmarks_in_folder`
- **Lists (17):** `get_list`, `create_list`, `update_list`, `delete_list`, `get_owned_lists`, `get_list_posts`, `get_list_members`, `add_list_member`, `remove_list_member`, `get_list_memberships`, `get_list_followers`, `follow_list`, `unfollow_list`, `get_followed_lists`, `get_pinned_lists`, `pin_list`, `unpin_list`
- **Direct Messages (6):** `get_dm_events`, `get_dm_conversation_events`, `get_dm_events_with_participant`, `send_dm_to_participant`, `send_dm_to_conversation`, `create_group_dm`
- **Media (6):** `upload_media_init`, `upload_media_append`, `upload_media_finalize`, `get_media_upload_status`, `create_media_metadata`, `upload_media`
- **Spaces (6):** `get_space`, `get_spaces`, `get_spaces_by_creator_ids`, `search_spaces`, `get_space_buyers`, `get_space_posts`
- **Trends, Communities, Compliance & Streams (10):** `get_trends_by_woeid`, `get_personalized_trends`, `get_api_usage`, `get_community`, `search_communities`, `get_compliance_jobs`, `get_compliance_job`, `create_compliance_job`, `get_stream_rules`, `update_stream_rules`

### Resources and templates

- Static: `x://me`, `x://me/timeline`, `x://me/mentions`, `x://me/bookmarks`, `x://me/lists`, `x://rate-limits`, `x://reference/query-operators`
- Templates: `x://posts/{id}`, `x://users/{id}`, `x://users/by/username/{username}`, `x://users/{id}/posts`, `x://lists/{id}`, `x://spaces/{id}`

### Prompts

`draft_post`, `draft_thread`, `reply_to_post`, `summarize_thread`, `analyze_user_profile`, `research_topic`, `triage_mentions`, `curate_list_digest`
