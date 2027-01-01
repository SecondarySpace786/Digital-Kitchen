const URDU = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Language and direction of words an owner typed, so that Urdu reads from the right and is read aloud correctly. */
export const languageOf = (text: string | null | undefined): { lang?: "ur"; dir?: "rtl" } => (URDU.test(text ?? "") ? { lang: "ur", dir: "rtl" } : {});
