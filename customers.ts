export type BillingSyncOverrideField =
  | "billing_street_address"
  | "billing_city"
  | "billing_postal_code"
  | "billing_country_code"
  | "billing_municipality_id"
  | "billing_province_code"
  | "billing_name"
  | "billing_fiscal_code";

export interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  phone: string | null;
  email: string | null;
  street_address: string | null;
  city: string | null;
  postal_code: string | null;
  sex: string | null;
  title?: string | null;
  fiscal_code?: string | null;
  birth_country_code?: string | null;
  birth_municipality_id?: number | null;
  birth_place?: string | null;
  birth_province_code?: string | null;
  residence_country_code?: string | null;
  residence_municipality_id?: number | null;
  residence_province_code?: string | null;
  billing_name?: string | null;
  billing_fiscal_code?: string | null;
  billing_vat_number?: string | null;
  billing_pec?: string | null;
  billing_recipient_code?: string | null;
  billing_street_address?: string | null;
  billing_city?: string | null;
  billing_postal_code?: string | null;
  billing_country_code?: string | null;
  billing_municipality_id?: number | null;
  billing_province_code?: string | null;
  /** Independent billing fields; null or omitted identifies legacy records. */
  billing_sync_overrides?: BillingSyncOverrideField[] | null;
  birth_municipality?: Municipality | null;
  residence_municipality?: Municipality | null;
  billing_municipality?: Municipality | null;
  /** Additional columns preserved from a customer import. */
  custom_fields?: Record<string, string>;
  status: "active" | "archived";
  version: number;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface Country {
  code: string;
  name: string;
}

export interface Municipality {
  id: number;
  istat_code: string;
  name: string;
  province_code: string | null;
  region_name: string | null;
  cadastral_code?: string | null;
}

export interface CustomerFamilyMember {
  id: number;
  relationship: string;
  related_customer: Pick<Customer, "id" | "first_name" | "last_name" | "date_of_birth" | "email" | "phone" | "status">;
}

export interface CustomerPrivacyConsent {
  id: number;
  purpose: "privacy_notice" | "data_processing" | "profiling";
  granted: boolean;
  notice_version: string;
  legal_basis: string | null;
  evidence: string;
  version: number;
  recorded_at: string;
}

export interface CustomerEvent {
  id: number;
  action: string;
  changed_fields: string[];
  reason: string | null;
  subject_type: string | null;
  subject_id: number | null;
  created_at: string;
  actor: { name: string } | null;
}
export interface ResourcePage<T> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    total: number;
    per_page: number;
  };
}
export interface Page<T> {
  data: T[];
  current_page: number;
  last_page: number;
  total: number;
}
