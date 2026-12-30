import type { CxLanguage } from "@/lib/cx/i18n";

type Text = Record<CxLanguage, string>;
const text = (en: string, roman: string, ur: string): Text => ({ en, roman, ur });

export const QUESTIONS: { q: Text; options: Text[]; answer: number }[] = [
  {
    q: text("Where does espresso come from?", "Espresso kahan se aayi?", "ایسپریسو کہاں سے آئی؟"),
    options: [text("France", "France", "فرانس"), text("Italy", "Italy", "اٹلی"), text("Brazil", "Brazil", "برازیل"), text("Turkey", "Turkey", "ترکی")],
    answer: 1,
  },
  {
    q: text("What gives Margherita pizza its red, white and green?", "Margherita pizza ke laal, safaid aur sabz rang kis se hain?", "مارگریٹا پیزا کے سرخ، سفید اور سبز رنگ کس سے ہیں؟"),
    options: [
      text("Pepper, cheddar, spinach", "Mirch, cheddar, palak", "مرچ، چیڈر، پالک"), text("Tomato, mozzarella, basil", "Tamatar, mozzarella, basil", "ٹماٹر، موزاریلا، تلسی"),
      text("Salsa, cream, parsley", "Salsa, cream, parsley", "سالسا، کریم، پارسلے"), text("Paprika, feta, mint", "Paprika, feta, podina", "پاپریکا، فیٹا، پودینہ"),
    ],
    answer: 1,
  },
  {
    q: text("Which spice costs the most by weight?", "Wazan ke hisaab se sab se mehnga masala kaunsa hai?", "وزن کے حساب سے سب سے مہنگا مسالا کون سا ہے؟"),
    options: [text("Cardamom", "Elaichi", "الائچی"), text("Vanilla", "Vanilla", "ونیلا"), text("Saffron", "Zafran", "زعفران"), text("Cinnamon", "Darchini", "دارچینی")],
    answer: 2,
  },
  {
    q: text("How hot should milk be for a latte?", "Latte ke liye doodh kitna garam hona chahiye?", "لاٹے کے لیے دودھ کتنا گرم ہونا چاہیے؟"),
    options: ["35–40°C", "60–65°C", "85–90°C", "100°C"].map((v) => text(v, v, v)),
    answer: 1,
  },
  {
    q: text("Which fruit is guacamole made from?", "Guacamole kis phal se banta hai?", "گواکامولے کس پھل سے بنتا ہے؟"),
    options: [text("Mango", "Aam", "آم"), text("Avocado", "Avocado", "ایووکاڈو"), text("Kiwi", "Kiwi", "کیوی"), text("Lime", "Leemu", "لیموں")],
    answer: 1,
  },
];

export const PUZZLES: { word: string; letters: string; hint: Text }[] = [
  { word: "ESPRESSO", letters: "S S E P R O E S", hint: text("A small strong coffee", "Chhoti tez coffee", "چھوٹی تیز کافی") },
  { word: "TIRAMISU", letters: "U S I M A R I T", hint: text("A coffee dessert", "Coffee wala meetha", "کافی والا میٹھا") },
  { word: "CROISSANT", letters: "S A N T C R O I S", hint: text("A buttery French pastry", "Makhan wali French pastry", "مکھن والی فرانسیسی پیسٹری") },
  { word: "MOZZARELLA", letters: "L A Z Z O M E R A L", hint: text("The stretchy pizza cheese", "Pizza ka khinchne wala cheese", "پیزا کا کھنچنے والا پنیر") },
];
