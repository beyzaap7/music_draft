
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"id": number,"song_id": string | null,"target": NonNullable<Json>,"team_id": string,"verb": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: never,"song_id"?: string | null,"target"?: NonNullable<Json>,"team_id": string,"verb": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: never,"song_id"?: string | null,"target"?: NonNullable<Json>,"team_id"?: string,"verb"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activity_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "created_at": string,"day": string,"id": string,"status": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"id"?: string,"status": string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"id"?: string,"status"?: string,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "at_sec": number | null,"author_id": string | null,"body": string,"created_at": string,"id": string,"lyric_idea_id": string | null,"recording_id": string | null,"section_id": string | null,"song_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at_sec"?: number | null,"author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"lyric_idea_id"?: string | null,"recording_id"?: string | null,"section_id"?: string | null,"song_id": string,"team_id": string
                  }
                  Update: {
                    "at_sec"?: number | null,"author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"lyric_idea_id"?: string | null,"recording_id"?: string | null,"section_id"?: string | null,"song_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_lyric_idea_id_fkey"
      columns: ["lyric_idea_id"]
isOneToOne: false
      referencedRelation: "lyric_ideas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_recording_id_fkey"
      columns: ["recording_id"]
isOneToOne: false
      referencedRelation: "recordings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string,"revoked_at": string | null,"team_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by": string,"revoked_at"?: string | null,"team_id": string,"token"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"revoked_at"?: string | null,"team_id"?: string,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"lyric_ideas": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"id": string,"is_selected": boolean,"section_id": string,"team_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"id"?: string,"is_selected"?: boolean,"section_id": string,"team_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"id"?: string,"is_selected"?: boolean,"section_id"?: string,"team_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lyric_ideas_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lyric_ideas_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "display_name": string | null,"id": string,"last_team_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name"?: string | null,"id": string,"last_team_id"?: string | null
                  }
                  Update: {
                    "display_name"?: string | null,"id"?: string,"last_team_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_last_team_fk"
      columns: ["last_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"recordings": {
                  Row: {
                    "author_id": string | null,"created_at": string,"duration_sec": number,"id": string,"is_selected": boolean,"label": string | null,"mime": string,"section_id": string | null,"size_bytes": number,"song_id": string,"status": string,"storage_path": string,"team_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"created_at"?: string,"duration_sec": number,"id"?: string,"is_selected"?: boolean,"label"?: string | null,"mime": string,"section_id"?: string | null,"size_bytes": number,"song_id": string,"status"?: string,"storage_path": string,"team_id": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"created_at"?: string,"duration_sec"?: number,"id"?: string,"is_selected"?: boolean,"label"?: string | null,"mime"?: string,"section_id"?: string | null,"size_bytes"?: number,"song_id"?: string,"status"?: string,"storage_path"?: string,"team_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recordings_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordings_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordings_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"sections": {
                  Row: {
                    "bars_per_chord": number,"chords": string,"created_at": string,"created_by": string,"id": string,"kind": string,"label": string | null,"melody_range": string | null,"position": number,"rhythm_density": string | null,"song_id": string,"team_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bars_per_chord"?: number,"chords"?: string,"created_at"?: string,"created_by": string,"id"?: string,"kind": string,"label"?: string | null,"melody_range"?: string | null,"position": number,"rhythm_density"?: string | null,"song_id": string,"team_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bars_per_chord"?: number,"chords"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"label"?: string | null,"melody_range"?: string | null,"position"?: number,"rhythm_density"?: string | null,"song_id"?: string,"team_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sections_song_id_fkey"
      columns: ["song_id"]
isOneToOne: false
      referencedRelation: "songs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sections_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"songs": {
                  Row: {
                    "bpm": number | null,"created_at": string,"created_by": string,"deleted_at": string | null,"deleted_by": string | null,"id": string,"key": string | null,"status": string,"team_id": string,"title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bpm"?: number | null,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"key"?: string | null,"status"?: string,"team_id": string,"title": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bpm"?: number | null,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"key"?: string | null,"status"?: string,"team_id"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "songs_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"storage_cleanup": {
                  Row: {
                    "created_at": string,"path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"path": string
                  }
                  Update: {
                    "created_at"?: string,"path"?: string
                  }
                  Relationships: [
                    
                  ]
                },"team_members": {
                  Row: {
                    "joined_at": string,"role": string,"role_label": string | null,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"role": string,"role_label"?: string | null,"team_id": string,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"role"?: string,"role_label"?: string | null,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string,"plan": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id": string,"plan"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"plan"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_token": string }; Returns: string
                           },
"apply_section_chords":
{ Args: { "p_bars": number,"p_chords": string,"p_expected_bars": number,"p_expected_chords": string,"p_id": string }; Returns: Json
                           },
"begin_recording":
{ Args: { "p_duration": number,"p_id"?: string,"p_label": string,"p_mime": string,"p_section": string,"p_size": number,"p_song"?: string }; Returns: {
              "id": string,"storage_path": string
            }[]
                           },
"berlin_day":
{ Args: { "ts": string }; Returns: string
                           },
"can_read_recording":
{ Args: { "p_name": string }; Returns: boolean
                           },
"can_upload_recording":
{ Args: { "p_name": string }; Returns: boolean
                           },
"create_team":
{ Args: { "p_name": string }; Returns: string
                           },
"finish_ai_call":
{ Args: { "p_id": string,"p_ok": boolean }; Returns: undefined
                           },
"finish_recording":
{ Args: { "p_id": string }; Returns: undefined
                           },
"is_team_member":
{ Args: { "team": string }; Returns: boolean
                           },
"is_team_owner":
{ Args: { "team": string }; Returns: boolean
                           },
"move_section":
{ Args: { "p_dir": number,"p_section": string }; Returns: undefined
                           },
"peek_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"place_section":
{ Args: { "p_index": number,"p_section": string }; Returns: undefined
                           },
"purge_trash":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"recording_ext":
{ Args: { "p_mime": string }; Returns: string
                           },
"remove_member":
{ Args: { "p_team": string,"p_user": string }; Returns: undefined
                           },
"reserve_ai_call":
{ Args: { "p_team": string }; Returns: string
                           },
"restore_song":
{ Args: { "p_song": string }; Returns: undefined
                           },
"save_field":
{ Args: { "p_expected": string,"p_field": string,"p_id": string,"p_next": string,"p_table": string }; Returns: Json
                           },
"section_target":
{ Args: { "p_section": string }; Returns: Json
                           },
"select_lyric":
{ Args: { "p_lyric": string,"p_selected": boolean }; Returns: undefined
                           },
"select_recording":
{ Args: { "p_id": string,"p_selected": boolean }; Returns: undefined
                           },
"shares_team_with":
{ Args: { "other": string }; Returns: boolean
                           },
"song_is_trashed":
{ Args: { "p_song": string }; Returns: boolean
                           },
"team_ai_limit_internal":
{ Args: { "p_team": string }; Returns: number
                           },
"team_song_limit":
{ Args: { "p_team": string }; Returns: number
                           },
"team_storage_limit":
{ Args: { "p_team": string }; Returns: number
                           },
"team_storage_limit_internal":
{ Args: { "p_team": string }; Returns: number
                           },
"team_storage_used":
{ Args: { "p_exclude"?: string,"p_team": string }; Returns: number
                           },
"team_usage":
{ Args: { "p_team": string }; Returns: Json
                           },
"trash_song":
{ Args: { "p_song": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
