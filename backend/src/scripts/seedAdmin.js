import { z } from "zod";
import { disconnectDatabase, prisma } from "../config/database.js";
import env from "../config/env.js";
import { logger } from "../utils/logger.js";
import { hashPassword } from "../utils/password.js";

const seedSchema = z.object({
  name: z.string().trim().min(2, "ADMIN_SEED_NAME must be at least 2 characters"),
  email: z.string().trim().toLowerCase().email("ADMIN_SEED_EMAIL must be a valid email"),
  password: z
    .string()
    .min(12, "ADMIN_SEED_PASSWORD must be at least 12 characters for admin security"),
});

async function seedInitialAdmin() {
  if (!env.isDatabaseConfigured) {
    logger.error("DATABASE_URL is not configured in backend/.env");
    process.exit(1);
  }

  const parsed = seedSchema.safeParse({
    name: env.adminSeedName || "Platform Administrator",
    email: env.adminSeedEmail,
    password: env.adminSeedPassword,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`
    );
    logger.error(
      `Invalid admin seed configuration:\n- ${issues.join("\n- ")}`
    );
    process.exit(1);
  }

  const { name, email, password } = parsed.data;

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true },
    });

    if (existing) {
      if (existing.role !== "ADMIN") {
        logger.error(
          `A non-admin account already exists for ${email} (role: ${existing.role}). Aborting.`
        );
        process.exit(1);
      }

      logger.info(`Administrator account already exists for ${email}; no changes made.`);
      return;
    }

    const passwordHash = await hashPassword(password);

    const admin = await prisma.user.create({
      data: {
        fullName: name,
        email,
        passwordHash,
        role: "ADMIN",
        accountStatus: "ACTIVE",
        isActive: true,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        accountStatus: true,
      },
    });

    logger.info("Initial administrator created successfully", {
      id: admin.id,
      email: admin.email,
      role: admin.role,
    });
  } finally {
    await disconnectDatabase();
  }
}

seedInitialAdmin().catch((error) => {
  logger.error("Failed to seed initial administrator", {
    message: error.message,
  });
  process.exit(1);
});
