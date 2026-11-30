import { BadRequestException, Injectable, InternalServerErrorException, NotFoundException } from "@nestjs/common";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { PrismaService } from "../prisma/prisma.service";
import { CreateAnalysisDto } from "./dto/create-analysis.dto";

const execFileAsync = promisify(execFile);
const TRAINING_ROOT = resolve(process.cwd(), "..", "..", "train");
const PYTHON = process.env.YOLO_PYTHON ?? join(TRAINING_ROOT, ".venv-yolo", "Scripts", "python.exe");
const YOLO_SCRIPT = process.env.YOLO_SCRIPT ?? join(TRAINING_ROOT, "scripts", "detect_yolo.py");
const YOLO_WEIGHTS = process.env.YOLO_WEIGHTS ?? join(TRAINING_ROOT, "runs", "small-insect-tiles-10", "weights", "best.pt");
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type UploadedImage = { originalname: string; mimetype: string; size: number; buffer: Buffer };
type YoloDetection = { classId: number; className: string; confidence: number; bbox: { x1: number; y1: number; x2: number; y2: number } };
type YoloOutput = { width: number; height: number; total: number; detections: YoloDetection[] };

type MemoryAnalysis = CreateAnalysisDto & {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  zones: Array<CreateAnalysisDto["zones"][number] & { id: string; analysisId: string; createdAt: Date; updatedAt: Date }>;
};

const fallbackZones = [
  { name: "Zone A", area: "คลังวัตถุดิบ", trapCount: 0, insectCount: 0, riskLevel: "LOW" as const },
  { name: "Zone B", area: "ไลน์ผลิต", trapCount: 0, insectCount: 0, riskLevel: "LOW" as const },
  { name: "Zone C", area: "บรรจุภัณฑ์", trapCount: 0, insectCount: 0, riskLevel: "LOW" as const },
  { name: "Zone D", area: "ทางเข้า-ออก", trapCount: 0, insectCount: 0, riskLevel: "LOW" as const },
];

@Injectable()
export class AnalysisService {
  private readonly memoryAnalyses: MemoryAnalysis[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async detectImage(image?: UploadedImage, zone?: string, trapId?: string) {
    if (!image) throw new BadRequestException("Upload an image in the image field.");
    if (!ALLOWED_IMAGE_TYPES.has(image.mimetype)) {
      throw new BadRequestException("Supported image formats are JPG, PNG, and WebP.");
    }
    if (image.size > 10 * 1024 * 1024) throw new BadRequestException("Image must be 10 MB or smaller.");
    if (!existsSync(PYTHON) || !existsSync(YOLO_SCRIPT) || !existsSync(YOLO_WEIGHTS)) {
      throw new InternalServerErrorException("The YOLO runtime or trained model is missing. Check backend configuration.");
    }

    const extension = extname(image.originalname).toLowerCase();
    const inputPath = join(tmpdir(), `trapvision-${randomUUID()}${extension || ".jpg"}`);
    try {
      await fs.writeFile(inputPath, image.buffer);
      const { stdout } = await execFileAsync(
        PYTHON,
        [YOLO_SCRIPT, "--weights", YOLO_WEIGHTS, "--image", inputPath],
        { windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      );
      // Python libraries can print warnings before the detector's JSON result.
      // Parse the last valid JSON line instead of the entire stdout stream.
      const jsonLine = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .reverse()
        .find((line) => {
          if (!line) return false;
          try {
            JSON.parse(line);
            return true;
          } catch {
            return false;
          }
        });
      if (!jsonLine) {
        throw new Error(`YOLO did not return JSON. Output: ${stdout.slice(0, 500)}`);
      }
      const result = JSON.parse(jsonLine) as YoloOutput;
      const detections = Array.isArray(result.detections) ? result.detections : [];
      const width = Number(result.width);
      const height = Number(result.height);
      if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
        throw new Error("YOLO returned invalid image dimensions.");
      }

      const analysisId = randomUUID();
      const averageConfidence = detections.length
        ? detections.reduce((sum, detection) => sum + detection.confidence, 0) / detections.length
        : 0;

      let saved = false;
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            `INSERT INTO "InsectAnalysis" ("id", "imageName", "imageMimeType", "imageSize", "imageData", "zone", "trapId", "modelName", "quantity", "averageConfidence", "createdAt")
             VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
            analysisId,
            image.originalname,
            image.mimetype,
            BigInt(image.size),
            image.buffer,
            zone ?? null,
            trapId ?? null,
            "small-insect-tiles-10",
            detections.length,
            averageConfidence,
          );

          if (detections.length > 0) {
            await tx.$executeRawUnsafe(
              `INSERT INTO "InsectDetection" ("id", "analysisId", "classId", "className", "confidence", "bbox", "createdAt")
               SELECT detection.id, $1::uuid, detection."classId", detection."className", detection.confidence, detection.bbox, NOW()
               FROM jsonb_to_recordset($2::jsonb) AS detection(
                 id uuid, "classId" integer, "className" text, confidence double precision, bbox jsonb
               )`,
              analysisId,
              JSON.stringify(detections.map((detection) => ({
                id: randomUUID(),
                classId: detection.classId,
                className: detection.className,
                confidence: detection.confidence,
                bbox: { ...detection.bbox, imageWidth: width, imageHeight: height },
              }))),
            );
          }
        });
        saved = true;
      } catch (error) {
        console.warn("AI analysis completed, but its result could not be saved to the database.", error);
      }

      return {
        analysisId: saved ? analysisId : null,
        saved,
        modelName: "small-insect-tiles-10",
        width,
        height,
        total: detections.length,
        averageConfidence,
        detections,
      };
    } catch (error) {
      console.error("YOLO image analysis failed", error);
      const processError = error as NodeJS.ErrnoException;
      if (processError.code === "EPERM" || processError.code === "EACCES") {
        throw new InternalServerErrorException(
          "The backend is not allowed to start Python. Stop the old backend process and start it from a normal PowerShell terminal.",
        );
      }
      if (processError.code === "ENOENT") {
        throw new InternalServerErrorException(
          "Python could not be found. Start the backend from the backend folder and check the YOLO_PYTHON path.",
        );
      }
      throw new InternalServerErrorException("Image analysis failed. Check that the model, Python environment, and database are available.");
    } finally {
      await fs.unlink(inputPath).catch(() => undefined);
    }
  }

  private get hasDatabase() {
    return Boolean(process.env.DATABASE_URL);
  }

  async getSummary() {
    if (!this.hasDatabase) {
      const memoryZones = this.memoryAnalyses.flatMap((analysis) => analysis.zones);
      const zones = memoryZones.length > 0 ? memoryZones : fallbackZones;

      return {
        zoneCount: new Set(zones.map((zone) => zone.name)).size,
        trapCount: zones.reduce((sum, zone) => sum + zone.trapCount, 0),
        insectCount: zones.reduce((sum, zone) => sum + zone.insectCount, 0),
        highRiskZones: zones.filter((zone) => zone.riskLevel === "HIGH").length,
        modelConfidence: this.memoryAnalyses[0]?.confidence ?? 0.92,
      };
    }

    try {
      // Primary: Query from InsectAnalysis
      const summaryResult: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT 
          count(*)::int as count,
          coalesce(sum(quantity), 0)::int as total_insects,
          coalesce(avg("averageConfidence"), 0.92)::float as avg_confidence,
          count(distinct zone)::int as zone_count
        FROM "InsectAnalysis";
      `);

      if (summaryResult && summaryResult[0] && summaryResult[0].count > 0) {
        const s = summaryResult[0];
        const highRiskZonesResult: any[] = await this.prisma.$queryRawUnsafe(`
          SELECT count(distinct zone)::int as count
          FROM "InsectAnalysis"
          WHERE quantity > 30;
        `);
        return {
          zoneCount: Math.max(s.zone_count || 1, 4),
          trapCount: s.count,
          insectCount: s.total_insects,
          highRiskZones: highRiskZonesResult[0]?.count ?? 1,
          modelConfidence: Math.round((s.avg_confidence || 0.92) * 100) / 100,
        };
      }
    } catch (e) {
      console.warn("InsectAnalysis summary query fallback", e);
    }

    // Fallback: Legacy Analysis table
    const zoneCount = await this.prisma.zone.count().catch(() => 0);
    const totals = await this.prisma.zone
      .aggregate({
        _sum: {
          trapCount: true,
          insectCount: true,
        },
      })
      .catch(() => ({ _sum: { trapCount: 0, insectCount: 0 } }));

    const highRiskZones = await this.prisma.zone
      .count({ where: { riskLevel: "HIGH" } })
      .catch(() => 0);

    const latestAnalysis = await this.prisma.analysis.findFirst({
      orderBy: { createdAt: "desc" },
    }).catch(() => null);

    return {
      zoneCount,
      trapCount: totals._sum.trapCount ?? 0,
      insectCount: totals._sum.insectCount ?? 0,
      highRiskZones,
      modelConfidence: latestAnalysis?.confidence ?? 0.92,
    };
  }

  async getTraps() {
    if (!this.hasDatabase) return [];
    try {
      const traps: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT id, name, zone, location, "createdAt"
        FROM "Trap"
        ORDER BY zone ASC, id ASC;
      `);
      return traps;
    } catch (e) {
      console.warn("getTraps error", e);
      return [];
    }
  }

  async saveTrap(data: { id: string; name?: string; zone: string; location?: string }) {
    if (!this.hasDatabase) return { id: data.id, name: data.name || data.id, zone: data.zone, location: data.location || "" };
    const name = data.name || data.id;
    const location = data.location || "";
    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(`
        INSERT INTO "Trap" (id, name, zone, location, "createdAt", "updatedAt")
        VALUES ($1, $2, $3, $4, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          zone = EXCLUDED.zone,
          location = EXCLUDED.location,
          "updatedAt" = NOW()
        RETURNING id, name, zone, location;
      `, data.id, name, data.zone, location);
      return rows[0] || { id: data.id, name, zone: data.zone, location };
    } catch (e) {
      console.warn("Failed to save trap:", e);
      return { id: data.id, name, zone: data.zone, location };
    }
  }

  async getZones() {
    if (!this.hasDatabase) {
      const memoryZones = this.memoryAnalyses.flatMap((analysis) => analysis.zones);
      return memoryZones;
    }

    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT 
          z.zone_name as name,
          coalesce(t.trap_count, 1)::int as "trapCount",
          coalesce(s.insect_count, 0)::int as "insectCount"
        FROM (
          SELECT DISTINCT zone as zone_name FROM "Trap" WHERE zone IS NOT NULL AND length(zone) > 0
          UNION
          SELECT DISTINCT zone as zone_name FROM "InsectAnalysis" WHERE zone IS NOT NULL AND length(zone) > 0
        ) z
        LEFT JOIN (
          SELECT zone, count(*)::int as trap_count FROM "Trap" GROUP BY zone
        ) t ON t.zone = z.zone_name
        LEFT JOIN (
          SELECT zone, sum(quantity)::int as insect_count FROM "InsectAnalysis" GROUP BY zone
        ) s ON s.zone = z.zone_name
        ORDER BY z.zone_name ASC;
      `);

      if (rows && rows.length > 0) {
        return rows.map((r) => ({
          name: r.name,
          area: r.name,
          trapCount: r.trapCount || 1,
          insectCount: r.insectCount || 0,
          riskLevel: r.insectCount > 30 ? "HIGH" : r.insectCount > 15 ? "MEDIUM" : "LOW",
        }));
      }
    } catch (e) {
      console.warn("getZones query error", e);
    }

    const zones = await this.prisma.zone.findMany({ orderBy: { name: "asc" } }).catch(() => []);
    return zones;
  }

  async getImage(id: string) {
    if (!this.hasDatabase) return null;
    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT "imageMimeType", "imageData"
        FROM "InsectAnalysis"
        WHERE id = $1::uuid;
      `, id);
      if (rows.length === 0 || !rows[0].imageData) return null;
      return {
        mimeType: rows[0].imageMimeType || "image/jpeg",
        data: Buffer.from(rows[0].imageData),
      };
    } catch {
      return null;
    }
  }

  async getAllAnalyses() {
    if (!this.hasDatabase) {
      return this.memoryAnalyses;
    }

    try {
      // Query from InsectAnalysis table
      const rows: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT id, "imageName", "imageMimeType", "imageSize"::text as "imageSize", 
               ("imageData" IS NOT NULL AND octet_length("imageData") > 0) as "hasImage",
               zone, "trapId", "modelName", quantity, "averageConfidence", "createdAt"
        FROM "InsectAnalysis"
        ORDER BY "createdAt" DESC;
      `);

      if (rows && rows.length > 0) {
        const results = await Promise.all(
          rows.map(async (item) => {
            const detections = ((await this.prisma.$queryRawUnsafe(`
              SELECT id, "classId", "className", confidence, bbox
              FROM "InsectDetection"
              WHERE "analysisId" = $1::uuid
              ORDER BY confidence DESC;
            `, item.id).catch(() => [])) as any[]) || [];

            const zoneName = item.zone || "โซน A";
            const trapId = item.trapId || (item.zone ? `TR-${item.zone}-01` : "TR-01");
            const riskLevel = item.quantity > 30 ? "HIGH" : item.quantity > 15 ? "MEDIUM" : "LOW";

            // Normalizing bounding boxes to percentage coordinates
            const boxes = detections.map((d) => {
              const b = d.bbox || {};
              const x1 = b.x1 ?? 0;
              const y1 = b.y1 ?? 0;
              const x2 = b.x2 ?? (x1 + 10);
              const y2 = b.y2 ?? (y1 + 10);
              const imageWidth = b.imageWidth ?? 964;
              const imageHeight = b.imageHeight ?? 1280;
              const bx = Math.max(1, Math.min(95, Math.round(((x1 / imageWidth) * 100) * 10) / 10));
              const by = Math.max(1, Math.min(95, Math.round(((y1 / imageHeight) * 100) * 10) / 10));
              const bw = Math.max(2, Math.min(20, Math.round((((x2 - x1) / imageWidth) * 100) * 10) / 10 || 4));
              const bh = Math.max(2, Math.min(20, Math.round((((y2 - y1) / imageHeight) * 100) * 10) / 10 || 4));
              return {
                id: d.id,
                x: bx,
                y: by,
                w: bw,
                h: bh,
                label: "insect",
                labelTh: "จุดแมลงที่ตรวจพบ",
                confidence: d.confidence,
              };
            });

            return {
              id: item.id,
              imageName: item.imageName,
              modelName: item.modelName,
              confidence: item.averageConfidence,
              zone: zoneName,
              trapId,
              notes: `Trap ${trapId}; ผู้ตรวจ: ระบบตรวจนับแมลง (${item.modelName})`,
              imageUrl: item.hasImage ? `http://localhost:4000/analyses/${item.id}/image` : "",
              total: item.quantity,
              riskLevel,
              boxes: boxes.slice(0, 100),
              zones: [
                {
                  name: zoneName,
                  area: zoneName,
                  trapCount: 1,
                  insectCount: item.quantity,
                  riskLevel,
                },
              ],
              createdAt: item.createdAt,
            };
          })
        );

        return results;
      }
    } catch (e) {
      console.warn("InsectAnalysis query failed, using legacy table", e);
    }

    return this.prisma.analysis.findMany({
      orderBy: { createdAt: "desc" },
      include: { zones: true },
    }).catch(() => this.memoryAnalyses);
  }

  async getAnalysis(id: string) {
    if (!this.hasDatabase) {
      const analysis = this.memoryAnalyses.find((item) => item.id === id);
      if (!analysis) {
        throw new NotFoundException("Analysis not found");
      }
      return analysis;
    }

    try {
      const rows: any[] = await this.prisma.$queryRawUnsafe(`
        SELECT id, "imageName", "imageMimeType", "imageSize"::text as "imageSize", 
               ("imageData" IS NOT NULL AND octet_length("imageData") > 0) as "hasImage",
               zone, "modelName", quantity, "averageConfidence", "createdAt"
        FROM "InsectAnalysis"
        WHERE id = $1::uuid;
      `, id);

      if (rows && rows.length > 0) {
        const item = rows[0];
        const detections = ((await this.prisma.$queryRawUnsafe(`
          SELECT id, "classId", "className", confidence, bbox
          FROM "InsectDetection"
          WHERE "analysisId" = $1::uuid
          ORDER BY confidence DESC;
        `, item.id).catch(() => [])) as any[]) || [];

        const zRaw = item.zone || "โซน A";
        const zCode = zRaw.includes("B") ? "B" : zRaw.includes("C") ? "C" : zRaw.includes("D") ? "D" : "A";
        const riskLevel = item.quantity > 30 ? "HIGH" : item.quantity > 15 ? "MEDIUM" : "LOW";

        const boxes = detections.map((d) => {
          const b = d.bbox || {};
          const x1 = b.x1 ?? 0;
          const y1 = b.y1 ?? 0;
          const x2 = b.x2 ?? (x1 + 10);
          const y2 = b.y2 ?? (y1 + 10);
          const bx = Math.max(1, Math.min(95, Math.round(((x1 / 964) * 100) * 10) / 10));
          const by = Math.max(1, Math.min(95, Math.round(((y1 / 1280) * 100) * 10) / 10));
          const bw = Math.max(2, Math.min(20, Math.round((((x2 - x1) / 964) * 100) * 10) / 10 || 4));
          const bh = Math.max(2, Math.min(20, Math.round((((y2 - y1) / 1280) * 100) * 10) / 10 || 4));
          return {
            id: d.id,
            x: bx,
            y: by,
            w: bw,
            h: bh,
            label: "insect",
            labelTh: "จุดแมลงที่ตรวจพบ",
            confidence: d.confidence,
          };
        });

        return {
          id: item.id,
          imageName: item.imageName,
          modelName: item.modelName,
          confidence: item.averageConfidence,
          zone: zCode,
          trapId: `TR-${zCode}-01`,
          imageUrl: item.hasImage ? `http://localhost:4000/analyses/${item.id}/image` : "",
          total: item.quantity,
          riskLevel,
          boxes,
          createdAt: item.createdAt,
        };
      }
    } catch {}

    const analysis = await this.prisma.analysis.findUnique({
      where: { id },
      include: { zones: true },
    });

    if (!analysis) {
      throw new NotFoundException("Analysis not found");
    }

    return analysis;
  }

  async deleteAnalysis(id: string) {
    if (!this.hasDatabase) {
      const index = this.memoryAnalyses.findIndex((item) => item.id === id);
      if (index === -1) {
        throw new NotFoundException("Analysis not found");
      }
      const [removed] = this.memoryAnalyses.splice(index, 1);
      return { success: true, removedId: removed.id };
    }

    try {
      // Try delete from InsectAnalysis
      await this.prisma.$queryRawUnsafe(`
        DELETE FROM "InsectAnalysis" WHERE id = $1::uuid;
      `, id).catch(() => {});

      // Also try legacy Analysis
      await this.prisma.analysis.delete({
        where: { id },
      }).catch(() => {});

      return { success: true, removedId: id };
    } catch {
      throw new NotFoundException("Analysis not found");
    }
  }

  async createAnalysis(payload: CreateAnalysisDto) {
    if (this.hasDatabase) {
      const zoneName = payload.zone || payload.zones?.[0]?.name || "โซน A";
      const trapId = payload.trapId || "TR-A-01";
      if (trapId) {
        await this.saveTrap({ id: trapId, zone: zoneName });
      }

      try {
        const totalInsects = payload.zones?.reduce((sum, z) => sum + z.insectCount, 0) || 0;
        await this.prisma.$queryRawUnsafe(`
          INSERT INTO "InsectAnalysis" (id, "imageName", "modelName", quantity, "averageConfidence", zone, "trapId", "createdAt")
          VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, NOW());
        `, payload.imageName, payload.modelName, totalInsects, payload.confidence, zoneName, trapId);
      } catch (e) {
        console.warn("InsectAnalysis insert fallback", e);
      }
    }

    if (!this.hasDatabase) {
      const now = new Date();
      const id = `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const analysis: MemoryAnalysis = {
        ...payload,
        id,
        createdAt: now,
        updatedAt: now,
        zones: payload.zones.map((zone, index) => ({
          ...zone,
          id: `${id}_zone_${index + 1}`,
          analysisId: id,
          createdAt: now,
          updatedAt: now,
        })),
      };

      this.memoryAnalyses.unshift(analysis);
      return analysis;
    }

    return this.prisma.analysis.create({
      data: {
        imageName: payload.imageName,
        modelName: payload.modelName,
        confidence: payload.confidence,
        notes: payload.notes,
        zones: {
          create: payload.zones.map((zone) => ({
            name: zone.name,
            area: zone.area,
            trapCount: zone.trapCount,
            insectCount: zone.insectCount,
            riskLevel: zone.riskLevel,
          })),
        },
      },
      include: { zones: true },
    });
  }
}
