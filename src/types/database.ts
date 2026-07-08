export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          name: string;
          password_hash: string;
          role: 'admin' | 'user';
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['users']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['users']['Insert']>;
      };
      projects: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          location: string | null;
          description: string;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['projects']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['projects']['Insert']>;
      };
      flights: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          flight_date: string | null;
          pilot_name: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['flights']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['flights']['Insert']>;
      };
      images: {
        Row: {
          id: string;
          project_id: string;
          flight_id: string | null;
          filename: string | null;
          file_path: string;
          storage_path: string | null;
          latitude: number | null;
          longitude: number | null;
          altitude: number | null;
          captured_at: string | null;
          notes: string | null;
          source: 'manual' | 'drone';
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['images']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['images']['Insert']>;
      };
      processing_jobs: {
        Row: {
          id: string;
          project_id: string;
          status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
          orthomosaic_path: string | null;
          error_message: string | null;
          progress: number;
          created_at: string;
          started_at: string | null;
          completed_at: string | null;
        };
        Insert: Omit<Database['public']['Tables']['processing_jobs']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['processing_jobs']['Insert']>;
      };
      orthomosaics: {
        Row: {
          id: string;
          project_id: string;
          processing_job_id: string | null;
          file_path: string;
          bounds_geometry: string | null;
          resolution: number | null;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['orthomosaics']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['orthomosaics']['Insert']>;
      };
      boundaries: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          geometry: string;
          area_sqm: number;
          area_hectares: number;
          area_acres: number;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['boundaries']['Row'], 'id' | 'created_at' | 'area_sqm' | 'area_hectares' | 'area_acres'>;
        Update: Partial<Database['public']['Tables']['boundaries']['Insert']>;
      };
      survey_results: {
        Row: {
          id: string;
          boundary_id: string;
          area_sqm: number;
          area_hectares: number;
          area_acres: number;
          technical_description: string | null;
          coordinates_json: unknown;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['survey_results']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['survey_results']['Insert']>;
      };
    };
  };
}
