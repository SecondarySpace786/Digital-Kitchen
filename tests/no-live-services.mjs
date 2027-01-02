/** Unit tests need no outside service. These values win over .env, so that none of them can reach a live one. */
process.env.DATABASE_URL = "postgresql://unit:tests@127.0.0.1:1/never";
process.env.DIRECT_URL = process.env.DATABASE_URL;
for (const name of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_NOTIFY_TO", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "GEMINI_API_KEY", "GEMINI_TEXT_MODEL", "GEMINI_IMAGE_MODEL"]) process.env[name] = "";
