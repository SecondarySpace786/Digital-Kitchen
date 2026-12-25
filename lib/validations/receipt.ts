import { z } from "zod";

export const resendReceiptSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
});
