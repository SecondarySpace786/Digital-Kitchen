"use client";

import dynamic from "next/dynamic";
import React from "react";
import { Loader, type ScreenProps } from "./shared";

const loading = () => <Loader />;
const SheetPage = dynamic(() => import("./SheetPage").then((m) => m.SheetPage), { loading });
const Branches = dynamic(() => import("./Branches").then((m) => m.BranchesScreen), { loading });
const Staff = dynamic(() => import("./Staff").then((m) => m.StaffScreen), { loading });
const Menu = dynamic(() => import("./Menu").then((m) => m.MenuScreen), { loading });
const Settings = dynamic(() => import("./Settings").then((m) => m.SettingsScreen), { loading });
const History = dynamic(() => import("./History").then((m) => m.HistoryScreen), { loading });
const Warehouse = dynamic(() => import("./Warehouse").then((m) => m.WarehouseScreen), { loading });
const Purchases = dynamic(() => import("./Purchases").then((m) => m.PurchasesScreen), { loading });
const Transfers = dynamic(() => import("./Transfers").then((m) => m.TransfersScreen), { loading });
const Funds = dynamic(() => import("./Funds").then((m) => m.FundsScreen), { loading });
const Customers = dynamic(() => import("./Customers").then((m) => m.CustomersScreen), { loading });
const Campaigns = dynamic(() => import("./Campaigns").then((m) => m.CampaignsScreen), { loading });
const Health = dynamic(() => import("./Health").then((m) => m.HealthScreen), { loading });
const Backup = dynamic(() => import("./Backup").then((m) => m.BackupScreen), { loading });

export interface OfficeProps extends ScreenProps { section: string; userId: string; seatId: string; organization: string }

/** Every head office page by the last part of its address. */
export function OfficeScreen({ section, userId, seatId, organization, ...props }: OfficeProps) {
  switch (section) {
    case "": return <SheetPage page="overview" tabs={["summary"]} title={organization} description="All branches together" />;
    case "finance": return <SheetPage page="overview" tabs={["profit", "balance", "cash", "budgets", "payroll"]} title="Consolidated Finance" description="Every branch and the whole organization, without counting transfers between branches twice" />;
    case "comparison": return <SheetPage page="comparison" tabs={["ranking", "trends", "dishes", "costs", "complaints", "loyalty", "campaigns", "targets"]} title="Branch Comparison" description="Averages are weighted, so a small branch never counts like a large one" />;
    case "branches": return <Branches userId={userId} seatId={seatId} />;
    case "staff": return <Staff />;
    case "menu": return <Menu {...props} />;
    case "settings": return <Settings />;
    case "history": return <History />;
    case "warehouse": return <Warehouse {...props} />;
    case "purchases": return <Purchases {...props} />;
    case "transfers": return <Transfers {...props} organization={organization} />;
    case "funds": return <Funds {...props} />;
    case "customers": return <Customers {...props} />;
    case "campaigns": return <Campaigns {...props} />;
    case "health": return <Health />;
    case "backup": return <Backup />;
    default: return null;
  }
}
