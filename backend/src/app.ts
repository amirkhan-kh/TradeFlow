import express, { Router } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { config } from "./core/config.js";
import { requireAuth } from "./core/auth.js";
import { pool } from "./core/db.js";
import { errorHandler, notFound } from "./core/http.js";
import { activityRouter } from "./modules/activity/router.js";
import { agentChatRouter } from "./modules/agent-chat/router.js";
import { agentsRouter } from "./modules/agents/router.js";
import { appVersionRouter } from "./modules/app/router.js";
import { auditsRouter } from "./modules/audits/router.js";
import { authRouter } from "./modules/auth/router.js";
import { catalogsRouter } from "./modules/catalogs/router.js";
import { clientsRouter } from "./modules/clients/router.js";
import { dashboardRouter } from "./modules/dashboard/router.js";
import { deliveriesRouter } from "./modules/deliveries/router.js";
import { expensesRouter } from "./modules/expenses/router.js";
import { insightsRouter } from "./modules/insights/router.js";
import { integrationsPublicRouter } from "./modules/integrations/public.js";
import { integrationsRouter } from "./modules/integrations/router.js";
import { leadsPublicRouter, leadsRouter } from "./modules/leads/router.js";
import { ordersRouter } from "./modules/orders/router.js";
import { paymentsRouter } from "./modules/payments/router.js";
import { priceListsRouter } from "./modules/price-lists/router.js";
import { photoReportsRouter } from "./modules/photo-reports/router.js";
import { productsRouter } from "./modules/products/router.js";
import { reportsRouter } from "./modules/reports/router.js";
import { settingsRouter } from "./modules/settings/router.js";
import { suppliersRouter } from "./modules/suppliers/router.js";
import { teamRouter } from "./modules/team/router.js";
import { stockRouter } from "./modules/stock/router.js";
import { territoriesRouter } from "./modules/territories/router.js";
import { tripsRouter } from "./modules/trips/router.js";
import { usersRouter } from "./modules/users/router.js";
import { visitsRouter } from "./modules/visits/router.js";
import { warehouseDocsRouter } from "./modules/warehouse-docs/router.js";
import { warehousesRouter } from "./modules/warehouses/router.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  // 4mb: photo-report base64 MVP (see modules/photo-reports/storage.ts)
  app.use(express.json({ limit: "4mb" }));
  app.use(cookieParser());

  app.get("/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  });

  const api = Router();
  api.use("/auth", authRouter);
  api.use("/public/leads", leadsPublicRouter);
  api.use("/public/app-version", appVersionRouter);
  api.use("/public/integrations", integrationsPublicRouter);

  const secured = Router();
  secured.use(requireAuth);
  secured.use("/dashboard", dashboardRouter);
  secured.use("/insights", insightsRouter);
  secured.use("/users", usersRouter);
  secured.use("/warehouses", warehousesRouter);
  secured.use("/suppliers", suppliersRouter);
  secured.use("/warehouse-docs", warehouseDocsRouter);
  secured.use("/territories", territoriesRouter);
  secured.use("/catalogs", catalogsRouter);
  secured.use("/settings", settingsRouter);
  secured.use("/products", productsRouter);
  secured.use("/price-lists", priceListsRouter);
  secured.use("/stock", stockRouter);
  secured.use("/clients", clientsRouter);
  secured.use("/visits", visitsRouter);
  secured.use("/photo-reports", photoReportsRouter);
  secured.use("/orders", ordersRouter);
  secured.use("/deliveries", deliveriesRouter);
  secured.use("/trips", tripsRouter);
  secured.use("/payments", paymentsRouter);
  secured.use("/expenses", expensesRouter);
  secured.use("/reports", reportsRouter);
  secured.use("/audits", auditsRouter);
  secured.use("/team", teamRouter);
  secured.use("/agents", agentChatRouter);
  secured.use("/agents", agentsRouter);
  secured.use("/leads", leadsRouter);
  secured.use("/integrations", integrationsRouter);
  secured.use("/activity", activityRouter);
  api.use(secured);

  app.use("/api/v1", api);
  app.use((_req, _res, next) => next(notFound()));
  app.use(errorHandler);
  return app;
}
