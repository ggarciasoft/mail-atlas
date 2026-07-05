#!/usr/bin/env node
import { config as loadEnv } from "dotenv";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";
import { MailMcpError } from "./util/errors.js";
import { logger } from "./util/logger.js";

/**
 * Entry point. This is the ONLY place the transport is chosen. Today it is stdio;
 * a future Streamable HTTP entrypoint can reuse buildServer() unchanged.
 */
async function main(): Promise<void> {
  loadEnv();

  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof MailMcpError) {
      logger.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const server = buildServer(config);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info("mail-mcp-server connected over stdio");
}

main().catch((err) => {
  logger.error("fatal", { message: (err as Error).message, stack: (err as Error).stack });
  process.exit(1);
});
