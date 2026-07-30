export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      sessions: {
        Row: {
          session_id: string
          vehicle_id: string
          driver_id: string
          start_time: string
          end_time: string | null
          max_fatigue: number
          alert_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          session_id: string
          vehicle_id: string
          driver_id: string
          start_time?: string
          end_time?: string | null
          max_fatigue?: number
          alert_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          session_id?: string
          vehicle_id?: string
          driver_id?: string
          start_time?: string
          end_time?: string | null
          max_fatigue?: number
          alert_count?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      metrics_summary: {
        Row: {
          id: string
          session_id: string | null
          ts: string
          avg_ear: number | null
          avg_mar: number | null
          avg_pitch: number | null
          perclos: number | null
          blink_freq: number | null
          fatigue_score: number | null
          fatigue_level: number | null
          fatigue_label: string | null
          illumination: string | null
          time_on_task: number | null
          monotony_index: number | null
          payload: Json
          created_at: string
        }
        Insert: {
          id?: string
          session_id?: string | null
          ts?: string
          avg_ear?: number | null
          avg_mar?: number | null
          avg_pitch?: number | null
          perclos?: number | null
          blink_freq?: number | null
          fatigue_score?: number | null
          fatigue_level?: number | null
          fatigue_label?: string | null
          illumination?: string | null
          time_on_task?: number | null
          monotony_index?: number | null
          payload?: Json
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string | null
          ts?: string
          avg_ear?: number | null
          avg_mar?: number | null
          avg_pitch?: number | null
          perclos?: number | null
          blink_freq?: number | null
          fatigue_score?: number | null
          fatigue_level?: number | null
          fatigue_label?: string | null
          illumination?: string | null
          time_on_task?: number | null
          monotony_index?: number | null
          payload?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "metrics_summary_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      events: {
        Row: {
          id: string
          session_id: string | null
          ts: string
          event_type: string
          severity_level: number | null
          param_id: string | null
          param_value: number | null
          duration_ms: number | null
          fatigue_score: number | null
          payload: Json
          created_at: string
        }
        Insert: {
          id?: string
          session_id?: string | null
          ts?: string
          event_type: string
          severity_level?: number | null
          param_id?: string | null
          param_value?: number | null
          duration_ms?: number | null
          fatigue_score?: number | null
          payload?: Json
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string | null
          ts?: string
          event_type?: string
          severity_level?: number | null
          param_id?: string | null
          param_value?: number | null
          duration_ms?: number | null
          fatigue_score?: number | null
          payload?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      emergency_alerts: {
        Row: {
          id: string
          session_id: string | null
          ts: string
          emergency_type: string
          trigger_params: Json
          duration_seconds: number | null
          resolved_at: string | null
          resolution_type: string | null
          payload: Json
          created_at: string
        }
        Insert: {
          id?: string
          session_id?: string | null
          ts?: string
          emergency_type: string
          trigger_params?: Json
          duration_seconds?: number | null
          resolved_at?: string | null
          resolution_type?: string | null
          payload?: Json
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string | null
          ts?: string
          emergency_type?: string
          trigger_params?: Json
          duration_seconds?: number | null
          resolved_at?: string | null
          resolution_type?: string | null
          payload?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_alerts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      telemetry_raw: {
        Row: {
          id: number
          session_id: string | null
          ts: string
          vehicle_id: string | null
          driver_id: string | null
          payload: Json
          created_at: string
        }
        Insert: {
          id?: number
          session_id?: string | null
          ts?: string
          vehicle_id?: string | null
          driver_id?: string | null
          payload: Json
          created_at?: string
        }
        Update: {
          id?: number
          session_id?: string | null
          ts?: string
          vehicle_id?: string | null
          driver_id?: string | null
          payload?: Json
          created_at?: string
        }
        Relationships: []
      }
      devices: {
        Row: {
          id: string
          device_code: string
          user_id: string | null
          name: string | null
          vehicle_id: string | null
          driver_id: string | null
          last_seen_at: string | null
          claimed_at: string | null
          fleet_number: string | null
          disabled_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          device_code: string
          user_id?: string | null
          name?: string | null
          vehicle_id?: string | null
          driver_id?: string | null
          last_seen_at?: string | null
          claimed_at?: string | null
          fleet_number?: string | null
          disabled_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          device_code?: string
          user_id?: string | null
          name?: string | null
          vehicle_id?: string | null
          driver_id?: string | null
          last_seen_at?: string | null
          claimed_at?: string | null
          fleet_number?: string | null
          disabled_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      drivers: {
        Row: {
          id: string
          driver_code: string
          name: string | null
          license_number: string | null
          phone: string | null
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          driver_code: string
          name?: string | null
          license_number?: string | null
          phone?: string | null
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          driver_code?: string
          name?: string | null
          license_number?: string | null
          phone?: string | null
          status?: string
          created_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          email: string
          full_name: string | null
          role: string
          company_name: string | null
          allowed_views: string[] | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          full_name?: string | null
          role?: string
          company_name?: string | null
          allowed_views?: string[] | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          full_name?: string | null
          role?: string
          company_name?: string | null
          allowed_views?: string[] | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      driver_daily_metrics: {
        Row: {
          driver_id: string
          day: string
          minutes: number
          avg_fatigue: number
          max_fatigue: number
          min_level_2: number
          min_level_3: number
          min_level_4: number
        }
        Relationships: []
      }
    }
    Functions: {
      claim_device: {
        Args: { p_device_code: string; p_name?: string | null }
        Returns: Json
      }
      device_heartbeat: {
        Args: {
          p_device_code: string
          p_vehicle_id?: string | null
          p_driver_id?: string | null
        }
        Returns: undefined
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

type DefaultSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof Database
}
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof Database },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof Database
}
  ? Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
