export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      banned_users: {
        Row: {
          banned_at: string | null
          expires_at: string | null
          id: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          banned_at?: string | null
          expires_at?: string | null
          id?: string
          reason?: string | null
          user_id: string
        }
        Update: {
          banned_at?: string | null
          expires_at?: string | null
          id?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: []
      }
      blocked_ips: {
        Row: {
          blocked_at: string | null
          id: string
          ip_address: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          id?: string
          ip_address: string
          reason?: string | null
        }
        Update: {
          blocked_at?: string | null
          id?: string
          ip_address?: string
          reason?: string | null
        }
        Relationships: []
      }
      friend_requests: {
        Row: {
          created_at: string
          from_user_id: string
          id: string
          status: string
          to_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_user_id: string
          id?: string
          status?: string
          to_user_id: string
        }
        Update: {
          created_at?: string
          from_user_id?: string
          id?: string
          status?: string
          to_user_id?: string
        }
        Relationships: []
      }
      friendships: {
        Row: {
          created_at: string
          id: string
          user1_id: string
          user2_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user1_id: string
          user2_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user1_id?: string
          user2_id?: string
        }
        Relationships: []
      }
      game_history: {
        Row: {
          elo_after: number
          elo_before: number
          elo_change: number
          game_session_id: string | null
          id: string
          is_winner: boolean
          map_size: string | null
          placement: number
          played_at: string
          player_count: number
          points: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          elo_after: number
          elo_before: number
          elo_change: number
          game_session_id?: string | null
          id?: string
          is_winner?: boolean
          map_size?: string | null
          placement: number
          played_at?: string
          player_count: number
          points?: number
          user_id: string
        }
        Update: {
          elo_after?: number
          elo_before?: number
          elo_change?: number
          game_session_id?: string | null
          id?: string
          is_winner?: boolean
          map_size?: string | null
          placement?: number
          played_at?: string
          player_count?: number
          points?: number
          user_id?: string
        }
        Relationships: []
      }
      game_sessions: {
        Row: {
          ai_player_count: number
          created_at: string | null
          ended_at: string | null
          final_state: Json | null
          host_name: string
          id: string
          is_public: boolean
          is_ranked: boolean
          lobby_name: string | null
          map_size: string | null
          player_count: number
          room_code: string
          started_at: string | null
          status: string
          winner_name: string | null
        }
        ComputedFields: never
        Insert: {
          ai_player_count?: number
          created_at?: string | null
          ended_at?: string | null
          final_state?: Json | null
          host_name: string
          id?: string
          is_public?: boolean
          is_ranked?: boolean
          lobby_name?: string | null
          map_size?: string | null
          player_count?: number
          room_code: string
          started_at?: string | null
          status?: string
          winner_name?: string | null
        }
        Update: {
          ai_player_count?: number
          created_at?: string | null
          ended_at?: string | null
          final_state?: Json | null
          host_name?: string
          id?: string
          is_public?: boolean
          is_ranked?: boolean
          lobby_name?: string | null
          map_size?: string | null
          player_count?: number
          room_code?: string
          started_at?: string | null
          status?: string
          winner_name?: string | null
        }
        Relationships: []
      }
      known_visitors: {
        Row: {
          first_seen_at: string | null
          id: string
          ip_address: string
          last_seen_at: string | null
          visit_count: number | null
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string | null
          id?: string
          ip_address: string
          last_seen_at?: string | null
          visit_count?: number | null
        }
        Update: {
          first_seen_at?: string | null
          id?: string
          ip_address?: string
          last_seen_at?: string | null
          visit_count?: number | null
        }
        Relationships: []
      }
      player_sessions: {
        Row: {
          city: string | null
          client_id: string | null
          country: string | null
          game_session_id: string | null
          id: string
          ip_address: string | null
          is_returning: boolean | null
          joined_at: string | null
          player_name: string
          region: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          client_id?: string | null
          country?: string | null
          game_session_id?: string | null
          id?: string
          ip_address?: string | null
          is_returning?: boolean | null
          joined_at?: string | null
          player_name: string
          region?: string | null
        }
        Update: {
          city?: string | null
          client_id?: string | null
          country?: string | null
          game_session_id?: string | null
          id?: string
          ip_address?: string | null
          is_returning?: boolean | null
          joined_at?: string | null
          player_name?: string
          region?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_sessions_game_session_id_fkey"
            columns: ["game_session_id"]
            isOneToOne: false
            referencedRelation: "game_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          elo: number
          friend_code: string | null
          games_played: number
          games_won: number
          id: string
          losses: number
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          elo?: number
          friend_code?: string | null
          games_played?: number
          games_won?: number
          id: string
          losses?: number
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          elo?: number
          friend_code?: string | null
          games_played?: number
          games_won?: number
          id?: string
          losses?: number
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
