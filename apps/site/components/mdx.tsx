import { ImageZoom, type ImageZoomProps } from "fumadocs-ui/components/image-zoom"
import { Step, Steps } from "fumadocs-ui/components/steps"
import { Tab, Tabs } from "fumadocs-ui/components/tabs"
import defaultMdxComponents from "fumadocs-ui/mdx"
import type { MDXComponents } from "mdx/types"
import {
  ArchitectureDiagram,
  AskDiagram,
  ConceptsDiagram,
  PeopleDiagram,
  PipelineDiagram,
} from "@/components/diagram/docs-diagrams"

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    // MDX images get a click-to-zoom. The src is always a string here, never a Blob.
    img: (props) => <ImageZoom {...(props as ImageZoomProps)} />,
    ArchitectureDiagram,
    AskDiagram,
    ConceptsDiagram,
    PeopleDiagram,
    PipelineDiagram,
    Step,
    Steps,
    Tab,
    Tabs,
    ...components,
  } satisfies MDXComponents
}

export const useMDXComponents = getMDXComponents

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
