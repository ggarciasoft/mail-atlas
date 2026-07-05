import { describe, expect, it } from "vitest";
import {
  makePostFilter,
  toGmailQuery,
  toGraphFilter,
  toImapSearch,
} from "../src/normalize/query.js";
import type { SearchParams } from "../src/types.js";

const base: SearchParams = { maxResults: 50 };

describe("toImapSearch", () => {
  it("maps newerThanDays to a since date in the past", () => {
    const search = toImapSearch({ ...base, newerThanDays: 30 });
    expect(search.since).toBeInstanceOf(Date);
    expect(search.since!.getTime()).toBeLessThan(Date.now());
  });

  it("maps a single sender to a FROM header", () => {
    const search = toImapSearch({ ...base, from: ["deals@shop.com"] });
    expect(search.header).toEqual({ from: "deals@shop.com" });
  });

  it("does not set FROM header for multiple senders (post-filtered instead)", () => {
    const search = toImapSearch({ ...base, from: ["a@x.com", "b@y.com"] });
    expect(search.header).toBeUndefined();
  });

  it("maps isUnread to seen=false", () => {
    expect(toImapSearch({ ...base, isUnread: true }).seen).toBe(false);
    expect(toImapSearch({ ...base, isUnread: false }).seen).toBe(true);
  });

  it("passes subject through", () => {
    expect(toImapSearch({ ...base, subject: "sale" }).subject).toBe("sale");
  });
});

describe("makePostFilter", () => {
  it("keeps senders matching one of multiple from values", () => {
    const f = makePostFilter({ ...base, from: ["shop.com", "deals.io"] });
    expect(f("news@shop.com")).toBe(true);
    expect(f("hello@deals.io")).toBe(true);
    expect(f("someone@other.com")).toBe(false);
  });

  it("drops excluded senders", () => {
    const f = makePostFilter({ ...base, notFrom: ["spam.com"] });
    expect(f("promo@spam.com")).toBe(false);
    expect(f("good@shop.com")).toBe(true);
  });

  it("is case-insensitive", () => {
    const f = makePostFilter({ ...base, notFrom: ["Spam.COM"] });
    expect(f("x@spam.com")).toBe(false);
  });
});

describe("toGmailQuery", () => {
  it("builds a single-sender query with operators", () => {
    const q = toGmailQuery({
      ...base,
      from: ["deals@shop.com"],
      subject: "sale",
      newerThanDays: 30,
      hasAttachment: true,
    });
    expect(q).toContain("from:deals@shop.com");
    expect(q).toContain("subject:sale");
    expect(q).toContain("newer_than:30d");
    expect(q).toContain("has:attachment");
  });

  it("ORs multiple senders and negates excluded ones", () => {
    const q = toGmailQuery({ ...base, from: ["a@x.com", "b@y.com"], notFrom: ["spam.com"] });
    expect(q).toContain("from:(a@x.com OR b@y.com)");
    expect(q).toContain("-from:spam.com");
  });

  it("maps read state and dates", () => {
    expect(toGmailQuery({ ...base, isUnread: true })).toContain("is:unread");
    expect(toGmailQuery({ ...base, before: "2024-11-15" })).toContain("before:2024/11/15");
    expect(toGmailQuery({ ...base, after: "2024-01-05" })).toContain("after:2024/01/05");
  });

  it("returns an empty string when nothing is set", () => {
    expect(toGmailQuery(base)).toBe("");
  });
});

describe("toGraphFilter", () => {
  it("builds a receivedDateTime lower bound from newerThanDays", () => {
    const f = toGraphFilter({ ...base, newerThanDays: 7 });
    expect(f).toMatch(/receivedDateTime ge \d{4}-\d{2}-\d{2}T/);
  });

  it("maps read state, attachments, and a single sender", () => {
    const f = toGraphFilter({
      ...base,
      isUnread: true,
      hasAttachment: true,
      from: ["a@x.com"],
    });
    expect(f).toContain("isRead eq false");
    expect(f).toContain("hasAttachments eq true");
    expect(f).toContain("from/emailAddress/address eq 'a@x.com'");
    expect(f).toContain(" and ");
  });

  it("omits multi-sender filters (handled client-side)", () => {
    const f = toGraphFilter({ ...base, from: ["a@x.com", "b@y.com"] });
    expect(f).not.toContain("from/emailAddress");
  });

  it("returns an empty string when nothing is filterable", () => {
    expect(toGraphFilter(base)).toBe("");
  });
});
