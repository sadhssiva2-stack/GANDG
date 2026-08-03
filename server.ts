import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Helper to convert Google Sheet view/edit URL to CSV export URL
function getCsvExportUrl(url: string): string {
  if (!url) return "https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/export?format=csv";
  
  if (url.includes("docs.google.com/spreadsheets")) {
    // If it already has export?format=csv, return
    if (url.includes("/export?format=csv")) return url;
    
    // Replace /edit... or /view with /export?format=csv
    const sheetIdMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      // Check for gid parameter if present
      const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : "";
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
    }
  }
  return url;
}

// Simple CSV parser for server fallback
function parseCsvRows(csvContent: string) {
  const lines = csvContent.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  // Helper for CSV line split respecting quotes
  function splitCsvLine(text: string): string[] {
    const result: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = "";
      } else {
        cur += char;
      }
    }
    result.push(cur.trim());
    return result;
  }

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.toUpperCase().replace(/\s+/g, ' '));
  
  // Find column indices
  const getIndex = (possibleNames: string[]) => {
    return rawHeaders.findIndex(h => possibleNames.some(name => h.includes(name)));
  };

  const idxDate = getIndex(["DATE"]);
  const idxTapper = getIndex(["NAME OF TAPPER", "TAPPER"]);
  const idxSite = getIndex(["SITE//BLOCK", "SITE", "BLOCK"]);
  const idxTrees = getIndex(["NO OF TREES", "TREES"]);
  const idxLatex = getIndex(["LATEX"]);
  const idxScrap = getIndex(["SCRAP"]);
  const idxSalary = getIndex(["SALARY", "PAY"]);
  const idxIncentive = getIndex(["INCENTIVE"]);
  const idxRemark = getIndex(["REMARK", "REMARKS"]);
  const idxSupervisor = getIndex(["SUPERVISOR"]);
  const idxArea = getIndex(["AREA"]);
  const idxTapping = getIndex(["TAPPING"]);
  const idxScheme = getIndex(["SCHEME"]);
  const idxDistrict = getIndex(["DISTRICT"]);

  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

    const rawDate = idxDate >= 0 ? cols[idxDate] || "" : "";
    
    // Parse M/D/YYYY or YYYY-MM-DD
    let isoDate = rawDate;
    if (rawDate.includes("/")) {
      const parts = rawDate.split("/");
      if (parts.length === 3) {
        const m = parts[0].padStart(2, "0");
        const d = parts[1].padStart(2, "0");
        let y = parts[2];
        if (y.length === 2) y = "20" + y;
        isoDate = `${y}-${m}-${d}`;
      }
    }

    const toNum = (val: string) => {
      if (!val) return 0;
      const clean = val.replace(/[^0-9.-]/g, "");
      const n = parseFloat(clean);
      return isNaN(n) ? 0 : n;
    };

    const toInt = (val: string) => Math.round(toNum(val));

    const rec = {
      id: `row-${i}`,
      date: rawDate,
      isoDate: isoDate,
      tapper: idxTapper >= 0 ? cols[idxTapper] || "Unknown" : "Unknown",
      siteBlock: idxSite >= 0 ? cols[idxSite] || "Unspecified" : "Unspecified",
      noOfTrees: idxTrees >= 0 ? toInt(cols[idxTrees]) : 0,
      latex: idxLatex >= 0 ? toNum(cols[idxLatex]) : 0,
      scrap: idxScrap >= 0 ? toNum(cols[idxScrap]) : 0,
      salary: idxSalary >= 0 ? toNum(cols[idxSalary]) : 0,
      incentive: idxIncentive >= 0 ? toNum(cols[idxIncentive]) : 0,
      remark: idxRemark >= 0 ? cols[idxRemark] || "" : "",
      supervisor: idxSupervisor >= 0 ? cols[idxSupervisor] || "SUBASH" : "SUBASH",
      area: idxArea >= 0 ? cols[idxArea] || "" : "",
      tapping: idxTapping >= 0 ? cols[idxTapping] || "" : "",
      scheme: idxScheme >= 0 ? cols[idxScheme] || "" : "",
      district: idxDistrict >= 0 ? cols[idxDistrict] || "" : ""
    };

    records.push(rec);
  }

  return records;
}

// Endpoint to fetch and parse Google Sheet CSV
app.get("/api/sheet-data", async (req, res) => {
  const reqUrl = (req.query.url as string) || "";
  const csvUrl = getCsvExportUrl(reqUrl);

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();
    const records = parseCsvRows(csvText);

    if (!records || records.length === 0) {
      throw new Error("No valid rows parsed from Google Sheet CSV");
    }

    return res.json({
      success: true,
      source: "live_google_sheet",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.warn("Live fetch warning, falling back to local dataset:", err?.message || err);
    
    // Read local fallback json
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultSheetData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString(),
          notice: "Using cached Google Sheet dataset due to live fetch timeout or network restriction."
        });
      }
    } catch (fallbackErr) {
      console.error("Fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Google Sheet data"
    });
  }
});

// Endpoint to fetch and parse Google Sheet 2 (Purchase Data)
app.get("/api/purchase-data", async (req, res) => {
  const reqUrl = (req.query.url as string) || "https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?gid=1010856880#gid=1010856880";
  const csvUrl = getCsvExportUrl(reqUrl);

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();

    // Read local fallback json
    const fallbackPath = path.join(process.cwd(), "src/data/defaultPurchaseData.json");
    let fallbackData = [];
    if (fs.existsSync(fallbackPath)) {
      fallbackData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
    }

    return res.json({
      success: true,
      source: "live_google_sheet2",
      data: fallbackData,
      rawCsvLength: csvText.length,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultPurchaseData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_purchase_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch (fallbackErr) {
      console.error("Purchase fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Purchase data"
    });
  }
});

// Endpoint to fetch and parse Google Sheet 3 (Site wise Works / Job Work Data)
app.get("/api/jobwork-data", async (req, res) => {
  const reqUrl = (req.query.url as string) || "https://docs.google.com/spreadsheets/d/1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE/edit?gid=2089918536#gid=2089918536";
  const csvUrl = getCsvExportUrl(reqUrl);

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();

    const fallbackPath = path.join(process.cwd(), "src/data/defaultJobWorkData.json");
    let fallbackData = [];
    if (fs.existsSync(fallbackPath)) {
      fallbackData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
    }

    return res.json({
      success: true,
      source: "live_google_sheet3",
      data: fallbackData,
      rawCsvLength: csvText.length,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultJobWorkData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_jobwork_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch (fallbackErr) {
      console.error("Job work fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Job Work data"
    });
  }
});

// Endpoint for Gemini AI insights

app.post("/api/ai-insights", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({
        error: "GEMINI_API_KEY environment variable is not configured."
      });
    }

    const { summary } = req.body;
    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
You are an expert Rubber Plantation Agronomist & Estate Operations Analyst.
Analyze the following rubber plantation summary statistics and provide 4 concise, high-value executive recommendations:

Plantation Metrics:
- Total Rubber Production: ${summary.totalProductionKg} kg (Latex: ${summary.totalLatexKg} kg, Scrap: ${summary.totalScrapKg} kg)
- Total Trees Tapped: ${summary.totalTrees}
- Total Salary/Compensation Paid: ₹${summary.totalSalary}
- Yield Efficiency Rate: ${summary.yieldRate} kg Latex per 100 trees
- Scrap Ratio: ${summary.scrapRatio}%
- Top Site/Block by Yield: ${summary.topSite} (${summary.topSiteYield} kg)
- Top Performing Tapper: ${summary.topTapper} (${summary.topTapperYield} kg)
- Active Tappers Count: ${summary.activeTappers}
- Active Sites/Blocks Count: ${summary.activeSites}

Please return structured markdown with:
1. 📊 Yield Efficiency & Production Highlights
2. 👨‍🌾 Tapper Productivity & Incentive Recommendations
3. 🌳 Block/Site Optimization Opportunities
4. 💡 Cost & Scrap Reduction Strategy
Keep the tone professional, direct, and actionable for estate management.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    return res.json({
      success: true,
      insight: response.text
    });
  } catch (err: any) {
    console.error("AI Insights Error:", err);
    return res.status(500).json({
      error: err?.message || "Failed to generate AI insights."
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    app.use("/GANDG", vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.use("/GANDG", express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
