import {
  Box,
  BrainCircuit,
  Braces,
  Building,
  Code,
  Container,
  Database,
  FileInput,
  FileText,
  Globe,
  HardDrive,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Link2,
  Lightbulb,
  ListChecks,
  MessageCircleQuestionMark,
  Plug,
  Repeat,
  Route,
  Rows3,
  Search,
  Server,
  TextQuote,
  UserRound,
  Users,
} from "lucide-react"
import type { ReactNode } from "react"
import { Arrow, Diagram, Fork, Group, Join, Node } from "./primitives"

// The docs diagrams. Each one replaces an ASCII block. Labels stay short: the
// prose around each diagram carries the numbers and the reasons. The MDX
// children are the text description, read by screen readers and kept in the
// markdown export.

type Props = { children: ReactNode }

const mono = (text: string) => (
  <span translate="no" className="font-mono">
    {text}
  </span>
)

// Boxes in a row that sits side by side on a wide diagram: equal widths, titles on one top line.
const ROW_NODE = "@2xl:max-w-none @2xl:flex-1 @2xl:items-start"

export function ArchitectureDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Node icon={Globe} title="Agents and browsers" detail="REST, MCP, the dashboard" />
      <Arrow />
      <Node icon={Route} title="Your proxy or tunnel" detail="TLS, optional on one machine" />
      <div className="flex flex-col @2xl:flex-row">
        <div className="flex min-w-0 flex-col @2xl:w-[calc((100%-0.75rem)/2)] @2xl:shrink-0">
          <Arrow />
          <Group icon={Server} label="Your server (Docker host)">
            <Node icon={Container} title="Recall container" detail="apps/server" />
            <Arrow />
            <Node icon={HardDrive} title="Data volume" detail="/data, recall.db" />
          </Group>
        </div>
        <Arrow responsive grow label={mono("POST /v1/chat/completions")} />
        <Node icon={BrainCircuit} title="LLM gateway" detail="extract, profile, ask" className="@2xl:mx-0 @2xl:w-44 @2xl:self-center" />
      </div>
    </Diagram>
  )
}

export function PipelineDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Join>
        {[
          <Node key="rest" stack icon={Code} title="REST" detail={<>POST /v1/<wbr />memories</>} />,
          <Node key="mcp" stack icon={Plug} title="MCP" detail="add_memory" />,
          <Node key="dash" stack icon={LayoutDashboard} title="Dashboard" detail="Add page" />,
        ]}
      </Join>
      <Node icon={Inbox} title="Document, queued" detail="documents + ingest job" />
      <Arrow />
      <Group icon={Repeat} label="Write path, in the job loop">
        <div className="flex flex-col @2xl:flex-row">
          <Node icon={FileInput} title="Ingest" detail="resolve, mask, chunk, embed" className={ROW_NODE} />
          <Arrow responsive />
          <Node icon={BrainCircuit} title="Extract" detail="one LLM call per window" className={ROW_NODE} />
          <Arrow responsive />
          <Node icon={UserRound} title="Profile" detail="rebuilt when facts change" className={ROW_NODE} />
        </div>
      </Group>
      <Arrow />
      <Node icon={Database} title="SQLite" detail="chunks, memories, FTS5, sqlite-vec" />
      <Fork>
        {[
          <Node key="search" stack icon={Search} title="Search" detail="hybrid, no LLM" />,
          <Node key="ask" stack icon={MessageCircleQuestionMark} title="Ask" detail="an ask job, one LLM call" />,
        ]}
      </Fork>
    </Diagram>
  )
}

export function ConceptsDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Group icon={Building} label="Workspace: the tenant boundary">
        <div className="grid grid-cols-2 gap-3">
          <Node stack icon={Users} title="Members" detail="owner, admin, member" />
          <Node stack icon={KeyRound} title="API keys" />
        </div>
        <Group icon={Box} label="Container: a person, project or team" className="mt-3">
          <div className="grid gap-3 @2xl:grid-cols-3 @2xl:items-start">
            <div className="flex flex-col">
              <Node icon={FileText} title="Documents" />
              <Arrow label="split into" />
              <Node icon={Rows3} title="Chunks" />
            </div>
            <Node icon={Lightbulb} title="Memories" detail="facts, with version chains" />
            <Node icon={UserRound} title="Profile" detail="static + dynamic summary" />
          </div>
        </Group>
      </Group>
    </Diagram>
  )
}

export function AskDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Node icon={MessageCircleQuestionMark} title="Question" />
      <Arrow />
      <Node icon={Search} title="Hybrid search" detail="no LLM" />
      <Fork join>
        {[
          <Node key="facts" stack icon={ListChecks} title="Facts" detail="m1 to m12" />,
          <Node key="chunks" stack optional icon={FileText} title="Chunks" detail="c1 to c6, optional" />,
          <Node key="profile" stack icon={UserRound} title="Profile" detail="not citable" />,
        ]}
      </Fork>
      <Node icon={BrainCircuit} title="One LLM call" detail="{ answer, covered }" />
      <Arrow />
      <Node icon={TextQuote} title="Citations" detail="[m3] → [1], made-up refs dropped" />
      <Arrow />
      <Node icon={Braces} title="Response" detail="answer, covered, citations, model, timingMs" />
    </Diagram>
  )
}

export function PeopleDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Node icon={FileText} title="Document" />
      <Arrow />
      <Node icon={BrainCircuit} title="Extract call" detail="one LLM call" />
      <Fork>
        {[
          <div key="facts">
            <Node stack icon={ListChecks} title="Facts" detail="add, update, conflict" />
          </div>,
          <div key="people" className="flex flex-col">
            <Node stack icon={Users} title="People block" detail="name, role, email, handle, which facts" />
            <Arrow />
            <Node stack icon={Search} title="Match or create" detail="a person in the container" />
            <Arrow />
            <Node stack icon={Link2} title="Link" detail="person to those facts" />
          </div>,
        ]}
      </Fork>
    </Diagram>
  )
}
