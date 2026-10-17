
import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    role: "patient" | "staff";
  };
}

const JWT_SECRET = process.env.JWT_SECRET;

export function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : undefined;

  if (!token) {
    res.status(401).json({
      message: "Authentication required. Please log in.",
    });
    return;
  }

  if (!JWT_SECRET) {
    res.status(500).json({
      message: "Authentication is not configured.",
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;

    if (
      typeof decoded.userId !== "string" ||
      (decoded.role !== "patient" && decoded.role !== "staff")
    ) {
      res.status(401).json({
        message: "Invalid authentication token.",
      });
      return;
    }

    req.user = {
      userId: decoded.userId,
      role: decoded.role,
    };

    next();
  } catch {
    res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
  }
}

export function requireStaff(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      message: "Authentication required.",
    });
    return;
  }

  if (req.user.role !== "staff") {
    res.status(403).json({
      message: "Access denied. Staff access is required.",
    });
    return;
  }

  next();
}
