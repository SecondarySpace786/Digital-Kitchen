import { z } from "zod";

export const pinLoginSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^(\d{4}|\d{6})$/, "Please enter a 4-digit or 6-digit PIN."),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

export const registerRestaurantSchema = z.object({
  ownerName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(80, "Full name is too long."),
  email: z.string().trim().email("Enter a valid business email.").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(100, "Password is too long."),
  restaurantName: z
    .string()
    .trim()
    .min(2, "Restaurant name must be at least 2 characters.")
    .max(100, "Restaurant name is too long."),
  restaurantSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug may only contain lowercase letters, numbers, and hyphens."
    )
    .min(2, "Slug must be at least 2 characters.")
    .max(60, "Slug is too long.")
    .optional()
    .or(z.literal("")),
  phone: z
    .string()
    .trim()
    .max(30, "Phone number is too long.")
    .optional()
    .or(z.literal("")),
  address: z
    .string()
    .trim()
    .max(200, "Address is too long.")
    .optional()
    .or(z.literal("")),
  currency: z
    .enum(["USD", "PKR", "EUR", "GBP", "AED", "SAR"])
    .default("USD"),
  timezone: z.string().trim().min(2).max(60).default("UTC"),
});

export type PinLoginInput = z.infer<typeof pinLoginSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterRestaurantInput = z.infer<typeof registerRestaurantSchema>;
