/**
 * Hacker News has no official write API. These helpers drive the public web
 * forms with a session cookie and parse `fnid`, `hmac`, and `auth` tokens out
 * of the returned HTML. They can break when HN changes its markup.
 */

export const HN_WEB_DEFAULT_BASE_URL = "https://news.ycombinator.com";
const USER_AGENT = "nestedme-mcp-hackernews/0.1.0";
const WEB_TIMEOUT_MS = 20_000;

type WebResponse = {
  status: number;
  location?: string;
  text: string;
  setCookies: string[];
};

export function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Hidden `<input>` fields of a page, keyed by name. */
export function parseHiddenInputs(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const tag of html.match(/<input\b[^>]*>/gi) ?? []) {
    const attr = (name: string): string | undefined => {
      const match = tag.match(
        new RegExp(
          `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
          "i",
        ),
      );
      const value = match?.[1] ?? match?.[2] ?? match?.[3];
      return value === undefined ? undefined : decodeEntities(value);
    };
    if (attr("type")?.toLowerCase() !== "hidden") {
      continue;
    }
    const name = attr("name");
    if (name) {
      fields[name] = attr("value") ?? "";
    }
  }
  return fields;
}

/** Every href on a page, entity-decoded. */
export function parseLinks(html: string): string[] {
  const links: string[] = [];
  for (const match of html.matchAll(/href\s*=\s*(["'])(.*?)\1/gis)) {
    if (match[2] !== undefined) {
      links.push(decodeEntities(match[2]));
    }
  }
  return links;
}

/** Plain-text excerpt of an HTML page, for error messages. */
export function textExcerpt(html: string, max = 240): string {
  const text = decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

export function normalizeCookie(raw: string): string {
  const value = raw.trim();
  if (value.startsWith("user=")) {
    return value;
  }
  if (!value.includes("=")) {
    return `user=${value}`;
  }
  return value;
}

export type ItemAction =
  | "upvote"
  | "unvote"
  | "flag"
  | "hide"
  | "favorite"
  | "unfavorite";

type ActionMatcher = (path: string, params: URLSearchParams) => boolean;

const ACTION_MATCHERS: Record<ItemAction, ActionMatcher> = {
  upvote: (path, p) => path === "vote" && p.get("how") === "up",
  unvote: (path, p) => path === "vote" && p.get("how") === "un",
  flag: (path, p) => path === "flag" && !p.has("un"),
  hide: (path, p) => path === "hide" && !p.has("un"),
  favorite: (path, p) => path === "fave" && !p.has("un"),
  unfavorite: (path, p) => path === "fave" && p.has("un"),
};

/** Finds the tokenized (`auth=`) link for an item action on an item page. */
export function findActionLink(
  html: string,
  itemId: number,
  action: ItemAction,
): string | undefined {
  const matches = ACTION_MATCHERS[action];
  for (const href of parseLinks(html)) {
    const [pathPart, query = ""] = href.replace(/^\/+/, "").split("?");
    const params = new URLSearchParams(query);
    if (
      params.get("id") === String(itemId) &&
      params.has("auth") &&
      matches(pathPart ?? "", params)
    ) {
      return href;
    }
  }
  return undefined;
}

export class HnWeb {
  private loginKey: string | undefined;
  private loginCookie: string | undefined;

  baseUrl(): string {
    return (
      process.env.HN_WEB_BASE_URL?.trim().replace(/\/+$/, "") ||
      HN_WEB_DEFAULT_BASE_URL
    );
  }

  writesEnabled(): boolean {
    return process.env.HN_ENABLE_WRITES?.trim().toLowerCase() === "true";
  }

  assertWritesEnabled(): void {
    if (!this.writesEnabled()) {
      throw new Error(
        "Hacker News write tools are disabled. Set HN_ENABLE_WRITES=true and provide HN_COOKIE (or HN_USERNAME and HN_PASSWORD) to enable them.",
      );
    }
  }

  /** Secret strings that must never appear in output. */
  secrets(): string[] {
    const out: string[] = [];
    const add = (value: string | undefined) => {
      if (value && value.trim().length > 0) {
        out.push(value);
      }
    };
    const raw = process.env.HN_COOKIE?.trim();
    if (raw) {
      add(raw);
      const normalized = normalizeCookie(raw);
      add(normalized);
      add(normalized.replace(/^user=/, ""));
      add(normalized.replace(/^user=[^&]*&/, ""));
    }
    add(process.env.HN_PASSWORD);
    if (this.loginCookie) {
      add(this.loginCookie);
      add(this.loginCookie.replace(/^user=/, ""));
      add(this.loginCookie.replace(/^user=[^&]*&/, ""));
    }
    return out;
  }

  private async send(
    method: "GET" | "POST",
    path: string,
    options: { cookie?: string; form?: Record<string, string> } = {},
  ): Promise<WebResponse> {
    const url = /^https?:\/\//.test(path)
      ? path
      : `${this.baseUrl()}/${path.replace(/^\/+/, "")}`;
    const headers: Record<string, string> = { "User-Agent": USER_AGENT };
    if (options.cookie) {
      headers.Cookie = options.cookie;
    }
    let body: string | undefined;
    if (options.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(options.form).toString();
    }
    const response = await fetch(url, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(WEB_TIMEOUT_MS),
    });
    const text = await response.text();
    const result: WebResponse = {
      status: response.status,
      text,
      setCookies: response.headers.getSetCookie(),
    };
    const location = response.headers.get("location");
    if (location) {
      result.location = location;
    }
    return result;
  }

  private async login(username: string, password: string): Promise<string> {
    const response = await this.send("POST", "login", {
      form: { acct: username, pw: password, goto: "news" },
    });
    const cookie = response.setCookies
      .map((c) => c.split(";")[0] ?? "")
      .find((c) => c.startsWith("user=") && c.length > "user=".length);
    if (!cookie) {
      throw new Error(
        "Hacker News login failed. Check HN_USERNAME and HN_PASSWORD (HN may also require a captcha after repeated failures; use HN_COOKIE instead).",
      );
    }
    return cookie;
  }

  /** Cookie header for the configured session. */
  async sessionCookie(): Promise<string> {
    const rawCookie = process.env.HN_COOKIE?.trim();
    if (rawCookie) {
      return normalizeCookie(rawCookie);
    }
    const username = process.env.HN_USERNAME?.trim();
    const password = process.env.HN_PASSWORD;
    if (!username || !password) {
      throw new Error(
        "No Hacker News session configured. Set HN_COOKIE, or HN_USERNAME and HN_PASSWORD.",
      );
    }
    const key = `${username}\u0000${password}`;
    if (this.loginKey !== key || !this.loginCookie) {
      this.loginCookie = await this.login(username, password);
      this.loginKey = key;
    }
    return this.loginCookie;
  }

  private async authedPage(path: string): Promise<string> {
    const cookie = await this.sessionCookie();
    const page = await this.send("GET", path, { cookie });
    if (page.status >= 400) {
      throw new Error(`Hacker News returned HTTP ${page.status} for ${path}.`);
    }
    if (/<input[^>]+name=["']acct["']/i.test(page.text)) {
      throw new Error(
        "Hacker News showed a login form: the session is missing or expired. Refresh HN_COOKIE or check HN_USERNAME and HN_PASSWORD.",
      );
    }
    return page.text;
  }

  private async postForm(
    path: string,
    form: Record<string, string>,
    label: string,
  ): Promise<{ status: number; location?: string }> {
    const cookie = await this.sessionCookie();
    const response = await this.send("POST", path, { cookie, form });
    if (response.status >= 300 && response.status < 400) {
      return {
        status: response.status,
        ...(response.location ? { location: response.location } : {}),
      };
    }
    const excerpt = textExcerpt(response.text);
    throw new Error(
      `Hacker News rejected the ${label} (HTTP ${response.status}): ${excerpt || "no message"}`,
    );
  }

  async submit(input: { title: string; url?: string; text?: string }) {
    const page = await this.authedPage("submitlink");
    const hidden = parseHiddenInputs(page);
    if (!hidden.fnid) {
      throw new Error(
        "Could not find the submit form token (fnid) on the HN submit page. HN may have changed its markup or restricted your account.",
      );
    }
    const form: Record<string, string> = {
      ...hidden,
      title: input.title,
      url: input.url ?? "",
      text: input.text ?? "",
    };
    const result = await this.postForm("r", form, "submission");
    return { ok: true, action: "submit_story", ...result };
  }

  async comment(parentId: number, text: string, action: string) {
    const page = await this.authedPage(`reply?id=${parentId}`);
    const hidden = parseHiddenInputs(page);
    if (!hidden.hmac) {
      throw new Error(
        `Could not find the comment form token (hmac) for item ${parentId}. The item may be dead, locked, too old, or not exist.`,
      );
    }
    const result = await this.postForm(
      "comment",
      { ...hidden, parent: String(parentId), text },
      "comment",
    );
    return { ok: true, action, parent: parentId, ...result };
  }

  async itemAction(itemId: number, action: ItemAction) {
    const page = await this.authedPage(`item?id=${itemId}`);
    const link = findActionLink(page, itemId, action);
    if (!link) {
      const hint: Record<ItemAction, string> = {
        upvote:
          findActionLink(page, itemId, "unvote") !== undefined
            ? "already upvoted"
            : "no upvote link (item may be your own, too old, or you lack the privilege)",
        unvote:
          "no unvote link (item not voted by you, or the unvote window expired)",
        flag: "no flag link (flagging needs enough karma, and not your own item)",
        hide: "no hide link",
        favorite: "no favorite link (maybe already a favorite)",
        unfavorite: "no unfavorite link (maybe not a favorite)",
      };
      if (action === "upvote" && hint.upvote === "already upvoted") {
        return { ok: true, action, id: itemId, already: true };
      }
      throw new Error(`Cannot ${action} item ${itemId}: ${hint[action]}.`);
    }
    const cookie = await this.sessionCookie();
    const response = await this.send("GET", link, { cookie });
    if (response.status >= 400) {
      throw new Error(
        `Hacker News rejected ${action} on item ${itemId} (HTTP ${response.status}).`,
      );
    }
    return { ok: true, action, id: itemId, status: response.status };
  }
}
