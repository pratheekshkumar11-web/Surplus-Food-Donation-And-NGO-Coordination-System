import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { extractTokenFromRequest, verifyAccessToken } from "../utils/jwt.js";

/**
 * Factory for authentication middleware so production uses Prisma while tests
 * can inject a test Prisma client double if needed.
 */
export function createAuthenticateMiddleware(db = prisma, { required = true } = {}) {
  return async (req, _res, next) => {
    try {
      const token = extractTokenFromRequest(req);
      if (!token) {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError(
            "Authentication required; please log in",
            401,
            "UNAUTHORIZED"
          )
        );
      }

      const payload = verifyAccessToken(token);
      if (!payload?.sub || !payload?.jti) {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError("Invalid authentication token payload", 401, "INVALID_TOKEN")
        );
      }

      const [revoked, user] = await Promise.all([
        db.revokedToken.findUnique({ where: { jti: payload.jti } }),
        db.user.findUnique({
          where: { id: payload.sub },
          include: {
            donorProfile: true,
            ngoProfile: true,
            volunteerProfile: true,
          },
        }),
      ]);

      if (revoked) {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError(
            "Session has been logged out; please log in again",
            401,
            "TOKEN_REVOKED"
          )
        );
      }

      if (!user) {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError("Account no longer exists", 401, "UNAUTHORIZED")
        );
      }

      if (user.tokenVersion !== (payload.tokenVersion ?? 0)) {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError(
            "Session invalidated; please log in again",
            401,
            "SESSION_INVALIDATED"
          )
        );
      }

      if (!user.isActive || user.accountStatus !== "ACTIVE") {
        if (!required) {
          req.user = null;
          return next();
        }
        return next(
          new AppError(
            `Account is ${user.accountStatus.toLowerCase()}; access denied`,
            403,
            "ACCOUNT_INACTIVE"
          )
        );
      }

      req.user = user;
      req.auth = {
        jti: payload.jti,
        exp: payload.exp,
        token,
      };
      return next();
    } catch (error) {
      if (!required) {
        req.user = null;
        return next();
      }
      return next(error);
    }
  };
}

export const authenticate = createAuthenticateMiddleware(prisma, { required: true });
export const optionalAuthenticate = createAuthenticateMiddleware(prisma, {
  required: false,
});

/**
 * Role-based authorization middleware restricting access to specific roles.
 */
export function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(AppError.unauthorized("Authentication required"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        AppError.forbidden(
          `Access denied: requires role ${allowedRoles.join(" or ")}`
        )
      );
    }

    return next();
  };
}

/**
 * Resource-ownership middleware ensuring users cannot access another user's
 * private data unless they have the ADMIN role.
 */
export function authorizeOwnerOrAdmin(getTargetUserId) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(AppError.unauthorized("Authentication required"));
    }

    const targetUserId = getTargetUserId(req);
    if (req.user.role === "ADMIN" || req.user.id === targetUserId) {
      return next();
    }

    return next(
      AppError.forbidden("You are not authorized to access another user's data")
    );
  };
}
