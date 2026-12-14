# Reddit MCP server

This package is the MCP server for the Reddit API (`oauth.reddit.com`).

It exposes 78 tools (plus `server_status`), 4 static resources, 3 resource templates, and 8 workflow prompts.

## Credentials

No single variable is required. Pick one auth mode. The server chooses it from the environment, in this order:

1. **User token:** `REDDIT_ACCESS_TOKEN`. An OAuth token with the scopes you granted. Full read and write access. The server does not refresh it.
2. **Script app:** `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USERNAME`, `REDDIT_PASSWORD`. The server fetches a token with the password grant (basic auth against `https://www.reddit.com/api/v1/access_token`), caches it, refreshes it before it expires, and refreshes once more after a 401. Full access.
3. **App-only:** `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` only. Client-credentials grant. Read-only public data. Write, inbox, and moderation tools return a clear read-only error.

If none is set, every tool returns a "Missing credentials" message that lists the three modes. `server_status` reports `ready: true` because nothing is globally required; read its `help` text and `optionalCredentials` to see what is set.

Optional:

- `REDDIT_USER_AGENT`: sent on every request. Default `nestedme-mcp-reddit/0.1.0`. Reddit asks for a unique, descriptive value.
- `REDDIT_API_BASE_URL`: overrides `https://oauth.reddit.com`.
- `REDDIT_AUTH_BASE_URL`: overrides `https://www.reddit.com` for the token endpoint.

Tokens, the client secret, and the password are redacted from every error. Requests use `raw_json=1`. Writes are form-encoded with `api_type=json`; errors Reddit returns inside an HTTP 200 body are raised as tool errors. Reddit `x-ratelimit-remaining`, `x-ratelimit-used`, and `x-ratelimit-reset` headers go into the `reddit://rate-limits` snapshot.

Create a script app at https://www.reddit.com/prefs/apps. For `mcp.json` and Nested pack steps, read [docs/setup-and-usage.md](../../docs/setup-and-usage.md).

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-reddit start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Capabilities

Listing tools take `after`, `before`, `limit` (1-100), `count`, and `t` (time window) where Reddit supports them. Ids may be bare (`abc123`) or fullnames (`t3_abc123`, `t1_abc123`). Subreddit and user names may include `r/` or `u/`.

### Tool domains (78 tools + `server_status`)

- **Listings (4):** `get_subreddit_posts`, `get_front_page`, `get_popular`, `get_all`
- **Posts, comments, search (8):** `get_post`, `get_comment_tree` (expands "more" stubs), `get_post_by_url`, `get_duplicates`, `search_posts`, `search_in_subreddit`, `search_subreddits`, `search_users`
- **Subreddits (11):** `get_subreddit`, `get_subreddit_rules`, `get_subreddit_moderators`, `get_subreddit_flairs`, `get_subreddit_wiki_pages`, `get_wiki_page`, `get_new_subreddits`, `get_popular_subreddits`, `get_my_subreddits`, `subscribe`, `unsubscribe`
- **Users and account (8):** `get_user`, `get_user_posts`, `get_user_comments`, `get_user_trophies`, `get_me`, `get_my_karma`, `get_my_prefs`, `update_my_prefs`
- **Writes (20):** `submit_text_post`, `submit_link_post`, `submit_image_post`, `submit_poll`, `edit_post_text`, `delete_post_or_comment`, `reply`, `vote`, `save`, `unsave`, `hide`, `unhide`, `set_flair`, `report`, `crosspost`, `mark_nsfw`, `mark_spoiler`, `lock`, `unlock`, `send_reply_notifications`
- **Inbox (7):** `get_inbox`, `get_unread`, `get_sent`, `send_message`, `mark_read`, `mark_unread`, `block_user`
- **Multireddits (6):** `get_my_multis`, `get_multi`, `create_multi`, `add_to_multi`, `remove_from_multi`, `delete_multi`
- **Moderation (14, needs mod rights):** `get_modqueue`, `get_reports`, `get_spam`, `get_unmoderated`, `approve`, `remove`, `mod_lock`, `distinguish`, `sticky`, `ban_user`, `unban_user`, `mute_user`, `add_moderator`, `get_modlog`

`delete_post_or_comment`, `remove`, `ban_user`, `delete_multi`, and `remove_from_multi` carry the destructive annotation. Read tools are read-only.

`submit_image_post` uploads a local `file_path`, or `data_base64` with `filename`, through Reddit's media lease, then submits the image.

### Resources and templates

- Static: `reddit://reference/listing-params`, `reddit://reference/scopes`, `reddit://me`, `reddit://rate-limits`
- Templates: `reddit://r/{subreddit}`, `reddit://post/{id}`, `reddit://user/{name}`

### Prompts

`summarize_thread`, `research_subreddit`, `draft_post`, `draft_reply`, `find_communities`, `analyze_user`, `moderation_review`, `weekly_digest`
