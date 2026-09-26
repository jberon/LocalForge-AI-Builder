import type { HubDeliverable } from "@shared/schema";
import { createRequire } from "module";
import type { Readable } from "stream";

const require_ = createRequire(typeof __filename === "string" ? __filename : import.meta.url);
const PDFDocumentLib = require_("pdfkit");
const PDFDocumentCtor: new (opts?: Record<string, unknown>) => PDFDocument =
  PDFDocumentLib.default || PDFDocumentLib;

type PDFDocument = {
  font(name: string): PDFDocument;
  fontSize(size: number): PDFDocument;
  fillColor(color: string): PDFDocument;
  strokeColor(color: string): PDFDocument;
  lineWidth(width: number): PDFDocument;
  text(text: string, opts?: Record<string, unknown>): PDFDocument;
  moveDown(lines?: number): PDFDocument;
  moveTo(x: number, y: number): PDFDocument;
  lineTo(x: number, y: number): PDFDocument;
  stroke(): PDFDocument;
  addPage(): PDFDocument;
  end(): void;
  pipe(dest: NodeJS.WritableStream): NodeJS.WritableStream;
  y: number;
} & Readable;

const PHASE_ORDER = ["research", "strategy", "marketing", "growth", "finance", "review"];

const PHASE_LABELS: Record<string, string> = {
  research: "Research",
  strategy: "Strategy",
  marketing: "Marketing",
  growth: "Growth",
  finance: "Finance",
  review: "Review",
};

const PHASE_SUMMARIES: Record<string, string> = {
  research: "Market research findings, competitive landscape analysis, and data-driven insights gathered during the discovery phase.",
  strategy: "Strategic direction, positioning, and business model recommendations developed by the executive team.",
  marketing: "Marketing assets, campaign plans, brand guidelines, and promotional materials created for go-to-market execution.",
  growth: "Growth strategies, channel plans, SEO roadmaps, and partnership opportunities identified for scaling.",
  finance: "Financial projections, budget allocations, and revenue models supporting the business plan.",
  review: "Review summaries and cross-functional assessments of overall business readiness.",
};

const TYPE_LABELS: Record<string, string> = {
  "marketing-copy": "Marketing Copy",
  "pricing-strategy": "Pricing Strategy",
  "launch-plan": "Launch Plan",
  "ad-campaign": "Ad Campaign",
  "competitor-analysis": "Competitor Analysis",
  "growth-roadmap": "Growth Roadmap",
  "brand-guidelines": "Brand Guidelines",
  "press-release": "Press Release",
  "social-media-plan": "Social Media Plan",
  "financial-projection": "Financial Projection",
  "seo-strategy": "SEO Strategy",
  "partnership-proposal": "Partnership Proposal",
};

const EXEC_LABELS: Record<string, string> = {
  ceo: "CEO",
  cmo: "CMO",
  cfo: "CFO",
  "head-of-growth": "Head of Growth",
  "head-of-product-marketing": "Head of Product Marketing",
};

interface ExportOptions {
  projectName: string;
  projectDescription?: string;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function renderMarkdownToPdf(doc: PDFDocument, content: string): void {
  const lines = content.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      doc.moveDown(0.3);
      continue;
    }

    if (trimmed.startsWith("### ")) {
      doc.moveDown(0.5);
      doc.font("Helvetica-Bold").fontSize(12).fillColor("#1a1a1a")
        .text(trimmed.replace(/^###\s+/, ""));
      doc.moveDown(0.3);
    } else if (trimmed.startsWith("## ")) {
      doc.moveDown(0.5);
      doc.font("Helvetica-Bold").fontSize(14).fillColor("#1a1a1a")
        .text(trimmed.replace(/^##\s+/, ""));
      doc.moveDown(0.3);
    } else if (trimmed.startsWith("# ")) {
      doc.moveDown(0.5);
      doc.font("Helvetica-Bold").fontSize(16).fillColor("#1a1a1a")
        .text(trimmed.replace(/^#\s+/, ""));
      doc.moveDown(0.4);
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const bulletText = trimmed.replace(/^[-*]\s+/, "");
      const cleaned = bulletText.replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1");
      doc.font("Helvetica").fontSize(10).fillColor("#333333");
      doc.text(`  \u2022  ${cleaned}`, { indent: 10 });
    } else if (/^\d+\.\s/.test(trimmed)) {
      const cleaned = trimmed.replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1");
      doc.font("Helvetica").fontSize(10).fillColor("#333333")
        .text(cleaned, { indent: 10 });
    } else if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed.split("|").filter(c => c.trim()).map(c => c.trim());
      if (cells.every(c => /^[-:]+$/.test(c))) continue;
      const lineIdx = lines.indexOf(line);
      const nextLine = lines[lineIdx + 1]?.trim() || "";
      const isHeader = nextLine.startsWith("|") && /^[|\s:-]+$/.test(nextLine);

      if (isHeader) {
        doc.font("Helvetica-Bold").fontSize(9).fillColor("#1a1a1a");
      } else {
        doc.font("Helvetica").fontSize(9).fillColor("#333333");
      }
      doc.text(cells.join("  |  "), { indent: 5 });
    } else {
      const cleaned = trimmed.replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1");
      doc.font("Helvetica").fontSize(10).fillColor("#333333")
        .text(cleaned);
    }
  }
}

function renderSources(doc: PDFDocument, sources: Array<{ url: string; title: string; type?: string }> | null): void {
  if (!sources || !Array.isArray(sources) || sources.length === 0) return;
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#1a1a1a")
    .text("Sources:");
  doc.moveDown(0.2);
  for (const src of sources) {
    doc.font("Helvetica").fontSize(8).fillColor("#0066cc")
      .text(`\u2022  ${src.title} - ${src.url}`, { link: src.url });
    doc.moveDown(0.1);
  }
}

function inferPhaseFromType(type: string): string {
  const typeToPhase: Record<string, string> = {
    "competitor-analysis": "research",
    "pricing-strategy": "strategy",
    "marketing-copy": "marketing",
    "launch-plan": "marketing",
    "ad-campaign": "marketing",
    "brand-guidelines": "marketing",
    "press-release": "marketing",
    "social-media-plan": "marketing",
    "growth-roadmap": "growth",
    "seo-strategy": "growth",
    "partnership-proposal": "growth",
    "financial-projection": "finance",
  };
  return typeToPhase[type] || "review";
}

function groupByPhase(deliverables: HubDeliverable[]): Map<string, HubDeliverable[]> {
  const grouped = new Map<string, HubDeliverable[]>();
  for (const d of deliverables) {
    const phase = inferPhaseFromType(d.type);
    if (!grouped.has(phase)) grouped.set(phase, []);
    grouped.get(phase)!.push(d);
  }
  return grouped;
}

function buildExecutiveSummary(deliverables: HubDeliverable[], grouped: Map<string, HubDeliverable[]>): string {
  const phases = PHASE_ORDER.filter(p => grouped.has(p) && grouped.get(p)!.length > 0);
  const executives = new Set(deliverables.map(d => d.executiveId));
  const execList = Array.from(executives).map(e => EXEC_LABELS[e] || e).join(", ");

  let summary = `This strategy pack contains ${deliverables.length} deliverables across ${phases.length} business phases, `;
  summary += `produced by ${executives.size} executive${executives.size !== 1 ? "s" : ""} (${execList}). `;
  summary += `Coverage spans: ${phases.map(p => PHASE_LABELS[p] || p).join(", ")}. `;

  for (const phase of phases) {
    const items = grouped.get(phase)!;
    const types = items.map(d => TYPE_LABELS[d.type] || d.type);
    summary += `The ${PHASE_LABELS[phase]} phase includes ${items.length} deliverable${items.length !== 1 ? "s" : ""} (${types.join(", ")}). `;
  }

  return summary;
}

export function generateSingleDeliverablePdf(
  deliverable: HubDeliverable,
  options: ExportOptions
): PDFDocument {
  const doc: PDFDocument = new PDFDocumentCtor({
    size: "A4",
    margins: { top: 60, bottom: 60, left: 50, right: 50 },
    info: {
      Title: deliverable.title,
      Author: `${EXEC_LABELS[deliverable.executiveId] || deliverable.executiveId} - ${options.projectName}`,
      Subject: TYPE_LABELS[deliverable.type] || deliverable.type,
      Creator: "LocalForge Business Hub",
    },
  });

  doc.font("Helvetica").fontSize(10).fillColor("#888888")
    .text("LocalForge Business Hub", { align: "right" });
  doc.moveDown(0.2);
  doc.font("Helvetica").fontSize(9).fillColor("#aaaaaa")
    .text(formatDate(deliverable.createdAt), { align: "right" });

  doc.moveDown(1.5);

  doc.font("Helvetica-Bold").fontSize(22).fillColor("#111111")
    .text(deliverable.title, { align: "left" });

  doc.moveDown(0.4);

  const typeLabel = TYPE_LABELS[deliverable.type] || deliverable.type;
  const execLabel = EXEC_LABELS[deliverable.executiveId] || deliverable.executiveId;
  doc.font("Helvetica").fontSize(10).fillColor("#666666")
    .text(`${typeLabel}  \u2022  ${execLabel}  \u2022  ${options.projectName}`);

  doc.moveDown(0.3);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#e0e0e0").lineWidth(0.5).stroke();
  doc.moveDown(1);

  renderMarkdownToPdf(doc, deliverable.content);

  const sources = deliverable.sources as Array<{ url: string; title: string; type: string }> | null;
  if (sources && Array.isArray(sources) && sources.length > 0) {
    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#e0e0e0").lineWidth(0.5).stroke();
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#1a1a1a")
      .text("Sources");
    doc.moveDown(0.3);
    for (const src of sources) {
      doc.font("Helvetica").fontSize(9).fillColor("#0066cc")
        .text(`\u2022  ${src.title}`, { link: src.url, underline: true });
      doc.font("Helvetica").fontSize(8).fillColor("#999999")
        .text(`   ${src.url}`);
      doc.moveDown(0.2);
    }
  }

  doc.end();
  return doc;
}

export function generateStrategyPackPdf(
  deliverables: HubDeliverable[],
  options: ExportOptions
): PDFDocument {
  const doc: PDFDocument = new PDFDocumentCtor({
    size: "A4",
    margins: { top: 60, bottom: 60, left: 50, right: 50 },
    info: {
      Title: `${options.projectName} - Strategy Pack`,
      Author: "LocalForge Business Hub",
      Subject: "Business Strategy Pack",
      Creator: "LocalForge Business Hub",
    },
  });

  const grouped = groupByPhase(deliverables);

  doc.font("Helvetica").fontSize(10).fillColor("#888888")
    .text("LocalForge Business Hub", { align: "right" });
  doc.moveDown(3);
  doc.font("Helvetica-Bold").fontSize(28).fillColor("#111111")
    .text(options.projectName, { align: "center" });
  doc.moveDown(0.4);
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#444444")
    .text("Strategy Pack", { align: "center" });
  doc.moveDown(0.5);
  if (options.projectDescription) {
    doc.font("Helvetica").fontSize(11).fillColor("#666666")
      .text(options.projectDescription, { align: "center" });
    doc.moveDown(0.5);
  }
  doc.font("Helvetica").fontSize(10).fillColor("#999999")
    .text(formatDate(Date.now()), { align: "center" });
  doc.moveDown(0.3);
  doc.font("Helvetica").fontSize(10).fillColor("#999999")
    .text(`${deliverables.length} deliverables`, { align: "center" });

  doc.addPage();
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#111111")
    .text("Executive Summary");
  doc.moveDown(0.8);
  const summaryText = buildExecutiveSummary(deliverables, grouped);
  doc.font("Helvetica").fontSize(11).fillColor("#333333")
    .text(summaryText, { lineGap: 3 });

  doc.addPage();
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#111111")
    .text("Table of Contents");
  doc.moveDown(1);

  let tocIndex = 1;
  for (const phase of PHASE_ORDER) {
    const phaseDeliverables = grouped.get(phase);
    if (!phaseDeliverables || phaseDeliverables.length === 0) continue;

    doc.font("Helvetica-Bold").fontSize(12).fillColor("#333333")
      .text(`${PHASE_LABELS[phase] || phase}`);
    doc.moveDown(0.2);

    for (const d of phaseDeliverables) {
      const execLabel = EXEC_LABELS[d.executiveId] || d.executiveId;
      doc.font("Helvetica").fontSize(10).fillColor("#555555")
        .text(`  ${tocIndex}. ${d.title} (${execLabel})`, { indent: 15 });
      tocIndex++;
    }
    doc.moveDown(0.4);
  }

  for (const phase of PHASE_ORDER) {
    const phaseDeliverables = grouped.get(phase);
    if (!phaseDeliverables || phaseDeliverables.length === 0) continue;

    doc.addPage();

    doc.font("Helvetica-Bold").fontSize(20).fillColor("#111111")
      .text(PHASE_LABELS[phase] || phase);
    doc.moveDown(0.2);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#cccccc").lineWidth(1).stroke();
    doc.moveDown(0.5);

    const phaseSummary = PHASE_SUMMARIES[phase];
    if (phaseSummary) {
      doc.font("Helvetica-Oblique").fontSize(10).fillColor("#555555")
        .text(phaseSummary, { lineGap: 2 });
      doc.moveDown(0.8);
    }

    for (let i = 0; i < phaseDeliverables.length; i++) {
      const d = phaseDeliverables[i];
      if (i > 0) {
        doc.addPage();
      }

      const typeLabel = TYPE_LABELS[d.type] || d.type;
      const execLabel = EXEC_LABELS[d.executiveId] || d.executiveId;

      doc.font("Helvetica-Bold").fontSize(16).fillColor("#1a1a1a")
        .text(d.title);
      doc.moveDown(0.3);
      doc.font("Helvetica").fontSize(9).fillColor("#777777")
        .text(`${typeLabel}  \u2022  ${execLabel}  \u2022  ${formatDate(d.createdAt)}`);
      doc.moveDown(0.8);

      renderMarkdownToPdf(doc, d.content);

      renderSources(doc, d.sources as Array<{ url: string; title: string; type: string }> | null);
    }
  }

  doc.end();
  return doc;
}

export function generateMarkdownExport(
  deliverable: HubDeliverable,
  options: ExportOptions
): string {
  const execLabel = EXEC_LABELS[deliverable.executiveId] || deliverable.executiveId;
  const typeLabel = TYPE_LABELS[deliverable.type] || deliverable.type;
  const date = formatDate(deliverable.createdAt);

  let md = `# ${deliverable.title}\n\n`;
  md += `**Project:** ${options.projectName}  \n`;
  md += `**Type:** ${typeLabel}  \n`;
  md += `**Author:** ${execLabel}  \n`;
  md += `**Date:** ${date}  \n`;
  md += `**Status:** ${deliverable.status}  \n\n`;
  md += `---\n\n`;
  md += deliverable.content;

  const sources = deliverable.sources as Array<{ url: string; title: string }> | null;
  if (sources && Array.isArray(sources) && sources.length > 0) {
    md += `\n\n---\n\n## Sources\n\n`;
    for (const src of sources) {
      md += `- [${src.title}](${src.url})\n`;
    }
  }

  return md;
}

export function generateStrategyPackMarkdown(
  deliverables: HubDeliverable[],
  options: ExportOptions
): string {
  const grouped = groupByPhase(deliverables);

  let md = `# ${options.projectName} - Strategy Pack\n\n`;
  if (options.projectDescription) {
    md += `${options.projectDescription}\n\n`;
  }
  md += `**Generated:** ${formatDate(Date.now())}  \n`;
  md += `**Deliverables:** ${deliverables.length}  \n\n`;
  md += `---\n\n`;

  md += `## Executive Summary\n\n`;
  md += buildExecutiveSummary(deliverables, grouped);
  md += `\n\n---\n\n`;

  md += `## Table of Contents\n\n`;
  let tocIdx = 1;
  for (const phase of PHASE_ORDER) {
    const items = grouped.get(phase);
    if (!items || items.length === 0) continue;
    md += `### ${PHASE_LABELS[phase] || phase}\n\n`;
    for (const d of items) {
      md += `${tocIdx}. ${d.title}\n`;
      tocIdx++;
    }
    md += `\n`;
  }

  md += `---\n\n`;

  for (const phase of PHASE_ORDER) {
    const items = grouped.get(phase);
    if (!items || items.length === 0) continue;

    md += `# ${PHASE_LABELS[phase] || phase}\n\n`;
    if (PHASE_SUMMARIES[phase]) {
      md += `*${PHASE_SUMMARIES[phase]}*\n\n`;
    }

    for (const d of items) {
      const execLabel = EXEC_LABELS[d.executiveId] || d.executiveId;
      md += `## ${d.title}\n\n`;
      md += `*${TYPE_LABELS[d.type] || d.type} | ${execLabel} | ${formatDate(d.createdAt)}*\n\n`;
      md += d.content;
      md += `\n\n---\n\n`;
    }
  }

  return md;
}
