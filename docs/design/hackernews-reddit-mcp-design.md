# Hacker News and Reddit MCP servers: design (draft for review)

## Goal

Add two packages: `servers/hackernews` (`@nestedme/mcp-hackernews`, `mcp-hackernews`) and `servers/reddit` (`@nestedme/mcp-reddit`, `mcp-reddit`). Follow the X and LinkedIn layout: tools, resources, prompts, `nested.mcp.json`, README, tests, setup docs.

## Prior art used

- cyanheads/hn-mcp-server, wei/hn-mcp-server: Firebase for feeds and items, Algolia for search. No keys.
- jordanburke/reddit-mcp-server: OAuth optional, higher rate limit with a client id and secret, write tools.
- GridfireAI/reddit-mcp (PRAW): read-only subreddit, search, user, comment tools.

## Core change (needed for HN)

`definitionErrors` requires one `requiredEnv` name. HN reads need none. Allow an empty `requiredEnv`. `credentialError` already returns nothing for an empty list. Add a test.

## Hacker News (no key needed)

APIs: Firebase `hacker-news.firebaseio.com/v0` and Algolia `hn.algolia.com/api/v1`.

Read tools (about 22):

- Feeds: `get_top_stories`, `get_new_stories`, `get_best_stories`, `get_ask_stories`, `get_show_stories`, `get_job_stories` (hydrated items, `limit`, `offset`).
- Items: `get_item`, `get_items`, `get_story_with_comments` (tree, depth and count limits), `get_comment_thread`, `get_item_children`.
- Users: `get_user`, `get_user_submissions`, `get_user_comments`.
- Search (Algolia): `search`, `search_by_date`, `search_stories`, `search_comments`, `search_by_tag`, `search_front_page`, `search_polls`, `search_by_time_range`.
- Live: `get_max_item_id`, `get_updates`.

Write tools: HN has no official write API. Optional, off by default, via the web form with a session cookie (`HN_COOKIE`; or `HN_USERNAME` and `HN_PASSWORD`): `submit_story`, `post_comment`, `reply_to_item`, `upvote`, `unvote`, `favorite`, `unfavorite`, `flag`, `hide`. They run only when `HN_ENABLE_WRITES=true`. They parse HTML and can break; the README says so.

Resources: `hn://reference/search-syntax`, `hn://reference/feeds`, templates `hn://item/{id}`, `hn://user/{id}`, `hn://story/{id}/thread`. Prompts: `summarize_discussion`, `find_trending_topics`, `research_topic`, `profile_user`, `compare_viewpoints`, `draft_show_hn`.

## Reddit

Auth: OAuth 2.0 against `oauth.reddit.com`. Three modes, picked from env:

1. `REDDIT_ACCESS_TOKEN` (user token, full scopes you granted).
2. `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` + `REDDIT_USERNAME` + `REDDIT_PASSWORD` (script app, token fetched and refreshed by the server).
3. `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` only (app-only, read-only public data).
   A `REDDIT_USER_AGENT` is sent (default `nestedme-mcp-reddit/0.1.0`). Reddit rate limit headers (`x-ratelimit-*`) go into the rate-limit snapshot.

Tool groups (about 70):

- Listings: `get_subreddit_posts` (hot/new/top/rising/controversial), `get_front_page`, `get_popular`, `get_all`.
- Posts and comments: `get_post`, `get_comment_tree` (with `more` children expansion), `get_post_by_url`, `get_duplicates`.
- Search: `search_posts`, `search_subreddits`, `search_users`, `search_in_subreddit`.
- Subreddits: `get_subreddit`, `get_subreddit_rules`, `get_subreddit_moderators`, `get_subreddit_flairs`, `get_subreddit_wiki_pages`, `get_wiki_page`, `get_new_subreddits`, `get_popular_subreddits`, `subscribe`, `unsubscribe`, `get_my_subreddits`.
- Users: `get_user`, `get_user_posts`, `get_user_comments`, `get_user_trophies`, `get_me`, `get_my_karma`, `get_my_prefs`, `update_my_prefs`.
- Write: `submit_text_post`, `submit_link_post`, `submit_image_post`(upload), `submit_poll`, `edit_post_text`, `delete_post_or_comment`, `reply`, `vote`, `save`, `unsave`, `hide`, `unhide`, `set_flair`, `report`, `crosspost`, `mark_nsfw`, `mark_spoiler`, `lock`, `unlock`, `send_reply_notifications`.
- Inbox/messages: `get_inbox`, `get_unread`, `get_sent`, `send_message`, `mark_read`, `mark_unread`, `block_user`.
- Multireddits: `get_my_multis`, `get_multi`, `create_multi`, `add_to_multi`, `remove_from_multi`, `delete_multi`.
- Moderation (needs mod rights): `get_modqueue`, `get_reports`, `get_spam`, `get_unmoderated`, `approve`, `remove`, `mod_lock`, `distinguish`, `sticky`, `ban_user`, `unban_user`, `mute_user`, `add_moderator`, `get_modlog`.

Destructive and write tools carry the right MCP annotations. Resources: `reddit://reference/listing-params`, `reddit://reference/scopes`, templates `reddit://r/{subreddit}`, `reddit://post/{id}`, `reddit://user/{name}`. Prompts: `summarize_thread`, `research_subreddit`, `draft_post`, `draft_reply`, `find_communities`, `analyze_user`, `moderation_review`, `weekly_digest`.

## Tests and docs

Local `Bun.serve` fakes for both APIs (same pattern as `x-server.test.ts`), tool-list checks, stdio E2E rows, definition tests. Update root README, `docs/setup-and-usage.md` (Reddit app creation steps), `nested.mcp.json` per server.

## Open decisions

1. HN write tools via web form: include (opt-in) or skip?
2. Reddit moderation tools: include or skip?
3. Reddit auth modes: all three, or token + script app only?
