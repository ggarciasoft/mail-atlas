import { describe, expect, it } from "vitest";
import { extractHtmlImageUrls } from "../src/normalize/html-images.js";

describe("extractHtmlImageUrls", () => {
  it("extracts remote https img src URLs", () => {
    const html = `
      <html><body>
        <img src="https://cdn.example.com/promo-banner.jpg" alt="Sale">
        <img src='http://images.shop.com/deal.png'>
      </body></html>
    `;
    const images = extractHtmlImageUrls(html);
    expect(images).toHaveLength(2);
    expect(images[0].url).toBe("https://cdn.example.com/promo-banner.jpg");
    expect(images[0].mimeType).toBe("image/jpeg");
    expect(images[1].url).toBe("http://images.shop.com/deal.png");
    expect(images[1].data).toBeUndefined();
  });

  it("skips cid, data, and relative src values", () => {
    const html = `
      <img src="cid:banner@mail">
      <img src="data:image/png;base64,abc">
      <img src="/local/path.png">
      <img src="https://cdn.example.com/offer.webp">
    `;
    expect(extractHtmlImageUrls(html)).toHaveLength(1);
    expect(extractHtmlImageUrls(html)[0].url).toContain("offer.webp");
  });

  it("skips tracking pixels and social icons", () => {
    const html = `
      <img src="https://track.example.com/pixel.gif" width="1" height="1">
      <img src="https://cdn.example.com/facebook-icon.png">
      <img src="https://cdn.example.com/summer-sale-banner.png">
    `;
    const urls = extractHtmlImageUrls(html).map((i) => i.url);
    expect(urls).toEqual(["https://cdn.example.com/summer-sale-banner.png"]);
  });

  it("deduplicates repeated URLs", () => {
    const html = `
      <img src="https://cdn.example.com/banner.jpg">
      <img src="https://cdn.example.com/banner.jpg">
    `;
    expect(extractHtmlImageUrls(html)).toHaveLength(1);
  });

  it("returns empty array for null/empty html", () => {
    expect(extractHtmlImageUrls(null)).toEqual([]);
    expect(extractHtmlImageUrls("")).toEqual([]);
  });
});
