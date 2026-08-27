#!/usr/bin/env node
/**
 * vispubdata.csv → data/vispubdata-network.json
 *
 * CSV は vispubdata の Main dataset。
 * https://docs.google.com/spreadsheets/d/1xgoOPu28dQSSGPIp_HHQs0uvvcyLNdkMF9XtRajhhxU/
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "data", "vispubdata.csv");
const DEST = path.join(ROOT, "data", "vispubdata-network.json");

function parseCSV(str) {
  const rows = [];
  let row = [];
  let cell = "";
  let i = 0;
  let inQuotes = false;
  while (i < str.length) {
    const c = str[i];
    if (inQuotes) {
      if (c === '"') {
        if (str[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cell += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ",") {
      row.push(cell);
      cell = "";
      i++;
      continue;
    }
    if (c === "\r") {
      i++;
      continue;
    }
    if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
      continue;
    }
    cell += c;
    i++;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

if (!fs.existsSync(SRC)) {
  console.error("Missing", SRC);
  process.exit(1);
}

const rows = parseCSV(fs.readFileSync(SRC, "utf8"));
const header = rows[0];
const idx = Object.fromEntries(header.map((h, i) => [h, i]));
const authorIndex = new Map();
const authors = [];

function authorId(name) {
  if (authorIndex.has(name)) return authorIndex.get(name);
  const id = authors.length;
  authorIndex.set(name, id);
  authors.push(name);
  return id;
}

const papers = [];
for (const r of rows.slice(1)) {
  const type = (r[idx.PaperType] || "").trim();
  if (type !== "C" && type !== "J") continue;

  const names = (r[idx["AuthorNames-Deduped"]] || "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length) continue;

  const year = Number(r[idx.Year]);
  const award = (r[idx.Award] || "").trim();
  const cites = (r[idx.CitationCount_CrossRef] || "").trim();
  const downloads = (r[idx.Downloads_Xplore] || "").trim();
  const paper = {
    c: (r[idx.Conference] || "").trim(),
    y: year,
    t: (r[idx.Title] || "").trim(),
    d: (r[idx.DOI] || "").trim(),
    a: names.map(authorId)
  };
  if (award) paper.w = award;
  if (cites && Number.isFinite(Number(cites))) paper.cc = Number(cites);
  if (downloads && Number.isFinite(Number(downloads))) paper.dl = Number(downloads);
  papers.push(paper);
}

const years = papers.map((p) => p.y).filter(Boolean);
const out = {
  source: "https://sites.google.com/site/vispubdata/",
  citation:
    "Isenberg et al., vispubdata.org, IEEE TVCG 23(9), 2017. doi:10.1109/TVCG.2016.2615308",
  years: [Math.min(...years), Math.max(...years)],
  authors,
  papers
};

fs.writeFileSync(DEST, JSON.stringify(out));
console.log(
  JSON.stringify(
    {
      papers: papers.length,
      authors: authors.length,
      bytes: fs.statSync(DEST).size,
      years: out.years,
      withCitations: papers.filter((p) => p.cc != null).length,
      withDownloads: papers.filter((p) => p.dl != null).length
    },
    null,
    2
  )
);
