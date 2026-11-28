// Shapes of the data the pages use. The backend's /portal endpoints return exactly these.

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: "SHIPPER" | "TRANSPORTER" | "ADMIN";
  company_name?: string;
  phone?: string;
  gst_number?: string;
  is_verified: boolean;
  rating: number;
  kyc_status?: "NOT_SUBMITTED" | "PENDING" | "APPROVED" | "REJECTED";
  kyc_document_name?: string | null;
  kyc_document?: string | null;
  kyc_note?: string | null;
}

export interface Truck {
  id: number;
  transporter_id: number;
  truck_type: string;
  registration_number: string;
  max_weight_kg: number;
  max_volume_cbm: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  origin_city: string;
  origin_lat: number;
  origin_lng: number;
  destination_city: string;
  dest_lat: number;
  dest_lng: number;
  available_date: string;
  rate_per_km: number;
  driver_name: string;
  driver_phone: string;
  booked_weight_kg: number;
  booked_volume_cbm: number;
  is_active: boolean;
  is_return_trip: boolean;
}

export interface Shipment {
  id: number;
  shipper_id: number;
  pool_id?: number | null;
  title: string;
  goods_type: string;
  weight_kg: number;
  volume_cbm: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  origin_address: string;
  origin_lat: number;
  origin_lng: number;
  destination_address: string;
  dest_lat: number;
  dest_lng: number;
  status: "POSTED" | "MATCHED" | "POOLED" | "IN_TRANSIT" | "DELIVERED" | "CANCELLED";
  allocated_cost?: number | null;
  is_perishable: boolean;
  is_hazardous: boolean;
  is_fragile: boolean;
  has_insurance: boolean;
  declared_value: number;
  insurance_premium?: number;
  created_at: string;
  delivery_window_start?: string | null;
  delivery_window_end?: string | null;
  /** Only the shipper who owns the shipment (and admins) get this; "" for everyone else. */
  delivery_otp: string;
  delivered_at?: string | null;
  proof_signature?: string | null;
  proof_photo?: string | null;
  eway_bill_number?: string | null;
}

export interface Waypoint {
  name: string;
  lat: number;
  lng: number;
  type: "PICKUP" | "DROP" | "CHECKPOINT";
  completed: boolean;
  shipment_id?: number;
}

export interface Pool {
  id: number;
  truck_id: number;
  pool_code: string;
  status: "OPEN" | "MATCHED" | "OPTIMIZED" | "LOCKED" | "IN_TRANSIT" | "COMPLETED" | "CANCELLED";
  corridor_name: string;
  total_distance_km: number;
  total_trip_cost: number;
  /** What the shippers pay (pay-for-space pricing: below the trip cost until the truck is full). */
  revenue?: number;
  current_weight_kg: number;
  current_volume_cbm: number;
  weight_utilization_pct: number;
  volume_utilization_pct: number;
  overall_utilization_pct: number;
  co2_saved_kg: number;
  diesel_saved_litres: number;
  shippers_count: number;
  shipment_ids: number[];
  waypoints: Waypoint[];
  created_at?: string;
}

export interface Dispute {
  id: number;
  pool_id: number | null;
  shipment_id: number;
  shipper_name: string;
  transporter_name: string;
  claim_type: string;
  claimed_amount: number;
  status: "OPEN" | "UNDER_INVESTIGATION" | "APPROVED" | "REJECTED";
  description: string;
  photo_url?: string | null;
  created_at: string;
  admin_notes?: string | null;
}

export interface Rating {
  id: number;
  pool_id: number;
  shipment_id?: number;
  from_user_id: number;
  to_user_id: number;
  rating: number;
  comment: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  timestamp: string;
  title: string;
  message: string;
  type: "INFO" | "SUCCESS" | "WARNING";
  channel: "SMS" | "WHATSAPP" | "EMAIL";
  delivery_status?: string;
}

/** One truck a shipment could go on, with the engine's quote. */
export interface BookingOption {
  truck_id: number;
  pool_id: number | null;
  pool_code: string;
  corridor_name: string;
  truck_type: string;
  registration_number: string;
  driver_name: string;
  is_return_trip: boolean;
  departure: string | null;
  your_share: number;
  solo_cost: number;
  saving: number;
  trip_cost: number;
  trip_km: number;
  shippers_after: number;
  fill_now_pct: number;
  fill_after_pct: number;
  co2_saved_kg: number;
  market_price: number;
  market_multiplier: number;
  market_factors: Record<string, string>;
}

export interface Invoice {
  invoice_number: string;
  eway_bill_number: string;
  date: string;
  shipment: Shipment;
  shipper: User;
  transporter: User | null;
  truck: Truck | null;
  pool: { pool_code: string; corridor_name: string; split_method: string; trip_cost: number; shippers: number } | null;
  amounts: { freight: number; insurance: number; cgst: number; sgst: number; total: number };
}

export interface Analytics {
  platform_metrics: {
    total_pools: number;
    total_shipments_pooled: number;
    active_trucks: number;
    average_truck_utilization_pct: number;
    shippers?: number;
    transporters?: number;
    pools_by_status?: Record<string, number>;
    freight_booked_inr?: number;
    money_saved_inr?: number;
  };
  top_routes: { route: string; shipments: number; pools: number; co2_saved_kg: number }[];
  monthly: { month: string; co2_saved_kg: number; money_saved_inr: number; pools: number }[];
  environmental_impact: {
    total_co2_saved_kg: number;
    total_diesel_saved_litres: number;
    equivalent_trees_planted: number;
    emission_factors?: Record<string, unknown>;
  };
}

export interface Result<T = unknown> {
  ok: boolean;
  message: string;
  data?: T;
}
