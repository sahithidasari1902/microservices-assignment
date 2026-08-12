const express = require("express");
const { body, param, validationResult } = require("express-validator");
const controller = require("../controllers/userController");

const router = express.Router();

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: "Validation failed", details: errors.array() });
  }
  next();
}

router.post(
  "/register",
  [
    body("name").trim().isLength({ min: 2, max: 100 }).withMessage("name must be 2-100 chars"),
    body("email").isEmail().normalizeEmail().withMessage("valid email required"),
    body("password").isLength({ min: 8 }).withMessage("password must be at least 8 characters"),
  ],
  handleValidation,
  controller.register
);

router.post(
  "/login",
  [
    body("email").isEmail().normalizeEmail().withMessage("valid email required"),
    body("password").notEmpty().withMessage("password required"),
  ],
  handleValidation,
  controller.login
);

router.get("/:id", [param("id").isUUID()], handleValidation, controller.getUser);

router.patch(
  "/:id",
  [param("id").isUUID(), body("name").optional().trim().isLength({ min: 2, max: 100 })],
  handleValidation,
  controller.updateUser
);

router.delete("/:id", [param("id").isUUID()], handleValidation, controller.deleteUser);

module.exports = router;
