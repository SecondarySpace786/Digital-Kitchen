import { z } from "zod";
import { PERMISSION_DEFINITIONS } from "@/lib/rbac";

const optionalImageUrl = (msg: string) =>
  z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("/") || /^https?:\/\/.+/.test(val),
      msg
    )
    .optional()
    .or(z.literal(""));

const guestGuideImageSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .refine(
      (val) => val.startsWith("/") || /^https?:\/\/.+/.test(val),
      "Enter a valid image URL or uploaded path."
    ),
  publicId: z.string().trim().nullable().optional(),
  caption: z.string().trim().max(160).optional(),
});

export const updateSettingsSchema = z.object({
  name: z.string().trim().min(2, "Restaurant name is required.").max(100),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  logoUrl: optionalImageUrl("Enter a valid logo URL or upload an image."),
  coverImageUrl: optionalImageUrl("Enter a valid cover image URL or upload an image."),
  guestGuideImages: z.array(guestGuideImageSchema).optional(),
  currency: z.enum(["USD", "PKR", "EUR", "GBP", "AED", "SAR"]),
  timezone: z.string().trim().min(2).max(60),
  openingTime: z.string().trim().max(20).optional().or(z.literal("")),
  closingTime: z.string().trim().max(20).optional().or(z.literal("")),
  openingDays: z.string().trim().max(80).optional().or(z.literal("")),
  wifiSsid: z.string().trim().max(64).optional().or(z.literal("")),
  wifiPassword: z.string().trim().max(64).optional().or(z.literal("")),
  taxRate: z.coerce.number().min(0).max(50),
  serviceChargeRate: z.coerce.number().min(0).max(50),
});

export const kitchenStationSchema = z.object({
  name: z.string().trim().min(2, "Station name is required.").max(60),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,16}$/, "Code must be 2–16 uppercase letters/digits."),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex color like #f97316."),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const menuCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required.").max(60),
  description: z.string().trim().max(240).optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const menuItemVariantSchema = z.object({
  name: z.string().trim().min(1, "Variant name is required.").max(40),
  priceDelta: z.coerce.number().min(-1000).max(100000).default(0),
  isDefault: z.boolean().default(false),
});

export const menuItemModifierSchema = z.object({
  groupName: z.string().trim().min(1, "Group name is required.").max(40),
  name: z.string().trim().min(1, "Modifier name is required.").max(50),
  priceDelta: z.coerce.number().min(0).max(100000).default(0),
  isRequired: z.boolean().default(false),
  maxSelect: z.coerce.number().int().min(1).max(20).default(1),
});

export const menuItemSchema = z.object({
  categoryId: z.string().trim().min(1, "Category is required."),
  kitchenStationId: z.string().trim().optional().or(z.literal("")),
  name: z.string().trim().min(2, "Dish name is required.").max(80),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  basePrice: z.coerce.number().positive("Price must be greater than 0.").max(1000000),
  imageUrl: optionalImageUrl("Enter a valid image URL or upload an image."),
  allergens: z.array(z.string().trim().min(1).max(30)).default([]),
  spiceLevel: z.enum(["NONE", "MILD", "MEDIUM", "HOT", "EXTRA_HOT"]).default("NONE"),
  prepTimeMinutes: z.coerce.number().int().min(1).max(240).default(15),
  isVegetarian: z.boolean().default(false),
  isVegan: z.boolean().default(false),
  isGlutenFree: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  variants: z.array(menuItemVariantSchema).default([]),
  modifiers: z.array(menuItemModifierSchema).default([]),
});

export const comboDealSchema = z.object({
  name: z.string().trim().min(2, "Combo name is required.").max(80),
  description: z.string().trim().max(400).optional().or(z.literal("")),
  imageUrl: optionalImageUrl("Enter a valid image URL or upload an image."),
  comboPrice: z.coerce.number().positive("Combo price must be greater than 0.").max(1000000),
  badgeText: z.string().trim().max(30).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
  items: z
    .array(
      z.object({
        menuItemId: z.string().trim().min(1),
        quantity: z.coerce.number().int().min(1).max(20).default(1),
      })
    )
    .min(1, "Select at least one dish for this combo."),
});

export const tableSchema = z.object({
  number: z.string().trim().min(1, "Table number is required.").max(20),
  name: z.string().trim().max(50).optional().or(z.literal("")),
  capacity: z.coerce.number().int().min(1).max(40).default(4),
  zone: z.string().trim().min(1, "Zone is required.").max(40).default("Main Hall"),
  status: z
    .enum(["AVAILABLE", "OCCUPIED", "RESERVED", "NEEDS_CLEANING"])
    .default("AVAILABLE"),
  assignedWaiterId: z.string().trim().optional().or(z.literal("")),
  shape: z.enum(["ROUND", "SQUARE", "RECTANGLE"]).optional(),
  posX: z.coerce.number().int().min(0).max(5000).optional(),
  posY: z.coerce.number().int().min(0).max(5000).optional(),
  rotation: z.coerce.number().int().min(0).max(359).optional(),
  isPlaced: z.boolean().optional(),
});

export const tableStatusSchema = z.strictObject({
  status: z.enum(["AVAILABLE", "OCCUPIED", "RESERVED", "NEEDS_CLEANING"]),
});

export const floorZoneBoundarySchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(50),
  x: z.coerce.number().int().min(0).max(4000),
  y: z.coerce.number().int().min(0).max(4000),
  width: z.coerce.number().int().min(160).max(4000),
  height: z.coerce.number().int().min(140).max(4000),
});

export const floorLayoutSaveSchema = z.object({
  zones: z.array(floorZoneBoundarySchema).max(30),
  tables: z.array(
    z.object({
      id: z.string().trim().min(1),
      posX: z.coerce.number().int().min(0).max(5000),
      posY: z.coerce.number().int().min(0).max(5000),
      rotation: z.coerce.number().int().min(0).max(359),
      shape: z.enum(["ROUND", "SQUARE", "RECTANGLE"]),
      zone: z.string().trim().min(1).max(40).optional(),
      isPlaced: z.boolean(),
    })
  ),
});

const STAFF_ROLES = [
  "MANAGER",
  "WAITER",
  "KITCHEN",
  "CASHIER",
  "RIDER",
  "RECEPTIONIST",
  "CLEANING",
] as const;

const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((p) => p.key);

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Full name is required.").max(80),
  email: z.string().trim().email("Enter a valid email.").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters.").max(100),
  role: z.enum(STAFF_ROLES),
  customRoleId: z.string().trim().optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  assignedStationId: z.string().trim().optional().or(z.literal("")),
});

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(["OWNER", ...STAFF_ROLES]).optional(),
  customRoleId: z.string().trim().nullable().optional(),
  employeeCode: z.string().trim().max(30).nullable().optional(),
  assignedZone: z.string().trim().max(60).nullable().optional(),
  permissionOverrides: z.partialRecord(z.enum(PERMISSION_KEYS), z.boolean()).nullable().optional(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  assignedStationId: z.string().trim().optional().or(z.literal("")).nullable(),
  isActive: z.boolean().optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type KitchenStationInput = z.infer<typeof kitchenStationSchema>;
export type MenuCategoryInput = z.infer<typeof menuCategorySchema>;
export type MenuItemInput = z.infer<typeof menuItemSchema>;
export type ComboDealInput = z.infer<typeof comboDealSchema>;
export type TableInput = z.infer<typeof tableSchema>;
export type FloorLayoutSaveInput = z.infer<typeof floorLayoutSaveSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
