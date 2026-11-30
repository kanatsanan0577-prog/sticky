"use client";

import React, { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./auth-context";
import AuthPage from "./auth-page";
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudUpload,
  Download,
  Eye,
  FileImage,
  FileSpreadsheet,
  Filter,
  Gauge,
  History,
  Layers3,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  MapPinned,
  Maximize2,
  Microscope,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { BoundingBox } from "./pestDetector";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type UploadStatus = "ready" | "analyzing" | "saved" | "offline";
export type ZoneCode = string;

export interface ZoneProfile {
  code: ZoneCode;
  title: string;
  sub: string;
  traps: number;
  insects: number;
  risk: "ต่ำ" | "กลาง" | "สูง";
  score: number;
  actionThreshold: number;
}

export interface AnalysisRecord {
  id: string;
  fileName: string;
  zone: ZoneCode;
  trapId: string;
  imageUrl: string;
  createdAt: string;
  boxes?: BoundingBox[];
  total: number;
  confidence: number;
  riskLevel: RiskLevel;
  status: UploadStatus;
  backendId?: string;
  inspectorName?: string;
  notes?: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

interface TrapPoint {
  id: string;
  zone: ZoneCode;
  name: string;
  location: string;
  trapType: "Glue Board (โคมไฟดักแมลง)" | "Sticky Pad (กล่องดักพื้น)" | "Pheromone Trap";
  height: string;
}

const initialTrapMasterList: Record<ZoneCode, TrapPoint[]> = {
  A: [
    { id: "TR-A-01", zone: "A", name: "จุดตรวจแผ่นกาว 01", location: "พื้นที่ทั่วไป", trapType: "Glue Board (โคมไฟดักแมลง)", height: "1.8 ม." },
  ],
};

const initialZoneProfiles: Record<ZoneCode, ZoneProfile> = {
  A: {
    code: "A",
    title: "โซน A",
    sub: "Zone A",
    traps: 1,
    insects: 0,
    risk: "ต่ำ",
    score: 0,
    actionThreshold: 30,
  },
};

function normalizeZoneCode(value: unknown): ZoneCode {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(?:zone|โซน)\s*([a-z0-9_-]+)$/i);
  return (match?.[1] ?? raw).trim().toUpperCase() || "A";
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getRisk(total: number, threshold = 30): RiskLevel {
  if (total >= threshold) return "HIGH";
  if (total >= Math.round(threshold * 0.55)) return "MEDIUM";
  return "LOW";
}

function getRiskText(risk: RiskLevel) {
  if (risk === "HIGH") return "สูง (อันตราย)";
  if (risk === "MEDIUM") return "กลาง (เฝ้าระวัง)";
  return "ต่ำ (ปกติ)";
}

function makePreviewDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1200;
        const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const context = canvas.getContext("2d");

        if (!context) {
          resolve(String(reader.result));
          return;
        }

        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };

    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedZone, setSelectedZone] = useState<ZoneCode>("A");
  const [trapId, setTrapId] = useState("TR-A-01");
  const [inspectorName, setInspectorName] = useState("จนท. ตรวจสอบคุณภาพ");
  const [current, setCurrent] = useState<AnalysisRecord | null>(null);
  const [history, setHistory] = useState<AnalysisRecord[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState("ระบบพร้อมใช้งาน - อัปโหลดภาพแผ่นกาวเพื่อเริ่มตรวจวิเคราะห์");
  const [query, setQuery] = useState("");
  const [filterZone, setFilterZone] = useState<string>("ALL");
  const [selectedBox, setSelectedBox] = useState<BoundingBox | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [zoneProfiles, setZoneProfiles] = useState<Record<ZoneCode, ZoneProfile>>(initialZoneProfiles);
  const [trapMasterList, setTrapMasterList] = useState<Record<ZoneCode, TrapPoint[]>>(initialTrapMasterList);

  // Modals for adding new zone / trap
  const [showAddZoneModal, setShowAddZoneModal] = useState(false);
  const [showAddTrapModal, setShowAddTrapModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"dashboard" | "inspect" | "zones" | "report" | "history">("dashboard");

  // History modals & inspection viewer states
  const [showHistoryArchiveModal, setShowHistoryArchiveModal] = useState(false);
  const [selectedHistoryRecord, setSelectedHistoryRecord] = useState<AnalysisRecord | null>(null);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [historyFilterZone, setHistoryFilterZone] = useState("ALL");
  const [historyFilterRisk, setHistoryFilterRisk] = useState("ALL");
  const [historyViewMode, setHistoryViewMode] = useState<"cards" | "table">("cards");

  // Auth — use real JWT context
  const { user, isLoading: authLoading, logout: authLogout } = useAuth();
  const isAuthenticated = !!user;

  // Form states for new zone
  const [newZoneCode, setNewZoneCode] = useState("");
  const [newZoneTitle, setNewZoneTitle] = useState("");
  const [newZoneSub, setNewZoneSub] = useState("");
  const [newZoneThreshold, setNewZoneThreshold] = useState("30");

  // Form states for new trap
  const [newTrapId, setNewTrapId] = useState("");
  const [newTrapName, setNewTrapName] = useState("");
  const [newTrapLocation, setNewTrapLocation] = useState("");
  const [newTrapType, setNewTrapType] = useState<TrapPoint["trapType"]>("Glue Board (โคมไฟดักแมลง)");
  const [newTrapHeight, setNewTrapHeight] = useState("1.8 ม.");

  // Load custom zones & traps from localStorage
  useEffect(() => {
    const savedZones = window.localStorage.getItem("trapvision-custom-zones");
    if (savedZones) {
      try {
        const parsed = JSON.parse(savedZones) as Record<string, ZoneProfile>;
        const normalized = Object.entries(parsed).reduce<Record<string, ZoneProfile>>((result, [key, profile]) => {
          const code = normalizeZoneCode(profile?.code || key);
          result[code] = { ...result[code], ...profile, code };
          return result;
        }, { ...initialZoneProfiles });
        setZoneProfiles(normalized);
      } catch (e) {
        console.error(e);
      }
    }
    const savedTraps = window.localStorage.getItem("trapvision-custom-traps");
    if (savedTraps) {
      try {
        setTrapMasterList(JSON.parse(savedTraps));
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  async function handleSaveNewZone(e: React.FormEvent) {
    e.preventDefault();
    const code = newZoneCode.trim().toUpperCase();
    if (!code || !newZoneTitle.trim()) {
      alert("กรุณาระบุรหัสโซนและชื่อโซน");
      return;
    }
    if (zoneProfiles[code]) {
      alert(`รหัสโซน ${code} มีอยู่ในระบบแล้ว`);
      return;
    }

    const defaultTrapId = `TR-${code}-01`;
    const updated = {
      ...zoneProfiles,
      [code]: {
        code,
        title: newZoneTitle.trim(),
        sub: newZoneSub.trim() || `Zone ${code}`,
        traps: 1,
        insects: 0,
        risk: "ต่ำ" as const,
        score: 0,
        actionThreshold: parseInt(newZoneThreshold, 10) || 30,
      },
    };

    setZoneProfiles(updated);
    window.localStorage.setItem("trapvision-custom-zones", JSON.stringify(updated));

    // Save default trap for this zone into backend DB
    try {
      await fetch(`${API_URL}/analyses/traps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: defaultTrapId,
          name: `จุดตรวจ ${newZoneTitle}`,
          zone: code,
          location: newZoneTitle,
        }),
      });
    } catch (err) {
      console.warn("Save zone trap to DB warning", err);
    }

    setSelectedZone(code);
    setTrapId(defaultTrapId);
    setShowAddZoneModal(false);
    setNewZoneCode("");
    setNewZoneTitle("");
    setNewZoneSub("");
    setNotice(`บันทึกโซน ${code} และจุดตรวจลงฐานข้อมูลเรียบร้อยแล้ว`);
  }

  async function handleSaveNewTrap(e: React.FormEvent) {
    e.preventDefault();
    const id = newTrapId.trim().toUpperCase();
    if (!id || !newTrapName.trim()) {
      alert("กรุณาระบุรหัสจุดดักจับและชื่อจุด");
      return;
    }

    const currentZoneTraps = trapMasterList[selectedZone] || [];
    if (currentZoneTraps.some((t) => t.id === id)) {
      alert(`รหัสจุด ${id} มีอยู่แล้วใน Zone ${selectedZone}`);
      return;
    }

    const newPoint: TrapPoint = {
      id,
      zone: selectedZone,
      name: newTrapName.trim(),
      location: newTrapLocation.trim() || "ไม่ระบุตำแหน่ง",
      trapType: newTrapType,
      height: newTrapHeight.trim() || "1.8 ม.",
    };

    const updatedTraps = {
      ...trapMasterList,
      [selectedZone]: [...currentZoneTraps, newPoint],
    };

    setTrapMasterList(updatedTraps);
    window.localStorage.setItem("trapvision-custom-traps", JSON.stringify(updatedTraps));

    // Save trap into backend PostgreSQL DB
    try {
      await fetch(`${API_URL}/analyses/traps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name: newTrapName.trim(),
          zone: selectedZone,
          location: newTrapLocation.trim() || "ไม่ระบุตำแหน่ง",
        }),
      });
    } catch (err) {
      console.warn("Save trap to DB warning", err);
    }

    setTrapId(id);
    setShowAddTrapModal(false);
    setNewTrapId("");
    setNewTrapName("");
    setNewTrapLocation("");
    setNotice(`บันทึกจุดตรวจ ${id} ลงฐานข้อมูลเรียบร้อยแล้ว สามารถเลือกใช้งานซ้ำในครั้งถัดไปได้`);
  }

  function handleLogout() {
    authLogout();
  }

  // Load history from local storage & attempt backend sync
  useEffect(() => {
    const stored = window.localStorage.getItem("trapvision-history-v2");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const realItems = parsed.filter((item: any) => !item.id?.startsWith("demo-rec-"));
          setHistory(realItems);
        }
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }

    // Check backend health and fetch remote records
    async function checkBackend() {
      try {
        const res = await fetch(`${API_URL}/analyses`, { method: "GET", cache: "no-store" });
        if (res.ok) {
          setBackendConnected(true);

          // Fetch real traps & zones from backend database
          try {
            const trapRes = await fetch(`${API_URL}/analyses/traps`, { cache: "no-store" });
            if (trapRes.ok) {
              const trapList: any[] = await trapRes.json();
              if (Array.isArray(trapList) && trapList.length > 0) {
                const grouped: Record<string, TrapPoint[]> = {};
                const zProfiles: Record<string, ZoneProfile> = {};

                for (const tp of trapList) {
                  const zKey = normalizeZoneCode(tp.zone);
                  if (!grouped[zKey]) grouped[zKey] = [];
                  grouped[zKey].push({
                    id: tp.id,
                    zone: zKey,
                    name: tp.name || tp.id,
                    location: tp.location || "พื้นที่ทั่วไป",
                    trapType: "Glue Board (โคมไฟดักแมลง)",
                    height: "1.8 ม.",
                  });

                  if (!zProfiles[zKey]) {
                    zProfiles[zKey] = {
                      code: zKey,
                      title: `โซน ${zKey}`,
                      sub: `Zone ${zKey}`,
                      traps: 1,
                      insects: 0,
                      risk: "ต่ำ",
                      score: 0,
                      actionThreshold: 30,
                    };
                  }
                }

                setTrapMasterList((prev) => ({ ...prev, ...grouped }));
                setZoneProfiles((prev) => ({ ...prev, ...zProfiles }));
                const firstZ = Object.keys(grouped)[0] || "A";
                setSelectedZone(firstZ);
                if (grouped[firstZ]?.[0]) {
                  setTrapId(grouped[firstZ][0].id);
                }
              }
            }
          } catch (e) {
            console.warn("Load traps from DB failed", e);
          }

          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            // merge or sync records
            const mapped: AnalysisRecord[] = data.map((item: any) => {
              const zoneCode = normalizeZoneCode(item.zone);

              const trapId = item.trapId || `TR-${zoneCode}-01`;
              const totalInsects = typeof item.total === "number" ? item.total : (item.quantity ?? (item.zones?.[0]?.insectCount || 0));
              const zProfile = zoneProfiles[zoneCode] || initialZoneProfiles[zoneCode] || initialZoneProfiles["A"];
              const riskLevel: RiskLevel =
                (item.riskLevel as RiskLevel) ||
                (item.zones?.[0]?.riskLevel as RiskLevel) ||
                getRisk(totalInsects, zProfile?.actionThreshold || 30);

              const imgUrl = item.imageUrl || "";

              return {
                id: item.id,
                fileName: item.imageName || "TrapImage.jpg",
                zone: zoneCode,
                trapId,
                imageUrl: imgUrl,
                createdAt: item.createdAt || new Date().toISOString(),
                boxes: Array.isArray(item.boxes) && item.boxes.length > 0 ? item.boxes : undefined,
                total: totalInsects,
                confidence: item.confidence ?? (item.averageConfidence || 0.90),
                riskLevel,
                status: "saved",
                backendId: item.id,
                inspectorName: item.inspectorName || "เจ้าหน้าที่ตรวจโรงงาน",
                notes: item.notes || `ภาพแผ่นกาว ${item.imageName || trapId}`,
              };
            });

            setHistory((prev) => {
              const combined = [...prev];
              for (const m of mapped) {
                const existingIdx = combined.findIndex((c) => c.id === m.id || c.backendId === m.id);
                if (existingIdx >= 0) {
                  combined[existingIdx] = { ...combined[existingIdx], ...m };
                } else {
                  combined.unshift(m);
                }
              }
              return combined.slice(0, 30);
            });
          }
        } else {
          setBackendConnected(false);
        }
      } catch {
        setBackendConnected(false);
      }
    }

    checkBackend();
  }, []);

  // Sync back to local storage safely
  useEffect(() => {
    if (history.length > 0) {
      try {
        const safeItems = history.slice(0, 30).map((item) => {
          if (item.imageUrl && item.imageUrl.length > 200000) {
            return {
              ...item,
              imageUrl: "",
            };
          }
          return item;
        });
        window.localStorage.setItem("trapvision-history-v2", JSON.stringify(safeItems));
      } catch (e) {
        console.warn("LocalStorage save warning", e);
      }
    }
  }, [history]);

  function handleSelectRecordForInspection(rec: AnalysisRecord) {
    setCurrent(rec);
    setSelectedZone(rec.zone);
    setTrapId(rec.trapId);
    setActiveTab("inspect");
    setShowHistoryArchiveModal(false);
    setSelectedHistoryRecord(null);
    setNotice(`โหลดประวัติจุดตรวจ ${rec.trapId} (Zone ${rec.zone}) เข้าสู่หน้าจอตรวจวิเคราะห์แล้ว`);
    const inspectEl = document.getElementById("inspect");
    if (inspectEl) {
      inspectEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const archiveFilteredHistory = useMemo(() => {
    return history.filter((item) => {
      const matchZone = historyFilterZone === "ALL" || item.zone === historyFilterZone;
      const matchRisk = historyFilterRisk === "ALL" || item.riskLevel === historyFilterRisk;
      const q = historySearchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        item.trapId.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.zone.toLowerCase().includes(q) ||
        (item.inspectorName || "").toLowerCase().includes(q) ||
        (item.notes || "").toLowerCase().includes(q);
      return matchZone && matchRisk && matchQuery;
    });
  }, [history, historyFilterZone, historyFilterRisk, historySearchQuery]);

  // Aggregate zones data
  const zones = useMemo(() => {
    const extra = history.reduce<Record<ZoneCode, number>>(
      (sum, item) => ({ ...sum, [item.zone]: (sum[item.zone] ?? 0) + item.total }),
      { A: 0, B: 0, C: 0, D: 0 }
    );

    return Object.values(zoneProfiles).map((zone) => {
      const zoneHistory = history.filter((item) => item.zone === zone.code);
      const uniqueZoneTraps = new Set(zoneHistory.map((item) => item.trapId)).size;
      const insects = (extra[zone.code] || 0);
      const riskLevel = getRisk(insects, zone.actionThreshold);
      return {
        ...zone,
        traps: uniqueZoneTraps,
        insects,
        risk: getRiskText(riskLevel).split(" ")[0] as "ต่ำ" | "กลาง" | "สูง",
        score: clamp(Math.round((insects / (zone.actionThreshold * 1.5)) * 100), 0, 100),
      };
    });
  }, [history]);

  const totalInsects = zones.reduce((sum, zone) => sum + zone.insects, 0);
  const checkedTraps = new Set(history.map((item) => item.trapId)).size;
  const highRiskCount = zones.filter((zone) => zone.risk === "สูง").length;
  const displayRecord = current ?? history[0];
  const latestConfidence = displayRecord?.confidence ?? 0.94;

  const filteredHistory = useMemo(() => {
    return history.filter((item) => {
      const matchZone = filterZone === "ALL" || item.zone === filterZone;
      const matchQuery =
        !query ||
        `${item.fileName} ${item.zone} ${item.trapId} ${item.notes || ""}`.toLowerCase().includes(query.toLowerCase());
      return matchZone && matchQuery;
    });
  }, [history, filterZone, query]);

  async function handleFile(file?: File) {
    if (!file) return;
    const extensionType = /\.(jpe?g)$/i.test(file.name)
      ? "image/jpeg"
      : /\.png$/i.test(file.name)
        ? "image/png"
        : /\.webp$/i.test(file.name)
          ? "image/webp"
          : "";
    const uploadType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
      ? file.type
      : extensionType;
    if (!uploadType) {
      setNotice("ไฟล์นี้ไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP");
      return;
    }

    setNotice("กำลังส่งภาพให้ AI ที่ฝึกไว้ตรวจวิเคราะห์...");
    try {
      const imageUrl = await makePreviewDataUrl(file);
      const selectedTrapId = trapId.trim() || `TR-${selectedZone}-01`;
      const pendingRecord: AnalysisRecord = {
        id: crypto.randomUUID(),
        fileName: file.name,
        zone: selectedZone,
        trapId: selectedTrapId,
        imageUrl,
        createdAt: new Date().toISOString(),
        boxes: [],
        total: 0,
        confidence: 0,
        riskLevel: "LOW",
        status: "analyzing",
        inspectorName: inspectorName.trim() || (user?.name ?? "จนท. ตรวจสอบ"),
      };
      setCurrent(pendingRecord);
      const uploadFile = file.type === uploadType
        ? file
        : new File([file], file.name, { type: uploadType, lastModified: file.lastModified });
      const form = new FormData();
      form.append("image", uploadFile);
      form.append("zone", selectedZone);
      form.append("trapId", selectedTrapId);

      const response = await fetch(`${API_URL}/analyses/detect`, { method: "POST", body: form });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        const message = Array.isArray(error?.message) ? error.message.join(", ") : error?.message;
        throw new Error(message || "AI analysis request failed");
      }

      const result = await response.json() as {
        analysisId: string | null;
        saved: boolean;
        width: number;
        height: number;
        total: number;
        averageConfidence: number;
        detections: Array<{
          classId: number;
          className: string;
          confidence: number;
          bbox: { x1: number; y1: number; x2: number; y2: number };
        }>;
      };
      const boxes: BoundingBox[] = result.detections.slice(0, 100).map((detection, index) => ({
        id: `${result.analysisId || "local"}-${index}`,
        x: (detection.bbox.x1 / result.width) * 100,
        y: (detection.bbox.y1 / result.height) * 100,
        w: ((detection.bbox.x2 - detection.bbox.x1) / result.width) * 100,
        h: ((detection.bbox.y2 - detection.bbox.y1) / result.height) * 100,
        label: detection.className,
        labelTh: detection.className === "small_insect" ? "แมลง" : detection.className,
        confidence: detection.confidence,
      }));
      const analysisRecordId = result.analysisId || crypto.randomUUID();
      const record: AnalysisRecord = {
        id: analysisRecordId,
        backendId: result.analysisId || undefined,
        fileName: file.name,
        zone: selectedZone,
        trapId: selectedTrapId,
        imageUrl,
        createdAt: new Date().toISOString(),
        boxes,
        total: result.total,
        confidence: result.averageConfidence,
        riskLevel: getRisk(result.total, zoneProfiles[selectedZone].actionThreshold),
        status: result.saved ? "saved" : "offline",
        inspectorName: inspectorName.trim() || (user?.name ?? "จนท. ตรวจสอบ"),
      };

      setBackendConnected(true);
      setCurrent(record);
      setHistory((items) => [record, ...items.filter((item) => item.id !== record.id)].slice(0, 30));
      setNotice(result.saved
        ? `AI ตรวจพบแมลง ${result.total} จุด (ความมั่นใจเฉลี่ย ${Math.round(result.averageConfidence * 100)}%) และบันทึกผลแล้ว`
        : `AI ตรวจพบแมลง ${result.total} จุด แต่บันทึกลงฐานข้อมูลไม่ได้ ผลอยู่ในประวัติเบราว์เซอร์นี้`);
    } catch (error) {
      setBackendConnected(false);
      setCurrent((currentRecord) => currentRecord?.status === "analyzing"
        ? { ...currentRecord, status: "offline" }
        : currentRecord);
      setNotice(`วิเคราะห์ภาพไม่สำเร็จ: ${error instanceof Error ? error.message : "เชื่อมต่อ AI ไม่ได้"}`);
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    handleFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragging(false);
    handleFile(event.dataTransfer.files[0]);
  }

  function onDragOverPage(event: DragEvent<HTMLElement>) {
    if (Array.from(event.dataTransfer.types).includes("Files")) event.preventDefault();
  }

  function handleDeleteRecord(id: string) {
    if (confirm("คุณแน่ใจหรือไม่ว่าต้องการลบรายการตรวจนี้?")) {
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (current?.id === id) {
        setCurrent(null);
      }
      // Delete in backend if available
      fetch(`${API_URL}/analyses/${id}`, { method: "DELETE" }).catch(() => {});
    }
  }

  function handleExportCSV() {
    if (history.length === 0) {
      alert("ยังไม่มีข้อมูลสำหรับส่งออก");
      return;
    }
    const headers = ["ID", "วันที่บันทึก", "โซน", "รหัสจุดตรวจ", "ผู้ตรวจสอบ", "จำนวนแมลงที่ตรวจพบ", "เกณฑ์ควบคุม (Threshold)", "ระดับความเสี่ยง", "ความมั่นใจ", "สถานะ"];
    const rows = history.map((item) => [
      item.id,
      new Date(item.createdAt).toLocaleString("th-TH"),
      `Zone ${item.zone} - ${zoneProfiles[item.zone]?.title || ""}`,
      item.trapId,
      item.inspectorName || "-",
      item.total,
      zoneProfiles[item.zone]?.actionThreshold ?? 30,
      item.riskLevel,
      `${Math.round(item.confidence * 100)}%`,
      item.status,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map((e) => e.map((val) => `"${val}"`).join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `TrapVision_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handlePrintReport() {
    window.print();
  }

  const kpis = [
    {
      label: "แมลงสะสมทุกโซน",
      value: totalInsects.toLocaleString("th-TH"),
      hint: "จำนวนนับรวมในรอบตรวจปัจจุบัน",
      tone: "red",
    },
    {
      label: "จุดดักจับที่ติดตั้ง",
      value: `${checkedTraps} จุด`,
      hint: `บันทึกแล้ว ${history.length} รายการ`,
      tone: "green",
    },
    {
      label: "โซนเกินเกณฑ์เฝ้าระวัง",
      value: `${highRiskCount} โซน`,
      hint: zones.filter((z) => z.risk === "สูง").map((z) => `Zone ${z.code}`).join(", ") || "ไม่มีโซนวิกฤต",
      tone: highRiskCount > 0 ? "amber" : "green",
    },
    {
      label: "ความมั่นใจในการตรวจจับ",
      value: `${Math.round(latestConfidence * 100)}%`,
      hint: "ระบบสแกนพิกัดภาพแผ่นกาว",
      tone: "blue",
    },
  ];

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0f1e' }}>
        <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.6)' }}>
          <div className="auth-spinner" style={{ width: 40, height: 40, margin: '0 auto 16px' }} />
          <p style={{ margin: 0, fontSize: '0.9rem' }}>กำลังโหลด...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  return (
    <main className="appShell" onDragOver={onDragOverPage} onDrop={onDrop}>
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brandMark">
            <ShieldCheck size={26} />
          </div>
          <div>
            <strong>TrapVision Pro</strong>
            <span>ระบบวิเคราะห์แผ่นกาวดักแมลง</span>
          </div>
        </div>

        <nav className="navList">
          <a
            className={activeTab === "dashboard" ? "active" : ""}
            href="#overview"
            onClick={() => setActiveTab("dashboard")}
          >
            <BarChart3 size={18} />
            ภาพรวมแดชบอร์ด
          </a>
          <a
            className={activeTab === "inspect" ? "active" : ""}
            href="#inspect"
            onClick={() => setActiveTab("inspect")}
          >
            <CloudUpload size={18} />
            วิเคราะห์ภาพแผ่นกาว
          </a>
          <a
            className={activeTab === "zones" ? "active" : ""}
            href="#risk"
            onClick={() => setActiveTab("zones")}
          >
            <MapPinned size={18} />
            ผังโรงงาน & เกณฑ์ความเสี่ยง
          </a>
          <a
            className={activeTab === "report" ? "active" : ""}
            href="#reports"
            onClick={() => setActiveTab("report")}
          >
            <FileSpreadsheet size={18} />
            ประวัติ & รายงาน HACCP
          </a>
          <a
            className={activeTab === "history" ? "active" : ""}
            href="#history"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("history");
              setShowHistoryArchiveModal(true);
            }}
          >
            <History size={18} />
            ประวัติที่บันทึกไว้ ({history.length})
          </a>
        </nav>
      </aside>

      {/* Main Workspace */}
      <section className="workspace">
        {/* Top bar */}
        <header className="topbar">
          <div>
            <p className="eyebrow">Enterprise Pest Control & Food Safety Intelligence</p>
            <h1>ระบบวิเคราะห์ภาพแผ่นกาวดักจับแมลงโรงงานอุตสาหกรรม</h1>
          </div>

          <div className="tools">
            <label className="searchBox">
              <Search size={18} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ค้นหาจุดตรวจ / โซน / ชื่อไฟล์..."
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} className="clearBtn">
                  <X size={14} />
                </button>
              )}
            </label>

            <button
              className="secondaryButton"
              type="button"
              onClick={() => setShowHistoryArchiveModal(true)}
              title="เปิดดูประวัติการตรวจสอบย้อนหลังทั้งหมด"
              style={{ fontWeight: 600 }}
            >
              <History size={18} />
              <span>ประวัติที่บันทึกไว้</span>
              <span className="counterBadge">{history.length}</span>
            </button>

            <button
              className="secondaryButton"
              type="button"
              onClick={handleExportCSV}
              title="ส่งออกรายงาน CSV สำหรับ Excel"
            >
              <Download size={18} />
              ส่งออก CSV
            </button>

            <button
              className="secondaryButton"
              type="button"
              onClick={handlePrintReport}
              title="พิมพ์รายงานเพื่อการตรวจสอบ"
            >
              <Printer size={18} />
              พิมพ์รายงาน
            </button>

            <button className="primaryButton" type="button" onClick={() => inputRef.current?.click()}>
              <CloudUpload size={18} />
              อัปโหลดภาพตรวจ
            </button>

            <div className="userBadge">
              <div className="avatar">{(user?.name ?? 'U').slice(0, 2).toUpperCase()}</div>
              <div>
                <strong style={{ fontSize: "12px", display: "block" }}>{user?.name ?? '-'}</strong>
                <small style={{ fontSize: "10px", color: "var(--muted)" }}>{user?.role ?? '-'}</small>
              </div>
              <button
                type="button"
                className="logoutBtn"
                onClick={handleLogout}
                title="ออกจากระบบ (Logout)"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </header>

        {/* Live Notification Bar */}
        <div className="noticeBanner">
          <span className="liveBadge">
            <i />
            สถานะ
          </span>
          <p>{notice}</p>
        </div>

        {/* Overview Hero Section */}
        <section className="heroBoard" id="overview">
          <div className="heroCopy">
            <div className="heroTag">ระบบพร้อมใช้งานจริง (Production Ready)</div>
            <h2>ตรวจนับแมลงอัตโนมัติ บ่งชี้พิกัด และแจ้งเตือนจุดวิกฤตตามมาตรฐาน HACCP</h2>
            <p>
              ใช้งานได้ทั้งบนคอมพิวเตอร์และมือถือสำหรับเจ้าหน้าที่ตรวจโรงงาน สามารถถ่ายภาพหรืออัปโหลดแผ่นกาวดักแมลง
              ระบบจะระบุชนิด จำนวน และตำแหน่งที่เกาะติดแผ่นกาว พร้อมคำนวณระดับความเสี่ยงเพื่อวางแผนกำจัดอย่างทันท่วงที
            </p>

            <div className="heroStats">
              <div
                className="statClickable"
                onClick={() => setShowHistoryArchiveModal(true)}
                title="คลิกเพื่อเปิดดูประวัติการตรวจทั้งหมด"
              >
                <strong>{history.length}</strong>
                <span>บันทึกตรวจในระบบ (คลิกดูประวัติ)</span>
              </div>
              <div>
                <strong style={{ color: displayRecord?.riskLevel === "HIGH" ? "#dc2626" : "#16a34a" }}>
                  {displayRecord ? getRiskText(displayRecord.riskLevel) : "พร้อมรับภาพ"}
                </strong>
                <span>ความเสี่ยงรอบล่าสุด</span>
              </div>
              <div>
                <strong>{displayRecord?.total ?? 0} ตัว</strong>
                <span>ตรวจพบในแผ่นล่าสุด</span>
              </div>
            </div>
          </div>

          {/* Interactive Factory Plan */}
          <div className="visualDeck" aria-label="แผนผังโซนโรงงานและจุดตรวจ">
            <div className="factoryPlan">
              {zones.map((zone) => (
                <div
                  className={`planZone z${zone.code} ${selectedZone === zone.code ? "selectedPlan" : ""}`}
                  key={zone.code}
                  onClick={() => {
                    setSelectedZone(zone.code);
                    setTrapId(`TR-${zone.code}-01`);
                  }}
                  title={`คลิกเพื่อเลือก Zone ${zone.code}`}
                >
                  <div className="planZoneHeader">
                    <span>Zone {zone.code}</span>
                    <small className={`riskTag ${zone.risk === "สูง" ? "high" : zone.risk === "กลาง" ? "mid" : "low"}`}>
                      {zone.risk}
                    </small>
                  </div>
                  <b>{zone.insects} <span style={{ fontSize: "14px", fontWeight: "normal" }}>ตัว</span></b>
                  <small>{zone.title}</small>
                </div>
              ))}
            </div>

            <div className="floatingInsight">
              <BrainCircuit size={18} />
              <div>
                <b>ระบบตรวจนับแมลง</b>
                <span>จำนวนที่ตรวจพบ {displayRecord?.total ?? 0} ตัว</span>
              </div>
            </div>
          </div>
        </section>

        {/* KPIs */}
        <section className="kpiGrid">
          {kpis.map((item) => (
            <article className={`kpiCard ${item.tone}`} key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.hint}</small>
            </article>
          ))}
        </section>

        {/* Image Inspection & Real Bounding Box Viewer */}
        <section className="workGrid" id="inspect">
          {/* Upload and Configuration Form */}
          <article className="panel uploadPanel">
            <div className="panelHead">
              <div>
                <p className="eyebrow">Input & Settings</p>
                <h3>นำเข้าภาพแผ่นกาวดักแมลง</h3>
              </div>
              <span className="pill">JPG / PNG / WebP</span>
            </div>

            <div className="uploadControls">
              <label>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>โซนตรวจสอบ</span>
                  <button
                    type="button"
                    onClick={() => setShowAddZoneModal(true)}
                    style={{ background: "transparent", border: "none", color: "var(--green)", fontSize: "11px", fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center", gap: "2px" }}
                  >
                    <Plus size={13} /> เพิ่มโซนใหม่
                  </button>
                </div>
                <select
                  value={selectedZone}
                  onChange={(event) => {
                    const z = event.target.value as ZoneCode;
                    setSelectedZone(z);
                    const traps = trapMasterList[z] || [];
                    setTrapId(traps[0]?.id || `TR-${z}-01`);
                  }}
                >
                  {Object.values(zoneProfiles).map((zone) => (
                    <option value={zone.code} key={zone.code}>
                      Zone {zone.code} {zone.title && zone.title !== `Zone ${zone.code}` ? `- ${zone.title}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>รหัสจุดติดตั้งแผ่นกาว (Trap ID)</span>
                  <button
                    type="button"
                    onClick={() => setShowAddTrapModal(true)}
                    style={{ background: "transparent", border: "none", color: "var(--green)", fontSize: "11px", fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center", gap: "2px" }}
                  >
                    <Plus size={13} /> เพิ่มจุดตรวจ
                  </button>
                </div>
                <select
                  value={trapId}
                  onChange={(event) => {
                    if (event.target.value === "CUSTOM") {
                      setShowAddTrapModal(true);
                    } else {
                      setTrapId(event.target.value);
                    }
                  }}
                >
                  {(trapMasterList[selectedZone] || []).map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.id}{t.name && t.name !== t.id ? `: ${t.name}` : ""}
                    </option>
                  ))}
                  <option value="CUSTOM">+ เพิ่มจุดตรวจใหม่...</option>
                </select>
              </label>

              {/* Detail Info Card for current trap */}
              {(() => {
                const currentTrapInfo = (trapMasterList[selectedZone] || []).find((t) => t.id === trapId);
                if (!currentTrapInfo) return null;
                return (
                  <div style={{ gridColumn: "1 / -1", padding: "10px 14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", fontSize: "12px", color: "#166534", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "8px" }}>
                    <div><strong>📍 ตำแหน่ง:</strong> {currentTrapInfo.location}</div>
                    <div><strong>🔦 ชนิดดักจับ:</strong> {currentTrapInfo.trapType}</div>
                    <div><strong>📏 ระดับความสูง:</strong> {currentTrapInfo.height}</div>
                  </div>
                );
              })()}

              <label style={{ gridColumn: "1 / -1" }}>
                <span>ชื่อเจ้าหน้าที่ผู้ตรวจ (Inspector)</span>
                <input
                  value={inspectorName}
                  onChange={(event) => setInspectorName(event.target.value)}
                  placeholder="เช่น นายสมชาย สมบูรณ์ (QA Lead)"
                />
              </label>
            </div>

            <input
              ref={inputRef}
              className="fileInput"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={onFileChange}
            />

            <div
              className={`dropzone ${isDragging ? "dragging" : ""}`}
              onDragEnter={() => setIsDragging(true)}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setIsDragging(false)}
              onClick={() => inputRef.current?.click()}
            >
              <div className="uploadIcon">
                <FileImage size={34} />
              </div>
              <strong>ลากภาพแผ่นกาวมาวาง หรือคลิกเพื่อถ่ายรูป / เลือกไฟล์</strong>
              <p>ระบบจะประมวลผลพิกัดแมลงและคำนวณจำนวนแยกตามชนิดให้โดยอัตโนมัติทันที</p>
              <button className="secondaryButton" type="button">
                เลือกรูปภาพแผ่นกาว
              </button>
            </div>

            <div className="queueHeader">
              <span>ประวัติการตรวจล่าสุด ({filteredHistory.length})</span>
              <button
                type="button"
                className="textLink"
                onClick={() => {
                  if (confirm("ล้างประวัติการตรวจทั้งหมดในเครื่อง?")) {
                    setHistory([]);
                    setCurrent(null);
                    localStorage.removeItem("trapvision-history-v2");
                  }
                }}
              >
                ล้างทั้งหมด
              </button>
            </div>

            <div className="queueList">
              {filteredHistory.slice(0, 5).map((item) => (
                <div
                  className={`queueItem ${current?.id === item.id ? "activeQueue" : ""}`}
                  key={item.id}
                  onClick={() => setCurrent(item)}
                >
                  <FileImage size={20} />
                  <div>
                    <b>{item.fileName}</b>
                    <span>
                      Zone {item.zone} ({item.trapId}) • {item.total} ตัว • {new Date(item.createdAt).toLocaleDateString("th-TH")}
                    </span>
                  </div>
                  <div className="queueActions">
                    <small className={`badge ${item.status}`}>{item.status}</small>
                    <button
                      type="button"
                      className="deleteBtn"
                      title="ลบรายการ"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteRecord(item.id);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
              {filteredHistory.length === 0 && (
                <p className="emptyNotice">ยังไม่มีรายการตรวจสำหรับเงื่อนไขนี้</p>
              )}
            </div>
          </article>

          {/* Trap Image Viewer */}
          <article className="panel previewPanel">
            <div className="panelHead">
              <div>
                <p className="eyebrow">Trap Image Viewer</p>
                <h3>ภาพแผ่นกาวดักแมลง</h3>
              </div>
              <div className="previewTools">
                <button
                  type="button"
                  className="iconButton"
                  title={isZoomed ? "ย่อกลับ" : "ขยายภาพ"}
                  onClick={() => setIsZoomed(!isZoomed)}
                >
                  {isZoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
                </button>
                <Sparkles size={22} className="aiIcon" />
              </div>
            </div>

            {/* Trap Board Canvas Area */}
            <div className={`trapCard ${displayRecord?.imageUrl ? "hasImage" : ""} ${isZoomed ? "zoomedIn" : ""}`}>
              {displayRecord && displayRecord.imageUrl ? (
                <div style={{ position: "relative", display: "inline-block", maxWidth: "100%" }}>
                  <img
                    src={displayRecord.imageUrl}
                    alt={`ภาพแผ่นกาว ${displayRecord.fileName}`}
                  />
                </div>
              ) : (
                <div className="emptyTrapPlaceholder">
                  <FileImage size={48} style={{ opacity: 0.4 }} />
                  <span>{displayRecord ? "ไม่มีไฟล์รูปภาพแนบในรายการนี้" : "รอการอัปโหลดภาพแผ่นกาว"}</span>
                  <small>{displayRecord ? "บันทึกเฉพาะตัวเลขผลการตรวจสอบ" : "เลือกไฟล์ภาพแผ่นกาวเพื่อเริ่มต้นการวิเคราะห์"}</small>
                </div>
              )}
            </div>

            <div className="modelBar">
              <span>
                <CheckCircle2 size={18} />
                {displayRecord
                  ? `Zone ${displayRecord.zone} | รหัสแผ่นกาว: ${displayRecord.trapId} | ตรวจโดย: ${displayRecord.inspectorName || "Inspector"}`
                  : "รอรับภาพสำหรับการตรวจวิเคราะห์"}
              </span>
              <b>{displayRecord?.total ?? 0} ตัวที่ตรวจพบ</b>
            </div>
          </article>
        </section>

        {/* Analytics & HACCP Threshold Evaluation */}
        <section className="analyticsGrid" id="risk">
          {/* Zone Risk Overview Table */}
          <article className="panel zonePanel">
            <div className="panelHead">
              <div>
                <p className="eyebrow">Risk by Zone (HACCP Standard)</p>
                <h3>การประเมินความเสี่ยงและเกณฑ์ปฏิบัติการ (Action Threshold)</h3>
              </div>
              <Gauge size={22} />
            </div>

            <div className="zoneTable">
              {zones.map((zone) => {
                const isOverThreshold = zone.insects >= zone.actionThreshold;
                return (
                  <div
                    className={`zoneRow ${selectedZone === zone.code ? "highlightRow" : ""}`}
                    key={zone.code}
                    onClick={() => {
                      setSelectedZone(zone.code);
                      setTrapId(`TR-${zone.code}-01`);
                    }}
                  >
                    <div className="zoneBadge">{zone.code}</div>
                    <div>
                      <b>Zone {zone.code}: {zone.title}</b>
                      <span>{zone.sub} • เกณฑ์ควบคุม: {zone.actionThreshold} ตัว</span>
                    </div>
                    <span>{zone.traps} จุดติดตั้ง</span>
                    <span>
                      <strong>{zone.insects}</strong> ตัว
                    </span>
                    <strong
                      className={`risk ${zone.risk === "สูง" ? "high" : zone.risk === "กลาง" ? "mid" : "low"}`}
                    >
                      {zone.risk}
                    </strong>
                    <div className="riskTrack">
                      <i
                        style={{
                          width: `${zone.score}%`,
                          background: isOverThreshold ? "#dc2626" : zone.score > 50 ? "#d97706" : "#16a34a",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Master Trap Point Directory */}
            <div style={{ marginTop: "20px", borderTop: "1px solid var(--line)", paddingTop: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                <div>
                  <strong>ทะเบียนจุดติดตั้งดักจับประจำ Zone {selectedZone} ({trapMasterList[selectedZone]?.length || 0} จุด)</strong>
                  <span style={{ fontSize: "12px", color: "var(--muted)", marginLeft: "10px" }}>คลิกเพื่อเลือกจุดตรวจ</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddTrapModal(true)}
                  className="secondaryButton"
                  style={{ padding: "6px 12px", fontSize: "12px", height: "32px", display: "flex", alignItems: "center", gap: "4px" }}
                >
                  <Plus size={14} /> เพิ่มจุดดักจับในโซนนี้
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "10px" }}>
                {(trapMasterList[selectedZone] || []).map((tp) => (
                  <div
                    key={tp.id}
                    onClick={() => setTrapId(tp.id)}
                    style={{
                      padding: "10px 12px",
                      background: trapId === tp.id ? "#ecfdf5" : "#f8faf8",
                      border: `1px solid ${trapId === tp.id ? "#10b981" : "var(--line)"}`,
                      borderRadius: "8px",
                      cursor: "pointer",
                      fontSize: "12px",
                      transition: "all 120ms ease"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <strong style={{ color: "#13201b" }}>{tp.id}</strong>
                      <span style={{ fontSize: "11px", padding: "1px 6px", background: "#e2e8f0", borderRadius: "4px" }}>{tp.height}</span>
                    </div>
                    <div style={{ fontWeight: 600, color: "#1f7a4d", marginBottom: "2px" }}>{tp.name}</div>
                    <div style={{ color: "var(--muted)", fontSize: "11px", lineHeight: "1.4" }}>📍 {tp.location}</div>
                  </div>
                ))}
              </div>
            </div>
          </article>

          {/* Zone Compliance Overview */}
          <article className="panel zoneSummaryPanel">
            <div className="panelHead">
              <div>
                <p className="eyebrow">HACCP Compliance</p>
                <h3>ภาพรวมการควบคุมตามเกณฑ์มาตรฐาน</h3>
              </div>
              <ShieldCheck size={22} />
            </div>

            <div className="donut">
              <div>
                <strong>{totalInsects}</strong>
                <span>แมลงสะสมรวม</span>
              </div>
            </div>

            <div className="speciesList">
              {zones.map((z) => {
                const ratio = z.actionThreshold > 0 ? Math.min(100, Math.round((z.insects / z.actionThreshold) * 100)) : 0;
                const barColor = z.risk === "สูง" ? "#dc2626" : z.risk === "กลาง" ? "#d97706" : "#16a34a";
                return (
                  <div className="speciesItem" key={z.code}>
                    <div>
                      <span>Zone {z.code} ({z.title})</span>
                      <b>{z.insects} / {z.actionThreshold} ตัว ({z.risk})</b>
                    </div>
                    <p>
                      <i style={{ width: `${ratio}%`, background: barColor }} />
                    </p>
                  </div>
                );
              })}
            </div>
          </article>
        </section>

        {/* History Table & Reports (for real auditors & users) */}
        <section className="reportsSection" id="reports">
          <article className="panel">
            <div className="panelHead">
              <div>
                <p className="eyebrow">Audit Log & Traceability</p>
                <h3>ตารางบันทึกประวัติการตรวจสอบย้อนหลัง (Audit Log)</h3>
              </div>
              <div className="tableFilters" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <button
                  type="button"
                  className="secondaryButton"
                  onClick={() => setShowHistoryArchiveModal(true)}
                  style={{ height: "38px", fontSize: "13px", fontWeight: 600 }}
                >
                  <LayoutGrid size={16} /> ดูประวัติแบบการ์ดภาพ ({history.length})
                </button>
                <select
                  value={filterZone}
                  onChange={(e) => setFilterZone(e.target.value)}
                  className="filterSelect"
                >
                  <option value="ALL">ทุกโซนโรงงาน</option>
                  {Object.values(zoneProfiles).map((z) => (
                    <option value={z.code} key={z.code}>Zone {z.code} - {z.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="tableContainer">
              <table className="auditTable">
                <thead>
                  <tr>
                    <th>วันที่ / เวลา</th>
                    <th>โซน</th>
                    <th>รหัสจุดตรวจ</th>
                    <th>ผู้ตรวจ</th>
                    <th>จำนวนแมลงที่ตรวจพบ</th>
                    <th>เกณฑ์ควบคุม (Threshold)</th>
                    <th>ระดับความเสี่ยง</th>
                    <th>สถานะการบันทึก</th>
                    <th>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.length > 0 ? (
                    filteredHistory.map((rec) => (
                      <tr
                        key={rec.id}
                        className={current?.id === rec.id ? "activeRow" : ""}
                        onClick={() => setSelectedHistoryRecord(rec)}
                        style={{ cursor: "pointer" }}
                        title="คลิกเพื่อดูรายละเอียด"
                      >
                        <td>{new Date(rec.createdAt).toLocaleString("th-TH")}</td>
                        <td>
                          <span className="zoneTag">Zone {rec.zone}</span>
                        </td>
                        <td><strong>{rec.trapId}</strong></td>
                        <td>{rec.inspectorName || "-"}</td>
                        <td><strong style={{ fontSize: "14px" }}>{rec.total}</strong> ตัว</td>
                        <td>{zoneProfiles[rec.zone]?.actionThreshold ?? 30} ตัว</td>
                        <td>
                          <span className={`riskBadge ${rec.riskLevel}`}>
                            {getRiskText(rec.riskLevel)}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${rec.status}`}>{rec.status === "saved" ? "บันทึกแล้ว" : rec.status}</span>
                        </td>
                        <td>
                          <div className="actionBtns" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="viewBtn"
                              title="ดูรายละเอียดผลตรวจ"
                              onClick={() => setSelectedHistoryRecord(rec)}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              className="viewBtn"
                              title="ตรวจบนหน้าจอหลัก"
                              style={{ color: "var(--blue)" }}
                              onClick={() => handleSelectRecordForInspection(rec)}
                            >
                              <Maximize2 size={15} />
                            </button>
                            <button
                              type="button"
                              className="delBtn"
                              title="ลบรายการ"
                              onClick={() => handleDeleteRecord(rec.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={9} className="noDataCell">
                        ไม่พบข้อมูลบันทึกตามเงื่อนไขที่เลือก
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      </section>

      {/* Modal: เพิ่มโซนโรงงานใหม่ */}
      {showAddZoneModal && (
        <div className="modalOverlay" onClick={() => setShowAddZoneModal(false)}>
          <div className="modalContent" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h3><MapPinned size={20} /> เพิ่มโซนโรงงานใหม่</h3>
              <button type="button" className="closeIconBtn" onClick={() => setShowAddZoneModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveNewZone} className="modalBody">
              <label className="modalField">
                <span>รหัสโซน (Zone Code) *</span>
                <input
                  type="text"
                  placeholder="เช่น E, F, WH2"
                  value={newZoneCode}
                  onChange={(e) => setNewZoneCode(e.target.value)}
                  maxLength={6}
                  required
                />
              </label>

              <label className="modalField">
                <span>ชื่อโซนภาษาไทย (Zone Name) *</span>
                <input
                  type="text"
                  placeholder="เช่น คลังสินค้าสำเร็จรูป, แผนกล้างภาชนะ"
                  value={newZoneTitle}
                  onChange={(e) => setNewZoneTitle(e.target.value)}
                  required
                />
              </label>

              <label className="modalField">
                <span>คำอธิบาย / ชื่อภาษาอังกฤษ</span>
                <input
                  type="text"
                  placeholder="เช่น Finished Goods Storage"
                  value={newZoneSub}
                  onChange={(e) => setNewZoneSub(e.target.value)}
                />
              </label>

              <label className="modalField">
                <span>เกณฑ์ควบคุมวิกฤต (Action Threshold: จำนวนแมลงที่เริ่มเสี่ยงสูง)</span>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={newZoneThreshold}
                  onChange={(e) => setNewZoneThreshold(e.target.value)}
                  required
                />
              </label>

              <div className="modalActions">
                <button type="button" className="secondaryButton" onClick={() => setShowAddZoneModal(false)}>
                  ยกเลิก
                </button>
                <button type="submit" className="primaryButton">
                  บันทึกโซนใหม่
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: เพิ่มจุดดักจับใหม่ */}
      {showAddTrapModal && (
        <div className="modalOverlay" onClick={() => setShowAddTrapModal(false)}>
          <div className="modalContent" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h3><Plus size={20} /> เพิ่มจุดดักจับใน Zone {selectedZone}</h3>
              <button type="button" className="closeIconBtn" onClick={() => setShowAddTrapModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveNewTrap} className="modalBody">
              <label className="modalField">
                <span>รหัสจุดติดตั้ง (Trap ID) *</span>
                <input
                  type="text"
                  placeholder={`เช่น TR-${selectedZone}-0${(trapMasterList[selectedZone]?.length || 0) + 1}`}
                  value={newTrapId}
                  onChange={(e) => setNewTrapId(e.target.value)}
                  required
                />
              </label>

              <label className="modalField">
                <span>ชื่อจุดตรวจ (Trap Name) *</span>
                <input
                  type="text"
                  placeholder="เช่น จุดตรวจมุมทิศตะวันออก, จุดตรวจประตูม้วน"
                  value={newTrapName}
                  onChange={(e) => setNewTrapName(e.target.value)}
                  required
                />
              </label>

              <label className="modalField">
                <span>ตำแหน่งติดตั้งแบบละเอียด</span>
                <input
                  type="text"
                  placeholder="เช่น หน้าม่านอากาศ, ข้างเสาต้นที่ 3"
                  value={newTrapLocation}
                  onChange={(e) => setNewTrapLocation(e.target.value)}
                />
              </label>

              <label className="modalField">
                <span>ชนิดอุปกรณ์ดักจับ</span>
                <select
                  value={newTrapType}
                  onChange={(e) => setNewTrapType(e.target.value as TrapPoint["trapType"])}
                >
                  <option value="Glue Board (โคมไฟดักแมลง)">Glue Board (โคมไฟดักแมลงแบบกาว)</option>
                  <option value="Sticky Pad (กล่องดักพื้น)">Sticky Pad (กล่องดักติดพื้น)</option>
                  <option value="Pheromone Trap">Pheromone Trap (กับดักฟีโรโมน)</option>
                </select>
              </label>

              <label className="modalField">
                <span>ระดับความสูงที่ติดตั้ง</span>
                <input
                  type="text"
                  placeholder="เช่น 1.8 ม. หรือ ติดพื้น"
                  value={newTrapHeight}
                  onChange={(e) => setNewTrapHeight(e.target.value)}
                />
              </label>

              <div className="modalActions">
                <button type="button" className="secondaryButton" onClick={() => setShowAddTrapModal(false)}>
                  ยกเลิก
                </button>
                <button type="submit" className="primaryButton">
                  บันทึกจุดตรวจใหม่
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: คลังประวัติการตรวจสอบย้อนหลัง (History Archive) */}
      {showHistoryArchiveModal && (
        <div className="modalOverlay" onClick={() => setShowHistoryArchiveModal(false)}>
          <div className="modalContentLarge" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <div>
                <h3><History size={20} /> ประวัติการตรวจสอบแผ่นกาวดักแมลง (Inspection History)</h3>
                <p className="historyModalSub">
                  รายการผลการตรวจย้อนหลังทั้งหมด <strong>{history.length}</strong> รายการ
                </p>
              </div>
              <button
                type="button"
                className="closeIconBtn"
                onClick={() => setShowHistoryArchiveModal(false)}
                title="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="historyFilterBar">
              <div className="historyFilterGroup">
                <input
                  type="text"
                  className="historySearchInput"
                  placeholder="ค้นหารหัส Trap, โซน, ผู้ตรวจ, วันที่..."
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                />
                <select
                  className="historyFilterSelect"
                  value={historyFilterZone}
                  onChange={(e) => setHistoryFilterZone(e.target.value)}
                >
                  <option value="ALL">ทุกโซนโรงงาน</option>
                  {Object.values(zoneProfiles).map((z) => (
                    <option value={z.code} key={z.code}>Zone {z.code} - {z.title}</option>
                  ))}
                </select>
                <select
                  className="historyFilterSelect"
                  value={historyFilterRisk}
                  onChange={(e) => setHistoryFilterRisk(e.target.value)}
                >
                  <option value="ALL">ระดับความเสี่ยงทั้งหมด</option>
                  <option value="HIGH">⚠️ เสี่ยงสูง (Critical)</option>
                  <option value="MEDIUM">⚡ เฝ้าระวัง (Warning)</option>
                  <option value="LOW">✅ ปกติ (Safe)</option>
                </select>
              </div>

              <div className="viewToggleBtns">
                <button
                  type="button"
                  className={`viewToggleBtn ${historyViewMode === "cards" ? "active" : ""}`}
                  onClick={() => setHistoryViewMode("cards")}
                  title="มุมมองการ์ดภาพ"
                >
                  <LayoutGrid size={15} /> การ์ดภาพ
                </button>
                <button
                  type="button"
                  className={`viewToggleBtn ${historyViewMode === "table" ? "active" : ""}`}
                  onClick={() => setHistoryViewMode("table")}
                  title="มุมมองตาราง"
                >
                  <List size={15} /> ตาราง
                </button>
              </div>
            </div>

            {/* Content Body */}
            <div className="historyModalScrollBody">
              {archiveFilteredHistory.length === 0 ? (
                <div style={{ textAlign: "center", padding: "48px 16px", color: "var(--muted)" }}>
                  <History size={40} style={{ opacity: 0.4, marginBottom: "12px" }} />
                  <h4>ไม่พบข้อมูลบันทึกตามเงื่อนไขที่เลือก</h4>
                  <p style={{ fontSize: "13px" }}>ลองปรับเงื่อนไขการค้นหา หรืออัปโหลดภาพแผ่นกาวเพื่อบันทึกรอบใหม่</p>
                </div>
              ) : historyViewMode === "cards" ? (
                <div className="historyCardsGrid">
                  {archiveFilteredHistory.map((rec) => (
                    <div
                      key={rec.id}
                      className="historyCard"
                      onClick={() => setSelectedHistoryRecord(rec)}
                    >
                      <div className="historyCardThumbWrap">
                        {rec.imageUrl ? (
                          <img
                            src={rec.imageUrl}
                            alt={rec.fileName}
                            className="historyCardThumb"
                          />
                        ) : (
                          <div className="historyCardThumbEmpty">
                            <FileImage size={26} />
                            <span>ไม่มีไฟล์ภาพ</span>
                          </div>
                        )}
                        <span className={`historyCardRiskPill ${rec.riskLevel}`}>
                          {getRiskText(rec.riskLevel)}
                        </span>
                        <span className="historyCardTotalPill">
                          {rec.total} ตัว
                        </span>
                      </div>
                      <div className="historyCardContent">
                        <div className="historyCardHeader">
                          <span className="historyCardTrapId">{rec.trapId}</span>
                          <span className="historyCardZone">Zone {rec.zone}</span>
                        </div>
                        <div className="historyCardMeta">
                          <span>📅 {new Date(rec.createdAt).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                          <span>👤 ผู้ตรวจ: {rec.inspectorName || "-"}</span>
                          <span>🎯 ความเชื่อมั่น: {Math.round(rec.confidence * 100)}%</span>
                        </div>

                        <div className="historyCardPestPills">
                          <span className="miniPestBadge" style={{ background: "#f0fdf4", color: "#166534", border: "1px solid #bbf7d0" }}>
                            🎯 ตรวจพบ: <strong>{rec.total}</strong> ตัว
                          </span>
                          <span className="miniPestBadge" style={{ background: "#f8fafc", color: "#475569", border: "1px solid #e2e8f0" }}>
                            เกณฑ์ควบคุม: {zoneProfiles[rec.zone]?.actionThreshold ?? 30} ตัว
                          </span>
                        </div>

                        <div className="historyCardActions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="cardActionBtn primary"
                            onClick={() => setSelectedHistoryRecord(rec)}
                            title="ดูรายละเอียดฉบับเต็ม"
                          >
                            <Eye size={13} /> ดูรายละเอียด
                          </button>
                          <button
                            type="button"
                            className="cardActionBtn"
                            onClick={() => handleSelectRecordForInspection(rec)}
                            title="โหลดขึ้นหน้าจอตรวจหลักเพื่อดูพิกัดแมลง"
                          >
                            <Maximize2 size={13} /> ตรวจบนจอหลัก
                          </button>
                          <button
                            type="button"
                            className="cardActionBtn danger"
                            onClick={() => handleDeleteRecord(rec.id)}
                            title="ลบประวัตินี้"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <table className="auditTable">
                  <thead>
                    <tr>
                      <th>วันที่ / เวลา</th>
                      <th>โซน</th>
                      <th>รหัสจุดตรวจ</th>
                      <th>ผู้ตรวจ</th>
                      <th>จำนวนแมลงที่ตรวจพบ</th>
                      <th>เกณฑ์ควบคุม (Threshold)</th>
                      <th>ระดับความเสี่ยง</th>
                      <th>สถานะการบันทึก</th>
                      <th>จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {archiveFilteredHistory.map((rec) => (
                      <tr
                        key={rec.id}
                        className={current?.id === rec.id ? "activeRow" : ""}
                        onClick={() => setSelectedHistoryRecord(rec)}
                        style={{ cursor: "pointer" }}
                      >
                        <td>{new Date(rec.createdAt).toLocaleString("th-TH")}</td>
                        <td><span className="zoneTag">Zone {rec.zone}</span></td>
                        <td><strong>{rec.trapId}</strong></td>
                        <td>{rec.inspectorName || "-"}</td>
                        <td><strong>{rec.total}</strong> ตัว</td>
                        <td>{zoneProfiles[rec.zone]?.actionThreshold ?? 30} ตัว</td>
                        <td>
                          <span className={`riskBadge ${rec.riskLevel}`}>
                            {getRiskText(rec.riskLevel)}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${rec.status}`}>{rec.status === "saved" ? "บันทึกแล้ว" : rec.status}</span>
                        </td>
                        <td>
                          <div className="actionBtns" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="viewBtn"
                              title="ดูรายละเอียด"
                              onClick={() => setSelectedHistoryRecord(rec)}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              className="viewBtn"
                              title="ตรวจบนจอหลัก"
                              style={{ color: "var(--blue)" }}
                              onClick={() => handleSelectRecordForInspection(rec)}
                            >
                              <Maximize2 size={15} />
                            </button>
                            <button
                              type="button"
                              className="delBtn"
                              title="ลบรายการ"
                              onClick={() => handleDeleteRecord(rec.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="modalActions" style={{ padding: "14px 24px", background: "#fbfdfb" }}>
              <button
                type="button"
                className="secondaryButton"
                onClick={handleExportCSV}
              >
                <Download size={16} /> ส่งออก CSV
              </button>
              <button
                type="button"
                className="secondaryButton"
                onClick={handlePrintReport}
              >
                <Printer size={16} /> พิมพ์รายงาน
              </button>
              <button
                type="button"
                className="primaryButton"
                onClick={() => setShowHistoryArchiveModal(false)}
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: รายละเอียดผลตรวจและพิกัดแมลงเฉพาะรอบ (Record Detail Modal) */}
      {selectedHistoryRecord && (
        <div className="modalOverlay" onClick={() => setSelectedHistoryRecord(null)}>
          <div className="modalContentLarge" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <div>
                <h3>
                  <FileImage size={20} /> รายละเอียดผลตรวจ: {selectedHistoryRecord.trapId} (Zone {selectedHistoryRecord.zone})
                </h3>
                <p className="historyModalSub">
                  บันทึกเมื่อ: {new Date(selectedHistoryRecord.createdAt).toLocaleString("th-TH")} | ไฟล์: {selectedHistoryRecord.fileName}
                </p>
              </div>
              <button
                type="button"
                className="closeIconBtn"
                onClick={() => setSelectedHistoryRecord(null)}
                title="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>

            <div className="historyModalScrollBody">
              <div className="historyDetailGrid">
                {/* Left: Original Trap Image */}
                <div>
                  <div className="detailImageWrapper">
                    {selectedHistoryRecord.imageUrl ? (
                      <div className="detailImageFrame">
                        <img
                          src={selectedHistoryRecord.imageUrl}
                          alt={selectedHistoryRecord.fileName}
                        />
                      </div>
                    ) : (
                      <div style={{ textAlign: "center", padding: "48px 16px", color: "var(--muted)" }}>
                        <FileImage size={44} style={{ opacity: 0.4, marginBottom: 8 }} />
                        <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>ไม่มีไฟล์รูปภาพแนบในรายการนี้</p>
                        <small>บันทึกเฉพาะตัวเลขผลการตรวจสอบ</small>
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "8px", fontSize: "12px", color: "var(--muted)" }}>
                    <span>📍 จำนวนแมลงที่ตรวจพบ: <strong>{selectedHistoryRecord.total} ตัว</strong></span>
                    <span>🎯 ความเชื่อมั่นในการตรวจจับ: <strong>{Math.round(selectedHistoryRecord.confidence * 100)}%</strong></span>
                  </div>
                </div>

                {/* Right: Inspection Stats & HACCP CAPA */}
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div className="detailStatBox">
                    <div className="detailStatRow">
                      <span>รหัสจุดติดตั้งแผ่นกาว:</span>
                      <strong>{selectedHistoryRecord.trapId}</strong>
                    </div>
                    <div className="detailStatRow">
                      <span>โซนโรงงาน:</span>
                      <strong>Zone {selectedHistoryRecord.zone} ({zoneProfiles[selectedHistoryRecord.zone]?.title || "ทั่วไป"})</strong>
                    </div>
                    <div className="detailStatRow">
                      <span>ผู้ตรวจ:</span>
                      <strong>{selectedHistoryRecord.inspectorName || "-"}</strong>
                    </div>
                    <div className="detailStatRow">
                      <span>สถานะการประเมิน:</span>
                      <strong className={`riskBadge ${selectedHistoryRecord.riskLevel}`}>
                        {getRiskText(selectedHistoryRecord.riskLevel)}
                      </strong>
                    </div>
                    {selectedHistoryRecord.notes && (
                      <div className="detailStatRow" style={{ flexDirection: "column", gap: "4px" }}>
                        <span>หมายเหตุ / บันทึกเพิ่มเติม:</span>
                        <div style={{ fontSize: "12px", color: "var(--ink)", background: "#ffffff", padding: "6px 8px", borderRadius: "4px", border: "1px solid var(--line)" }}>
                          {selectedHistoryRecord.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Inspection & HACCP Status */}
                  <div className="detailStatBox">
                    <b style={{ fontSize: "13px", color: "var(--ink)" }}>สรุปผลการประเมินตามเกณฑ์มาตรฐาน HACCP</b>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "10px", fontSize: "12px" }}>
                      <div style={{ background: "#f8faf8", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)" }}>
                        <span style={{ color: "var(--muted)", display: "block" }}>จำนวนที่ตรวจพบบนแผ่นกาว:</span>
                        <strong style={{ fontSize: "16px", color: "#13201b" }}>{selectedHistoryRecord.total} ตัว</strong>
                      </div>
                      <div style={{ background: "#f8faf8", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)" }}>
                        <span style={{ color: "var(--muted)", display: "block" }}>เกณฑ์ควบคุมวิกฤต (Threshold):</span>
                        <strong style={{ fontSize: "16px", color: "#13201b" }}>{zoneProfiles[selectedHistoryRecord.zone]?.actionThreshold ?? 30} ตัว</strong>
                      </div>
                      <div style={{ background: "#f8faf8", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)" }}>
                        <span style={{ color: "var(--muted)", display: "block" }}>สัดส่วนเทียบเกณฑ์ควบคุม:</span>
                        <strong style={{ fontSize: "16px", color: selectedHistoryRecord.riskLevel === "HIGH" ? "#dc2626" : "#166534" }}>
                          {Math.round((selectedHistoryRecord.total / (zoneProfiles[selectedHistoryRecord.zone]?.actionThreshold || 30)) * 100)}%
                        </strong>
                      </div>
                      <div style={{ background: "#f8faf8", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)" }}>
                        <span style={{ color: "var(--muted)", display: "block" }}>สถานะการวิเคราะห์ภาพ:</span>
                        <strong style={{ fontSize: "16px", color: "#13201b" }}>ตรวจนับอัตโนมัติ</strong>
                      </div>
                    </div>
                  </div>

                  {/* HACCP CAPA recommendation */}
                  <div className={`detailCapaBox ${selectedHistoryRecord.riskLevel}`}>
                    <b>
                      {selectedHistoryRecord.riskLevel === "HIGH"
                        ? "⚠️ มาตรการแก้ไขฉุกเฉิน (CAPA - Critical Action Required)"
                        : selectedHistoryRecord.riskLevel === "MEDIUM"
                        ? "⚡ มาตรการเฝ้าระวัง (Warning / Enhanced Monitoring)"
                        : "✅ สถานะปกติ (Normal Safe Level - HACCP Compliant)"}
                    </b>
                    <p style={{ margin: "6px 0 0" }}>
                      {selectedHistoryRecord.riskLevel === "HIGH"
                        ? `จำนวนแมลง (${selectedHistoryRecord.total} ตัว) เกินเกณฑ์ Action Threshold ของ Zone ${selectedHistoryRecord.zone} ให้เปลี่ยนแผ่นกาวทันที ตรวจสอบม่านอากาศและรอยรั่วขอบประตู และประสานงานทีม Pest Control ฉีดพ่นควบคุมภายใน 12 ชั่วโมง`
                        : selectedHistoryRecord.riskLevel === "MEDIUM"
                        ? `จำนวนแมลงอยู่ในระดับเฝ้าระวัง ให้เพิ่มความถี่การตรวจเช็คในสัปดาห์นี้ และทำความสะอาดพื้นที่รอบจุดตรวจ ${selectedHistoryRecord.trapId}`
                        : `จำนวนแมลงอยู่ในเกณฑ์ปลอดภัยตามมาตรฐาน GMP/HACCP บันทึกผลลงทะเบียนประวัติและตรวจตามรอบปกติ`}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="modalActions" style={{ padding: "14px 24px", background: "#fbfdfb" }}>
              <button
                type="button"
                className="primaryButton"
                onClick={() => handleSelectRecordForInspection(selectedHistoryRecord)}
              >
                <Maximize2 size={16} /> ตรวจบนจอหลัก (Inspect on Main Screen)
              </button>
              <button
                type="button"
                className="secondaryButton"
                onClick={() => window.print()}
              >
                <Printer size={16} /> พิมพ์รายงาน
              </button>
              <button
                type="button"
                className="secondaryButton"
                onClick={() => setSelectedHistoryRecord(null)}
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
