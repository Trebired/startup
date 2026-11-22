import http from "node:http";
import type { Duplex } from "node:stream";

import { STARTUP_LOG_GROUP } from "#constants";
import { renderLines } from "#templates";
import type { NormalizedConfig } from "#config-types";
import type { NormalizedStartupLogger, StartupTemplateData } from "#types";

type StartupActiveResponse = {
  body: string;
  key: string;
  retryAfter: number;
  status: number;
};

type BootResponderInput = {
  host?: string;
  logger: NormalizedStartupLogger;
  port: number;
};

const GUARDED = Symbol.for ("trebired.startup.guarded");
const activeResponses = new Map<string, StartupActiveResponse>();
const bootResponders = new Map<number, http.Server>();

function updateResponses(
  config: NormalizedConfig,
  event: string,
  data: StartupTemplateData,
  logger: NormalizedStartupLogger,
): void {
  for (const [key, response] of Object.entries(config.responses || {})) {
    if (!response.until.includes(event) || !activeResponses.delete(key)) continue;
    logger.info(`${STARTUP_LOG_GROUP}.responses`, "response ended", { event, response: key });
  }
  for (const [key, response] of Object.entries(config.responses || {})) {
    if (!response.enabled || response.on !== event) continue;
    const lines = renderLines(response.text, data);
    if (!lines.length) continue;
    activeResponses.delete(key);
    activeResponses.set(key, { body: `${lines.join("\n")}\n`, key, retryAfter: response.retryAfter, status: response.status });
    logger.info(`${STARTUP_LOG_GROUP}.responses`, "response started", { event, response: key, status: response.status });
  }
}

function activeStartupResponse(): StartupActiveResponse | null {
  const responses = Array.from(activeResponses.values());
  return responses[responses.length - 1] || null;
}

function resetStartupResponsesForTests(): void {
  activeResponses.clear();
}

function answerRequest(req: http.IncomingMessage, res: http.ServerResponse, response: StartupActiveResponse | null): void {
  const body = response ? response.body : "";
  res.writeHead(response ? response.status : 503, {
      "cache-control": "no-store",
      "connection": "close",
      "content-length": String(Buffer.byteLength(body)),
      "content-type": "text/plain; charset=utf-8",
      "retry-after": String(response ? response.retryAfter : 1),
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

function answerUpgrade(socket: Duplex, response: StartupActiveResponse | null): void {
  const status = response ? response.status : 503;
  const retryAfter = response ? response.retryAfter : 1;
  const reason = http.STATUS_CODES[status] || "Service Unavailable";
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nRetry-After: ${retryAfter}\r\nConnection: close\r\n\r\n`);
}

function guardStartupServer(server: any): void {
  if (!server || typeof server.emit !== "function" || server[GUARDED]) return;
  const emit = server.emit.bind(server);
  server[GUARDED] = true;
  server.emit = function guardedEmit(event: string, ...args: any[]) {
    const response = event === "request" || event === "upgrade" ? activeStartupResponse() : null;
    if (!response) return emit(event, ...args);
    if (event === "request") answerRequest(args[0], args[1], response);
    else answerUpgrade(args[1], response);
    return true;
  };
}

async function openBootResponder(input: BootResponderInput): Promise<number|null> {
  if (bootResponders.has(input.port) || !activeStartupResponse()) return null;
  const server = http.createServer((req, res) => answerRequest(req, res, activeStartupResponse()));
  server.on("upgrade", (_req, socket) => answerUpgrade(socket, activeStartupResponse()));
  try {
    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen({ host: input.host, port: input.port }, () => {
            server.off("error", reject);
            resolve();
        });
    });
  } catch (error) {
    input.logger.warn(`${STARTUP_LOG_GROUP}.responses`, "boot responder could not listen", {
        error: error instanceof Error ? error.message : String(error),
        port: input.port,
    });
    return null;
  }
  bootResponders.set(input.port, server);
  input.logger.info(`${STARTUP_LOG_GROUP}.responses`, "boot responder listening", { port: input.port });
  return input.port;
}

async function releaseBootResponder(port?: number | null): Promise<void> {
  const ports = port == null ? Array.from(bootResponders.keys()) : [Number(port)];
  for (const key of ports) {
    const server = bootResponders.get(key);
    if (!server) continue;
    bootResponders.delete(key);
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
    });
  }
}

export {
  activeStartupResponse,
  guardStartupServer,
  openBootResponder,
  releaseBootResponder,
  resetStartupResponsesForTests,
  updateResponses,
};
export type { StartupActiveResponse };
