// SPDX-License-Identifier: HAU
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import "./types.js";
import { rejectNullBytes } from "./middleware/validate.js";
import { authRouter } from "./routes/auth.routes.js";
import { reportsRouter } from "./routes/reports.routes.js";
import { dispatchRouter } from "./routes/dispatch.routes.js";
import { usersRouter } from "./routes/users.routes.js";
import { notificationsRouter } from "./routes/notifications.routes.js";

const app = express();
// Kapag may proxy sa harap (TRUST_PROXY=1 sa deployment), IP ng totoong client yung req.ip, hindi
// yung sa proxy. Kung hindi, iisang rate limit bucket lang ang lahat ng user sa login/register.
// Naka-off by default (0), kaya walang nagbabago sa local dev.
if (config.trustProxy > 0) app.set("trust proxy", config.trustProxy);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins.length ? config.corsOrigins : true }));
app.use(express.json({ limit: "1mb" }));
// 400 agad kapag may "\0" sa body o query (500 dati kasi ayaw yun ng Postgres sa text).
app.use(rejectNullBytes);

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "citysweep-api" }));
app.use("/api/auth", authRouter);
app.use("/api/reports", reportsRouter);
app.use("/api", dispatchRouter);
app.use("/api/admin", usersRouter);
app.use("/api/notifications", notificationsRouter);

// Central error handler (Express 5 forwards async errors here)
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Client errors (e.g. malformed JSON from body-parser) carry a 4xx status; pass them through
  const status = (err as { status?: unknown }).status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return res.status(status).json({ error: "Bad request" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(config.port, () => console.log(`CitySweep API on http://localhost:${config.port}`));
