import { Router, Response } from "express";
import User from "../models/User";
import {
  authenticateToken,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

// Only patients can access these profile endpoints.
const requirePatient = (
  req: AuthenticatedRequest,
  res: Response,
  next: () => void
) => {
  if (req.user?.role !== "patient") {
    return res.status(403).json({
      message: "Access denied. Patient account required.",
    });
  }

  next();
};

// GET /api/users/me
// Retrieve the logged-in patient's profile.
router.get(
  "/me",
  authenticateToken,
  requirePatient,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await User.findById(req.user?.userId).select(
        "-password -__v"
      );

      if (!user) {
        return res.status(404).json({
          message: "User profile not found.",
        });
      }

      return res.status(200).json({
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phoneNumber: user.phoneNumber || "",
        dateOfBirth: user.dateOfBirth || "",
        gender: user.gender || "",
        address: user.address || "",
        createdAt: user.createdAt,
      });
    } catch (error) {
      console.error("Get patient profile error:", error);

      return res.status(500).json({
        message: "Unable to retrieve patient profile.",
      });
    }
  }
);

// PUT /api/users/me
// Update the logged-in patient's editable profile fields.
router.put(
  "/me",
  authenticateToken,
  requirePatient,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        fullName,
        phoneNumber,
        dateOfBirth,
        gender,
        address,
      } = req.body;

      if (
        typeof fullName !== "string" ||
        !fullName.trim()
      ) {
        return res.status(400).json({
          message: "Full name is required.",
        });
      }

      if (fullName.trim().length > 100) {
        return res.status(400).json({
          message: "Full name must not exceed 100 characters.",
        });
      }

      if (
        phoneNumber !== undefined &&
        typeof phoneNumber !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid phone number.",
        });
      }

      if (
        phoneNumber &&
        phoneNumber.trim().length > 20
      ) {
        return res.status(400).json({
          message: "Phone number must not exceed 20 characters.",
        });
      }

      if (
        dateOfBirth !== undefined &&
        typeof dateOfBirth !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid date of birth.",
        });
      }

      if (
        dateOfBirth &&
        !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
      ) {
        return res.status(400).json({
          message: "Date of birth must use YYYY-MM-DD format.",
        });
      }

      if (
        gender !== undefined &&
        !["Male", "Female", "Other", ""].includes(gender)
      ) {
        return res.status(400).json({
          message: "Invalid gender selection.",
        });
      }

      if (
        address !== undefined &&
        typeof address !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid address.",
        });
      }

      if (address && address.length > 500) {
        return res.status(400).json({
          message: "Address must not exceed 500 characters.",
        });
      }

      const updateData = {
        fullName: fullName.trim(),
        ...(phoneNumber !== undefined && {
          phoneNumber: phoneNumber.trim(),
        }),
        ...(dateOfBirth !== undefined && {
          dateOfBirth,
        }),
        ...(gender !== undefined && {
          gender,
        }),
        ...(address !== undefined && {
          address: address.trim(),
        }),
      };

      const updatedUser = await User.findOneAndUpdate(
        {
          _id: req.user?.userId,
          role: "patient",
        },
        {
          $set: updateData,
        },
        {
  returnDocument: "after",
  runValidators: true,
}
      ).select("-password -__v");

      if (!updatedUser) {
        return res.status(404).json({
          message: "Patient profile not found.",
        });
      }

      return res.status(200).json({
        message: "Profile updated successfully.",
        user: {
          id: updatedUser._id,
          fullName: updatedUser.fullName,
          email: updatedUser.email,
          role: updatedUser.role,
          phoneNumber: updatedUser.phoneNumber || "",
          dateOfBirth: updatedUser.dateOfBirth || "",
          gender: updatedUser.gender || "",
          address: updatedUser.address || "",
          createdAt: updatedUser.createdAt,
        },
      });
    } catch (error) {
      console.error("Update patient profile error:", error);

      return res.status(500).json({
        message: "Unable to update patient profile.",
      });
    }
  }
);

export default router;