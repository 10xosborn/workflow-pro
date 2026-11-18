
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "admin_users": {
                  Row: {
                    "created_at": string,"granted_at": string,"granted_by": string | null,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_at"?: string,"granted_by"?: string | null,"profile_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_at"?: string,"granted_by"?: string | null,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_users_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admin_users_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "accepted_at": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["consent_kind"],"profile_id": string,"updated_at": string,"version": number,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["consent_kind"],"profile_id": string,"updated_at"?: string,"version": number,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "accepted_at"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["consent_kind"],"profile_id"?: string,"updated_at"?: string,"version"?: number,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"job_runs": {
                  Row: {
                    "counts": NonNullable<Json>,"created_at": string,"error_code": string | null,"finished_at": string,"id": string,"job": string,"ok": boolean,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "counts"?: NonNullable<Json>,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string,"id"?: string,"job": string,"ok": boolean,"started_at": string
                  }
                  Update: {
                    "counts"?: NonNullable<Json>,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string,"id"?: string,"job"?: string,"ok"?: boolean,"started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "attempts": number,"claim_id": string | null,"claimed_until": string | null,"created_at": string,"critical": boolean,"dedupe_key": string,"deliver_after": string,"email_status": Database["public"]['Enums']["delivery_status"],"id": string,"last_error": string | null,"payload": NonNullable<Json>,"push_status": Database["public"]['Enums']["delivery_status"],"read_at": string | null,"recipient_id": string,"sms_status": Database["public"]['Enums']["delivery_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"claim_id"?: string | null,"claimed_until"?: string | null,"created_at"?: string,"critical"?: boolean,"dedupe_key": string,"deliver_after"?: string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"last_error"?: string | null,"payload"?: NonNullable<Json>,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_id": string,"sms_status"?: Database["public"]['Enums']["delivery_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"claim_id"?: string | null,"claimed_until"?: string | null,"created_at"?: string,"critical"?: boolean,"dedupe_key"?: string,"deliver_after"?: string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"last_error"?: string | null,"payload"?: NonNullable<Json>,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_id"?: string,"sms_status"?: Database["public"]['Enums']["delivery_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ops_issues": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"message": string | null,"ref": string | null,"resolved_at": string | null,"source": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id"?: string,"message"?: string | null,"ref"?: string | null,"resolved_at"?: string | null,"source": string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"message"?: string | null,"ref"?: string | null,"resolved_at"?: string | null,"source"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active_role": Database["public"]['Enums']["app_role"] | null,"age_confirmed_at": string | null,"created_at": string,"deleted_at": string | null,"email": string | null,"full_name": string | null,"id": string,"is_employer": boolean,"is_worker": boolean,"phone_e164": string | null,"phone_region": string | null,"quiet_end": string,"quiet_start": string,"status": Database["public"]['Enums']["profile_status"],"time_zone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_role"?: Database["public"]['Enums']["app_role"] | null,"age_confirmed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"id": string,"is_employer"?: boolean,"is_worker"?: boolean,"phone_e164"?: string | null,"phone_region"?: never,"quiet_end"?: string,"quiet_start"?: string,"status"?: Database["public"]['Enums']["profile_status"],"time_zone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active_role"?: Database["public"]['Enums']["app_role"] | null,"age_confirmed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"id"?: string,"is_employer"?: boolean,"is_worker"?: boolean,"phone_e164"?: string | null,"phone_region"?: never,"quiet_end"?: string,"quiet_start"?: string,"status"?: Database["public"]['Enums']["profile_status"],"time_zone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"last_seen_at": string,"platform": string,"profile_id": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"last_seen_at"?: string,"platform": string,"profile_id": string,"token": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"last_seen_at"?: string,"platform"?: string,"profile_id"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "bucket": string,"count": number,"created_at": string,"key_hash": string,"updated_at": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"count"?: number,"created_at"?: string,"key_hash": string,"updated_at"?: string,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"count"?: number,"created_at"?: string,"key_hash"?: string,"updated_at"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "claim_notifications":
{ Args: { "p_claim_id": string,"p_limit"?: number }; Returns: {
              "attempts": number,"critical": boolean,"email": string,"email_status": Database["public"]['Enums']["delivery_status"],"id": string,"payload": Json,"phone_e164": string,"push_status": Database["public"]['Enums']["delivery_status"],"push_tokens": (string)[],"sms_status": Database["public"]['Enums']["delivery_status"],"type": string
            }[]
                           },
"confirm_age":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_role": Database["public"]['Enums']["app_role"] | null,
"age_confirmed_at": string | null,
"created_at": string,
"deleted_at": string | null,
"email": string | null,
"full_name": string | null,
"id": string,
"is_employer": boolean,
"is_worker": boolean,
"phone_e164": string | null,
"phone_region": string | null,
"quiet_end": string,
"quiet_start": string,
"status": Database["public"]['Enums']["profile_status"],
"time_zone": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"custom_access_token_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"delete_account":
{ Args: { "p_profile_id": string }; Returns: undefined
                           },
"drop_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"record_job_run":
{ Args: { "p_counts"?: Json,"p_error_code"?: string,"p_job": string,"p_ok": boolean,"p_started_at": string }; Returns: undefined
                           },
"redeem_dispatch_token":
{ Args: { "p_function": string,"p_token": string }; Returns: boolean
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"remove_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"report_notification":
{ Args: { "p_claim_id": string,"p_email"?: Database["public"]['Enums']["delivery_status"],"p_error"?: string,"p_id": string,"p_push"?: Database["public"]['Enums']["delivery_status"],"p_sms"?: Database["public"]['Enums']["delivery_status"] }; Returns: undefined
                           },
"switch_role":
{ Args: { "p_role": Database["public"]['Enums']["app_role"] }; Returns: {
              "active_role": Database["public"]['Enums']["app_role"] | null,
"age_confirmed_at": string | null,
"created_at": string,
"deleted_at": string | null,
"email": string | null,
"full_name": string | null,
"id": string,
"is_employer": boolean,
"is_worker": boolean,
"phone_e164": string | null,
"phone_region": string | null,
"quiet_end": string,
"quiet_start": string,
"status": Database["public"]['Enums']["profile_status"],
"time_zone": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"take_rate_limit":
{ Args: { "p_bucket": string,"p_key_hash": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "worker"|"employer","consent_kind": "terms"|"privacy"|"location_at_check_in"|"site_photos","delivery_status": "none"|"pending"|"sending"|"sent"|"failed","profile_status": "active"|"suspended"|"deleted"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_role": ["worker", "employer"],"consent_kind": ["terms", "privacy", "location_at_check_in", "site_photos"],"delivery_status": ["none", "pending", "sending", "sent", "failed"],"profile_status": ["active", "suspended", "deleted"]
          }
        }
} as const
