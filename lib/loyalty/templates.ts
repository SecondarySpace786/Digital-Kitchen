export const TEMPLATE_KINDS = {
  WELCOME: "Welcome", MEMBERSHIP: "Membership confirmation", BIRTHDAY: "Birthday", LEVEL_UP: "Membership upgrade", REWARD: "Reward unlocked",
  EXPIRY: "Points expiry", COUPON: "Promotional coupon", RETURN: "Customer return offer", CAMPAIGN: "Restaurant campaign",
} as const;
export type TemplateKind = keyof typeof TEMPLATE_KINDS;
type Language = "en" | "roman" | "ur";

const TEXTS: Record<TemplateKind, Record<Language, [subject: string, body: string]>> = {
  WELCOME: {
    en: ["Welcome to {{restaurant}}, {{name}}", "Hi {{name}},\n\nThank you for joining us. You collect points on every order and can swap them for rewards."],
    roman: ["{{restaurant}} mein khush aamdeed, {{name}}", "Assalam o Alaikum {{name}},\n\nHamare saath shamil honay ka shukriya. Har order par points milte hain jo aap inaam ke liye istemal kar sakte hain."],
    ur: ["{{restaurant}} میں خوش آمدید، {{name}}", "السلام علیکم {{name}}،\n\nہمارے ساتھ شامل ہونے کا شکریہ۔ ہر آرڈر پر پوائنٹس ملتے ہیں جنہیں آپ انعام کے لیے استعمال کر سکتے ہیں۔"],
  },
  MEMBERSHIP: {
    en: ["Your membership is ready", "Hi {{name}},\n\nYour membership at {{restaurant}} is active. You have {{points}} points. Show your card in the Rewards tab on your next visit."],
    roman: ["Aap ki membership tayyar hai", "{{name}}, {{restaurant}} ki membership shuru ho gayi hai. Aap ke paas {{points}} points hain. Agli dafa Rewards mein apna card dikhayein."],
    ur: ["آپ کی ممبرشپ تیار ہے", "{{name}}، {{restaurant}} کی ممبرشپ شروع ہو گئی ہے۔ آپ کے پاس {{points}} پوائنٹس ہیں۔ اگلی بار انعامات میں اپنا کارڈ دکھائیں۔"],
  },
  BIRTHDAY: {
    en: ["Happy birthday, {{name}}!", "Hi {{name}},\n\nHappy birthday from all of us at {{restaurant}}. Your gift: {{reward}}. Enjoy it until {{expiry}}."],
    roman: ["Salgirah mubarak, {{name}}!", "{{name}}, {{restaurant}} ki taraf se salgirah mubarak. Aap ka tohfa: {{reward}}. {{expiry}} tak istemal karein."],
    ur: ["سالگرہ مبارک، {{name}}!", "{{name}}، {{restaurant}} کی طرف سے سالگرہ مبارک۔ آپ کا تحفہ: {{reward}}۔ {{expiry}} تک استعمال کریں۔"],
  },
  LEVEL_UP: {
    en: ["You reached {{level}}", "Well done, {{name}}. You are now a {{level}} member at {{restaurant}}. Open the Rewards tab to see what that gives you."],
    roman: ["Aap {{level}} member ban gaye", "Mubarak ho {{name}}. Ab aap {{restaurant}} ke {{level}} member hain. Rewards mein apne faiday dekhein."],
    ur: ["آپ {{level}} ممبر بن گئے", "مبارک ہو {{name}}۔ اب آپ {{restaurant}} کے {{level}} ممبر ہیں۔ انعامات میں اپنے فائدے دیکھیں۔"],
  },
  REWARD: {
    en: ["A reward is waiting for you", "Hi {{name}},\n\n{{reward}} is ready in your Rewards tab at {{restaurant}}. Use it until {{expiry}}."],
    roman: ["Aap ka inaam tayyar hai", "{{name}}, {{restaurant}} mein {{reward}} aap ke Rewards mein mojood hai. {{expiry}} tak istemal karein."],
    ur: ["آپ کا انعام تیار ہے", "{{name}}، {{restaurant}} میں {{reward}} آپ کے انعامات میں موجود ہے۔ {{expiry}} تک استعمال کریں۔"],
  },
  EXPIRY: {
    en: ["Your points are about to expire", "Hi {{name}},\n\nSome of your {{points}} points at {{restaurant}} expire soon. Use them on your next visit."],
    roman: ["Aap ke points khatam honay wale hain", "{{name}}, {{restaurant}} par aap ke {{points}} points mein se kuch jald khatam ho jayenge. Agli dafa istemal kar lein."],
    ur: ["آپ کے پوائنٹس ختم ہونے والے ہیں", "{{name}}، {{restaurant}} پر آپ کے {{points}} پوائنٹس میں سے کچھ جلد ختم ہو جائیں گے۔ اگلی بار استعمال کر لیں۔"],
  },
  COUPON: {
    en: ["A coupon for you, {{name}}", "Hi {{name}},\n\nUse code {{coupon}} on your next order at {{restaurant}}. Valid until {{expiry}}."],
    roman: ["{{name}}, aap ke liye coupon", "{{name}}, {{restaurant}} par agle order mein code {{coupon}} istemal karein. {{expiry}} tak."],
    ur: ["{{name}}، آپ کے لیے کوپن", "{{name}}، {{restaurant}} پر اگلے آرڈر میں کوڈ {{coupon}} استعمال کریں۔ {{expiry}} تک۔"],
  },
  RETURN: {
    en: ["We would love to see you again", "Hi {{name}},\n\nIt has been a while. Come back to {{restaurant}} and use code {{coupon}} on your order."],
    roman: ["Hum aap ko dobara dekhna chahte hain", "{{name}}, kaafi din ho gaye. {{restaurant}} wapas aayein aur order par code {{coupon}} istemal karein."],
    ur: ["ہم آپ کو دوبارہ دیکھنا چاہتے ہیں", "{{name}}، کافی دن ہو گئے۔ {{restaurant}} واپس آئیں اور آرڈر پر کوڈ {{coupon}} استعمال کریں۔"],
  },
  CAMPAIGN: {
    en: ["Something new at {{restaurant}}", "Hi {{name}},\n\nWe have something new on the menu. Come and try it this week."],
    roman: ["{{restaurant}} mein kuch naya", "{{name}}, menu mein kuch naya aaya hai. Is haftay zaroor aazmayein."],
    ur: ["{{restaurant}} میں کچھ نیا", "{{name}}، مینو میں کچھ نیا آیا ہے۔ اس ہفتے ضرور آزمائیں۔"],
  },
};

export const STARTER_TEMPLATES = (Object.keys(TEXTS) as TemplateKind[]).flatMap((kind) =>
  (Object.keys(TEXTS[kind]) as Language[]).map((language) => ({ kind, language, subject: TEXTS[kind][language][0], body: TEXTS[kind][language][1] })));
