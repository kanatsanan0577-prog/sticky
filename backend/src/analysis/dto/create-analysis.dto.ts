export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export interface CreateZoneDto {
  name: string;
  area: string;
  trapCount: number;
  insectCount: number;
  riskLevel: RiskLevel;
}

export interface CreateAnalysisDto {
  imageName: string;
  modelName: string;
  confidence: number;
  notes?: string;
  zone?: string;
  trapId?: string;
  zones: CreateZoneDto[];
}
