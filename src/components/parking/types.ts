import type { Permission, Role } from "@/lib/rbac";

export interface ClientUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  roleLabel: string;
  roleDescription: string;
  permissions: Permission[];
}

export type TabId =
  | "overview"
  | "operations"
  | "spots"
  | "shifts"
  | "subscriptions"
  | "tariffs"
  | "reports"
  | "users"
  | "audit"
  | "config";

export interface TariffItem {
  id: string;
  vehicleType: "CAR" | "MOTORCYCLE";
  name: string;
  minuteRate: number;
  hourRate: number;
  fractionMinutes: number;
  dailyMaxRate: number;
  nightFlatRate: number;
  nightStartHour: number;
  nightEndHour: number;
  monthlyRate: number;
  graceMinutes: number;
  billingMode: "MINUTE" | "FRACTION" | "HOUR";
}

export interface SpotItem {
  id: string;
  code: string;
  zone: string;
  floor: string;
  allowedVehicleType: "CAR" | "MOTORCYCLE" | "MIXED";
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "RESERVED";
  notes: string | null;
  activeSession?: {
    id: string;
    plate: string;
    vehicleType: "CAR" | "MOTORCYCLE";
    ticketCode: string;
    entryTime: string;
    helmetCount: number;
  } | null;
}

export interface SessionItem {
  id: string;
  ticketCode: string;
  plate: string;
  vehicleType: "CAR" | "MOTORCYCLE";
  vehicleBrand: string | null;
  vehicleColor: string | null;
  helmetCount: number;
  spotId: string;
  spotCode: string;
  spotZone: string;
  subscriptionId: string | null;
  entryOperatorName: string;
  exitOperatorName: string | null;
  entryTime: string;
  exitTime: string | null;
  durationMinutes: number | null;
  subtotal: number;
  discountAmount: number;
  discountReason: string | null;
  totalAmount: number;
  paymentMethod: string | null;
  amountReceived: number | null;
  changeGiven: number | null;
  status: "ACTIVE" | "COMPLETED" | "VOIDED";
  voidReason: string | null;
  entryPhotoPathname?: string | null;
  notes: string | null;
  liveQuote: {
    durationMinutes: number;
    subtotal: number;
    totalAmount: number;
    isWithinGracePeriod: boolean;
    coveredBySubscription: boolean;
    nightFlatApplied?: boolean;
    breakdown: string;
  } | null;
}

export interface ParkingConfigData {
  id: number;
  parkingName: string;
  nit: string;
  address: string;
  phone: string;
  graceMinutes: number;
  currency: string;
  receiptFooter: string;
}

export interface ToastMessage {
  id: number;
  type: "success" | "error" | "info";
  text: string;
}
