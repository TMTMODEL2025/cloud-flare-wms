/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Vercel Serverless Function entry point for Cloudflare D1 Admin & Workforce API (/api/d1/*).
 * Reuses the exact same Express router as server.ts so AI Studio and Vercel share one backend.
 */

import express from "express";
import { createD1AdminRouter } from "../server/d1AdminRoutes.ts";
import { createD1RmRouter } from "../server/d1RmRoutes.ts";
import { createD1CoilRouter } from "../server/d1CoilRoutes.ts";
import { createD1SlitRouter } from "../server/d1SlitRoutes.ts";

const app = express();
const jsonParser = express.json({ limit: "25mb" });

app.set("trust proxy", true);

// Avoid hanging if Vercel's runtime has already parsed the JSON body stream
app.use((req, res, next) => {
  if (req.body !== undefined && typeof req.body === "object") {
    next();
    return;
  }
  jsonParser(req, res, next);
});

const rmRouter = createD1RmRouter();
const coilRouter = createD1CoilRouter();
const slitRouter = createD1SlitRouter();
const d1Router = createD1AdminRouter();

// Support both preserved (/api/d1/*) and rewritten (/*) paths on Vercel
app.use("/api/d1/rm", rmRouter);
app.use("/rm", rmRouter);
app.use("/api/d1/coil", coilRouter);
app.use("/coil", coilRouter);
app.use("/api/d1/slit", slitRouter);
app.use("/slit", slitRouter);
app.use("/api/d1", d1Router);
app.use("/", d1Router);

// Always return JSON for unmatched API routes instead of HTML
app.use((_req, res) => {
  res.status(404).json({ error: "D1 API endpoint not found.", code: "NOT_FOUND" });
});

export default app;
