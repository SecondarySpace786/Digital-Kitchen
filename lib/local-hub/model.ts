import type { OrderItemStatus, OrderStatus, TableStatus, UserRole } from "@prisma/client";
import type { RequestKind, RequestStage } from "@/lib/cx/service-requests";
import type { Combos, RecipeRule } from "@/lib/inventory/rules";
import type { DataVisibilityScope, PermissionMap } from "@/lib/rbac";
import type { PosData } from "@/services/pos/catalog.service";

/** A new Hub and an old page, or the other way round, must still understand each other. */
export const PROTOCOL = 1;
export const HUB_PORT = 7443;

/** A member of staff as the cloud last described them. Never holds a password, PIN, email or phone number. */
export interface Person {
  id: string;
  name: string;
  role: UserRole;
  permissions: PermissionMap;
  scope: DataVisibilityScope;
  assignedZone: string | null;
  zones: string[];
  stationIds: string[];
}

export const DEVICE_TYPES = ["COUNTER", "KITCHEN", "WAITER", "MANAGER", "OWNER", "OTHER"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];
export const DEVICE_ROLES = ["OWNER", "MANAGER", "CASHIER", "WAITER", "KITCHEN", "CLEANING"] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];
/** The role that goes with a kind of device, unless a manager picks another. */
export const ROLE_OF_TYPE: Record<DeviceType, DeviceRole> = { COUNTER: "CASHIER", KITCHEN: "KITCHEN", WAITER: "WAITER", MANAGER: "MANAGER", OWNER: "OWNER", OTHER: "WAITER" };
export type DeviceStatus = "PENDING" | "TRUSTED" | "REVOKED";

export interface HubDevice {
  id: string;
  name: string;
  type: DeviceType;
  role: DeviceRole;
  /** Who works on it. A shared kitchen screen has nobody, and then it can only do kitchen work. */
  userId: string | null;
  userName: string | null;
  stationIds: string[];
  status: DeviceStatus;
  online: boolean;
  appVersion: string | null;
  registeredAt: string;
  lastSeenAt: string | null;
  address: string | null;
}

export interface BoardItem {
  id: string;
  name: string;
  options: string;
  notes: string | null;
  quantity: number;
  stationId: string | null;
  status: OrderItemStatus;
  startedAt: string | null;
  readyAt: string | null;
}

/** PENDING: the cloud does not have everything yet. REVIEW: a person has to decide. */
export type SyncMark = "PENDING" | "SYNCED" | "REVIEW";

export interface BoardOrder {
  /** The cloud's order id, or the id of the sale that made the order here. It never changes on this Hub. */
  id: string;
  cloudId: string | null;
  orderNumber: string | null;
  localReference: string | null;
  orderType: string;
  tableId: string | null;
  tableNumber: string | null;
  guestName: string | null;
  notes: string | null;
  status: OrderStatus;
  createdAt: string;
  readyAt: string | null;
  servedAt: string | null;
  total: number;
  /** Paid according to the cloud, and cash taken here that the cloud does not have yet. */
  cloudPaid: number;
  localPaid: number;
  awaitingReview: boolean;
  fromGuest: boolean;
  takenBy: string | null;
  /** When a kitchen screen confirmed that it shows the ticket: station id, or "ALL", to time. */
  received: Record<string, string>;
  sync: SyncMark;
  items: BoardItem[];
  version: number;
}

export interface BoardTable {
  id: string;
  number: string;
  name: string | null;
  zone: string;
  capacity: number;
  posX: number;
  posY: number;
  rotation: number;
  shape: string;
  isPlaced: boolean;
  status: TableStatus;
  waiterId: string | null;
  waiterName: string | null;
  guests: number | null;
  openedAt: string | null;
  reservation: { at: string; name: string; guests: number } | null;
  version: number;
}

export interface BoardRequest {
  id: string;
  tableId: string;
  kind: RequestKind;
  stage: RequestStage;
  message: string | null;
  createdAt: string;
  byName: string | null;
}

export interface Station { id: string; name: string; code: string; color: string }
export interface StockLevel { id: string; name: string; unit: string; available: number; minimum: number }

/** What changes all day. */
export interface LiveSnapshot {
  orders: Omit<BoardOrder, "localReference" | "localPaid" | "received" | "sync" | "version">[];
  tables: Omit<BoardTable, "version">[];
  requests: BoardRequest[];
  stock: StockLevel[];
  /** The public number that each sale of this Hub got. */
  drawerCashier: string | null;
}

/** What changes rarely, so it is sent only when it did. */
export interface SetupSnapshot {
  till: PosData;
  /** Dish id to kitchen station id. */
  stationOf: Record<string, string>;
  stations: Station[];
  staff: Person[];
  recipes: RecipeRule[];
  combos: Combos;
  zonesLayout: unknown;
}

export const EVENT_TYPES = [
  "order.created", "order.approved", "order.rejected", "order.started", "order.part_ready", "order.ready", "order.served", "order.completed", "order.cancelled", "order.received",
  "order.synced", "order.review", "order.updated", "cash.recorded", "table.changed", "request.created", "request.moved",
] as const;
export type HubEventType = (typeof EVENT_TYPES)[number];

/** One thing that happened, in the order it happened. */
export interface HubEvent {
  seq: number;
  type: HubEventType;
  at: string;
  byName: string;
  deviceId: string | null;
  orders?: BoardOrder[];
  tables?: BoardTable[];
  request?: BoardRequest;
  /** The sale on the device that made it. */
  sale?: { id: string; status: "SYNCED"; orderIds: string[]; orderNumber: string | null; syncedAt: string } | { id: string; status: "REVIEW" | "DISCARDED"; code: string; message: string };
}

export interface Board {
  /** Changes when the Hub was restored from a backup, so numbers seen before mean nothing any more. */
  epoch: string;
  seq: number;
  orders: BoardOrder[];
  tables: BoardTable[];
  requests: BoardRequest[];
}

export interface CloudLink {
  state: "UNPAIRED" | "ONLINE" | "OFFLINE" | "REPLACED" | "COPY" | "REFUSED";
  lastSyncAt: string | null;
  pending: number;
  review: number;
  cash: number;
}
