import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { validateEnv } from "../src/config/env.js";
import {
  errorHandler,
  notFoundHandler,
} from "../src/middleware/error.middleware.js";
import { validateRequest } from "../src/middleware/validate.middleware.js";
import { AppError } from "../src/utils/AppError.js";
import { sendError, sendSuccess } from "../src/utils/apiResponse.js";
import { redactSecrets } from "../src/utils/logger.js";
import { z } from "zod";

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(key, value) {
      this.headers[key] = value;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("validateEnv accepts valid configuration and defaults", () => {
  const result = validateEnv({
    NODE_ENV: "development",
    PORT: "5000",
    CLIENT_ORIGIN: "http://localhost:5173",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/surplus_food_db",
  });

  assert.equal(result.port, 5000);
  assert.equal(result.nodeEnv, "development");
  assert.equal(result.isDatabaseConfigured, true);
});

test("validateEnv rejects invalid PORT and non-PostgreSQL DATABASE_URL", () => {
  assert.throws(
    () => validateEnv({ PORT: "not-a-number" }),
    /PORT/
  );

  assert.throws(
    () => validateEnv({ DATABASE_URL: "mysql://user:pass@localhost:3306/db" }),
    /DATABASE_URL/
  );

  assert.throws(
    () => validateEnv({ NODE_ENV: "production", DATABASE_URL: "" }),
    /DATABASE_URL is required in production/
  );
});

test("redactSecrets masks credentials inside PostgreSQL URLs", () => {
  const input =
    "Can't reach database at postgresql://admin:TopSecret123@localhost:5432/ngo";
  const output = redactSecrets(input);

  assert.equal(output.includes("TopSecret123"), false);
  assert.equal(output.includes("postgresql://***:***@localhost:5432/ngo"), true);
});

test("sendSuccess and sendError enforce consistent JSON envelopes", () => {
  const res1 = createMockRes();
  sendSuccess(res1, { statusCode: 201, message: "Created", data: { id: "1" } });
  assert.equal(res1.statusCode, 201);
  assert.deepEqual(res1.body, {
    success: true,
    message: "Created",
    data: { id: "1" },
  });

  const res2 = createMockRes();
  sendError(res2, {
    statusCode: 400,
    message: "Bad input",
    code: "BAD_INPUT",
    requestId: "req-1",
  });
  assert.equal(res2.statusCode, 400);
  assert.deepEqual(res2.body, {
    success: false,
    message: "Bad input",
    error: { code: "BAD_INPUT" },
    requestId: "req-1",
  });
});

test("validateRequest parses valid payloads and rejects invalid fields", () => {
  const middleware = validateRequest({
    body: z.object({
      title: z.string().min(3),
      portions: z.number().int().positive(),
    }),
  });

  const validReq = {
    body: { title: "Rice Trays", portions: 25 },
    query: {},
    params: {},
  };
  let capturedErr = null;
  middleware(validReq, {}, (err) => {
    capturedErr = err || null;
  });
  assert.equal(capturedErr, null);
  assert.deepEqual(validReq.validated.body, {
    title: "Rice Trays",
    portions: 25,
  });

  const invalidReq = {
    body: { title: "Hi", portions: -2 },
    query: {},
    params: {},
  };
  middleware(invalidReq, {}, (err) => {
    capturedErr = err;
  });
  assert.equal(capturedErr instanceof AppError, true);
  assert.equal(capturedErr.statusCode, 400);
  assert.equal(capturedErr.code, "VALIDATION_ERROR");
  assert.equal(capturedErr.details.length, 2);
});

test("errorHandler normalizes 404, AppError, malformed JSON, and Prisma errors", () => {
  const req = {
    method: "GET",
    originalUrl: "/api/v1/unknown",
    requestId: "req-abc",
  };

  let forwarded;
  notFoundHandler(req, {}, (err) => {
    forwarded = err;
  });
  const res404 = createMockRes();
  errorHandler(forwarded, req, res404, () => {});
  assert.equal(res404.statusCode, 404);
  assert.equal(res404.body.error.code, "ROUTE_NOT_FOUND");
  assert.equal(res404.body.requestId, "req-abc");

  const jsonErr = new SyntaxError("Unexpected token");
  jsonErr.type = "entity.parse.failed";
  const resJson = createMockRes();
  errorHandler(jsonErr, req, resJson, () => {});
  assert.equal(resJson.statusCode, 400);
  assert.equal(resJson.body.error.code, "INVALID_JSON");

  const uniqueErr = new Prisma.PrismaClientKnownRequestError("Unique failed", {
    code: "P2002",
    clientVersion: "6.19.3",
  });
  const resConflict = createMockRes();
  errorHandler(uniqueErr, req, resConflict, () => {});
  assert.equal(resConflict.statusCode, 409);
  assert.equal(resConflict.body.error.code, "CONFLICT");

  const initErr = new Prisma.PrismaClientInitializationError(
    "Can't reach database",
    "6.19.3"
  );
  const resDbDown = createMockRes();
  errorHandler(initErr, req, resDbDown, () => {});
  assert.equal(resDbDown.statusCode, 503);
  assert.equal(resDbDown.body.error.code, "SERVICE_UNAVAILABLE");
});
