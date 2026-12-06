import { Router } from "express";
import { allow } from "../../core/auth.js";
import * as catalog from "./catalog.js";

export const fieldRouter = Router();

fieldRouter.get("/catalog", allow("agent", "manager"), async (req, res) => {
  res.json(await catalog.catalog(req.user!));
});
