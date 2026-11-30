CREATE TABLE "InsectAnalysis" (
    "id" UUID NOT NULL,
    "imageName" TEXT NOT NULL,
    "imageMimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "imageSize" BIGINT NOT NULL DEFAULT 0,
    "imageData" BYTEA NOT NULL,
    "zone" TEXT,
    "trapId" TEXT,
    "modelName" TEXT NOT NULL DEFAULT 'small-insect-tiles-10',
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "averageConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsectAnalysis_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InsectDetection" (
    "id" UUID NOT NULL,
    "analysisId" UUID NOT NULL,
    "classId" INTEGER NOT NULL DEFAULT 0,
    "className" TEXT NOT NULL DEFAULT 'small_insect',
    "confidence" DOUBLE PRECISION NOT NULL,
    "bbox" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsectDetection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Trap" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "zone" TEXT NOT NULL,
    "location" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trap_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InsectAnalysis_createdAt_idx" ON "InsectAnalysis"("createdAt" DESC);
CREATE INDEX "InsectDetection_analysisId_idx" ON "InsectDetection"("analysisId");
CREATE INDEX "Trap_zone_idx" ON "Trap"("zone");

ALTER TABLE "InsectDetection"
ADD CONSTRAINT "InsectDetection_analysisId_fkey"
FOREIGN KEY ("analysisId") REFERENCES "InsectAnalysis"("id")
ON DELETE CASCADE ON UPDATE NO ACTION;
