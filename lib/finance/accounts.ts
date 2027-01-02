import type { AccountType, PaymentMethod } from "@prisma/client";

export interface AccountSpec {
  code: string;
  name: string;
  type: AccountType;
  isCash?: boolean;
}

export const ACCOUNT = {
  cash: "1000", drawer: "1010", pettyCash: "1020", bank: "1100", jazzcash: "1110", easypaisa: "1120", cardClearing: "1130",
  receivable: "1200", riderCash: "1210", interbranch: "1250", inventory: "1300", equipment: "1500", furniture: "1510", prepaid: "1600",
  payable: "2000", bills: "2050", salariesPayable: "2100", tax: "2200", riderPayable: "2110", tips: "2300", deposits: "2400", loans: "2500",
  capital: "3000", drawings: "3100", openingEquity: "3900",
  foodSales: "4000", deliveryIncome: "4100", serviceIncome: "4200", otherIncome: "4900", discounts: "4950", salesReturns: "4960",
  ingredients: "5000", packaging: "5100", stockAdjustments: "5200",
  salaries: "6050", bonuses: "6060", deliveryCosts: "6320", wastage: "6900", cashShortage: "6910", incomeTax: "8000",
} as const;

const asset = (code: string, name: string, isCash = false): AccountSpec => ({ code, name, type: "ASSET", isCash });
const of = (type: AccountType) => (code: string, name: string): AccountSpec => ({ code, name, type });
const liability = of("LIABILITY");
const equity = of("EQUITY");
const income = of("INCOME");
const cogs = of("COGS");
const expense = of("EXPENSE");

export const EXPENSE_CATEGORIES: AccountSpec[] = [
  expense("6000", "Restaurant Rent"), expense("6010", "Electricity"), expense("6020", "Gas"), expense("6030", "Water"),
  expense("6040", "Internet"), expense(ACCOUNT.salaries, "Staff Salaries"), expense(ACCOUNT.bonuses, "Staff Bonuses"),
  expense("6100", "Kitchen Maintenance"), expense("6110", "Equipment Maintenance"), expense("6120", "Cleaning Supplies"),
  expense("6200", "Marketing"), expense("6210", "Advertising"), expense("6300", "Transportation"), expense("6310", "Fuel"),
  expense(ACCOUNT.deliveryCosts, "Delivery Expenses"), expense("6400", "Packaging Supplies"), expense("6410", "Office Supplies"),
  expense("6420", "Software Subscriptions"), expense("6500", "Bank Charges"), expense("6510", "Insurance"),
  expense("6520", "Payment Processing Fees"), expense("6530", "Depreciation"), expense("6999", "Miscellaneous"),
];

export const CHART_OF_ACCOUNTS: AccountSpec[] = [
  asset(ACCOUNT.cash, "Cash in Hand", true), asset(ACCOUNT.drawer, "Cash Drawer", true), asset(ACCOUNT.pettyCash, "Petty Cash", true),
  asset(ACCOUNT.bank, "Bank Account", true), asset(ACCOUNT.jazzcash, "JazzCash", true), asset(ACCOUNT.easypaisa, "Easypaisa", true),
  asset(ACCOUNT.cardClearing, "Card Settlements", true),
  asset(ACCOUNT.receivable, "Accounts Receivable"), asset(ACCOUNT.riderCash, "Cash with Riders"), asset(ACCOUNT.interbranch, "Owed by Other Branches"), asset(ACCOUNT.inventory, "Inventory"), asset(ACCOUNT.equipment, "Equipment"),
  asset(ACCOUNT.furniture, "Furniture"), asset(ACCOUNT.prepaid, "Prepaid Expenses"),
  liability(ACCOUNT.payable, "Supplier Payables"), liability(ACCOUNT.bills, "Bills Payable"),
  liability(ACCOUNT.salariesPayable, "Salaries Payable"), liability(ACCOUNT.riderPayable, "Rider Earnings Payable"), liability(ACCOUNT.tax, "Tax Payable"), liability(ACCOUNT.tips, "Tips Payable"),
  liability(ACCOUNT.deposits, "Customer Deposits"), liability(ACCOUNT.loans, "Loans Payable"),
  equity(ACCOUNT.capital, "Owner Capital"), equity(ACCOUNT.drawings, "Owner Withdrawals"), equity(ACCOUNT.openingEquity, "Opening Balance Equity"),
  income(ACCOUNT.foodSales, "Food Sales"), income(ACCOUNT.deliveryIncome, "Delivery Income"), income(ACCOUNT.serviceIncome, "Service Income"),
  income(ACCOUNT.otherIncome, "Other Income"), income(ACCOUNT.discounts, "Discounts Given"), income(ACCOUNT.salesReturns, "Sales Returns"),
  cogs(ACCOUNT.ingredients, "Ingredients Used"), cogs(ACCOUNT.packaging, "Packaging"), cogs(ACCOUNT.stockAdjustments, "Stock Adjustments"),
  ...EXPENSE_CATEGORIES,
  expense(ACCOUNT.wastage, "Wastage"), expense(ACCOUNT.cashShortage, "Cash Over and Short"), expense(ACCOUNT.incomeTax, "Income Tax"),
];

export const METHOD_ACCOUNT: Record<PaymentMethod, string> = {
  CASH: ACCOUNT.drawer,
  BANK_TRANSFER: ACCOUNT.bank,
  CARD: ACCOUNT.cardClearing,
  APPLE_PAY: ACCOUNT.cardClearing,
  GOOGLE_PAY: ACCOUNT.cardClearing,
  JAZZCASH: ACCOUNT.jazzcash,
  EASYPAISA: ACCOUNT.easypaisa,
};

export const payableFor = (categoryCode: string) =>
  categoryCode === ACCOUNT.salaries || categoryCode === ACCOUNT.bonuses ? ACCOUNT.salariesPayable : ACCOUNT.bills;
