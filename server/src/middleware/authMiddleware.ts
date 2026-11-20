
import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";

export interface AuthenticatedUser {
  userId: string;
  role: "patient" | "staff";
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

// Reusable JWT verification for HTTP and Socket.IO
export function verifyAuthToken(
  token: string
): AuthenticatedUser | null {
  const JWT_SECRET = process.env.JWT_SECRET;

  if (!JWT_SECRET) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (
      typeof decoded === "string" ||
      typeof decoded.userId !== "string" ||
      (decoded.role !== "patient" && decoded.role !== "staff")
    ) {
      return null;
    }

    return {
      userId: decoded.userId,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

// Middleware: authenticate logged-in users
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

  if (!process.env.JWT_SECRET) {
    res.status(500).json({
      message: "Authentication is not configured.",
    });
    return;
  }

  const user = verifyAuthToken(token);

  if (!user) {
    res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
    return;
  }

  req.user = user;
  next();
}

// Middleware: restrict access to staff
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
