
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
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_kind": Database["public"]['Enums']["audit_actor_kind"],"changed_columns": (string)[],"created_at": string,"entity": string,"entity_id": string,"id": number,"reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_kind": Database["public"]['Enums']["audit_actor_kind"],"changed_columns"?: (string)[],"created_at"?: string,"entity": string,"entity_id": string,"id"?: never,"reason"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_kind"?: Database["public"]['Enums']["audit_actor_kind"],"changed_columns"?: (string)[],"created_at"?: string,"entity"?: string,"entity_id"?: string,"id"?: never,"reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"capture_flags": {
                  Row: {
                    "approx_distance_m": number | null,"clock_skew_s": number | null,"created_at": string,"device_model": string | null,"flags": (string)[],"subject": Database["public"]['Enums']["capture_subject"],"subject_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approx_distance_m"?: number | null,"clock_skew_s"?: number | null,"created_at"?: string,"device_model"?: string | null,"flags"?: (string)[],"subject": Database["public"]['Enums']["capture_subject"],"subject_id": string,"updated_at"?: string
                  }
                  Update: {
                    "approx_distance_m"?: number | null,"clock_skew_s"?: number | null,"created_at"?: string,"device_model"?: string | null,"flags"?: (string)[],"subject"?: Database["public"]['Enums']["capture_subject"],"subject_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"capture_review_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["capture_review_status"],"to_state": Database["public"]['Enums']["capture_review_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["capture_review_status"],"to_state": Database["public"]['Enums']["capture_review_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["capture_review_status"],"to_state"?: Database["public"]['Enums']["capture_review_status"]
                  }
                  Relationships: [
                    
                  ]
                },"check_ins": {
                  Row: {
                    "accuracy_m": number | null,"anchor_device_at": string | null,"anchor_server_at": string | null,"anchor_uptime_ms": number | null,"contract_id": string,"created_at": string,"device_at": string,"device_at_upload": string | null,"distance_m": number | null,"fix_at": string | null,"ghana_date": string,"id": string,"mocked": boolean | null,"out_device_at": string | null,"out_kind": Database["public"]['Enums']["check_out_kind"] | null,"out_received_at": string | null,"passed": boolean,"payload_hash": string,"photo_window_ends_at": string,"pin_method": Database["public"]['Enums']["pin_method"] | null,"pin_status": Database["public"]['Enums']["site_pin_status"] | null,"pin_version": number | null,"point": unknown,"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"],"updated_at": string,"uptime_ms_capture": number | null,"uptime_ms_upload": number | null,"worker_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"anchor_device_at"?: string | null,"anchor_server_at"?: string | null,"anchor_uptime_ms"?: number | null,"contract_id": string,"created_at"?: string,"device_at": string,"device_at_upload"?: string | null,"distance_m"?: number | null,"fix_at"?: string | null,"ghana_date": string,"id": string,"mocked"?: boolean | null,"out_device_at"?: string | null,"out_kind"?: Database["public"]['Enums']["check_out_kind"] | null,"out_received_at"?: string | null,"passed": boolean,"payload_hash": string,"photo_window_ends_at": string,"pin_method"?: Database["public"]['Enums']["pin_method"] | null,"pin_status"?: Database["public"]['Enums']["site_pin_status"] | null,"pin_version"?: number | null,"point"?: unknown,"project_id": string,"received_at"?: string,"review_status": Database["public"]['Enums']["capture_review_status"],"updated_at"?: string,"uptime_ms_capture"?: number | null,"uptime_ms_upload"?: number | null,"worker_id": string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"anchor_device_at"?: string | null,"anchor_server_at"?: string | null,"anchor_uptime_ms"?: number | null,"contract_id"?: string,"created_at"?: string,"device_at"?: string,"device_at_upload"?: string | null,"distance_m"?: number | null,"fix_at"?: string | null,"ghana_date"?: string,"id"?: string,"mocked"?: boolean | null,"out_device_at"?: string | null,"out_kind"?: Database["public"]['Enums']["check_out_kind"] | null,"out_received_at"?: string | null,"passed"?: boolean,"payload_hash"?: string,"photo_window_ends_at"?: string,"pin_method"?: Database["public"]['Enums']["pin_method"] | null,"pin_status"?: Database["public"]['Enums']["site_pin_status"] | null,"pin_version"?: number | null,"point"?: unknown,"project_id"?: string,"received_at"?: string,"review_status"?: Database["public"]['Enums']["capture_review_status"],"updated_at"?: string,"uptime_ms_capture"?: number | null,"uptime_ms_upload"?: number | null,"worker_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "check_ins_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "check_ins_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "check_ins_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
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
                },"contract_events": {
                  Row: {
                    "actor_id": string | null,"contract_id": string,"created_at": string,"event": string,"id": string,"payload": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"contract_id": string,"created_at"?: string,"event": string,"id"?: string,"payload"?: NonNullable<Json>
                  }
                  Update: {
                    "actor_id"?: string | null,"contract_id"?: string,"created_at"?: string,"event"?: string,"id"?: string,"payload"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_events_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "activated_at": string | null,"application_id": string | null,"created_at": string,"crew_invite_id": string | null,"daily_rate_pesewas": number | null,"employer_fee_bps": number,"end_date": string | null,"end_reason": string | null,"ended_at": string | null,"hours_end": string,"hours_start": string,"id": string,"mode": Database["public"]['Enums']["contract_mode"],"monthly_salary_pesewas": number | null,"offer_id": string | null,"org_id": string,"origin": Database["public"]['Enums']["contract_origin"],"pay_basis": Database["public"]['Enums']["pay_basis"],"project_id": string,"start_date": string,"status": Database["public"]['Enums']["contract_status"],"terms": NonNullable<Json>,"trade_id": string,"updated_at": string,"weekly_wage_pesewas": number | null,"worker_fee_bps": number,"worker_id": string,"working_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string | null,"application_id"?: string | null,"created_at"?: string,"crew_invite_id"?: string | null,"daily_rate_pesewas"?: number | null,"employer_fee_bps"?: number,"end_date"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"hours_end": string,"hours_start": string,"id"?: string,"mode": Database["public"]['Enums']["contract_mode"],"monthly_salary_pesewas"?: number | null,"offer_id"?: string | null,"org_id": string,"origin": Database["public"]['Enums']["contract_origin"],"pay_basis": Database["public"]['Enums']["pay_basis"],"project_id": string,"start_date": string,"status": Database["public"]['Enums']["contract_status"],"terms": NonNullable<Json>,"trade_id": string,"updated_at"?: string,"weekly_wage_pesewas"?: number | null,"worker_fee_bps"?: number,"worker_id": string,"working_days": number
                  }
                  Update: {
                    "activated_at"?: string | null,"application_id"?: string | null,"created_at"?: string,"crew_invite_id"?: string | null,"daily_rate_pesewas"?: number | null,"employer_fee_bps"?: number,"end_date"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"hours_end"?: string,"hours_start"?: string,"id"?: string,"mode"?: Database["public"]['Enums']["contract_mode"],"monthly_salary_pesewas"?: number | null,"offer_id"?: string | null,"org_id"?: string,"origin"?: Database["public"]['Enums']["contract_origin"],"pay_basis"?: Database["public"]['Enums']["pay_basis"],"project_id"?: string,"start_date"?: string,"status"?: Database["public"]['Enums']["contract_status"],"terms"?: NonNullable<Json>,"trade_id"?: string,"updated_at"?: string,"weekly_wage_pesewas"?: number | null,"worker_fee_bps"?: number,"worker_id"?: string,"working_days"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contracts_crew_invite_id_fkey"
      columns: ["crew_invite_id"]
isOneToOne: true
      referencedRelation: "crew_invites"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_trade_id_fkey"
      columns: ["trade_id"]
isOneToOne: false
      referencedRelation: "trades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"crew_invites": {
                  Row: {
                    "created_at": string,"daily_rate_pesewas": number | null,"decline_reason": string | null,"ended_at": string | null,"expires_at": string,"hours_end": string,"hours_start": string,"id": string,"invited_by": string,"name_given": string | null,"pay_basis": Database["public"]['Enums']["pay_basis"],"phone_e164": string | null,"project_id": string,"sent_at": string,"start_date": string,"status": Database["public"]['Enums']["crew_invite_status"],"trade_id": string,"updated_at": string,"weekly_wage_pesewas": number | null,"worker_id": string | null,"working_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"daily_rate_pesewas"?: number | null,"decline_reason"?: string | null,"ended_at"?: string | null,"expires_at": string,"hours_end": string,"hours_start": string,"id": string,"invited_by": string,"name_given"?: string | null,"pay_basis": Database["public"]['Enums']["pay_basis"],"phone_e164"?: string | null,"project_id": string,"sent_at"?: string,"start_date": string,"status"?: Database["public"]['Enums']["crew_invite_status"],"trade_id": string,"updated_at"?: string,"weekly_wage_pesewas"?: number | null,"worker_id"?: string | null,"working_days": number
                  }
                  Update: {
                    "created_at"?: string,"daily_rate_pesewas"?: number | null,"decline_reason"?: string | null,"ended_at"?: string | null,"expires_at"?: string,"hours_end"?: string,"hours_start"?: string,"id"?: string,"invited_by"?: string,"name_given"?: string | null,"pay_basis"?: Database["public"]['Enums']["pay_basis"],"phone_e164"?: string | null,"project_id"?: string,"sent_at"?: string,"start_date"?: string,"status"?: Database["public"]['Enums']["crew_invite_status"],"trade_id"?: string,"updated_at"?: string,"weekly_wage_pesewas"?: number | null,"worker_id"?: string | null,"working_days"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "crew_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crew_invites_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crew_invites_trade_id_fkey"
      columns: ["trade_id"]
isOneToOne: false
      referencedRelation: "trades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crew_invites_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"document_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["document_status"],"to_state": Database["public"]['Enums']["document_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["document_status"],"to_state": Database["public"]['Enums']["document_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["document_status"],"to_state"?: Database["public"]['Enums']["document_status"]
                  }
                  Relationships: [
                    
                  ]
                },"documents": {
                  Row: {
                    "back_path": string | null,"created_at": string,"delete_after": string | null,"expires_on": string | null,"files_deleted_at": string | null,"front_path": string | null,"id": string,"label": string | null,"org_id": string | null,"owner_profile_id": string | null,"reject_code": Database["public"]['Enums']["document_reject_code"] | null,"reject_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["document_status"],"type": Database["public"]['Enums']["document_type"],"updated_at": string,"uploaded_by": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "back_path"?: string | null,"created_at"?: string,"delete_after"?: string | null,"expires_on"?: string | null,"files_deleted_at"?: string | null,"front_path"?: string | null,"id"?: string,"label"?: string | null,"org_id"?: string | null,"owner_profile_id"?: string | null,"reject_code"?: Database["public"]['Enums']["document_reject_code"] | null,"reject_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"type": Database["public"]['Enums']["document_type"],"updated_at"?: string,"uploaded_by"?: string,"version"?: number
                  }
                  Update: {
                    "back_path"?: string | null,"created_at"?: string,"delete_after"?: string | null,"expires_on"?: string | null,"files_deleted_at"?: string | null,"front_path"?: string | null,"id"?: string,"label"?: string | null,"org_id"?: string | null,"owner_profile_id"?: string | null,"reject_code"?: Database["public"]['Enums']["document_reject_code"] | null,"reject_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"type"?: Database["public"]['Enums']["document_type"],"updated_at"?: string,"uploaded_by"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_owner_profile_id_fkey"
      columns: ["owner_profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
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
                },"notification_prefs": {
                  Row: {
                    "channel": Database["public"]['Enums']["notification_channel"],"enabled": boolean,"profile_id": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["notification_channel"],"enabled": boolean,"profile_id"?: string,"type": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["notification_channel"],"enabled"?: boolean,"profile_id"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_prefs_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "attempts": number,"claim_id": string | null,"claimed_until": string | null,"created_at": string,"critical": boolean,"dedupe_key": string,"deliver_after": string,"email_status": Database["public"]['Enums']["delivery_status"],"id": string,"last_error": string | null,"org_invite_id": string | null,"payload": NonNullable<Json>,"push_status": Database["public"]['Enums']["delivery_status"],"read_at": string | null,"recipient_id": string | null,"sms_status": Database["public"]['Enums']["delivery_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"claim_id"?: string | null,"claimed_until"?: string | null,"created_at"?: string,"critical"?: boolean,"dedupe_key": string,"deliver_after"?: string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"last_error"?: string | null,"org_invite_id"?: string | null,"payload"?: NonNullable<Json>,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_id"?: string | null,"sms_status"?: Database["public"]['Enums']["delivery_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"claim_id"?: string | null,"claimed_until"?: string | null,"created_at"?: string,"critical"?: boolean,"dedupe_key"?: string,"deliver_after"?: string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"last_error"?: string | null,"org_invite_id"?: string | null,"payload"?: NonNullable<Json>,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_id"?: string | null,"sms_status"?: Database["public"]['Enums']["delivery_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_org_invite_id_fkey"
      columns: ["org_invite_id"]
isOneToOne: false
      referencedRelation: "org_invites"
      referencedColumns: ["id"]
    },{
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
                },"org_cards": {
                  Row: {
                    "logo_path": string | null,"name": string | null,"org_id": string,"place_id": string | null,"type": Database["public"]['Enums']["org_type"],"updated_at": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "logo_path"?: string | null,"name"?: string | null,"org_id": string,"place_id"?: string | null,"type": Database["public"]['Enums']["org_type"],"updated_at"?: string,"verified"?: boolean
                  }
                  Update: {
                    "logo_path"?: string | null,"name"?: string | null,"org_id"?: string,"place_id"?: string | null,"type"?: Database["public"]['Enums']["org_type"],"updated_at"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_cards_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_cards_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"org_invites": {
                  Row: {
                    "accepted_by": string | null,"contact_deleted_at": string | null,"created_at": string,"email": string | null,"ended_at": string | null,"expires_at": string,"id": string,"invited_by": string,"org_id": string,"phone_e164": string | null,"role": Database["public"]['Enums']["org_role"],"sent_at": string,"status": Database["public"]['Enums']["org_invite_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_by"?: string | null,"contact_deleted_at"?: string | null,"created_at"?: string,"email"?: string | null,"ended_at"?: string | null,"expires_at": string,"id": string,"invited_by": string,"org_id": string,"phone_e164"?: string | null,"role": Database["public"]['Enums']["org_role"],"sent_at"?: string,"status"?: Database["public"]['Enums']["org_invite_status"],"updated_at"?: string
                  }
                  Update: {
                    "accepted_by"?: string | null,"contact_deleted_at"?: string | null,"created_at"?: string,"email"?: string | null,"ended_at"?: string | null,"expires_at"?: string,"id"?: string,"invited_by"?: string,"org_id"?: string,"phone_e164"?: string | null,"role"?: Database["public"]['Enums']["org_role"],"sent_at"?: string,"status"?: Database["public"]['Enums']["org_invite_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_invites_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_invites_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"org_members": {
                  Row: {
                    "created_at": string,"joined_at": string,"org_id": string,"profile_id": string,"role": Database["public"]['Enums']["org_role"],"status": Database["public"]['Enums']["org_member_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"joined_at"?: string,"org_id": string,"profile_id": string,"role": Database["public"]['Enums']["org_role"],"status"?: Database["public"]['Enums']["org_member_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"joined_at"?: string,"org_id"?: string,"profile_id"?: string,"role"?: Database["public"]['Enums']["org_role"],"status"?: Database["public"]['Enums']["org_member_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_members_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_members_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "address_text": string | null,"created_at": string,"created_by": string,"description": string | null,"id": string,"industry": string | null,"logo_path": string | null,"name": string | null,"place_id": string | null,"project_types": (Database["public"]['Enums']["org_project_type"])[],"registration_number": string | null,"size": Database["public"]['Enums']["org_size"] | null,"tin": string | null,"type": Database["public"]['Enums']["org_type"],"updated_at": string,"verification_status": Database["public"]['Enums']["org_verification_status"],"verified_at": string | null,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_text"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"id"?: string,"industry"?: string | null,"logo_path"?: string | null,"name"?: string | null,"place_id"?: string | null,"project_types"?: (Database["public"]['Enums']["org_project_type"])[],"registration_number"?: string | null,"size"?: Database["public"]['Enums']["org_size"] | null,"tin"?: string | null,"type": Database["public"]['Enums']["org_type"],"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["org_verification_status"],"verified_at"?: string | null,"website"?: string | null
                  }
                  Update: {
                    "address_text"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"id"?: string,"industry"?: string | null,"logo_path"?: string | null,"name"?: string | null,"place_id"?: string | null,"project_types"?: (Database["public"]['Enums']["org_project_type"])[],"registration_number"?: string | null,"size"?: Database["public"]['Enums']["org_size"] | null,"tin"?: string | null,"type"?: Database["public"]['Enums']["org_type"],"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["org_verification_status"],"verified_at"?: string | null,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "organizations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organizations_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_spot_references": {
                  Row: {
                    "approved_by": string | null,"created_at": string,"id": string,"photo_id": string,"reason": string | null,"spot_id": string,"status": Database["public"]['Enums']["spot_reference_status"],"updated_at": string,"valid_from": string | null,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"created_at"?: string,"id"?: string,"photo_id": string,"reason"?: string | null,"spot_id": string,"status"?: Database["public"]['Enums']["spot_reference_status"],"updated_at"?: string,"valid_from"?: string | null,"valid_to"?: string | null
                  }
                  Update: {
                    "approved_by"?: string | null,"created_at"?: string,"id"?: string,"photo_id"?: string,"reason"?: string | null,"spot_id"?: string,"status"?: Database["public"]['Enums']["spot_reference_status"],"updated_at"?: string,"valid_from"?: string | null,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_spot_references_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photo_spot_references_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: true
      referencedRelation: "photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photo_spot_references_spot_id_fkey"
      columns: ["spot_id"]
isOneToOne: false
      referencedRelation: "photo_spots"
      referencedColumns: ["id"]
    }
                  ]
                },"photo_spot_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["photo_spot_status"],"to_state": Database["public"]['Enums']["photo_spot_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["photo_spot_status"],"to_state": Database["public"]['Enums']["photo_spot_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["photo_spot_status"],"to_state"?: Database["public"]['Enums']["photo_spot_status"]
                  }
                  Relationships: [
                    
                  ]
                },"photo_spots": {
                  Row: {
                    "approved_by": string | null,"created_at": string,"current_reference_id": string | null,"id": string,"name": string,"project_id": string,"proposed_by": string,"reason": string | null,"sort": number,"status": Database["public"]['Enums']["photo_spot_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"created_at"?: string,"current_reference_id"?: string | null,"id"?: string,"name": string,"project_id": string,"proposed_by": string,"reason"?: string | null,"sort"?: number,"status"?: Database["public"]['Enums']["photo_spot_status"],"updated_at"?: string
                  }
                  Update: {
                    "approved_by"?: string | null,"created_at"?: string,"current_reference_id"?: string | null,"id"?: string,"name"?: string,"project_id"?: string,"proposed_by"?: string,"reason"?: string | null,"sort"?: number,"status"?: Database["public"]['Enums']["photo_spot_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_spots_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photo_spots_current_reference_id_fkey"
      columns: ["current_reference_id"]
isOneToOne: false
      referencedRelation: "photo_spot_references"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photo_spots_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photo_spots_proposed_by_fkey"
      columns: ["proposed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"photos": {
                  Row: {
                    "anchor_device_at": string | null,"anchor_server_at": string | null,"anchor_uptime_ms": number | null,"bytes": number,"caption": string | null,"check_in_id": string,"completed_at": string | null,"contract_id": string,"created_at": string,"device_at": string,"device_at_upload": string | null,"ghana_date": string,"height": number,"id": string,"is_reference": boolean,"payload_hash": string,"payment_item_id": string | null,"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"],"sha256": string,"spot_id": string | null,"storage_path": string,"updated_at": string,"upload_status": Database["public"]['Enums']["photo_upload_status"],"uptime_ms_capture": number | null,"uptime_ms_upload": number | null,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "anchor_device_at"?: string | null,"anchor_server_at"?: string | null,"anchor_uptime_ms"?: number | null,"bytes": number,"caption"?: string | null,"check_in_id": string,"completed_at"?: string | null,"contract_id": string,"created_at"?: string,"device_at": string,"device_at_upload"?: string | null,"ghana_date": string,"height": number,"id": string,"is_reference"?: boolean,"payload_hash": string,"payment_item_id"?: string | null,"project_id": string,"received_at"?: string,"review_status"?: Database["public"]['Enums']["capture_review_status"],"sha256": string,"spot_id"?: string | null,"storage_path": string,"updated_at"?: string,"upload_status"?: Database["public"]['Enums']["photo_upload_status"],"uptime_ms_capture"?: number | null,"uptime_ms_upload"?: number | null,"width": number
                  }
                  Update: {
                    "anchor_device_at"?: string | null,"anchor_server_at"?: string | null,"anchor_uptime_ms"?: number | null,"bytes"?: number,"caption"?: string | null,"check_in_id"?: string,"completed_at"?: string | null,"contract_id"?: string,"created_at"?: string,"device_at"?: string,"device_at_upload"?: string | null,"ghana_date"?: string,"height"?: number,"id"?: string,"is_reference"?: boolean,"payload_hash"?: string,"payment_item_id"?: string | null,"project_id"?: string,"received_at"?: string,"review_status"?: Database["public"]['Enums']["capture_review_status"],"sha256"?: string,"spot_id"?: string | null,"storage_path"?: string,"updated_at"?: string,"upload_status"?: Database["public"]['Enums']["photo_upload_status"],"uptime_ms_capture"?: number | null,"uptime_ms_upload"?: number | null,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "photos_check_in_id_fkey"
      columns: ["check_in_id"]
isOneToOne: false
      referencedRelation: "check_ins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photos_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photos_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photos_spot_id_fkey"
      columns: ["spot_id"]
isOneToOne: false
      referencedRelation: "photo_spots"
      referencedColumns: ["id"]
    }
                  ]
                },"places": {
                  Row: {
                    "created_at": string,"district": string | null,"geonames_id": number | null,"id": string,"kind": Database["public"]['Enums']["place_kind"],"name": string,"point": unknown,"population": number | null,"region": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"district"?: string | null,"geonames_id"?: number | null,"id"?: string,"kind": Database["public"]['Enums']["place_kind"],"name": string,"point": unknown,"population"?: number | null,"region": string
                  }
                  Update: {
                    "created_at"?: string,"district"?: string | null,"geonames_id"?: number | null,"id"?: string,"kind"?: Database["public"]['Enums']["place_kind"],"name"?: string,"point"?: unknown,"population"?: number | null,"region"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active_role": Database["public"]['Enums']["app_role"] | null,"age_confirmed_at": string | null,"area_place_id": string | null,"created_at": string,"deleted_at": string | null,"email": string | null,"full_name": string | null,"home_point": unknown,"id": string,"is_employer": boolean,"is_worker": boolean,"languages": (string)[],"phone_e164": string | null,"phone_region": string | null,"portrait_path": string | null,"quiet_end": string,"quiet_start": string,"status": Database["public"]['Enums']["profile_status"],"time_zone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_role"?: Database["public"]['Enums']["app_role"] | null,"age_confirmed_at"?: string | null,"area_place_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"home_point"?: unknown,"id": string,"is_employer"?: boolean,"is_worker"?: boolean,"languages"?: (string)[],"phone_e164"?: string | null,"phone_region"?: never,"portrait_path"?: string | null,"quiet_end"?: string,"quiet_start"?: string,"status"?: Database["public"]['Enums']["profile_status"],"time_zone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active_role"?: Database["public"]['Enums']["app_role"] | null,"age_confirmed_at"?: string | null,"area_place_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"home_point"?: unknown,"id"?: string,"is_employer"?: boolean,"is_worker"?: boolean,"languages"?: (string)[],"phone_e164"?: string | null,"phone_region"?: never,"portrait_path"?: string | null,"quiet_end"?: string,"quiet_start"?: string,"status"?: Database["public"]['Enums']["profile_status"],"time_zone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_area_place_id_fkey"
      columns: ["area_place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "accuracy_threshold_m": number,"address_text": string | null,"approx_point": unknown,"created_at": string,"created_by": string,"end_date": string | null,"geofence_m": number,"ghanapost_gps": string | null,"id": string,"is_pilot": boolean,"name": string,"org_id": string,"pin_version": number,"place_id": string | null,"site_lead_contract_id": string | null,"site_pin_accuracy_m": number | null,"site_pin_status": Database["public"]['Enums']["site_pin_status"],"site_point": unknown,"start_date": string | null,"status": Database["public"]['Enums']["project_status"],"updated_at": string,"working_days": number,"working_hours_end": string,"working_hours_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_threshold_m"?: number,"address_text"?: string | null,"approx_point"?: unknown,"created_at"?: string,"created_by": string,"end_date"?: string | null,"geofence_m"?: number,"ghanapost_gps"?: string | null,"id": string,"is_pilot"?: boolean,"name": string,"org_id": string,"pin_version"?: number,"place_id"?: string | null,"site_lead_contract_id"?: string | null,"site_pin_accuracy_m"?: number | null,"site_pin_status"?: Database["public"]['Enums']["site_pin_status"],"site_point"?: unknown,"start_date"?: string | null,"status"?: Database["public"]['Enums']["project_status"],"updated_at"?: string,"working_days": number,"working_hours_end": string,"working_hours_start": string
                  }
                  Update: {
                    "accuracy_threshold_m"?: number,"address_text"?: string | null,"approx_point"?: unknown,"created_at"?: string,"created_by"?: string,"end_date"?: string | null,"geofence_m"?: number,"ghanapost_gps"?: string | null,"id"?: string,"is_pilot"?: boolean,"name"?: string,"org_id"?: string,"pin_version"?: number,"place_id"?: string | null,"site_lead_contract_id"?: string | null,"site_pin_accuracy_m"?: number | null,"site_pin_status"?: Database["public"]['Enums']["site_pin_status"],"site_point"?: unknown,"start_date"?: string | null,"status"?: Database["public"]['Enums']["project_status"],"updated_at"?: string,"working_days"?: number,"working_hours_end"?: string,"working_hours_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_place_id_fkey"
      columns: ["place_id"]
isOneToOne: false
      referencedRelation: "places"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_site_lead_contract_id_fkey"
      columns: ["site_lead_contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    }
                  ]
                },"public_holidays": {
                  Row: {
                    "day": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"name": string
                  }
                  Update: {
                    "day"?: string,"name"?: string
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
                },"review_item_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["review_item_status"],"to_state": Database["public"]['Enums']["review_item_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["review_item_status"],"to_state": Database["public"]['Enums']["review_item_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["review_item_status"],"to_state"?: Database["public"]['Enums']["review_item_status"]
                  }
                  Relationships: [
                    
                  ]
                },"review_items": {
                  Row: {
                    "check_in_id": string | null,"contract_id": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"id": string,"photo_id": string | null,"project_id": string,"reasons": (string)[],"status": Database["public"]['Enums']["review_item_status"],"subject": Database["public"]['Enums']["capture_subject"],"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "check_in_id"?: string | null,"contract_id": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"photo_id"?: string | null,"project_id": string,"reasons": (string)[],"status"?: Database["public"]['Enums']["review_item_status"],"subject": Database["public"]['Enums']["capture_subject"],"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "check_in_id"?: string | null,"contract_id"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"photo_id"?: string | null,"project_id"?: string,"reasons"?: (string)[],"status"?: Database["public"]['Enums']["review_item_status"],"subject"?: Database["public"]['Enums']["capture_subject"],"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_items_check_in_id_fkey"
      columns: ["check_in_id"]
isOneToOne: false
      referencedRelation: "check_ins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_items_contract_id_fkey"
      columns: ["contract_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_items_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_items_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_items_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "created_at": string,"key": string,"public": boolean,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"public"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"public"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"site_pin_changes": {
                  Row: {
                    "accuracy_m": number | null,"confirmed_by": string | null,"created_at": string,"fix_count": number | null,"id": string,"method": Database["public"]['Enums']["pin_method"],"new_point": unknown,"old_point": unknown,"pin_version": number,"project_id": string,"proposed_by": string | null,"reason": string | null,"rejected_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"confirmed_by"?: string | null,"created_at"?: string,"fix_count"?: number | null,"id"?: string,"method": Database["public"]['Enums']["pin_method"],"new_point"?: unknown,"old_point"?: unknown,"pin_version": number,"project_id": string,"proposed_by"?: string | null,"reason"?: string | null,"rejected_by"?: string | null
                  }
                  Update: {
                    "accuracy_m"?: number | null,"confirmed_by"?: string | null,"created_at"?: string,"fix_count"?: number | null,"id"?: string,"method"?: Database["public"]['Enums']["pin_method"],"new_point"?: unknown,"old_point"?: unknown,"pin_version"?: number,"project_id"?: string,"proposed_by"?: string | null,"reason"?: string | null,"rejected_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "site_pin_changes_confirmed_by_fkey"
      columns: ["confirmed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_pin_changes_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_pin_changes_proposed_by_fkey"
      columns: ["proposed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_pin_changes_rejected_by_fkey"
      columns: ["rejected_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"site_pin_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["site_pin_status"],"to_state": Database["public"]['Enums']["site_pin_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["site_pin_status"],"to_state": Database["public"]['Enums']["site_pin_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["site_pin_status"],"to_state"?: Database["public"]['Enums']["site_pin_status"]
                  }
                  Relationships: [
                    
                  ]
                },"skills": {
                  Row: {
                    "created_at": string,"created_by": string | null,"custom_name": string | null,"id": string,"is_custom": boolean,"moderation_status": Database["public"]['Enums']["skill_status"],"name_key": string | null,"sort": number | null,"trade_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"custom_name"?: string | null,"id"?: string,"is_custom"?: boolean,"moderation_status"?: Database["public"]['Enums']["skill_status"],"name_key"?: string | null,"sort"?: number | null,"trade_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"custom_name"?: string | null,"id"?: string,"is_custom"?: boolean,"moderation_status"?: Database["public"]['Enums']["skill_status"],"name_key"?: string | null,"sort"?: number | null,"trade_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skills_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "skills_trade_id_fkey"
      columns: ["trade_id"]
isOneToOne: false
      referencedRelation: "trades"
      referencedColumns: ["id"]
    }
                  ]
                },"spot_reference_transitions": {
                  Row: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["spot_reference_status"],"to_state": Database["public"]['Enums']["spot_reference_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"command": string,"from_state": Database["public"]['Enums']["spot_reference_status"],"to_state": Database["public"]['Enums']["spot_reference_status"]
                  }
                  Update: {
                    "actor"?: string,"command"?: string,"from_state"?: Database["public"]['Enums']["spot_reference_status"],"to_state"?: Database["public"]['Enums']["spot_reference_status"]
                  }
                  Relationships: [
                    
                  ]
                },"trades": {
                  Row: {
                    "active": boolean,"aliases": (string)[],"created_at": string,"glyph_key": string,"id": string,"name_key": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"aliases"?: (string)[],"created_at"?: string,"glyph_key": string,"id"?: string,"name_key": string,"slug": string,"sort": number
                  }
                  Update: {
                    "active"?: boolean,"aliases"?: (string)[],"created_at"?: string,"glyph_key"?: string,"id"?: string,"name_key"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"work_history": {
                  Row: {
                    "company_or_project": string,"created_at": string,"id": string,"role": string,"town": string | null,"updated_at": string,"worker_id": string,"years": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_or_project": string,"created_at"?: string,"id"?: string,"role": string,"town"?: string | null,"updated_at"?: string,"worker_id": string,"years": number
                  }
                  Update: {
                    "company_or_project"?: string,"created_at"?: string,"id"?: string,"role"?: string,"town"?: string | null,"updated_at"?: string,"worker_id"?: string,"years"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_history_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"worker_cards": {
                  Row: {
                    "area_label": string | null,"badges": (string)[],"completed_contracts": number,"full_name": string | null,"languages": (string)[],"other_certificates": (string)[],"portrait_path": string | null,"published": boolean,"rating_average": number | null,"rating_count": number,"skills": NonNullable<Json>,"trades": NonNullable<Json>,"updated_at": string,"worker_id": string,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_label"?: string | null,"badges"?: (string)[],"completed_contracts"?: number,"full_name"?: string | null,"languages"?: (string)[],"other_certificates"?: (string)[],"portrait_path"?: string | null,"published"?: boolean,"rating_average"?: number | null,"rating_count"?: number,"skills"?: NonNullable<Json>,"trades"?: NonNullable<Json>,"updated_at"?: string,"worker_id": string,"years_experience"?: number | null
                  }
                  Update: {
                    "area_label"?: string | null,"badges"?: (string)[],"completed_contracts"?: number,"full_name"?: string | null,"languages"?: (string)[],"other_certificates"?: (string)[],"portrait_path"?: string | null,"published"?: boolean,"rating_average"?: number | null,"rating_count"?: number,"skills"?: NonNullable<Json>,"trades"?: NonNullable<Json>,"updated_at"?: string,"worker_id"?: string,"years_experience"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "worker_cards_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"worker_profiles": {
                  Row: {
                    "availability": Database["public"]['Enums']["worker_availability"],"available_from": string | null,"busy_until": string | null,"completeness_pct": number,"created_at": string,"expected_daily_pesewas": number | null,"expected_monthly_pesewas": number | null,"job_types": (Database["public"]['Enums']["job_type"])[],"missing": (string)[],"notes": string | null,"profile_id": string,"published_at": string | null,"travel_radius_km": number | null,"updated_at": string,"working_days": number,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "availability"?: Database["public"]['Enums']["worker_availability"],"available_from"?: string | null,"busy_until"?: string | null,"completeness_pct"?: number,"created_at"?: string,"expected_daily_pesewas"?: number | null,"expected_monthly_pesewas"?: number | null,"job_types"?: (Database["public"]['Enums']["job_type"])[],"missing"?: (string)[],"notes"?: string | null,"profile_id": string,"published_at"?: string | null,"travel_radius_km"?: number | null,"updated_at"?: string,"working_days"?: number,"years_experience"?: number | null
                  }
                  Update: {
                    "availability"?: Database["public"]['Enums']["worker_availability"],"available_from"?: string | null,"busy_until"?: string | null,"completeness_pct"?: number,"created_at"?: string,"expected_daily_pesewas"?: number | null,"expected_monthly_pesewas"?: number | null,"job_types"?: (Database["public"]['Enums']["job_type"])[],"missing"?: (string)[],"notes"?: string | null,"profile_id"?: string,"published_at"?: string | null,"travel_radius_km"?: number | null,"updated_at"?: string,"working_days"?: number,"years_experience"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "worker_profiles_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"worker_skills": {
                  Row: {
                    "created_at": string,"skill_id": string,"worker_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"skill_id": string,"worker_id": string
                  }
                  Update: {
                    "created_at"?: string,"skill_id"?: string,"worker_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "worker_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "worker_skills_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"worker_trades": {
                  Row: {
                    "created_at": string,"is_primary": boolean,"trade_id": string,"worker_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_primary": boolean,"trade_id": string,"worker_id": string
                  }
                  Update: {
                    "created_at"?: string,"is_primary"?: boolean,"trade_id"?: string,"worker_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "worker_trades_trade_id_fkey"
      columns: ["trade_id"]
isOneToOne: false
      referencedRelation: "trades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "worker_trades_worker_id_fkey"
      columns: ["worker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_org_invite":
{ Args: { "p_id": string }; Returns: {
              "accepted_by": string | null,
"contact_deleted_at": string | null,
"created_at": string,
"email": string | null,
"ended_at": string | null,
"expires_at": string,
"id": string,
"invited_by": string,
"org_id": string,
"phone_e164": string | null,
"role": Database["public"]['Enums']["org_role"],
"sent_at": string,
"status": Database["public"]['Enums']["org_invite_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_custom_skill":
{ Args: { "p_name": string,"p_trade_id": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"custom_name": string | null,
"id": string,
"is_custom": boolean,
"moderation_status": Database["public"]['Enums']["skill_status"],
"name_key": string | null,
"sort": number | null,
"trade_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "skills"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_make_org_owner":
{ Args: { "p_org_id": string,"p_profile_id": string,"p_reason": string }; Returns: {
              "created_at": string,
"joined_at": string,
"org_id": string,
"profile_id": string,
"role": Database["public"]['Enums']["org_role"],
"status": Database["public"]['Enums']["org_member_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_ownerless_companies":
{ Args: Record<PropertyKey, never>; Returns: {
              "joined_at": string,"member_id": string,"member_name": string,"member_role": Database["public"]['Enums']["org_role"],"org_id": string,"org_name": string
            }[]
                           },
"approve_photo_spot":
{ Args: { "p_command_id": string,"p_expected_status": Database["public"]['Enums']["photo_spot_status"],"p_id": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_spot_reference":
{ Args: { "p_command_id": string,"p_expected_status": Database["public"]['Enums']["spot_reference_status"],"p_id": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"begin_photo":
{ Args: { "p_anchor_device_at": string,"p_anchor_server_at": string,"p_anchor_uptime_ms": number,"p_bytes": number,"p_caption": string,"p_check_in_id": string,"p_device_at": string,"p_height": number,"p_id": string,"p_sha256": string,"p_spot_id": string,"p_uptime_ms_capture": number,"p_width": number }; Returns: {
              "bytes": number,"caption": string,"check_in_id": string,"clock_minutes_out": number,"contract_id": string,"device_at": string,"ghana_date": string,"id": string,"is_reference": boolean,"notices": (string)[],"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"],"spot_id": string,"storage_path": string,"upload_status": Database["public"]['Enums']["photo_upload_status"]
            }[]
                           },
"begin_reference_photo":
{ Args: { "p_anchor_device_at": string,"p_anchor_server_at": string,"p_anchor_uptime_ms": number,"p_bytes": number,"p_device_at": string,"p_height": number,"p_id": string,"p_sha256": string,"p_spot_id": string,"p_uptime_ms_capture": number,"p_width": number }; Returns: {
              "bytes": number,"caption": string,"check_in_id": string,"clock_minutes_out": number,"contract_id": string,"device_at": string,"ghana_date": string,"id": string,"is_reference": boolean,"notices": (string)[],"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"],"spot_id": string,"storage_path": string,"upload_status": Database["public"]['Enums']["photo_upload_status"]
            }[]
                           },
"claim_notifications":
{ Args: { "p_claim_id": string,"p_limit"?: number }; Returns: {
              "attempts": number,"critical": boolean,"email": string,"email_status": Database["public"]['Enums']["delivery_status"],"id": string,"payload": Json,"phone_e164": string,"push_status": Database["public"]['Enums']["delivery_status"],"push_tokens": (string)[],"sms_status": Database["public"]['Enums']["delivery_status"],"type": string
            }[]
                           },
"claim_storage_deletions":
{ Args: { "p_claim_id": string,"p_limit"?: number }; Returns: {
              "bucket_id": string,"name": string
            }[]
                           },
"complete_photo":
{ Args: { "p_device_at_upload": string,"p_id": string,"p_uptime_ms_upload": number }; Returns: {
              "bytes": number,"caption": string,"check_in_id": string,"clock_minutes_out": number,"contract_id": string,"device_at": string,"ghana_date": string,"id": string,"is_reference": boolean,"notices": (string)[],"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"],"spot_id": string,"storage_path": string,"upload_status": Database["public"]['Enums']["photo_upload_status"]
            }[]
                           },
"confirm_age":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_role": Database["public"]['Enums']["app_role"] | null,
"age_confirmed_at": string | null,
"area_place_id": string | null,
"created_at": string,
"deleted_at": string | null,
"email": string | null,
"full_name": string | null,
"home_point": unknown,
"id": string,
"is_employer": boolean,
"is_worker": boolean,
"languages": (string)[],
"phone_e164": string | null,
"phone_region": string | null,
"portrait_path": string | null,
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
"confirm_crew_invite":
{ Args: { "p_id": string }; Returns: {
              "activated_at": string | null,
"application_id": string | null,
"created_at": string,
"crew_invite_id": string | null,
"daily_rate_pesewas": number | null,
"employer_fee_bps": number,
"end_date": string | null,
"end_reason": string | null,
"ended_at": string | null,
"hours_end": string,
"hours_start": string,
"id": string,
"mode": Database["public"]['Enums']["contract_mode"],
"monthly_salary_pesewas": number | null,
"offer_id": string | null,
"org_id": string,
"origin": Database["public"]['Enums']["contract_origin"],
"pay_basis": Database["public"]['Enums']["pay_basis"],
"project_id": string,
"start_date": string,
"status": Database["public"]['Enums']["contract_status"],
"terms": NonNullable<Json>,
"trade_id": string,
"updated_at": string,
"weekly_wage_pesewas": number | null,
"worker_fee_bps": number,
"worker_id": string,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "contracts"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_site_pin":
{ Args: { "p_command_id": string,"p_expected_version": number,"p_id": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"contract_overview":
{ Args: { "p_contract_id": string }; Returns: Json
                           },
"create_project":
{ Args: { "p_address_text": string,"p_ghanapost_gps": string,"p_id": string,"p_name": string,"p_place_id": string,"p_start_date": string,"p_working_days": number,"p_working_hours_end": string,"p_working_hours_start": string,"p_your_name"?: string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_project_v2":
{ Args: { "p_address_text": string,"p_end_date"?: string,"p_ghanapost_gps": string,"p_id": string,"p_name": string,"p_org_id"?: string,"p_place_id": string,"p_start_date": string,"p_working_days": number,"p_working_hours_end": string,"p_working_hours_start": string,"p_your_name"?: string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"custom_access_token_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"decide_review_item":
{ Args: { "p_command_id": string,"p_decision": Database["public"]['Enums']["review_item_status"],"p_expected_version": number,"p_id": string,"p_note": string }; Returns: {
              "check_in_id": string | null,
"contract_id": string,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"decision_note": string | null,
"id": string,
"photo_id": string | null,
"project_id": string,
"reasons": (string)[],
"status": Database["public"]['Enums']["review_item_status"],
"subject": Database["public"]['Enums']["capture_subject"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "review_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"decide_review_stretch":
{ Args: { "p_command_id": string,"p_decision": Database["public"]['Enums']["review_item_status"],"p_items": Json,"p_note": string }; Returns: number
                           },
"decline_crew_invite":
{ Args: { "p_id": string,"p_reason": string }; Returns: undefined
                           },
"decline_org_invite":
{ Args: { "p_id": string }; Returns: {
              "accepted_by": string | null,
"contact_deleted_at": string | null,
"created_at": string,
"email": string | null,
"ended_at": string | null,
"expires_at": string,
"id": string,
"invited_by": string,
"org_id": string,
"phone_e164": string | null,
"role": Database["public"]['Enums']["org_role"],
"sent_at": string,
"status": Database["public"]['Enums']["org_invite_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_account":
{ Args: { "p_profile_id": string }; Returns: undefined
                           },
"drop_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"end_contract":
{ Args: { "p_id": string,"p_outcome": Database["public"]['Enums']["contract_status"],"p_reason": string }; Returns: {
              "activated_at": string | null,
"application_id": string | null,
"created_at": string,
"crew_invite_id": string | null,
"daily_rate_pesewas": number | null,
"employer_fee_bps": number,
"end_date": string | null,
"end_reason": string | null,
"ended_at": string | null,
"hours_end": string,
"hours_start": string,
"id": string,
"mode": Database["public"]['Enums']["contract_mode"],
"monthly_salary_pesewas": number | null,
"offer_id": string | null,
"org_id": string,
"origin": Database["public"]['Enums']["contract_origin"],
"pay_basis": Database["public"]['Enums']["pay_basis"],
"project_id": string,
"start_date": string,
"status": Database["public"]['Enums']["contract_status"],
"terms": NonNullable<Json>,
"trade_id": string,
"updated_at": string,
"weekly_wage_pesewas": number | null,
"worker_fee_bps": number,
"worker_id": string,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "contracts"
        isOneToOne: true
        isSetofReturn: false
      } },
"invite_crew_member":
{ Args: { "p_daily_rate_pesewas": number,"p_hours_end": string,"p_hours_start": string,"p_id": string,"p_name_given": string,"p_pay_basis": Database["public"]['Enums']["pay_basis"],"p_phone_e164": string,"p_project_id": string,"p_start_date": string,"p_trade_id": string,"p_weekly_wage_pesewas": number,"p_working_days": number }; Returns: {
              "created_at": string,
"daily_rate_pesewas": number | null,
"decline_reason": string | null,
"ended_at": string | null,
"expires_at": string,
"hours_end": string,
"hours_start": string,
"id": string,
"invited_by": string,
"name_given": string | null,
"pay_basis": Database["public"]['Enums']["pay_basis"],
"phone_e164": string | null,
"project_id": string,
"sent_at": string,
"start_date": string,
"status": Database["public"]['Enums']["crew_invite_status"],
"trade_id": string,
"updated_at": string,
"weekly_wage_pesewas": number | null,
"worker_id": string | null,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "crew_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"invite_member":
{ Args: { "p_email"?: string,"p_id": string,"p_org_id": string,"p_phone_e164"?: string,"p_role": Database["public"]['Enums']["org_role"] }; Returns: {
              "accepted_by": string | null,
"contact_deleted_at": string | null,
"created_at": string,
"email": string | null,
"ended_at": string | null,
"expires_at": string,
"id": string,
"invited_by": string,
"org_id": string,
"phone_e164": string | null,
"role": Database["public"]['Enums']["org_role"],
"sent_at": string,
"status": Database["public"]['Enums']["org_invite_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"lenient_week_readout":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"marked_check_ins":
{ Args: { "p_since": string }; Returns: Json
                           },
"move_site_pin":
{ Args: { "p_command_id": string,"p_expected_version": number,"p_id": string,"p_lat": number,"p_lng": number,"p_reason": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"my_company_handovers":
{ Args: Record<PropertyKey, never>; Returns: {
              "has_team": boolean,"org_id": string,"org_name": string,"successor_id": string,"successor_name": string
            }[]
                           },
"my_crew_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "client_name": string,"daily_rate_pesewas": number,"expires_at": string,"hours_end": string,"hours_start": string,"id": string,"pay_basis": Database["public"]['Enums']["pay_basis"],"place_name": string,"project_id": string,"project_name": string,"region": string,"start_date": string,"trade_key": string,"weekly_wage_pesewas": number,"working_days": number
            }[]
                           },
"my_org_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "expires_at": string,"id": string,"invited_by_name": string,"logo_path": string,"org_id": string,"org_name": string,"org_type": Database["public"]['Enums']["org_type"],"role": Database["public"]['Enums']["org_role"],"verified": boolean
            }[]
                           },
"my_work":
{ Args: Record<PropertyKey, never>; Returns: {
              "client_name": string,"contract_id": string,"daily_rate_pesewas": number,"hours_end": string,"hours_start": string,"mode": Database["public"]['Enums']["contract_mode"],"pay_basis": Database["public"]['Enums']["pay_basis"],"place_name": string,"project_id": string,"project_name": string,"region": string,"start_date": string,"trade_key": string,"weekly_wage_pesewas": number,"working_days": number
            }[]
                           },
"org_required_documents":
{ Args: { "p_org_id": string }; Returns: {
              "document_id": string,"status": Database["public"]['Enums']["document_status"],"type": Database["public"]['Enums']["document_type"]
            }[]
                           },
"org_team":
{ Args: { "p_org_id": string }; Returns: {
              "full_name": string,"joined_at": string,"profile_id": string,"role": Database["public"]['Enums']["org_role"]
            }[]
                           },
"place_pin_by_hand":
{ Args: { "p_command_id": string,"p_expected_version": number,"p_id": string,"p_lat": number,"p_lng": number }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"project_crew":
{ Args: { "p_project_id": string }; Returns: {
              "contract_status": Database["public"]['Enums']["contract_status"],"created_at": string,"daily_rate_pesewas": number,"expires_at": string,"id": string,"name_given": string,"pay_basis": Database["public"]['Enums']["pay_basis"],"status": Database["public"]['Enums']["crew_invite_status"],"superseded": boolean,"trade_key": string,"weekly_wage_pesewas": number
            }[]
                           },
"project_overview":
{ Args: { "p_ghana_date": string,"p_project_id": string }; Returns: Json
                           },
"propose_photo_spot":
{ Args: { "p_id": string,"p_name": string,"p_project_id": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"propose_site_pin":
{ Args: { "p_accuracy_m": number,"p_command_id": string,"p_expected_version": number,"p_fix_count": number,"p_id": string,"p_lat": number,"p_lng": number }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"public_settings":
{ Args: Record<PropertyKey, never>; Returns: {
              "key": string,"value": Json
            }[]
                           },
"publish_worker_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "area_label": string | null,
"badges": (string)[],
"completed_contracts": number,
"full_name": string | null,
"languages": (string)[],
"other_certificates": (string)[],
"portrait_path": string | null,
"published": boolean,
"rating_average": number | null,
"rating_count": number,
"skills": NonNullable<Json>,
"trades": NonNullable<Json>,
"updated_at": string,
"worker_id": string,
"years_experience": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "worker_cards"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_check_in":
{ Args: { "p_accuracy_m": number,"p_anchor_device_at": string,"p_anchor_server_at": string,"p_anchor_uptime_ms": number,"p_contract_id": string,"p_device_at": string,"p_device_at_upload": string,"p_device_model": string,"p_fix_at": string,"p_id": string,"p_lat": number,"p_lng": number,"p_mocked": boolean,"p_uptime_ms_capture": number,"p_uptime_ms_upload": number }; Returns: {
              "accuracy_m": number,"clock_minutes_out": number,"contract_id": string,"device_at": string,"distance_m": number,"ghana_date": string,"id": string,"notices": (string)[],"out_device_at": string,"out_kind": Database["public"]['Enums']["check_out_kind"],"out_received_at": string,"passed": boolean,"photo_window_ends_at": string,"pin_method": Database["public"]['Enums']["pin_method"],"pin_status": Database["public"]['Enums']["site_pin_status"],"pin_version": number,"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"]
            }[]
                           },
"record_check_out":
{ Args: { "p_command_id": string,"p_device_at": string,"p_id": string }; Returns: {
              "accuracy_m": number,"clock_minutes_out": number,"contract_id": string,"device_at": string,"distance_m": number,"ghana_date": string,"id": string,"notices": (string)[],"out_device_at": string,"out_kind": Database["public"]['Enums']["check_out_kind"],"out_received_at": string,"passed": boolean,"photo_window_ends_at": string,"pin_method": Database["public"]['Enums']["pin_method"],"pin_status": Database["public"]['Enums']["site_pin_status"],"pin_version": number,"project_id": string,"received_at": string,"review_status": Database["public"]['Enums']["capture_review_status"]
            }[]
                           },
"record_failed_pin_capture":
{ Args: { "p_accuracy_m": number,"p_command_id": string,"p_fix_count": number,"p_id": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_job_run":
{ Args: { "p_counts"?: Json,"p_error_code"?: string,"p_job": string,"p_ok": boolean,"p_started_at": string }; Returns: undefined
                           },
"redeem_dispatch_token":
{ Args: { "p_function": string,"p_token": string }; Returns: boolean
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"reject_photo_spot":
{ Args: { "p_command_id": string,"p_expected_status": Database["public"]['Enums']["photo_spot_status"],"p_id": string,"p_reason": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"reject_site_pin":
{ Args: { "p_command_id": string,"p_expected_version": number,"p_id": string,"p_reason": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"reject_spot_reference":
{ Args: { "p_command_id": string,"p_expected_status": Database["public"]['Enums']["spot_reference_status"],"p_id": string,"p_reason": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"remove_document":
{ Args: { "p_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_org_id": string,"p_profile_id": string }; Returns: {
              "created_at": string,
"joined_at": string,
"org_id": string,
"profile_id": string,
"role": Database["public"]['Enums']["org_role"],
"status": Database["public"]['Enums']["org_member_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"remove_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"reopen_review_item":
{ Args: { "p_command_id": string,"p_expected_version": number,"p_id": string,"p_reason": string }; Returns: {
              "check_in_id": string | null,
"contract_id": string,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"decision_note": string | null,
"id": string,
"photo_id": string | null,
"project_id": string,
"reasons": (string)[],
"status": Database["public"]['Enums']["review_item_status"],
"subject": Database["public"]['Enums']["capture_subject"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "review_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"report_notification":
{ Args: { "p_claim_id": string,"p_email"?: Database["public"]['Enums']["delivery_status"],"p_error"?: string,"p_id": string,"p_push"?: Database["public"]['Enums']["delivery_status"],"p_sms"?: Database["public"]['Enums']["delivery_status"] }; Returns: undefined
                           },
"report_storage_deletions":
{ Args: { "p_claim_id": string }; Returns: number
                           },
"resend_crew_invite":
{ Args: { "p_id": string }; Returns: {
              "created_at": string,
"daily_rate_pesewas": number | null,
"decline_reason": string | null,
"ended_at": string | null,
"expires_at": string,
"hours_end": string,
"hours_start": string,
"id": string,
"invited_by": string,
"name_given": string | null,
"pay_basis": Database["public"]['Enums']["pay_basis"],
"phone_e164": string | null,
"project_id": string,
"sent_at": string,
"start_date": string,
"status": Database["public"]['Enums']["crew_invite_status"],
"trade_id": string,
"updated_at": string,
"weekly_wage_pesewas": number | null,
"worker_id": string | null,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "crew_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"resend_invite":
{ Args: { "p_id": string }; Returns: {
              "accepted_by": string | null,
"contact_deleted_at": string | null,
"created_at": string,
"email": string | null,
"ended_at": string | null,
"expires_at": string,
"id": string,
"invited_by": string,
"org_id": string,
"phone_e164": string | null,
"role": Database["public"]['Enums']["org_role"],
"sent_at": string,
"status": Database["public"]['Enums']["org_invite_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"retire_photo_spot":
{ Args: { "p_command_id": string,"p_expected_status": Database["public"]['Enums']["photo_spot_status"],"p_id": string,"p_reason": string }; Returns: {
              "approved_by": string | null,
"created_at": string,
"current_reference_id": string | null,
"id": string,
"name": string,
"project_id": string,
"proposed_by": string,
"reason": string | null,
"sort": number,
"status": Database["public"]['Enums']["photo_spot_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "photo_spots"
        isOneToOne: true
        isSetofReturn: false
      } },
"review_document":
{ Args: { "p_command_id": string,"p_decision": Database["public"]['Enums']["document_status"],"p_expected_version": number,"p_id": string,"p_note": string,"p_reject_code": Database["public"]['Enums']["document_reject_code"] }; Returns: {
              "back_path": string | null,
"created_at": string,
"delete_after": string | null,
"expires_on": string | null,
"files_deleted_at": string | null,
"front_path": string | null,
"id": string,
"label": string | null,
"org_id": string | null,
"owner_profile_id": string | null,
"reject_code": Database["public"]['Enums']["document_reject_code"] | null,
"reject_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": Database["public"]['Enums']["document_status"],
"type": Database["public"]['Enums']["document_type"],
"updated_at": string,
"uploaded_by": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"review_queue":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"review_status":
{ Args: { "p_id": string,"p_subject": Database["public"]['Enums']["capture_subject"] }; Returns: {
              "decision_note": string,"status": Database["public"]['Enums']["review_item_status"]
            }[]
                           },
"search_places":
{ Args: { "p_query": string }; Returns: {
              "district": string,"id": string,"name": string,"region": string
            }[]
                           },
"server_time":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"set_availability":
{ Args: { "p_availability": Database["public"]['Enums']["worker_availability"],"p_busy_until": string }; Returns: {
              "availability": Database["public"]['Enums']["worker_availability"],
"available_from": string | null,
"busy_until": string | null,
"completeness_pct": number,
"created_at": string,
"expected_daily_pesewas": number | null,
"expected_monthly_pesewas": number | null,
"job_types": (Database["public"]['Enums']["job_type"])[],
"missing": (string)[],
"notes": string | null,
"profile_id": string,
"published_at": string | null,
"travel_radius_km": number | null,
"updated_at": string,
"working_days": number,
"years_experience": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "worker_profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_member_role":
{ Args: { "p_org_id": string,"p_profile_id": string,"p_role": Database["public"]['Enums']["org_role"] }; Returns: {
              "created_at": string,
"joined_at": string,
"org_id": string,
"profile_id": string,
"role": Database["public"]['Enums']["org_role"],
"status": Database["public"]['Enums']["org_member_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_organization_logo":
{ Args: { "p_org_id": string,"p_path": string }; Returns: {
              "address_text": string | null,
"created_at": string,
"created_by": string,
"description": string | null,
"id": string,
"industry": string | null,
"logo_path": string | null,
"name": string | null,
"place_id": string | null,
"project_types": (Database["public"]['Enums']["org_project_type"])[],
"registration_number": string | null,
"size": Database["public"]['Enums']["org_size"] | null,
"tin": string | null,
"type": Database["public"]['Enums']["org_type"],
"updated_at": string,
"verification_status": Database["public"]['Enums']["org_verification_status"],
"verified_at": string | null,
"website": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_project_pilot":
{ Args: { "p_id": string,"p_is_pilot": boolean }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_site_lead":
{ Args: { "p_command_id": string,"p_contract_id": string,"p_expected_lead": string,"p_id": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_up_organization":
{ Args: { "p_name"?: string,"p_type": Database["public"]['Enums']["org_type"] }; Returns: {
              "address_text": string | null,
"created_at": string,
"created_by": string,
"description": string | null,
"id": string,
"industry": string | null,
"logo_path": string | null,
"name": string | null,
"place_id": string | null,
"project_types": (Database["public"]['Enums']["org_project_type"])[],
"registration_number": string | null,
"size": Database["public"]['Enums']["org_size"] | null,
"tin": string | null,
"type": Database["public"]['Enums']["org_type"],
"updated_at": string,
"verification_status": Database["public"]['Enums']["org_verification_status"],
"verified_at": string | null,
"website": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"site_pin_review":
{ Args: { "p_project_id": string }; Returns: Json
                           },
"spot_days":
{ Args: { "p_before"?: string,"p_limit"?: number,"p_spot_id": string }; Returns: Json
                           },
"spot_reviews":
{ Args: { "p_project_id": string }; Returns: Json
                           },
"switch_role":
{ Args: { "p_role": Database["public"]['Enums']["app_role"] }; Returns: {
              "active_role": Database["public"]['Enums']["app_role"] | null,
"age_confirmed_at": string | null,
"area_place_id": string | null,
"created_at": string,
"deleted_at": string | null,
"email": string | null,
"full_name": string | null,
"home_point": unknown,
"id": string,
"is_employer": boolean,
"is_worker": boolean,
"languages": (string)[],
"phone_e164": string | null,
"phone_region": string | null,
"portrait_path": string | null,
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
                           },
"unpublish_worker_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "area_label": string | null,
"badges": (string)[],
"completed_contracts": number,
"full_name": string | null,
"languages": (string)[],
"other_certificates": (string)[],
"portrait_path": string | null,
"published": boolean,
"rating_average": number | null,
"rating_count": number,
"skills": NonNullable<Json>,
"trades": NonNullable<Json>,
"updated_at": string,
"worker_id": string,
"years_experience": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "worker_cards"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_organization":
{ Args: { "p_address_text": string,"p_description": string,"p_industry": string,"p_name": string,"p_org_id": string,"p_place_id": string,"p_project_types": (Database["public"]['Enums']["org_project_type"])[],"p_registration_number": string,"p_size": Database["public"]['Enums']["org_size"],"p_tin": string,"p_website": string }; Returns: {
              "address_text": string | null,
"created_at": string,
"created_by": string,
"description": string | null,
"id": string,
"industry": string | null,
"logo_path": string | null,
"name": string | null,
"place_id": string | null,
"project_types": (Database["public"]['Enums']["org_project_type"])[],
"registration_number": string | null,
"size": Database["public"]['Enums']["org_size"] | null,
"tin": string | null,
"type": Database["public"]['Enums']["org_type"],
"updated_at": string,
"verification_status": Database["public"]['Enums']["org_verification_status"],
"verified_at": string | null,
"website": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_project":
{ Args: { "p_address_text": string,"p_ghanapost_gps": string,"p_id": string,"p_name": string,"p_place_id": string,"p_start_date": string,"p_working_days": number,"p_working_hours_end": string,"p_working_hours_start": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_project_v2":
{ Args: { "p_address_text": string,"p_end_date": string,"p_ghanapost_gps": string,"p_id": string,"p_name": string,"p_place_id": string,"p_start_date": string,"p_working_days": number,"p_working_hours_end": string,"p_working_hours_start": string }; Returns: {
              "accuracy_threshold_m": number,
"address_text": string | null,
"approx_point": unknown,
"created_at": string,
"created_by": string,
"end_date": string | null,
"geofence_m": number,
"ghanapost_gps": string | null,
"id": string,
"is_pilot": boolean,
"name": string,
"org_id": string,
"pin_version": number,
"place_id": string | null,
"site_lead_contract_id": string | null,
"site_pin_accuracy_m": number | null,
"site_pin_status": Database["public"]['Enums']["site_pin_status"],
"site_point": unknown,
"start_date": string | null,
"status": Database["public"]['Enums']["project_status"],
"updated_at": string,
"working_days": number,
"working_hours_end": string,
"working_hours_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"withdraw_consent":
{ Args: { "p_kind": Database["public"]['Enums']["consent_kind"] }; Returns: undefined
                           },
"withdraw_crew_invite":
{ Args: { "p_id": string }; Returns: {
              "created_at": string,
"daily_rate_pesewas": number | null,
"decline_reason": string | null,
"ended_at": string | null,
"expires_at": string,
"hours_end": string,
"hours_start": string,
"id": string,
"invited_by": string,
"name_given": string | null,
"pay_basis": Database["public"]['Enums']["pay_basis"],
"phone_e164": string | null,
"project_id": string,
"sent_at": string,
"start_date": string,
"status": Database["public"]['Enums']["crew_invite_status"],
"trade_id": string,
"updated_at": string,
"weekly_wage_pesewas": number | null,
"worker_id": string | null,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "crew_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"withdraw_invite":
{ Args: { "p_id": string }; Returns: {
              "accepted_by": string | null,
"contact_deleted_at": string | null,
"created_at": string,
"email": string | null,
"ended_at": string | null,
"expires_at": string,
"id": string,
"invited_by": string,
"org_id": string,
"phone_e164": string | null,
"role": Database["public"]['Enums']["org_role"],
"sent_at": string,
"status": Database["public"]['Enums']["org_invite_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "org_invites"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "app_role": "worker"|"employer","audit_actor_kind": "user"|"admin"|"system","capture_review_status": "none"|"held"|"accepted"|"kept_flagged"|"rejected","capture_subject": "check_in"|"photo","check_out_kind": "manual"|"auto_end_of_hours"|"auto_12h","consent_kind": "terms"|"privacy"|"location_at_check_in"|"site_photos","contract_mode": "standard"|"pilot","contract_origin": "offer"|"pilot_record","contract_status": "draft"|"awaiting_signatures"|"active"|"completed"|"terminated"|"voided","crew_invite_status": "sent"|"confirmed"|"declined"|"withdrawn"|"expired","delivery_status": "none"|"pending"|"sending"|"sent"|"failed","document_reject_code": "blurred"|"cut_off"|"glare"|"selfie_mismatch"|"expired_document"|"wrong_document"|"name_mismatch"|"other","document_status": "pending"|"approved"|"rejected"|"expired","document_type": "ghana_card"|"passport"|"selfie"|"nvti_cert"|"site_safety_card"|"other_cert"|"business_registration"|"tin_certificate"|"director_id"|"insurance"|"licence"|"other","job_type": "full_time"|"contract"|"day_labour","notification_channel": "push"|"email","org_invite_status": "pending"|"accepted"|"declined"|"withdrawn"|"expired","org_member_status": "invited"|"active"|"removed","org_project_type": "houses"|"flats"|"commercial"|"roads_and_civil"|"renovation"|"industrial"|"maintenance"|"installations"|"vehicle_repairs"|"fabrication","org_role": "owner"|"admin"|"hiring_manager"|"site_supervisor","org_size": "one"|"two_to_ten"|"eleven_to_fifty"|"fifty_one_to_two_hundred"|"over_two_hundred","org_type": "company"|"individual","org_verification_status": "unverified"|"pending"|"approved"|"rejected","pay_basis": "daily"|"weekly"|"monthly"|"fixed","photo_spot_status": "proposed"|"live"|"rejected"|"retired","photo_upload_status": "pending"|"complete","pin_method": "gps"|"map"|"ghanapost","place_kind": "town"|"area","profile_status": "active"|"suspended"|"deleted","project_status": "active"|"closed","review_item_status": "open"|"accepted"|"kept_flagged"|"rejected","site_pin_status": "none"|"proposed"|"confirmed","skill_status": "approved"|"pending"|"rejected","spot_reference_status": "proposed"|"approved"|"rejected","worker_availability": "available_now"|"busy_until"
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
            "app_role": ["worker", "employer"],"audit_actor_kind": ["user", "admin", "system"],"capture_review_status": ["none", "held", "accepted", "kept_flagged", "rejected"],"capture_subject": ["check_in", "photo"],"check_out_kind": ["manual", "auto_end_of_hours", "auto_12h"],"consent_kind": ["terms", "privacy", "location_at_check_in", "site_photos"],"contract_mode": ["standard", "pilot"],"contract_origin": ["offer", "pilot_record"],"contract_status": ["draft", "awaiting_signatures", "active", "completed", "terminated", "voided"],"crew_invite_status": ["sent", "confirmed", "declined", "withdrawn", "expired"],"delivery_status": ["none", "pending", "sending", "sent", "failed"],"document_reject_code": ["blurred", "cut_off", "glare", "selfie_mismatch", "expired_document", "wrong_document", "name_mismatch", "other"],"document_status": ["pending", "approved", "rejected", "expired"],"document_type": ["ghana_card", "passport", "selfie", "nvti_cert", "site_safety_card", "other_cert", "business_registration", "tin_certificate", "director_id", "insurance", "licence", "other"],"job_type": ["full_time", "contract", "day_labour"],"notification_channel": ["push", "email"],"org_invite_status": ["pending", "accepted", "declined", "withdrawn", "expired"],"org_member_status": ["invited", "active", "removed"],"org_project_type": ["houses", "flats", "commercial", "roads_and_civil", "renovation", "industrial", "maintenance", "installations", "vehicle_repairs", "fabrication"],"org_role": ["owner", "admin", "hiring_manager", "site_supervisor"],"org_size": ["one", "two_to_ten", "eleven_to_fifty", "fifty_one_to_two_hundred", "over_two_hundred"],"org_type": ["company", "individual"],"org_verification_status": ["unverified", "pending", "approved", "rejected"],"pay_basis": ["daily", "weekly", "monthly", "fixed"],"photo_spot_status": ["proposed", "live", "rejected", "retired"],"photo_upload_status": ["pending", "complete"],"pin_method": ["gps", "map", "ghanapost"],"place_kind": ["town", "area"],"profile_status": ["active", "suspended", "deleted"],"project_status": ["active", "closed"],"review_item_status": ["open", "accepted", "kept_flagged", "rejected"],"site_pin_status": ["none", "proposed", "confirmed"],"skill_status": ["approved", "pending", "rejected"],"spot_reference_status": ["proposed", "approved", "rejected"],"worker_availability": ["available_now", "busy_until"]
          }
        }
} as const
