#!/usr/bin/env node
// Takes the dashboard screenshots the docs show, in light and dark, from a
// throwaway Recall instance seeded with made-up data.
//
//   node scripts/docs-screenshots.mjs        (from the repo root)
//
// What it does: builds the server and the dashboard into a mktemp folder,
// starts a fake LLM gateway inside this process, starts the server on a free
// loopback port with an empty data folder under the same mktemp folder,
// creates two invented users, seeds five short documents over REST, and
// screenshots twelve pages with agent-browser. The images land in
// apps/site/public/docs/screenshots as <name>-<theme>.webp.
//
// What it never touches: docker, ~/selfhost, any .env file, anything under
// apps/app/data except reading the e5 model, the caller's environment (the
// server gets an explicit one), the user's Claude or shell config, and any
// host that isn't loopback. No email or Google keys are passed, so nothing
// can call a real service. Everything it starts is stopped in `finally`, and
// the mktemp folder is removed.
//
// Needs: go, cwebp (brew install webp), agent-browser, the e5 model in
// apps/app/data/models, and ONNX Runtime in apps/server/lib/onnxruntime.

import { execFile, execFileSync, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const outDir = path.join(repo, "apps/site/public/docs/screenshots")
const session = "recall-docs-shots"
const host = "127.0.0.1"

// The seed's wording decides what each screen waits for, so both live here.
// `wait` is text that must be on the page before the shot.
const screens = [
  { name: "memories", route: "/", wait: "Puma Deviate Nitro" },
  { name: "memory-history", route: "/", wait: "Puma Deviate Nitro", prep: showHistory, after: "Adidas", post: scrollToPuma },
  { name: "people", route: "/people", wait: "Clara Simmons" },
  { name: "person", route: "/people/{clara}", wait: "clara@example.com" },
  { name: "upcoming", route: "/upcoming", wait: "Passport" },
  { name: "search", route: "/search?q=running+shoes", wait: "Puma Deviate Nitro" },
  { name: "ask", route: "/ask", waitSelector: "#question", prep: askQuestion, after: "Puma Deviate Nitro" },
  { name: "add", route: "/add", wait: "About me" },
  { name: "graph", route: "/graph", load: "networkidle", settle: 2000 },
  { name: "connect", route: "/connect", wait: "/mcp" },
  { name: "keys", route: "/settings/keys", wait: "docs" },
  { name: "members", route: "/settings/members", wait: "bagus" },
]

// Dates are relative to today, so Upcoming always has rows in the next weeks.
const today = isoDate(new Date())
const offsets = { sync: 3, flight: 9, passport: 12, contractEnd: 18, insurance: 46, contractSigned: -25 }
function datesFrom(day) {
  const base = new Date(day + "T00:00:00Z")
  const out = {}
  for (const [k, n] of Object.entries(offsets)) out[k] = isoDate(new Date(base.getTime() + n * 86400000), true)
  return out
}
function isoDate(d, utc = false) {
  const y = utc ? d.getUTCFullYear() : d.getFullYear()
  const m = (utc ? d.getUTCMonth() : d.getMonth()) + 1
  const day = utc ? d.getUTCDate() : d.getDate()
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}
function spoken(iso) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })
}

const d = datesFrom(today)
const documents = [
  { source_id: "seed:1", title: "About me", content: "I was born in Bandung and speak Indonesian and English. I run in Adidas Adizero shoes." },
  { source_id: "seed:2", title: "New shoes", content: "I switched to Puma Deviate Nitro for running." },
  {
    source_id: "seed:3",
    title: "Work notes",
    content: `I work as a product engineer at Northwind. Signed the listing redesign contract on ${spoken(d.contractSigned)}, it runs until ${spoken(d.contractEnd)}. Clara Simmons (clara@example.com, @clara) leads design. Weekly sync with Bagus Pratama on Thursdays.`,
  },
  {
    source_id: "seed:4",
    title: "Travel",
    content: `My passport expires on ${spoken(d.passport)}. Flying to Singapore for a conference on ${spoken(d.flight)}. Car insurance renews ${spoken(d.insurance)}.`,
  },
  { source_id: "seed:5", title: "HR record", content: "HR record: title is staff engineer at Northwind." },
]

// ---------------------------------------------------------------------------
// The fake gateway. It answers POST /v1/chat/completions with an OpenAI
// chat-completions SSE stream whose joined delta.content is one canned JSON
// object, picked from the system prompt and markers in the user prompt.

const extracts = [
  {
    match: "Adidas Adizero",
    reply: () => ({
      add: [
        { fact: "Runs in Adidas Adizero shoes", keywords: "shoes sneakers running footwear sepatu lari merek adidas", kind: "dynamic" },
        { fact: "Born in Bandung, Indonesia", keywords: "birthplace hometown origin lahir asal kota bandung", kind: "static" },
        { fact: "Speaks Indonesian and English", keywords: "language bilingual native bahasa indonesia inggris", kind: "static" },
      ],
      update: [], invalidate: [], people: [],
    }),
  },
  {
    match: "switched to Puma",
    reply: (existing) => {
      const ref = refOf(existing, "Adidas")
      const fact = { fact: "Runs in Puma Deviate Nitro shoes", keywords: "shoes sneakers running footwear sepatu lari merek puma" }
      return ref
        ? { add: [], update: [{ ref, ...fact }], invalidate: [], people: [] }
        : { add: [{ ...fact, kind: "dynamic" }], update: [], invalidate: [], people: [] }
    },
  },
  {
    match: "listing redesign contract",
    reply: (_, dd) => ({
      add: [
        { fact: "Works as a product engineer at Northwind", keywords: "job work employer career kerja pekerjaan kantor northwind", kind: "dynamic" },
        { fact: `Signed the Northwind listing redesign contract on ${dd.contractSigned}, runs until ${dd.contractEnd}`, keywords: "contract agreement deadline kontrak perjanjian tenggat northwind", kind: "dynamic", event_date: dd.contractSigned, due_date: dd.contractEnd },
        { fact: "Clara Simmons leads design on the Northwind listing redesign", keywords: "designer colleague teammate rekan desainer clara", kind: "dynamic" },
        { fact: `Weekly sync with Bagus Pratama every Thursday, next one on ${dd.sync}`, keywords: "meeting call sync weekly rapat mingguan bagus", kind: "dynamic", due_date: dd.sync },
      ],
      update: [], invalidate: [],
      people: [
        { name: "Clara Simmons", aliases: ["Clara"], role: "Product designer", organization: "Northwind", email: "clara@example.com", handle: "@clara", summary: "Product designer at Northwind working on the listing redesign", facts: ["a3"] },
        { name: "Bagus Pratama", aliases: ["Bagus"], role: "Engineering manager", organization: "Northwind", email: "bagus@example.com", summary: "Engineering manager at Northwind, runs the weekly sync", facts: ["a4"] },
      ],
    }),
  },
  {
    match: "passport",
    reply: (_, dd) => ({
      add: [
        { fact: `Passport expires on ${dd.passport}`, keywords: "passport travel document expiry paspor kedaluwarsa perjalanan", kind: "dynamic", due_date: dd.passport },
        { fact: `Flying to Singapore for a conference on ${dd.flight}`, keywords: "flight travel trip conference penerbangan perjalanan singapura", kind: "dynamic", due_date: dd.flight },
        { fact: `Car insurance renews on ${dd.insurance}`, keywords: "insurance renewal car vehicle asuransi mobil perpanjangan", kind: "dynamic", due_date: dd.insurance },
      ],
      update: [], invalidate: [], people: [],
    }),
  },
  {
    match: "HR record",
    reply: (existing) => {
      const ref = refOf(existing, "product engineer")
      return ref
        ? { add: [], update: [], invalidate: [], conflict: [{ ref, fact: "Works as a staff engineer at Northwind", keywords: "job title role jabatan pekerjaan staff engineer", note: "The HR record says staff engineer, an earlier note says product engineer" }], people: [] }
        : { add: [], update: [], invalidate: [], people: [] }
    },
  },
]

function refOf(existing, needle) {
  for (const line of existing.split("\n")) {
    const m = /^(\d+)\. /.exec(line)
    if (m && line.includes(needle)) return Number(m[1])
  }
  return 0
}

// System prompts the fake gateway had no answer for, printed when a run fails.
const gatewayMisses = []

function promptDates(user) {
  const m = /Today is (\d{4}-\d{2}-\d{2})\./.exec(user)
  return datesFrom(m ? m[1] : today)
}

function answer(system, user) {
  const dd = promptDates(user)
  if (system.includes("You maintain a long-term memory")) {
    const existing = (user.split("EXISTING MEMORIES:\n")[1] || "").split("\n\nNEW CONTENT:")[0]
    const content = user.split("NEW CONTENT:\n")[1] || ""
    const hit = extracts.find((e) => content.includes(e.match))
    return hit ? hit.reply(existing, dd) : { add: [], update: [], invalidate: [], people: [] }
  }
  if (system.includes("You write a short profile")) {
    return {
      static: "Born in Bandung, Indonesia. Speaks Indonesian and English.",
      dynamic: `Works as a product engineer at Northwind on the listing redesign, under a contract that runs until ${dd.contractEnd}. Runs in Puma Deviate Nitro shoes. Flies to Singapore for a conference on ${dd.flight}.`,
    }
  }
  if (system.includes("You answer a question")) {
    const facts = user.split("FACTS:\n")[1] || ""
    const line = facts.split("\n").find((l) => l.includes("Puma")) || facts
    const id = /\[?(m\d+)\]?/.exec(line)
    return id
      ? { answer: `Runs in Puma Deviate Nitro shoes [${id[1]}].`, covered: true }
      : { answer: "Nothing in memory answers that.", covered: false }
  }
  if (system.includes("You add dates to facts")) return { dates: [] }
  if (system.includes("You find the people named")) return { people: [] }
  gatewayMisses.push(system.slice(0, 160))
  return {}
}

function startGateway(port) {
  const server = http.createServer((req, res) => {
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
        res.writeHead(404, { "content-type": "application/json" })
        res.end(JSON.stringify({ error: { message: "not found", type: "invalid_request_error", code: "not_found" } }))
        return
      }
      let parsed = {}
      try { parsed = JSON.parse(body) } catch {}
      const msgs = parsed.messages || []
      const text = JSON.stringify(answer(msgs[0]?.content || "", msgs[1]?.content || ""))
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
      res.write("data: " + JSON.stringify({ id: "fake", object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: text } }] }) + "\n\n")
      res.end("data: [DONE]\n\n")
    })
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, host, () => resolve(server))
  })
}

// ---------------------------------------------------------------------------
// Helpers.

// Throws rather than exits, so `finally` still cleans up.
function fail(msg) {
  throw new Error(msg)
}

function onPath(bin) {
  try {
    execFileSync("/usr/bin/which", [bin], { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.once("error", reject)
    s.listen(0, host, () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
}

async function pickPort(taken) {
  for (;;) {
    const p = await freePort()
    if (![3000, 4800, 4810, ...taken].includes(p)) return p
  }
}

function assertLoopback(url) {
  const h = new URL(url).hostname
  if (h !== "localhost" && h !== "127.0.0.1") fail(`refusing a non-loopback host: ${url}`)
}

// Async on purpose: the fake gateway lives in this process, so a synchronous
// call here would block it while the page waits on a model answer.
const execFileAsync = promisify(execFile)
async function browser(...args) {
  const { stdout } = await execFileAsync("agent-browser", ["--session", session, ...args], { encoding: "utf8", timeout: 90000 })
  return stdout.trim()
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function api(base, key, method, p, body) {
  const res = await fetch(base + p, {
    method,
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

// Screen preps. Each runs after the page shows its wait text.
async function showHistory() {
  await browser(
    "eval",
    `(() => { const row = [...document.querySelectorAll("tr")].find((r) => r.textContent.includes("Puma")); row.querySelector('button[aria-label="Show history"]').click(); return true })()`,
  )
}
// The Puma row sits below the fold, under the facts that need review.
async function scrollToPuma() {
  await browser(
    "eval",
    `(() => { const row = [...document.querySelectorAll("tr")].find((r) => r.textContent.includes("Puma")); row.scrollIntoView({ block: "start" }); return true })()`,
  )
}
async function askQuestion() {
  await browser("fill", "#question", "What running shoes do I wear?")
  await browser("press", "Enter")
}

// ---------------------------------------------------------------------------
// The run.

let tmp = ""
let server = null
let gateway = null
let browserOpened = false
let cleaned = false
let serverLog = ""

function cleanup() {
  if (cleaned) return
  cleaned = true
  if (browserOpened) {
    try { execFileSync("agent-browser", ["--session", session, "close"], { stdio: "ignore", timeout: 30000 }) } catch {}
  }
  if (server?.pid) {
    try { process.kill(-server.pid, "SIGTERM") } catch {}
    try {
      const deadline = Date.now() + 3000
      while (Date.now() < deadline) {
        try { process.kill(-server.pid, 0) } catch { break }
        execFileSync("/bin/sleep", ["0.1"])
      }
      process.kill(-server.pid, "SIGKILL")
    } catch {}
  }
  try { gateway?.close() } catch {}
  if (tmp) {
    try { rmSync(tmp, { recursive: true, force: true }) } catch {}
  }
}

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => {
    cleanup()
    process.exit(130)
  })
}
for (const event of ["uncaughtException", "unhandledRejection"]) {
  process.on(event, (err) => {
    console.error(err)
    cleanup()
    process.exit(1)
  })
}

async function main() {
  // Preflight.
  for (const bin of ["agent-browser", "go", "cwebp"]) {
    if (!onPath(bin)) fail(bin === "cwebp" ? "cwebp is missing: install it with `brew install webp`" : `${bin} is not on PATH`)
  }
  const models = path.join(repo, "apps/app/data/models")
  if (!existsSync(models) || readdirSync(models).length === 0) fail("no e5 model in apps/app/data/models (see AGENTS.md)")
  // fetch-onnxruntime.sh names the folder <os>-<arch> with Go's arch names.
  const ortDir = path.join(repo, "apps/server/lib/onnxruntime",
    `${process.platform === "win32" ? "windows" : process.platform}-${process.arch === "x64" ? "amd64" : process.arch}`)
  const ortLib = existsSync(ortDir) && readdirSync(ortDir).find((f) => f.startsWith("libonnxruntime"))
  if (!ortLib) fail(`no ONNX Runtime in ${path.relative(repo, ortDir)}: run apps/server/scripts/fetch-onnxruntime.sh`)

  tmp = mkdtempSync(path.join(os.tmpdir(), "recall-docs-shots-"))
  const bin = path.join(tmp, "recall")
  const web = path.join(tmp, "web")
  const shots = path.join(tmp, "shots")
  mkdirSync(shots)
  mkdirSync(outDir, { recursive: true })

  // One build at a time.
  console.log("building the server")
  execFileSync("go", ["build", "-tags", "sqlite_fts5", "-o", bin, "./cmd/recall"], { cwd: path.join(repo, "apps/server"), stdio: "inherit" })
  console.log("building the dashboard")
  execFileSync("npx", ["vite", "build", "--outDir", web, "--emptyOutDir", "--logLevel", "warn"], { cwd: path.join(repo, "apps/app"), stdio: "inherit" })

  const port = await pickPort([])
  const gwPort = await pickPort([port])
  const base = `http://localhost:${port}`
  const gatewayUrl = `http://${host}:${gwPort}`
  assertLoopback(base)
  assertLoopback(gatewayUrl)

  gateway = await startGateway(gwPort)

  const env = {
    PATH: process.env.PATH,
    HOME: tmp,
    DATA_DIR: path.join(tmp, "data"),
    MODELS_DIR: models,
    ONNXRUNTIME_LIB: path.join(ortDir, ortLib),
    PORT: String(port),
    HOST: host,
    RECALL_URL: base,
    SESSION_SECRET: randomBytes(48).toString("base64"),
    GATEWAY_URL: gatewayUrl,
    GATEWAY_KEY: "fake-key-not-real",
    RECALL_WEB_DIR: web,
    RECALL_AUTH_RATE_LIMIT: "off",
    RECALL_EMBED: "inline",
  }

  console.log(`starting the server on ${base}`)
  server = spawn(bin, ["serve"], { env, detached: true, stdio: ["ignore", "ignore", "pipe"] })
  server.stderr.on("data", (c) => (serverLog = (serverLog + c).slice(-4000)))
  const deadline = Date.now() + 60000
  for (;;) {
    try {
      if ((await fetch(base + "/health")).status === 200) break
    } catch {}
    if (server.exitCode !== null) fail("the server exited:\n" + serverLog)
    if (Date.now() > deadline) fail("the server didn't answer /health in 60 s:\n" + serverLog)
    await sleep(500)
  }

  // Users and key, with the CLI on the same data folder.
  const password = randomBytes(18).toString("base64url")
  const cli = (args, input) => execFileSync(bin, args, { env, input, encoding: "utf8" }).trim()
  cli(["create-user", "alice"], password + "\n")
  cli(["create-user", "bagus", "--workspace", "alice", "--role", "member"], randomBytes(18).toString("base64url") + "\n")
  const key = cli(["create-key", "docs", "--quiet"])

  // Seed, one document at a time, into the default container.
  for (const doc of documents) {
    const out = await api(base, key, "POST", "/v1/memories?wait=1", doc)
    if (out.settled !== true) fail(`${doc.source_id} didn't settle: ${JSON.stringify(out).slice(0, 300)}`)
    console.log(`seeded ${doc.source_id} "${doc.title}"`)
  }
  const memories = await api(base, key, "GET", "/v1/memories")
  const facts = memories.memories || memories.results || memories.data || memories
  if (!Array.isArray(facts) || facts.length < 9) fail(`expected 9 or more facts, got ${JSON.stringify(memories).slice(0, 300)}`)
  const peopleOut = await api(base, key, "GET", "/v1/people")
  const people = peopleOut.people || peopleOut.results || peopleOut.data || peopleOut
  if (!Array.isArray(people) || people.length < 2) fail(`expected 2 or more people, got ${JSON.stringify(peopleOut).slice(0, 300)}`)
  const clara = people.find((p) => p.name === "Clara Simmons")
  if (!clara) fail("no Clara Simmons in /v1/people")

  // Sign in.
  browserOpened = true
  await browser("set", "viewport", "1280", "820", "2")
  await browser("open", `${base}/app/login`)
  await browser("wait", "#username")
  await browser("fill", "#username", "alice")
  await browser("fill", "#password", password)
  await browser("click", "button[type=submit]")
  await browser("wait", "--fn", `!location.pathname.includes("/login")`)

  let written = 0
  for (const theme of ["light", "dark"]) {
    await browser("eval", `localStorage.setItem("recall.theme", "${theme}")`)
    await browser("set", "media", theme)
    for (const s of screens) {
      try {
        await browser("open", `${base}/app${s.route.replace("{clara}", clara.id)}`)
        if (s.wait) await browser("wait", "--text", s.wait)
        if (s.waitSelector) await browser("wait", s.waitSelector)
        if (s.load) await browser("wait", "--load", s.load)
        if (s.prep) await s.prep()
        if (s.after) await browser("wait", "--text", s.after)
        if (s.post) await s.post()
        // Park the pointer in a corner so nothing shows a hover state.
        await browser("mouse", "move", "1", "1")
      } catch (err) {
        let text = ""
        try { text = await browser("eval", "document.body.innerText.slice(0, 1500)") } catch {}
        fail(`${s.name} (${theme}): ${err.stderr?.toString().trim() || err.message}\npage text:\n${text}`)
      }
      await browser("wait", String(s.settle || 400))
      const png = path.join(shots, `${s.name}-${theme}.png`)
      const webp = path.join(outDir, `${s.name}-${theme}.webp`)
      await browser("screenshot", png)
      execFileSync("cwebp", ["-quiet", "-q", "82", png, "-o", webp])
      written++
      console.log(path.relative(repo, webp))
    }
  }
  console.log(`${written} images written`)
}

try {
  await main()
} catch (err) {
  console.error("docs-screenshots: " + (err.stderr?.toString() || err.message || err))
  if (serverLog) console.error("server log (last 4000 bytes):\n" + serverLog)
  if (gatewayMisses.length) console.error("prompts the fake gateway didn't know:\n" + gatewayMisses.join("\n"))
  process.exitCode = 1
} finally {
  cleanup()
}
