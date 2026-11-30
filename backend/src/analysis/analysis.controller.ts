import { Body, Controller, Delete, Get, NotFoundException, Param, Post, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { AnalysisService } from "./analysis.service";
import { CreateAnalysisDto } from "./dto/create-analysis.dto";

@Controller("analyses")
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Get("summary")
  getSummary() {
    return this.analysisService.getSummary();
  }

  @Get("zones")
  getZones() {
    return this.analysisService.getZones();
  }

  @Get("traps")
  getTraps() {
    return this.analysisService.getTraps();
  }

  @Post("detect")
  @UseInterceptors(FileInterceptor("image", { limits: { fileSize: 10 * 1024 * 1024 } }))
  detectImage(
    @UploadedFile() image: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body("zone") zone?: string,
    @Body("trapId") trapId?: string,
  ) {
    return this.analysisService.detectImage(image, zone, trapId);
  }

  @Post("traps")
  saveTrap(@Body() payload: { id: string; name?: string; zone: string; location?: string }) {
    return this.analysisService.saveTrap(payload);
  }

  @Get()
  getAllAnalyses() {
    return this.analysisService.getAllAnalyses();
  }

  @Get(":id/image")
  async getImage(@Param("id") id: string, @Res() res: Response) {
    const img = await this.analysisService.getImage(id);
    if (!img) {
      throw new NotFoundException("Image not found");
    }
    res.setHeader("Content-Type", img.mimeType || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(img.data);
  }

  @Get(":id")
  getAnalysis(@Param("id") id: string) {
    return this.analysisService.getAnalysis(id);
  }

  @Post()
  createAnalysis(@Body() payload: CreateAnalysisDto) {
    return this.analysisService.createAnalysis(payload);
  }

  @Delete(":id")
  deleteAnalysis(@Param("id") id: string) {
    return this.analysisService.deleteAnalysis(id);
  }
}

