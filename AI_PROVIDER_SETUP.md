# AI_PROVIDER_SETUP.md — Marketing Studio Providers

Add optional API keys to `.env` (server-side only — never use `NEXT_PUBLIC_`):

```env
# OpenAI (Image + Caption Generation)
OPENAI_API_KEY=""
OPENAI_IMAGE_MODEL="gpt-image-1"
OPENAI_TEXT_MODEL="gpt-4o-mini"

# Google Gemini (Image + Caption Generation)
GEMINI_API_KEY=""
GEMINI_IMAGE_MODEL="imagen-3.0-generate-002"
GEMINI_TEXT_MODEL="gemini-2.0-flash"
```

- **Without API keys:** The interactive Canvas Editor, Templates, Ordering QR, PNG Export, and smart offline Caption Templates (English, Roman Urdu, Urdu) work immediately with zero cost.
- **With API keys:** Clicking **Generate AI Image** or **Generate Caption** invokes OpenAI or Google Gemini directly from `/api/marketing/generate`.
