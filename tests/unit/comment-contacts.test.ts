import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  ReadonlyURLSearchParams: class extends URLSearchParams {},
  redirect: vi.fn(),
  permanentRedirect: vi.fn(),
}));

vi.mock("next/dist/server/web/spec-extension/adapters/request-cookies", () => ({
  ReadonlyRequestCookies: class {},
}));

vi.mock("@/components/auth", () => ({
  getAuthToken: vi.fn(),
}));

vi.mock("axios", () => ({
  default: { get: vi.fn() },
}));

import axios from "axios";
import { getAuthToken } from "@/components/auth";
import {
  fetchCommentContacts,
  mergeCommentContacts,
} from "@/components/streetlives-api-service";
import type { Comment } from "@/components/common";

const LOCATION_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";

const comment = (id: string): Comment => ({
  id,
  content: "text",
  report_count: 0,
  likes_count: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  Replies: [],
  likedByCurrentUser: false,
});

describe("fetchCommentContacts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("makes no request without a signed-in user", async () => {
    vi.mocked(getAuthToken).mockResolvedValue(undefined);

    await expect(fetchCommentContacts(LOCATION_ID)).resolves.toEqual([]);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it("sends the user's ID token to the authenticated endpoint", async () => {
    vi.mocked(getAuthToken).mockResolvedValue("id-token");
    const contacts = [{ id: "c1", contact_info: "someone@example.com" }];
    vi.mocked(axios.get).mockResolvedValue({ data: contacts });

    await expect(fetchCommentContacts(LOCATION_ID)).resolves.toEqual(contacts);
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/comment-contacts$/),
      {
        params: { locationId: LOCATION_ID },
        headers: { Authorization: "id-token" },
      },
    );
  });
});

describe("mergeCommentContacts", () => {
  it("adds each email to the comment with the same id", () => {
    const merged = mergeCommentContacts(
      [comment("c1"), comment("c2")],
      [{ id: "c2", contact_info: "two@example.com" }],
    );

    expect(merged[0]).not.toHaveProperty("contact_info");
    expect(merged[1].contact_info).toBe("two@example.com");
  });

  it("leaves the comments as they are when there are no contacts", () => {
    const comments = [comment("c1")];
    expect(mergeCommentContacts(comments, undefined)).toBe(comments);
    expect(mergeCommentContacts(comments, [])).toBe(comments);
  });
});
