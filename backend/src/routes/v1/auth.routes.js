import { Router } from "express";
import { getMe, login, logout, register } from "../../controllers/auth.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { loginSchema, registerSchema } from "../../validators/auth.validator.js";

const router = Router();

router.post("/register", validateRequest({ body: registerSchema }), register);
router.post("/login", validateRequest({ body: loginSchema }), login);
router.post("/logout", logout);
router.get("/me", authenticate, getMe);

export default router;
