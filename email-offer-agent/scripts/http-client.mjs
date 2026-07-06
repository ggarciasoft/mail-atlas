import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { URL } from "node:url";

function buildTlsOptions() {
  const ca = [...tls.getCACertificates("default"), ...tls.getCACertificates("system")];
  const caFile = process.env.MAIL_MCP_TLS_CA_FILE;
  if (caFile) {
    ca.push(readFileSync(caFile, "utf8"));
  }
  const insecure = process.env.MAIL_MCP_TLS_INSECURE === "1";
  return {
    ca,
    rejectUnauthorized: !insecure,
    minVersion: "TLSv1.2",
  };
}

const httpsAgent = new https.Agent(buildTlsOptions());

export function fetchErrorReason(err) {
  const cause = err?.cause;
  if (cause?.message) return `${err.message}: ${cause.message}`;
  if (cause?.code) return `${err.message} (${cause.code})`;
  return err?.message ?? String(err);
}

/**
 * Download a URL to a buffer with redirect support. Uses OS CA certs (same idea as
 * mail-mcp-server NODE_OPTIONS=--use-system-ca) so HTTPS CDN hosts work on Windows.
 */
export function fetchBuffer(url, { timeoutMs = 15_000, maxBytes = 5 * 1024 * 1024, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      reject(new Error(`Invalid URL: ${url}`));
      return;
    }

    const lib = parsed.protocol === "http:" ? http : https;
    const req = lib.get(
      url,
      {
        agent: parsed.protocol === "https:" ? httpsAgent : undefined,
        headers: {
          "User-Agent": "mail-atlas-image-fetch/1.0",
          Accept: "image/*,*/*;q=0.8",
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const { statusCode = 0, headers: resHeaders } = res;
        if (statusCode >= 300 && statusCode < 400 && resHeaders.location) {
          res.resume();
          const next = new URL(resHeaders.location, url).href;
          fetchBuffer(next, { timeoutMs, maxBytes, headers }).then(resolve, reject);
          return;
        }
        if (statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${statusCode}`));
          return;
        }

        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy(new Error(`Image too large (${total} bytes, max ${maxBytes})`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            buffer: Buffer.concat(chunks),
            contentType: (resHeaders["content-type"] ?? "").split(";")[0].trim(),
          });
        });
      },
    );

    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    req.on("error", reject);
  });
}
