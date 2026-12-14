# Hacker News MCP server

This package is the MCP server for Hacker News. It reads through the official Firebase API and Algolia search. Reads need no API key.

It exposes 33 tools (plus `server_status`), 2 static resources, 3 resource templates, and 6 workflow prompts.

## Credentials

Reads need none. Everything below is optional.

- `HN_ENABLE_WRITES` - set to `true` to allow the write tools. Default off.
- `HN_COOKIE` - the `user` cookie of a logged-in HN session (`name&token`, or `user=name&token`).
- `HN_USERNAME` and `HN_PASSWORD` - used to log in when `HN_COOKIE` is not set. The session cookie is kept in memory only.
- `HN_API_BASE_URL` - overrides `https://hacker-news.firebaseio.com/v0`.
- `HN_ALGOLIA_BASE_URL` - overrides `https://hn.algolia.com/api/v1`.
- `HN_WEB_BASE_URL` - overrides `https://news.ycombinator.com` (write tools; used for testing).

Cookie, password, and session values are redacted from every error message.

## Run

```bash
bun run --filter @nestedme/mcp-hackernews start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Tools

### Read (24 tools)

- **Feeds (6):** `get_top_stories`, `get_new_stories`, `get_best_stories`, `get_ask_stories`, `get_show_stories`, `get_job_stories`. Items are hydrated with bounded concurrency. Inputs: `limit`, `offset`, `ids_only`.
- **Items (5):** `get_item`, `get_items`, `get_story_with_comments`, `get_comment_thread`, `get_item_children`. Trees are fetched breadth-first with `max_depth` (default 3) and `max_comments` (default 100). Nodes with skipped replies report `unfetched_children`.
- **Users (3):** `get_user`, `get_user_submissions`, `get_user_comments`.
- **Search, Algolia (8):** `search`, `search_by_date`, `search_stories`, `search_comments`, `search_by_tag`, `search_front_page`, `search_polls`, `search_by_time_range`. Inputs include `query`, `tags`, `author`, `story_id`, `numeric_filters`, `min_points`, `min_comments`, `page`, `hits_per_page`.
- **Live (2):** `get_max_item_id`, `get_updates`.

### Write (9 tools, off by default)

`submit_story`, `post_comment`, `reply_to_item`, `upvote`, `unvote`, `favorite`, `unfavorite`, `flag`, `hide`.

Hacker News has no official write API. These tools log in (or reuse `HN_COOKIE`), load the HN page, read the `fnid`, `hmac`, and `auth` tokens from the HTML, and submit the same form a browser would. They:

- run only when `HN_ENABLE_WRITES=true`; otherwise they return an error and make no web request;
- can break when HN changes its markup;
- are subject to HN rules, rate limits, and karma thresholds (for example flagging);
- should be used only on accounts you own and with HN's guidelines in mind.

## Resources and templates

- Static: `hn://reference/search-syntax`, `hn://reference/feeds`
- Templates: `hn://item/{id}`, `hn://user/{id}`, `hn://story/{id}/thread`

## Prompts

`summarize_discussion`, `find_trending_topics`, `research_topic`, `profile_user`, `compare_viewpoints`, `draft_show_hn`
